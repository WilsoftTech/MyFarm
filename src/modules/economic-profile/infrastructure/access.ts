import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { ownerFarm } from "@/modules/extension-officers/infrastructure/repository";
import { profileBodySchema, profileFields, type SnapshotSummary } from "../contracts/profile";
import { profileDigest } from "./source";
import { farmToday } from "@/modules/farm-activities/domain/activity";
export type Tx = Prisma.TransactionClient;
export const snapshotSelect = { id: true, farmId: true, tenantId: true, ownerId: true, asOf: true, createdAt: true, body: true, contentHash: true, sourceHash: true, sourceCheckpoint: true } as const;
export async function profileClock(tx: Tx) { const [row] = await tx.$queryRaw<{ at: Date }[]>`SELECT clock_timestamp() AS at`; return row.at; }
export async function lockProfile(tx: Tx, farmId: string) { await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"economic-profile:" + farmId},0))::text`; }
export async function profileSnapshot(tx: Tx, id: string) { const s = await tx.economicProfileSnapshot.findUnique({ where: { id }, select: snapshotSelect }); if (!s) throw new FoundationError("FORBIDDEN"); return s; }
export async function snapshotOwner(tx: Tx, actor: string, s: Awaited<ReturnType<typeof profileSnapshot>>) {
  if (s.ownerId !== actor) throw new FoundationError("FORBIDDEN");
  const farm = await ownerFarm(tx, actor, s.farmId); if (farm.tenantId !== s.tenantId) throw new FoundationError("FORBIDDEN"); return farm;
}
export function checkedBody(s: Awaited<ReturnType<typeof profileSnapshot>>) {
  const body = profileBodySchema.parse(s.body); if (profileDigest(body) !== s.contentHash) throw new FoundationError("CONFLICT"); return body;
}
export const snapshotSummary = (s: { id: string; createdAt: Date; asOf: Date; contentHash: string }): SnapshotSummary => ({ id: s.id, createdAt: s.createdAt.toISOString(), asOfDay: farmToday(s.asOf), contentHash: s.contentHash });
export const consentView = (c: { id: string; recipientLabel: string; purpose: string; fields: string[]; expiresAt: Date; revokedAt: Date | null; version: number }) => ({ id: c.id, recipientLabel: c.recipientLabel, purpose: c.purpose, fields: profileFields.parse(c.fields), expiresAt: c.expiresAt.toISOString(), revokedAt: c.revokedAt?.toISOString() ?? null, version: c.version });
