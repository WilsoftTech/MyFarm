import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { activeAccount } from "@/modules/cooperatives/infrastructure/access";
import { ownerFarm } from "@/modules/extension-officers/infrastructure/repository";
import { claimCommandReceipt } from "@/modules/engineering-foundation/infrastructure/command-receipts";
import type { EconomicProfileRepository } from "../application/profile";
import type { ProfileCommand } from "../contracts/profile";
import { captureProfile, profileDigest } from "./source";
import { profileClock, lockProfile, profileSnapshot, snapshotOwner, type Tx } from "./access";
import { readEconomicProfile } from "./queries";
async function replay(tx: Tx, actor: string, cmd: ProfileCommand) {
  const prior = await tx.economicProfileCommand.findUnique({ where: { actorId_requestId: { actorId: actor, requestId: cmd.requestId } } });
  if (!prior) return null;
  const s = await profileSnapshot(tx, prior.snapshotId); await snapshotOwner(tx, actor, s);
  if (prior.requestHash !== profileDigest(cmd)) throw new FoundationError("CONFLICT");
  if (cmd.type === "GRANT") {
    const c = prior.consentId ? await tx.economicProfileConsent.findUnique({ where: { id: prior.consentId } }) : null;
    if (!c || c.revokedAt || c.expiresAt <= await profileClock(tx) || !await tx.user.findFirst({ where: { id: c.recipientId, status: "ACTIVE" } })) throw new FoundationError("CONFLICT");
  }
  return { snapshotId: prior.snapshotId, consentId: prior.consentId };
}
export function economicProfileRepository(db: PrismaClient): EconomicProfileRepository {
  return { read: (actor, query) => readEconomicProfile(db, actor, query), async command(actor, cmd) {
    // Read replay before capturing sources, so a completed build does not depend on changed current data.
    const prior = await db.$transaction(async tx => { await activeAccount(tx, actor); return replay(tx, actor, cmd); });
    if (prior) return prior;
    const capture = cmd.type === "BUILD" ? await captureProfile(db, actor, cmd.farmId, cmd.expectedAsOfDay) : null;
    return db.$transaction(async tx => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"profile-command:" + actor + ":" + cmd.requestId},0))::text`;
      await activeAccount(tx, actor);
      const snapshotId = cmd.type === "BUILD" ? null : cmd.type === "GRANT" ? cmd.snapshotId : (await tx.economicProfileConsent.findUnique({ where: { id: cmd.consentId } }))?.snapshotId;
      if (cmd.type !== "BUILD" && !snapshotId) throw new FoundationError("FORBIDDEN");
      const existing = snapshotId ? await profileSnapshot(tx, snapshotId) : null;
      const farmId = cmd.type === "BUILD" ? cmd.farmId : existing?.farmId;
      if (!farmId) throw new FoundationError("FORBIDDEN");
      await lockProfile(tx, farmId);
      const again = await replay(tx, actor, cmd); if (again) return again;
      const farm = await ownerFarm(tx, actor, farmId);
      if (existing) await snapshotOwner(tx, actor, existing);
      let resultSnapshotId: string, consentId: string | null = null;
      if (cmd.type === "BUILD") {
        if (!capture || capture.farm.tenantId !== farm.tenantId) throw new FoundationError("CONFLICT");
        const s = await tx.economicProfileSnapshot.create({ data: { farmId, tenantId: farm.tenantId, ownerId: actor,
          asOf: capture.asOf, formulaVersion: capture.formulaVersion, sourceCheckpoint: capture.sourceCheckpoint, sourceHash: capture.sourceHash, contentHash: capture.contentHash, source: capture.source, body: capture.body } });
        resultSnapshotId = s.id;
      } else if (cmd.type === "GRANT") {
        if (!existing || existing.contentHash !== cmd.expectedContentHash || cmd.recipientId === actor) throw new FoundationError("CONFLICT");
        if (!await tx.user.findFirst({ where: { id: cmd.recipientId, status: "ACTIVE" } })) throw new FoundationError("FORBIDDEN");
        const now = await profileClock(tx), expiry = new Date(cmd.expiresAt);
        if (expiry <= now || expiry.getTime() > now.getTime() + 30 * 86400000) throw new FoundationError("INVALID_INPUT");
        const consent = await tx.economicProfileConsent.create({ data: { snapshotId: existing.id, farmId, tenantId: farm.tenantId, ownerId: actor, recipientId: cmd.recipientId, recipientLabel: cmd.recipientLabel, purpose: cmd.purpose, fields: cmd.fields, expiresAt: expiry, createdAt: now } });
        resultSnapshotId = existing.id; consentId = consent.id;
      } else {
        const consent = await tx.economicProfileConsent.findUnique({ where: { id: cmd.consentId } });
        if (!consent || !existing || consent.ownerId !== actor || consent.snapshotId !== existing.id) throw new FoundationError("FORBIDDEN");
        if (consent.revokedAt || consent.version !== cmd.expectedVersion) throw new FoundationError("CONFLICT");
        await tx.economicProfileConsent.update({ where: { id: consent.id }, data: { revokedAt: await profileClock(tx), version: { increment: 1 } } });
        resultSnapshotId = existing.id; consentId = consent.id;
      }
      await tx.economicProfileCommand.create({ data: { actorId: actor, requestId: cmd.requestId, requestHash: profileDigest(cmd), kind: cmd.type, farmId, tenantId: farm.tenantId, snapshotId: resultSnapshotId, consentId } });
      await claimCommandReceipt(tx, { actorId: actor, tenantId: farm.tenantId, requestId: cmd.requestId, action: "ECONOMIC_PROFILE_" + cmd.type, targetId: consentId ?? resultSnapshotId });
      return { snapshotId: resultSnapshotId, consentId };
    }, { timeout: 30000 });
  } };
}
