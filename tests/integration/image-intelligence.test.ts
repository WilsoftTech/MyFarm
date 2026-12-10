import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { inventoryFixture } from "../support/inventory-fixture";
import { pngImage, jpegHeader, sha256Hex } from "../support/image-fixtures";
import { AuthorizationService } from "@/modules/engineering-foundation/application/authorization";
import { identityRepository } from "@/modules/engineering-foundation/infrastructure/repository";
import { registryRepository } from "@/modules/farmer-registry/infrastructure/repository";
import { OfficerAssignmentService } from "@/modules/extension-officers/application/dashboard";
import { officerRepository } from "@/modules/extension-officers/infrastructure/repository";
import { ImageAssessmentService, ImageReviewService } from "@/modules/image-intelligence/application/assessments";
import { imageAssessmentRepository } from "@/modules/image-intelligence/infrastructure/repository";
import { simulatedVision } from "@/modules/image-intelligence/infrastructure/simulated-vision";
import type { VisionAdapter } from "@/modules/image-intelligence/domain/assessment";
import { conditionEntry, KNOWLEDGE, KNOWLEDGE_VERSION } from "@/modules/image-intelligence/domain/knowledge";
import { farmExportRepository } from "@/modules/farm-export/infrastructure/export-repository";

const MAIZE = "f4030005-0000-4000-8000-000000000001", CASSAVA = "f4030011-0000-4000-8000-000000000003", CHICKEN = "f4030008-0000-4000-8000-000000000004";
describe("Phase 20 image checks on isolated PostgreSQL (T002/T005)", () => {
  let f: Awaited<ReturnType<typeof inventoryFixture>>, g: typeof f, org: string, officerId: string, otherOfficerId: string, officerSubject: string, assignmentId: string;
  let farmer: ImageAssessmentService, stranger: ImageAssessmentService, officer: ImageReviewService, otherOfficer: ImageReviewService, assignments: OfficerAssignmentService;
  const puts: string[] = []; let failPut = false, visionCalls = 0;
  const counted: VisionAdapter = { ...simulatedVision, assess: async request => { visionCalls++; return simulatedVision.assess(request); } };
  const storage = async () => ({ put: async (tenantId: string, objectId: string) => { if (failPut) throw new Error("Storage outage"); puts.push(tenantId + "/" + objectId); } });
  const service = (fx: typeof f, vision: VisionAdapter = counted, timeout?: number) => new ImageAssessmentService(fx.auth, registryRepository(fx.runtime), imageAssessmentRepository(fx.runtime), vision, storage, timeout);
  const agent = (subject: string) => new ImageReviewService(new AuthorizationService({ currentIdentity: async () => ({ authSubject: subject }) }, identityRepository(f.runtime)), imageAssessmentRepository(f.runtime));
  async function command(bytes: Uint8Array, overrides: Record<string, unknown> = {}) {
    return { requestId: crypto.randomUUID(), subject: "LEAF", subjectId: MAIZE, contentType: bytes[0] === 0x89 ? "image/png" : "image/jpeg", byteSize: bytes.length, sha256: await sha256Hex(bytes), qualityHints: [], ...overrides };
  }
  const assess = async (bytes: Uint8Array, overrides: Record<string, unknown> = {}, as = farmer) => as.assess(f.scope.farmId, await command(bytes, overrides), bytes);
  beforeAll(async () => {
    f = await inventoryFixture(); g = await inventoryFixture();
    org = (await f.owner.organization.create({ data: { name: "Image review officers", kind: "ORGANIZATION" } })).id;
    officerSubject = crypto.randomUUID(); const otherSubject = crypto.randomUUID();
    officerId = (await f.owner.user.create({ data: { authSubject: officerSubject } })).id; otherOfficerId = (await f.owner.user.create({ data: { authSubject: otherSubject } })).id;
    for (const userId of [officerId, otherOfficerId]) await f.owner.membership.create({ data: { organizationId: org, userId, role: "AGENT" } });
    farmer = service(f); stranger = service(g); officer = agent(officerSubject); otherOfficer = agent(otherSubject);
    assignments = new OfficerAssignmentService(f.auth, officerRepository(f.runtime));
    assignmentId = (await assignments.grant(f.scope.farmId, { requestId: crypto.randomUUID(), officerId, permissions: ["DASHBOARD"], confirmed: true })).assignmentId;
  }, 120_000);
  afterAll(async () => {
    if (!f) return;
    for (const x of [f, g]) for (const table of ["ImageReview", "ImageReviewShare", "ImageAssessment", "OfficerAssignment"]) await x.owner.$executeRawUnsafe('DELETE FROM "' + table + '" WHERE "tenantId"=$1::uuid', x.scope.tenantId);
    await f.owner.auditEvent.deleteMany({ where: { OR: [{ tenantId: org }, { actorId: { in: [officerId, otherOfficerId] } }] } });
    await f.owner.membership.deleteMany({ where: { organizationId: org } }); await f.owner.organization.delete({ where: { id: org } });
    await f.owner.user.deleteMany({ where: { id: { in: [officerId, otherOfficerId] } } });
    await f.owner.$executeRawUnsafe("DELETE FROM auth.sessions WHERE user_id=$1::uuid", officerSubject).catch(() => undefined);
    await f.owner.$executeRawUnsafe("DELETE FROM auth.users WHERE id=$1::uuid", officerSubject).catch(() => undefined);
    await f.cleanup(); await g.cleanup();
  });

  it("AC001: rejects corrupt, metadata-carrying, oversized, forged, wrong-subject and foreign uploads before inference, recording nothing", async () => {
    const good = pngImage(641, 481), before = visionCalls;
    const cases: [Uint8Array, Record<string, unknown>][] = [
      [good.subarray(0, good.length - 12), {}], [jpegHeader(800, 600, { exif: true }), {}], [jpegHeader(4000, 3000), {}], [pngImage(200, 200), {}],
      [good, { sha256: "0".repeat(64) }], [good, { byteSize: good.length - 1 }], [good, { contentType: "image/jpeg" }],
      [good, { subjectId: crypto.randomUUID() }], [good, { subject: "ANIMAL", subjectId: MAIZE }], [good, { subject: "LEAF", subjectId: CHICKEN }],
      [good, { tenantId: g.scope.tenantId }], [good, { subject: "SELFIE" }], [new TextEncoder().encode("<svg onload=alert(1)>"), { contentType: "image/svg+xml" }],
    ];
    for (const [bytes, overrides] of cases) await expect(assess(bytes, overrides)).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(stranger.assess(f.scope.farmId, await command(good), good)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(visionCalls).toBe(before);
    expect(await f.owner.imageAssessment.count({ where: { tenantId: { in: [f.scope.tenantId, g.scope.tenantId] } } })).toBe(0);
    expect(puts).toHaveLength(0);
  });
  it("AC001: a dark photo skips the vision step and is recorded as 'we can't tell' with a reviewer recommendation", async () => {
    const before = visionCalls, view = await assess(pngImage(641, 481), { qualityHints: ["TOO_DARK", "LOW_DETAIL"] });
    expect(visionCalls).toBe(before);
    expect(view).toMatchObject({ outcome: "CANNOT_TELL", reason: "PHOTO_QUALITY", candidates: [], riskClass: "UNKNOWN", reviewRecommended: true, photoStored: true });
  });
  it("AC002: records bands, catalog risk and every version, stores the photo once, and replays racing retries without duplicates", async () => {
    const bytes = pngImage(641, 481), cmd = await command(bytes);
    const [a, b] = await Promise.all([farmer.assess(f.scope.farmId, cmd, bytes), farmer.assess(f.scope.farmId, cmd, bytes)]);
    expect(a).toEqual(b);
    expect(a).toMatchObject({ outcome: "POSSIBLE_CONDITIONS", riskClass: "ELEVATED", reviewRecommended: false, adapter: "SIM_VISION_V1", modelVersion: "SIM_FIXTURES_2026_12_09", knowledgeVersion: "SIM_KNOWLEDGE_2026_12_09", rulesVersion: "Q30_RULES_V1", width: 641, height: 481, subjectLabel: "Maize", photoStored: true });
    expect(a.candidates.map(c => [c.conditionId, c.band])).toEqual([["LEAF_SPOTS", "HIGHER"], ["RUST_LIKE_SPOTS", "LOW"]]);
    expect(await f.owner.imageAssessment.count({ where: { id: cmd.requestId } })).toBe(1);
    expect(await f.owner.auditEvent.count({ where: { tenantId: f.scope.tenantId, requestId: cmd.requestId, action: "IMAGE_ASSESSMENT_CREATED" } })).toBe(1);
    expect(puts.filter(key => key.endsWith(cmd.requestId)).length).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(await f.owner.imageAssessment.findUniqueOrThrow({ where: { id: cmd.requestId } }))).not.toContain("score");
    const other = pngImage(643, 483);
    await expect(farmer.assess(f.scope.farmId, { ...cmd, sha256: await sha256Hex(other), byteSize: other.length }, other)).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(farmer.assess(f.scope.farmId, { ...cmd, subject: "PLANT" }, bytes)).rejects.toMatchObject({ code: "CONFLICT" });
  });
  it("a storage outage leaves a hidden record that the same request finishes later", async () => {
    const bytes = pngImage(643, 483), cmd = await command(bytes, { subject: "PLANT" });
    failPut = true;
    try { await expect(farmer.assess(f.scope.farmId, cmd, bytes)).rejects.toThrow(); } finally { failPut = false; }
    expect((await farmer.list(f.scope.farmId, {})).items.some(item => item.assessmentId === cmd.requestId)).toBe(false);
    await expect(farmer.detail(f.scope.farmId, cmd.requestId)).rejects.toMatchObject({ code: "FORBIDDEN" });
    const calls = visionCalls, done = await farmer.assess(f.scope.farmId, cmd, bytes);
    expect(visionCalls).toBe(calls);
    expect(done).toMatchObject({ photoStored: true, outcome: "POSSIBLE_CONDITIONS", riskClass: "ELEVATED" });
  });
  it("AC002: provider outage, timeout, unfamiliar crop and false confidence give a reviewable unknown, never a condition", async () => {
    expect(await assess(pngImage(661, 503))).toMatchObject({ outcome: "VISION_UNAVAILABLE", reason: "SERVICE_UNAVAILABLE", riskClass: "UNKNOWN", reviewRecommended: true });
    const hanging = service(f, { ...simulatedVision, assess: () => new Promise(() => undefined) }, 50);
    expect(await assess(pngImage(641, 481), {}, hanging)).toMatchObject({ outcome: "VISION_UNAVAILABLE" });
    expect(await assess(pngImage(641, 481), { subjectId: CASSAVA })).toMatchObject({ outcome: "CANNOT_TELL", reason: "UNFAMILIAR_SUBJECT", candidates: [] });
    expect(await assess(pngImage(647, 487))).toMatchObject({ outcome: "CANNOT_TELL", reason: "NOT_RECOGNIZED", candidates: [] });
    expect(await assess(pngImage(653, 491))).toMatchObject({ outcome: "CANNOT_TELL", reason: "LOW_CONFIDENCE" });
    expect(await assess(pngImage(800, 600))).toMatchObject({ outcome: "CANNOT_TELL", reason: "NOT_RECOGNIZED" });
    expect(await assess(pngImage(659, 499), { subject: "ANIMAL", subjectId: CHICKEN })).toMatchObject({ outcome: "POSSIBLE_CONDITIONS", riskClass: "URGENT", reviewRecommended: true, subjectLabel: "Chicken" });
  });
  it("human-review audit: only the owner shares with a current officer, who appends reviews; withdrawal and assignment end cut access", async () => {
    const shared = await assess(pngImage(641, 481));
    const detail = await farmer.detail(f.scope.farmId, shared.assessmentId);
    expect(detail.canShare).toBe(true); expect(detail.officers).toEqual([{ assignmentId, officerId }]);
    await expect(otherOfficer.read(org, crypto.randomUUID())).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(farmer.share(f.scope.farmId, { type: "SHARE", requestId: crypto.randomUUID(), assessmentId: shared.assessmentId, assignmentId: crypto.randomUUID(), confirmed: true })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(stranger.share(f.scope.farmId, { type: "SHARE", requestId: crypto.randomUUID(), assessmentId: shared.assessmentId, assignmentId, confirmed: true })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(farmer.share(f.scope.farmId, { type: "SHARE", requestId: crypto.randomUUID(), assessmentId: shared.assessmentId, assignmentId })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    const shareCommand = { type: "SHARE", requestId: crypto.randomUUID(), assessmentId: shared.assessmentId, assignmentId, confirmed: true } as const;
    const [s1, s2] = await Promise.all([farmer.share(f.scope.farmId, shareCommand), farmer.share(f.scope.farmId, shareCommand)]);
    expect(s1).toEqual(s2);
    await expect(farmer.share(f.scope.farmId, { ...shareCommand, requestId: crypto.randomUUID() })).rejects.toMatchObject({ code: "CONFLICT" });
    const inbox = await officer.inbox(org, {});
    expect(inbox.items.map(item => item.shareId)).toEqual([s1.shareId]);
    const seen = await officer.read(org, s1.shareId);
    expect(seen).toMatchObject({ state: "PENDING", farmName: "Inventory farm", assessment: { assessmentId: shared.assessmentId, outcome: "POSSIBLE_CONDITIONS" } });
    expect(JSON.stringify(seen)).not.toContain(f.scope.actorId);
    expect(await officer.readable(org, s1.shareId)).toMatchObject({ tenantId: f.scope.tenantId, assessmentId: shared.assessmentId });
    await expect(otherOfficer.read(org, s1.shareId)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(otherOfficer.review(org, { requestId: crypto.randomUUID(), shareId: s1.shareId, outcome: "LOOKS_REASONABLE", note: "" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const review = { requestId: crypto.randomUUID(), shareId: s1.shareId, outcome: "NEEDS_FIELD_VISIT", note: "Looks like leaf spots; I will visit Tuesday." } as const;
    const r1 = await officer.review(org, review); expect(await officer.review(org, review)).toEqual(r1);
    await expect(officer.review(org, { ...review, note: "Changed" })).rejects.toMatchObject({ code: "CONFLICT" });
    await officer.review(org, { ...review, requestId: crypto.randomUUID(), outcome: "LOOKS_REASONABLE", note: "Second look agrees." });
    expect((await officer.read(org, s1.shareId)).reviews.map(r => r.outcome)).toEqual(["NEEDS_FIELD_VISIT", "LOOKS_REASONABLE"]);
    const answered = await farmer.detail(f.scope.farmId, shared.assessmentId);
    expect(answered.shares[0]).toMatchObject({ state: "ANSWERED", version: 1 }); expect(answered.officers).toEqual([]);
    expect(await f.owner.auditEvent.count({ where: { tenantId: f.scope.tenantId, actorId: officerId, action: "IMAGE_REVIEW_ADDED" } })).toBe(2);
    // Withdrawal.
    await expect(farmer.share(f.scope.farmId, { type: "WITHDRAW", requestId: crypto.randomUUID(), shareId: s1.shareId, expectedVersion: 2, confirmed: true })).rejects.toMatchObject({ code: "CONFLICT" });
    const withdraw = { type: "WITHDRAW", requestId: crypto.randomUUID(), shareId: s1.shareId, expectedVersion: 1, confirmed: true } as const;
    expect(await farmer.share(f.scope.farmId, withdraw)).toEqual({ shareId: s1.shareId, version: 2 });
    expect(await farmer.share(f.scope.farmId, withdraw)).toEqual({ shareId: s1.shareId, version: 2 });
    for (const attempt of [() => officer.read(org, s1.shareId), () => officer.readable(org, s1.shareId), () => officer.review(org, { ...review, requestId: crypto.randomUUID() })]) await expect(attempt()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await officer.inbox(org, {})).items).toEqual([]);
    const history = await farmer.detail(f.scope.farmId, shared.assessmentId);
    expect(history.shares[0]).toMatchObject({ state: "WITHDRAWN", version: 2 }); expect(history.shares[0].reviews).toHaveLength(2);
    // A new share ends when the farmer removes the officer's assignment; the farmer can still withdraw it.
    const again = await farmer.share(f.scope.farmId, { ...shareCommand, requestId: crypto.randomUUID() });
    expect((await officer.read(org, again.shareId)).state).toBe("PENDING");
    const current = await f.owner.officerAssignment.findUniqueOrThrow({ where: { id: assignmentId } });
    await assignments.revoke(f.scope.farmId, { requestId: crypto.randomUUID(), assignmentId, expectedVersion: current.version, confirmed: true });
    await expect(officer.read(org, again.shareId)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await officer.inbox(org, {})).items).toEqual([]);
    await expect(farmer.share(f.scope.farmId, { ...shareCommand, requestId: crypto.randomUUID() })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await farmer.share(f.scope.farmId, { type: "WITHDRAW", requestId: crypto.randomUUID(), shareId: again.shareId, expectedVersion: 1, confirmed: true })).toEqual({ shareId: again.shareId, version: 2 });
    assignmentId = (await assignments.grant(f.scope.farmId, { requestId: crypto.randomUUID(), officerId, permissions: ["DASHBOARD"], confirmed: true })).assignmentId;
  });
  it("database enforces immutability, simulated-adapter-only bands, append-only reviews and browser denial", async () => {
    const row = await f.owner.imageAssessment.findFirstOrThrow({ where: { tenantId: f.scope.tenantId, outcome: "POSSIBLE_CONDITIONS" } });
    await expect(f.runtime.imageAssessment.update({ where: { id: row.id }, data: { riskClass: "LOW" } })).rejects.toThrow();
    await expect(f.runtime.imageAssessment.update({ where: { id: row.id }, data: { storedAt: new Date() } })).rejects.toThrow();
    await expect(f.runtime.imageAssessment.deleteMany({ where: { id: row.id } })).rejects.toThrow();
    const base = { ...row, id: crypto.randomUUID(), storedAt: null, candidates: row.candidates as object };
    await expect(f.owner.imageAssessment.create({ data: { ...base, adapter: "REAL_PROVIDER_V1" } })).rejects.toThrow();
    await expect(f.owner.imageAssessment.create({ data: { ...base, candidates: [{ conditionId: "LEAF_SPOTS", band: "HIGHER", score: 0.97 }] } })).rejects.toThrow();
    await expect(f.owner.imageAssessment.create({ data: { ...base, candidates: [{ conditionId: "LEAF_SPOTS", band: "CONFIRMED" }] } })).rejects.toThrow();
    await expect(f.owner.imageAssessment.create({ data: { ...base, outcome: "CANNOT_TELL", reason: "NOT_RECOGNIZED", candidates: [], riskClass: "UNKNOWN", reviewRecommended: false } })).rejects.toThrow();
    await expect(f.owner.imageAssessment.create({ data: { ...base, subject: "ANIMAL", reviewRecommended: false } })).rejects.toThrow();
    const share = await f.owner.imageReviewShare.findFirstOrThrow({ where: { tenantId: f.scope.tenantId } });
    await expect(f.runtime.imageReviewShare.update({ where: { id: share.id }, data: { officerId: otherOfficerId } })).rejects.toThrow();
    await expect(f.runtime.imageReviewShare.update({ where: { id: share.id }, data: { revokedAt: null, revokedBy: null, version: share.version + 1 } })).rejects.toThrow();
    const review = await f.owner.imageReview.findFirstOrThrow({ where: { tenantId: f.scope.tenantId } });
    await expect(f.runtime.imageReview.update({ where: { id: review.id }, data: { note: "Edited" } })).rejects.toThrow();
    await expect(f.runtime.imageReview.deleteMany({ where: { id: review.id } })).rejects.toThrow();
    // A review cannot be forged for a withdrawn share, even through the server role.
    await expect(f.runtime.imageReview.create({ data: { id: crypto.randomUUID(), tenantId: share.tenantId, farmId: share.farmId, assessmentId: share.assessmentId, shareId: share.id, reviewerId: share.officerId, outcome: "LOOKS_REASONABLE", note: "" } })).rejects.toThrow();
    const pg = new Client({ connectionString: process.env.TEST_DATABASE_URL }); await pg.connect();
    try {
      for (const table of ["ImageAssessment", "ImageReviewShare", "ImageReview", "ImageKnowledgeCoverage"]) expect((await pg.query("SELECT has_table_privilege('anon',$1,'SELECT') a, has_table_privilege('authenticated',$1,'SELECT') b, has_table_privilege('authenticated',$1,'INSERT') c", ['"' + table + '"'])).rows[0]).toEqual({ a: false, b: false, c: false });
    } finally { await pg.end(); }
  });
  it("private storage: farm members and an officer on an open current share read the photo; nobody else, and nothing after withdrawal", async () => {
    const photo = await assess(pngImage(641, 481));
    const share = await farmer.share(f.scope.farmId, { type: "SHARE", requestId: crypto.randomUUID(), assessmentId: photo.assessmentId, assignmentId, confirmed: true });
    const farmerSubject = (await f.owner.user.findUniqueOrThrow({ where: { id: f.scope.actorId } })).authSubject;
    const pg = new Client({ connectionString: process.env.TEST_DATABASE_URL }); await pg.connect();
    const sessions: Record<string, string> = {};
    try {
      for (const subject of [officerSubject, farmerSubject]) { sessions[subject] = crypto.randomUUID(); await pg.query("INSERT INTO auth.users(id) VALUES($1) ON CONFLICT DO NOTHING", [subject]); await pg.query("INSERT INTO auth.sessions(id,user_id) VALUES($1,$2)", [sessions[subject], subject]); }
      const can = async (subject: string, name: string, write = false) => {
        await pg.query("BEGIN"); await pg.query("SELECT set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: subject, session_id: sessions[subject] })]);
        try { return (await pg.query("SELECT myfarm_private.image_storage_access($1,$2) ok", [name, write])).rows[0].ok as boolean; } finally { await pg.query("ROLLBACK"); }
      };
      const key = f.scope.tenantId + "/image-assessments/" + photo.assessmentId;
      expect(await can(farmerSubject, key)).toBe(true);
      expect(await can(farmerSubject, key, true)).toBe(false);
      expect(await can(officerSubject, key)).toBe(true);
      expect(await can(officerSubject, key, true)).toBe(false);
      expect(await can(officerSubject, f.scope.tenantId + "/" + photo.assessmentId)).toBe(false);
      expect(await can(officerSubject, g.scope.tenantId + "/image-assessments/" + photo.assessmentId)).toBe(false);
      await farmer.share(f.scope.farmId, { type: "WITHDRAW", requestId: crypto.randomUUID(), shareId: share.shareId, expectedVersion: 1, confirmed: true });
      expect(await can(officerSubject, key)).toBe(false);
      expect(await can(farmerSubject, key)).toBe(true);
    } finally {
      await pg.query("DELETE FROM auth.sessions WHERE id=ANY($1::uuid[])", [Object.values(sessions)]);
      await pg.query("DELETE FROM auth.users WHERE id=$1 AND NOT EXISTS(SELECT 1 FROM auth.sessions WHERE user_id=$1)", [officerSubject]);
      await pg.end();
    }
  });
  it("knowledge coverage is seeded reference data the runtime reads but cannot change, and the domain catalog matches it", async () => {
    const rows = await f.runtime.imageKnowledgeCoverage.findMany({ where: { knowledgeVersion: KNOWLEDGE_VERSION } });
    expect(rows).toHaveLength(28);
    for (const row of rows) expect(conditionEntry(row.conditionId)?.subjects).toContain(row.subject);
    expect(new Set(rows.map(row => row.conditionId))).toEqual(new Set(KNOWLEDGE.map(entry => entry.id)));
    const repo = imageAssessmentRepository(f.runtime);
    expect(await repo.coverage(KNOWLEDGE_VERSION, "LEAF", MAIZE)).toEqual(["CHEWING_DAMAGE", "LEAF_SPOTS", "LEAF_YELLOWING", "RUST_LIKE_SPOTS"]);
    expect(await repo.coverage(KNOWLEDGE_VERSION, "ANIMAL", CHICKEN)).toEqual(["BIRD_BREATHING_SIGNS"]);
    expect(await repo.coverage(KNOWLEDGE_VERSION, "LEAF", CASSAVA)).toEqual([]);
    expect(await repo.coverage("OTHER_RELEASE", "LEAF", MAIZE)).toEqual([]);
    await expect(f.runtime.imageKnowledgeCoverage.create({ data: { knowledgeVersion: KNOWLEDGE_VERSION, conditionId: "WILTING", subject: "PLANT", cropId: CASSAVA } })).rejects.toThrow();
    await expect(f.runtime.imageKnowledgeCoverage.deleteMany({ where: { id: rows[0].id } })).rejects.toThrow();
    await expect(f.owner.imageKnowledgeCoverage.create({ data: { knowledgeVersion: "X", conditionId: "WILTING", subject: "ANIMAL", cropId: CASSAVA } })).rejects.toThrow();
  });
  it("owner export holds the checks, shares and reviews with versions, and no officer identity", async () => {
    const exported = await farmExportRepository(f.runtime).snapshot(f.scope, crypto.randomUUID());
    const tables = exported.tables.filter(t => t.file.startsWith("photo-check"));
    expect(tables.map(t => t.file)).toEqual(["photo-checks.csv", "photo-check-shares.csv", "photo-check-reviews.csv"]);
    for (const t of tables) expect(t.rows.length).toBeGreaterThan(0);
    expect(JSON.stringify(tables)).toContain("SIM_VISION_V1");
    for (const hidden of [officerId, f.scope.tenantId]) expect(JSON.stringify(tables)).not.toContain(hidden);
    const other = await farmExportRepository(g.runtime).snapshot(g.scope, crypto.randomUUID());
    expect(other.tables.filter(t => t.file.startsWith("photo-check")).every(t => t.rows.length === 0)).toBe(true);
  });
  it("restores actual photo checks, shares, reviews and knowledge coverage with immutability and withdrawal controls", async () => {
    if (!process.env.MYFARM_TEST_CONTAINER && !process.env.MYFARM_PG_BIN) throw Error("Actual PostgreSQL recovery tools are required");
    const shared = await assess(pngImage(659, 499), { subject: "ANIMAL", subjectId: CHICKEN });
    const open = await farmer.share(f.scope.farmId, { type: "SHARE", requestId: crypto.randomUUID(), assessmentId: shared.assessmentId, assignmentId, confirmed: true });
    await officer.review(org, { requestId: crypto.randomUUID(), shareId: open.shareId, outcome: "NEEDS_FIELD_VISIT", note: "Urgent: visiting today." });
    const output = execFileSync(process.execPath, ["tests/support/phase20-recovery.mjs"], { env: { ...process.env, MYFARM_IMAGE_TENANT_ID: f.scope.tenantId, MYFARM_IMAGE_SHARE_ID: open.shareId }, encoding: "utf8" });
    expect(output).toContain("PASS actual photo-check dump/restore");
    mkdirSync(".cache/p20-final", { recursive: true }); writeFileSync(".cache/p20-final/recovery.log", output);
    expect((await officer.read(org, open.shareId)).state).toBe("ANSWERED");
  }, 180_000);
});
