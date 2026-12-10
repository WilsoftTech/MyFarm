import { idSchema } from "@/modules/engineering-foundation/contracts/identity";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import type { RegistryAuthorization } from "@/modules/farmer-registry/application/registry";
import { authorizeProductionFarm, parseProductionInput as parse, type ProductionFarmAccess } from "@/modules/enterprises-seasons/application/farm-access";
import { assessmentListSchema, createAssessmentSchema, officerListSchema, reviewCommandSchema, shareCommandSchema, type CreateAssessment, type ImageAssessmentRepository, type ImageStoragePort, type StoredAssessment } from "../contracts/assessment";
import type { ProductionWriteScope } from "@/modules/enterprises-seasons/contracts/production";
import { imageIntakeProblem } from "../domain/intake";
import { interpret, precheck, RULES_VERSION, type VisionAdapter, type VisionResult } from "../domain/assessment";
import { KNOWLEDGE_VERSION } from "../domain/knowledge";

const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, "0")).join("");
/** A vision call that never answers counts as an outage, so the person still gets a result and a reviewer route. */
async function within<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try { return await Promise.race([work, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Vision timeout")), ms); })]); }
  finally { clearTimeout(timer); }
}

/**
 * MYF-P20-R001/R002. Intake is validated before anything looks at the image; the vision step runs outside any
 * database transaction; the result, versions and photo are recorded together under one request ID.
 */
export class ImageAssessmentService {
  constructor(private readonly auth: RegistryAuthorization, private readonly farms: ProductionFarmAccess, private readonly repo: ImageAssessmentRepository,
    private readonly vision: VisionAdapter, private readonly storage: () => Promise<ImageStoragePort>, private readonly visionTimeoutMs = 10_000) {}

  async assess(farmId: unknown, input: unknown, bytes: Uint8Array) {
    const { scope } = await authorizeProductionFarm(this.auth, this.farms, farmId);
    const command = parse(createAssessmentSchema, input);
    const intake = imageIntakeProblem(bytes, command.contentType);
    if ("problem" in intake || bytes.length !== command.byteSize) throw new FoundationError("INVALID_INPUT");
    if (hex(await crypto.subtle.digest("SHA-256", new Uint8Array(bytes))) !== command.sha256) throw new FoundationError("INVALID_INPUT");
    const prior = await this.repo.find(scope, command.requestId);
    if (prior) return this.finish(scope, prior, command, bytes);
    const subjectLabel = await this.repo.subjectLabel(command.subject, command.subjectId);
    if (!subjectLabel) throw new FoundationError("INVALID_INPUT");
    const covered = await this.repo.coverage(KNOWLEDGE_VERSION, command.subject, command.subjectId);
    let result = precheck(command.subject, covered, command.qualityHints);
    if (!result) {
      let seen: VisionResult | "UNAVAILABLE";
      try { seen = await within(this.vision.assess({ subject: command.subject, subjectId: command.subjectId, width: intake.header.width, height: intake.header.height, sha256: command.sha256, bytes }), this.visionTimeoutMs); }
      catch { seen = "UNAVAILABLE"; }
      result = interpret(command.subject, covered, command.qualityHints, seen);
    }
    const stored = await this.repo.create(scope, { command, header: intake.header, subjectLabel, adapter: this.vision.adapter, modelVersion: this.vision.modelVersion, knowledgeVersion: KNOWLEDGE_VERSION, rulesVersion: RULES_VERSION, result });
    return this.finish(scope, stored, command, bytes);
  }
  /** The network upload stays outside the database transaction; a retry of the same request finishes an interrupted one. */
  private async finish(scope: ProductionWriteScope, stored: StoredAssessment, command: CreateAssessment, bytes: Uint8Array) {
    const same = stored.sha256 === command.sha256 && stored.createdBy === scope.actorId && stored.view.subject === command.subject && stored.subjectId === command.subjectId && stored.view.contentType === command.contentType && [...stored.qualityHints].sort().join() === [...command.qualityHints].sort().join();
    if (!same) throw new FoundationError("CONFLICT");
    if (stored.view.photoStored) return stored.view;
    await (await this.storage()).put(scope.tenantId, command.requestId, bytes, command.contentType);
    return this.repo.markStored(scope, command.requestId);
  }
  /** What the capture form offers, for a farm the person can work on. */
  async choices(farmId: unknown) {
    const { farm } = await authorizeProductionFarm(this.auth, this.farms, farmId);
    return { farm, ...(await this.repo.choices()) };
  }
  async list(farmId: unknown, input: unknown) {
    const { scope } = await authorizeProductionFarm(this.auth, this.farms, farmId);
    return this.repo.list(scope, parse(assessmentListSchema, input).cursor ?? null);
  }
  async detail(farmId: unknown, assessmentId: unknown) {
    const { scope, farm } = await authorizeProductionFarm(this.auth, this.farms, farmId);
    return { farm, ...(await this.repo.detail(scope, parse(idSchema, assessmentId))) };
  }
  /** Sharing and withdrawal are the farm owner's choice; the repository rechecks ownership and the assignment. */
  async share(farmId: unknown, input: unknown) {
    const { scope } = await authorizeProductionFarm(this.auth, this.farms, farmId);
    return this.repo.share(scope, parse(shareCommandSchema, input));
  }
  /** Confirms this farm holds the stored photo; the caller then issues the audited short-lived file grant. */
  async readable(farmId: unknown, assessmentId: unknown) {
    const { scope } = await authorizeProductionFarm(this.auth, this.farms, farmId);
    const row = await this.repo.find(scope, parse(idSchema, assessmentId));
    if (!row?.view.photoStored) throw new FoundationError("FORBIDDEN");
    return { tenantId: scope.tenantId, assessmentId: row.view.assessmentId };
  }
}

/** The assigned officer's side: only shares that are open and whose assignment is still current. */
export class ImageReviewService {
  constructor(private readonly auth: RegistryAuthorization, private readonly repo: ImageAssessmentRepository) {}
  async inbox(organizationId: unknown, input: unknown) {
    const scope = await this.auth.scope(organizationId, ["AGENT"]);
    return this.repo.officerInbox(scope.actorId, scope.organizationId, parse(officerListSchema, input).cursor ?? null);
  }
  async read(organizationId: unknown, shareId: unknown) {
    const scope = await this.auth.scope(organizationId, ["AGENT"]);
    return this.repo.officerShare(scope.actorId, scope.organizationId, parse(idSchema, shareId));
  }
  async review(organizationId: unknown, input: unknown) {
    const scope = await this.auth.scope(organizationId, ["AGENT"]);
    return this.repo.review(scope.actorId, scope.organizationId, parse(reviewCommandSchema, input));
  }
  async readable(organizationId: unknown, shareId: unknown) {
    const scope = await this.auth.scope(organizationId, ["AGENT"]);
    return { ...(await this.repo.officerPhoto(scope.actorId, scope.organizationId, parse(idSchema, shareId))), actorId: scope.actorId };
  }
}
