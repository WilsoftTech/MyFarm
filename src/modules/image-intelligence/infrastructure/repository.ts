import "server-only";
import { Prisma, type ImageAssessment, type ImageReview, type ImageReviewShare, type PrismaClient } from "@/generated/prisma/client";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { claimCommandReceipt } from "@/modules/engineering-foundation/infrastructure/command-receipts";
import { requireProductionWriteAccess } from "@/modules/enterprises-seasons/infrastructure/production-access";
import type { FarmScope } from "@/modules/enterprises-seasons/domain/production";
import { ownerFarm, requireAgent } from "@/modules/extension-officers/infrastructure/repository";
import type { AssessmentView, ImageAssessmentRepository, OfficerShareView, ReviewOutcome, ReviewView, ShareState, ShareView, StoredAssessment } from "../contracts/assessment";
import type { Candidate, Outcome, Reason, AssessedRisk } from "../domain/assessment";
import type { ImageSubject } from "../domain/intake";
import type { QualityHint } from "../domain/quality";

type Tx = Prisma.TransactionClient;
const PAGE = 20;
const farmWhere = (scope: FarmScope) => ({ tenantId: scope.tenantId, farmId: scope.farmId });
const view = (r: ImageAssessment): AssessmentView => ({
  assessmentId: r.id, farmId: r.farmId, subject: r.subject as ImageSubject, subjectLabel: r.subjectLabel, contentType: r.contentType, byteSize: r.byteSize, width: r.width, height: r.height,
  photoStored: r.storedAt !== null, qualityHints: r.qualityHints as QualityHint[], adapter: r.adapter, modelVersion: r.modelVersion, knowledgeVersion: r.knowledgeVersion, rulesVersion: r.rulesVersion,
  outcome: r.outcome as Outcome, reason: r.reason as Reason | null, candidates: r.candidates as unknown as Candidate[], riskClass: r.riskClass as AssessedRisk, reviewRecommended: r.reviewRecommended, createdAt: r.createdAt.toISOString(),
});
const stored = (r: ImageAssessment): StoredAssessment => ({ view: view(r), sha256: r.sha256, createdBy: r.createdBy, subjectId: r.cropId ?? r.animalTypeId ?? "", qualityHints: r.qualityHints });
const reviewView = (r: ImageReview): ReviewView => ({ reviewId: r.id, outcome: r.outcome as ReviewOutcome, note: r.note, createdAt: r.createdAt.toISOString() });
const state = (s: ImageReviewShare, reviews: number): ShareState => s.revokedAt ? "WITHDRAWN" : reviews > 0 ? "ANSWERED" : "PENDING";
const unique = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
async function lock(tx: Tx, key: string) { await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"image:" + key}, 0))`; }
async function clock(tx: Tx) { const [row] = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`; return row.now; }
/** Same rule as the database policy: open share, officer still assigned with dashboard access, farm owner still active. */
async function currentShare(tx: Tx, actorId: string, shareId: string) {
  const [row] = await tx.$queryRaw<{ ok: boolean }[]>`SELECT EXISTS(SELECT 1 FROM "ImageReviewShare" s WHERE s.id=${shareId}::uuid AND s."officerId"=${actorId}::uuid AND myfarm_private.image_share_current(s.id)) AS ok`;
  if (!row?.ok) throw new FoundationError("FORBIDDEN");
}
async function isOwner(tx: Tx, actorId: string, farmId: string) {
  try { await ownerFarm(tx, actorId, farmId); return true; }
  catch (error) { if (error instanceof FoundationError && error.code === "FORBIDDEN") return false; throw error; }
}

export function imageAssessmentRepository(db: PrismaClient): ImageAssessmentRepository {
  const officerView = async (tx: Tx, shareId: string): Promise<OfficerShareView> => {
    const s = await tx.imageReviewShare.findUniqueOrThrow({ where: { id: shareId }, include: { assessment: { include: { farm: { select: { name: true } } } }, reviews: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 50 } } });
    return { shareId: s.id, farmId: s.farmId, farmName: s.assessment.farm.name, state: state(s, s.reviews.length), sharedAt: s.createdAt.toISOString(), assessment: view(s.assessment), reviews: s.reviews.map(reviewView) };
  };
  return {
    async choices() {
      const [crops, animals] = await Promise.all([db.cropCatalog.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }], take: 200 }), db.animalTypeCatalog.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }], take: 200 })]);
      return { crops, animals };
    },
    async subjectLabel(subject, subjectId) {
      const row = subject === "ANIMAL" ? await db.animalTypeCatalog.findFirst({ where: { id: subjectId, active: true }, select: { name: true } }) : await db.cropCatalog.findFirst({ where: { id: subjectId, active: true }, select: { name: true } });
      return row?.name ?? null;
    },
    async coverage(knowledgeVersion, subject, subjectId) {
      const rows = await db.imageKnowledgeCoverage.findMany({ where: { knowledgeVersion, subject, ...(subject === "ANIMAL" ? { animalTypeId: subjectId } : { cropId: subjectId }) }, select: { conditionId: true }, orderBy: { conditionId: "asc" }, take: 100 });
      return rows.map(row => row.conditionId);
    },
    async find(scope, id) { const row = await db.imageAssessment.findFirst({ where: { ...farmWhere(scope), id } }); return row ? stored(row) : null; },
    create: (scope, input) => db.$transaction(async tx => {
      await requireProductionWriteAccess(tx, scope);
      const id = input.command.requestId;
      const replay = await claimCommandReceipt(tx, { actorId: scope.actorId, tenantId: scope.tenantId, requestId: id, action: "IMAGE_ASSESSMENT_CREATED", targetId: id });
      await requireProductionWriteAccess(tx, scope);
      if (replay) {
        const row = await tx.imageAssessment.findFirst({ where: { ...farmWhere(scope), id: replay } });
        if (!row) throw new FoundationError("CONFLICT");
        return stored(row);
      }
      const { command, header, result } = input, animal = command.subject === "ANIMAL";
      return stored(await tx.imageAssessment.create({ data: {
        id, ...farmWhere(scope), createdBy: scope.actorId, subject: command.subject, cropId: animal ? null : command.subjectId, animalTypeId: animal ? command.subjectId : null, subjectLabel: input.subjectLabel,
        contentType: command.contentType, byteSize: command.byteSize, width: header.width, height: header.height, sha256: command.sha256, qualityHints: command.qualityHints,
        adapter: input.adapter, modelVersion: input.modelVersion, knowledgeVersion: input.knowledgeVersion, rulesVersion: input.rulesVersion,
        outcome: result.outcome, reason: result.reason, candidates: result.candidates as unknown as Prisma.InputJsonValue, riskClass: result.riskClass, reviewRecommended: result.reviewRecommended,
      } }));
    }, { isolationLevel: "ReadCommitted", timeout: 10_000 }),
    markStored: (scope, id) => db.$transaction(async tx => {
      await requireProductionWriteAccess(tx, scope);
      await tx.imageAssessment.updateMany({ where: { ...farmWhere(scope), id, createdBy: scope.actorId, storedAt: null }, data: { storedAt: await clock(tx) } });
      const row = await tx.imageAssessment.findFirst({ where: { ...farmWhere(scope), id, createdBy: scope.actorId, storedAt: { not: null } } });
      if (!row) throw new FoundationError("CONFLICT");
      return view(row);
    }),
    async list(scope, cursor) {
      const anchor = cursor ? await db.imageAssessment.findFirst({ where: { ...farmWhere(scope), id: cursor, storedAt: { not: null } }, select: { id: true, createdAt: true } }) : null;
      if (cursor && !anchor) throw new FoundationError("FORBIDDEN");
      const rows = await db.imageAssessment.findMany({ where: { ...farmWhere(scope), storedAt: { not: null }, ...(anchor ? { OR: [{ createdAt: { lt: anchor.createdAt } }, { createdAt: anchor.createdAt, id: { lt: anchor.id } }] } : {}) },
        include: { shares: { select: { revokedAt: true, _count: { select: { reviews: true } } } } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: PAGE + 1 });
      const items = rows.slice(0, PAGE).map(row => ({ ...view(row), openShares: row.shares.filter(s => !s.revokedAt).length, answeredShares: row.shares.filter(s => s._count.reviews > 0).length }));
      return { items, nextCursor: rows.length > PAGE ? items[items.length - 1].assessmentId : null };
    },
    detail: (scope, id) => db.$transaction(async tx => {
      const row = await tx.imageAssessment.findFirst({ where: { ...farmWhere(scope), id, storedAt: { not: null } }, include: { shares: { include: { reviews: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 50 } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 50 } } });
      if (!row) throw new FoundationError("FORBIDDEN");
      const shares: ShareView[] = row.shares.map(s => ({ shareId: s.id, officerId: s.officerId, state: state(s, s.reviews.length), version: s.version, sharedAt: s.createdAt.toISOString(), withdrawnAt: s.revokedAt?.toISOString() ?? null, reviews: s.reviews.map(reviewView) }));
      const canShare = await isOwner(tx, scope.actorId, scope.farmId);
      if (!canShare) return { assessment: view(row), shares, officers: [], canShare };
      const now = await clock(tx), open = new Set(row.shares.filter(s => !s.revokedAt).map(s => s.officerId));
      const assignments = await tx.officerAssignment.findMany({ where: { ...farmWhere(scope), revokedAt: null, validFrom: { lte: now }, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }], permissions: { has: "DASHBOARD" },
        officer: { status: "ACTIVE", memberships: { some: { role: "AGENT", status: "ACTIVE" } } } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 50 });
      return { assessment: view(row), shares, officers: assignments.filter(a => !open.has(a.officerId)).map(a => ({ assignmentId: a.id, officerId: a.officerId })), canShare };
    }, { isolationLevel: "RepeatableRead" }),
    share: (scope, command) => db.$transaction(async tx => {
      const farm = await ownerFarm(tx, scope.actorId, scope.farmId);
      if (farm.tenantId !== scope.tenantId) throw new FoundationError("FORBIDDEN");
      if (command.type === "SHARE") {
        await lock(tx, command.assessmentId);
        const replay = await claimCommandReceipt(tx, { actorId: scope.actorId, tenantId: scope.tenantId, requestId: command.requestId, action: "IMAGE_REVIEW_SHARED", targetId: command.requestId });
        await ownerFarm(tx, scope.actorId, scope.farmId);
        if (replay) {
          const prior = await tx.imageReviewShare.findFirst({ where: { ...farmWhere(scope), id: replay, assessmentId: command.assessmentId, assignmentId: command.assignmentId, sharedBy: scope.actorId } });
          if (!prior) throw new FoundationError("CONFLICT");
          return { shareId: prior.id, version: prior.version };
        }
        const assessment = await tx.imageAssessment.findFirst({ where: { ...farmWhere(scope), id: command.assessmentId, storedAt: { not: null } }, select: { id: true } });
        const now = await clock(tx);
        const assignment = await tx.officerAssignment.findFirst({ where: { ...farmWhere(scope), id: command.assignmentId, revokedAt: null, validFrom: { lte: now }, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }], permissions: { has: "DASHBOARD" },
          officer: { status: "ACTIVE", memberships: { some: { role: "AGENT", status: "ACTIVE" } } } } });
        if (!assessment || !assignment) throw new FoundationError("FORBIDDEN");
        try {
          const row = await tx.imageReviewShare.create({ data: { id: command.requestId, ...farmWhere(scope), assessmentId: assessment.id, assignmentId: assignment.id, officerId: assignment.officerId, sharedBy: scope.actorId } });
          return { shareId: row.id, version: row.version };
        } catch (error) { if (unique(error)) throw new FoundationError("CONFLICT"); throw error; }
      }
      await lock(tx, command.shareId);
      const replay = await claimCommandReceipt(tx, { actorId: scope.actorId, tenantId: scope.tenantId, requestId: command.requestId, action: "IMAGE_REVIEW_SHARE_WITHDRAWN", targetId: command.shareId });
      await ownerFarm(tx, scope.actorId, scope.farmId);
      const share = await tx.imageReviewShare.findFirst({ where: { ...farmWhere(scope), id: command.shareId } });
      if (!share) throw new FoundationError("FORBIDDEN");
      if (replay) {
        if (replay !== share.id || !share.revokedAt || share.revokedBy !== scope.actorId || share.version !== command.expectedVersion + 1) throw new FoundationError("CONFLICT");
        return { shareId: share.id, version: share.version };
      }
      const changed = await tx.imageReviewShare.updateMany({ where: { ...farmWhere(scope), id: share.id, revokedAt: null, version: command.expectedVersion }, data: { revokedAt: await clock(tx), revokedBy: scope.actorId, version: { increment: 1 } } });
      if (changed.count !== 1) throw new FoundationError("CONFLICT");
      return { shareId: share.id, version: command.expectedVersion + 1 };
    }),
    officerInbox: (actorId, organizationId, cursor) => db.$transaction(async tx => {
      await requireAgent(tx, actorId, organizationId);
      const anchor = cursor ? await tx.imageReviewShare.findFirst({ where: { id: cursor, officerId: actorId }, select: { id: true, createdAt: true } }) : null;
      if (cursor && !anchor) throw new FoundationError("FORBIDDEN");
      const ids = await tx.$queryRaw<{ id: string }[]>`SELECT s.id FROM "ImageReviewShare" s WHERE s."officerId"=${actorId}::uuid AND s."revokedAt" IS NULL
        AND (${anchor?.createdAt ?? null}::timestamptz IS NULL OR s."createdAt"<${anchor?.createdAt ?? null}::timestamptz OR (s."createdAt"=${anchor?.createdAt ?? null}::timestamptz AND s.id<${anchor?.id ?? null}::uuid))
        AND myfarm_private.image_share_current(s.id) ORDER BY s."createdAt" DESC, s.id DESC LIMIT ${PAGE + 1}`;
      const items: OfficerShareView[] = [];
      for (const row of ids.slice(0, PAGE)) items.push(await officerView(tx, row.id));
      return { items, nextCursor: ids.length > PAGE ? items[items.length - 1].shareId : null };
    }, { isolationLevel: "RepeatableRead" }),
    officerShare: (actorId, organizationId, shareId) => db.$transaction(async tx => {
      await requireAgent(tx, actorId, organizationId);
      await currentShare(tx, actorId, shareId);
      return officerView(tx, shareId);
    }, { isolationLevel: "RepeatableRead" }),
    review: (actorId, organizationId, command) => db.$transaction(async tx => {
      await requireAgent(tx, actorId, organizationId);
      const share = await tx.imageReviewShare.findFirst({ where: { id: command.shareId, officerId: actorId } });
      if (!share) throw new FoundationError("FORBIDDEN");
      await lock(tx, share.id);
      const replay = await claimCommandReceipt(tx, { actorId, tenantId: share.tenantId, requestId: command.requestId, action: "IMAGE_REVIEW_ADDED", targetId: command.requestId });
      await requireAgent(tx, actorId, organizationId);
      await currentShare(tx, actorId, share.id);
      if (replay) {
        const prior = await tx.imageReview.findFirst({ where: { id: replay, shareId: share.id, reviewerId: actorId, outcome: command.outcome, note: command.note } });
        if (!prior) throw new FoundationError("CONFLICT");
        return { reviewId: prior.id };
      }
      const row = await tx.imageReview.create({ data: { id: command.requestId, tenantId: share.tenantId, farmId: share.farmId, assessmentId: share.assessmentId, shareId: share.id, reviewerId: actorId, outcome: command.outcome, note: command.note } });
      return { reviewId: row.id };
    }),
    officerPhoto: (actorId, organizationId, shareId) => db.$transaction(async tx => {
      await requireAgent(tx, actorId, organizationId);
      await currentShare(tx, actorId, shareId);
      const share = await tx.imageReviewShare.findUniqueOrThrow({ where: { id: shareId }, include: { assessment: { select: { storedAt: true } } } });
      if (!share.assessment.storedAt) throw new FoundationError("FORBIDDEN");
      return { tenantId: share.tenantId, assessmentId: share.assessmentId };
    }),
  };
}
