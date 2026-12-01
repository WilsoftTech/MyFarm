import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { activeAccount } from "@/modules/cooperatives/infrastructure/access";
import { ownerFarm } from "@/modules/extension-officers/infrastructure/repository";
import { farmToday } from "@/modules/farm-activities/domain/activity";
import { REQUEST_LIMITS } from "@/modules/engineering-foundation/domain/request-limits";
import type { ProfileRead, ProfileView } from "../contracts/profile";
import { profileFields } from "../contracts/profile";
import { discloseProfile } from "../domain/profile";
import { profileClock, profileSnapshot, snapshotOwner, snapshotSummary, checkedBody, consentView, lockProfile } from "./access";
export function readEconomicProfile(db: PrismaClient, actor: string, query: ProfileRead): Promise<ProfileView> {
  return db.$transaction(async tx => {
    await activeAccount(tx, actor);
    if ("received" in query) {
      const now = await profileClock(tx);
      if (query.cursor && !await tx.economicProfileConsent.findFirst({ where: { id: query.cursor, recipientId: actor } })) throw new FoundationError("FORBIDDEN");
      const shares = await tx.$queryRaw<{ id: string; purpose: string; expiresAt: Date }[]>`SELECT c.id,c.purpose,c."expiresAt" FROM "EconomicProfileConsent" c
        WHERE c."recipientId"=${actor}::uuid AND c."revokedAt" IS NULL AND c."expiresAt">${now}
        AND (${query.cursor ?? null}::uuid IS NULL OR c.id>${query.cursor ?? null}::uuid)
        AND myfarm_private.profile_owner(c."farmId",c."ownerId") ORDER BY c.id LIMIT 51`;
      return { kind: "RECEIVED", actorId: actor, shares: shares.slice(0, 50).map(s => ({ ...s, expiresAt: s.expiresAt.toISOString() })), nextCursor: shares.length > 50 ? shares[49].id : null };
    }
    if ("farmId" in query) {
      const farm = await ownerFarm(tx, actor, query.farmId);
      if (query.cursor && !await tx.economicProfileSnapshot.findFirst({ where: { id: query.cursor, farmId: farm.id, ownerId: actor } })) throw new FoundationError("FORBIDDEN");
      const snapshots = await tx.economicProfileSnapshot.findMany({ where: { farmId: farm.id, tenantId: farm.tenantId, ownerId: actor, ...(query.cursor ? { id: { gt: query.cursor } } : {}) }, orderBy: { id: "asc" }, take: 51, select: { id: true, createdAt: true, asOf: true, contentHash: true } });
      return { kind: "FARM", actorId: actor, farmId: farm.id, farmName: farm.name, asOfDay: farmToday(await profileClock(tx)), snapshots: snapshots.slice(0, 50).map(snapshotSummary), nextCursor: snapshots.length > 50 ? snapshots[49].id : null };
    }
    if ("snapshotId" in query) {
      const s = await profileSnapshot(tx, query.snapshotId); await snapshotOwner(tx, actor, s);
      if (query.cursor && !await tx.economicProfileConsent.findFirst({ where: { id: query.cursor, snapshotId: s.id } })) throw new FoundationError("FORBIDDEN");
      const consents = await tx.economicProfileConsent.findMany({ where: { snapshotId: s.id, ...(query.cursor ? { id: { gt: query.cursor } } : {}) }, orderBy: { id: "asc" }, take: 51 });
      return { kind: "SNAPSHOT", actorId: actor, snapshot: snapshotSummary(s), body: checkedBody(s), sourceHash: s.sourceHash, sourceCheckpoint: s.sourceCheckpoint, consents: consents.slice(0, 50).map(consentView), nextCursor: consents.length > 50 ? consents[49].id : null };
    }
    const initial = await tx.economicProfileConsent.findUnique({ where: { id: query.shareId } });
    if (!initial || initial.recipientId !== actor) throw new FoundationError("FORBIDDEN");
    await lockProfile(tx, initial.farmId);
    // Read AFTER the same lock as revocation; a completed revocation cannot be bypassed by an earlier lookup.
    const c = await tx.economicProfileConsent.findUniqueOrThrow({ where: { id: initial.id } });
    const s = await profileSnapshot(tx, c.snapshotId); await snapshotOwner(tx, c.ownerId, s); await activeAccount(tx, actor);
    const now = await profileClock(tx);
    if (c.revokedAt || c.expiresAt <= now || c.recipientId !== actor) throw new FoundationError("FORBIDDEN");
    const account = await tx.user.findUniqueOrThrow({ where: { id: actor }, select: { authSubject: true } });
    const maxima = REQUEST_LIMITS.SAVE.map(w => w.max), seconds = REQUEST_LIMITS.SAVE.map(w => w.seconds);
    const [limit] = await tx.$queryRaw<{ ok: boolean }[]>`SELECT myfarm_private.myfarm_take_request(${account.authSubject}::uuid,'ECONOMIC_PROFILE_READ',NULL,${maxima}::integer[],${seconds}::integer[],true) AS ok`;
    if (!limit?.ok) throw new FoundationError("RATE_LIMITED");
    const profile = discloseProfile(checkedBody(s), profileFields.parse(c.fields));
    await tx.auditEvent.create({ data: { actorId: actor, tenantId: c.tenantId, requestId: crypto.randomUUID(), action: "ECONOMIC_PROFILE_DISCLOSED", targetId: c.id } });
    return { kind: "SHARED", actorId: actor, consentId: c.id, purpose: c.purpose, expiresAt: c.expiresAt.toISOString(), profile };
  }, { timeout: 30000 });
}
