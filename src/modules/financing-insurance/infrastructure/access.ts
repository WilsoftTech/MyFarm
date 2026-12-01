import "server-only";
import { createHash } from "node:crypto";
import type { Prisma, PartnerApplication } from "@/generated/prisma/client";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { activeAccount } from "@/modules/cooperatives/infrastructure/access";
import { ownerFarm } from "@/modules/extension-officers/infrastructure/repository";
import { profileClock, profileSnapshot, snapshotOwner, checkedBody, lockProfile } from "@/modules/economic-profile/infrastructure/access";
import { profileFields } from "@/modules/economic-profile/contracts/profile";
import { discloseProfile } from "@/modules/economic-profile/domain/profile";
import { disclosedProfileSchema, partnerProduct, partnerSubmissionSchema, partnerTermsSchema, SIMULATED_PARTNER_ID, type PartnerProduct } from "../contracts/partner";
import { partnerCatalog } from "../domain/partner";
export type Tx = Prisma.TransactionClient;
export const partnerDigest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export { profileClock, lockProfile };
export const applicationScope = (app: PartnerApplication) => ({ applicationId: app.id, farmId: app.farmId, tenantId: app.tenantId, ownerId: app.ownerId, recipientId: app.recipientId, partnerId: app.partnerId });
export async function catalog(tx: Tx) {
  const row = await tx.financialPartner.findUnique({ where: { id: SIMULATED_PARTNER_ID } });
  if (!row) throw new FoundationError("UNAVAILABLE");
  return partnerCatalog(row);
}
export async function supported(tx: Tx, id: string, product: PartnerProduct) {
  const current = await catalog(tx);
  if (id !== current.id || !current.products.some(value => value.product === product && value.available)) throw new FoundationError("INVALID_INPUT");
  return current;
}
export async function application(tx: Tx, id: string) {
  const app = await tx.partnerApplication.findUnique({ where: { id } });
  if (!app) throw new FoundationError("FORBIDDEN"); return app;
}
export async function applicationOwner(tx: Tx, actor: string, app: PartnerApplication) {
  if (app.ownerId !== actor) throw new FoundationError("FORBIDDEN");
  const farm = await ownerFarm(tx, actor, app.farmId);
  if (farm.tenantId !== app.tenantId) throw new FoundationError("FORBIDDEN"); return farm;
}
export async function consent(tx: Tx, id: string, expectedOwner?: string) {
  const c = await tx.economicProfileConsent.findUnique({ where: { id } });
  if (!c || (expectedOwner && c.ownerId !== expectedOwner)) throw new FoundationError("FORBIDDEN");
  const snapshot = await profileSnapshot(tx, c.snapshotId); await snapshotOwner(tx, c.ownerId, snapshot); await activeAccount(tx, c.recipientId);
  if (c.revokedAt || c.expiresAt <= await profileClock(tx)) throw new FoundationError("FORBIDDEN");
  const fields = profileFields.parse(c.fields);
  const hash = partnerDigest({ id: c.id, snapshotId: snapshot.id, contentHash: snapshot.contentHash, ownerId: c.ownerId, recipientId: c.recipientId,
    recipientLabel: c.recipientLabel, purpose: c.purpose, fields, expiresAt: c.expiresAt.toISOString(), version: c.version });
  return { row: c, snapshot, hash, profile: disclosedProfileSchema.parse(discloseProfile(checkedBody(snapshot), fields)) };
}
export async function applicationConsent(tx: Tx, app: PartnerApplication) {
  const current = await consent(tx, app.consentId, app.ownerId);
  if (current.row.farmId !== app.farmId || current.row.tenantId !== app.tenantId || current.row.recipientId !== app.recipientId || current.snapshot.id !== app.snapshotId || current.hash !== app.consentHash)
    throw new FoundationError("FORBIDDEN");
  await supported(tx, app.partnerId, partnerProduct.parse(app.product));
  return current;
}
export function submission(app: PartnerApplication) {
  const profile = disclosedProfileSchema.parse(app.disclosure);
  if (partnerDigest(profile) !== app.disclosureHash) throw new FoundationError("CONFLICT");
  return partnerSubmissionSchema.parse({ mode: "SIMULATION", applicationId: app.id, partnerId: app.partnerId, product: app.product,
    submittedAt: app.createdAt.toISOString(), purpose: app.purpose, disclosureHash: app.disclosureHash, profile });
}
export async function statusEvent(tx: Tx, app: PartnerApplication, kind: string, payload: Prisma.InputJsonObject = {}) {
  return tx.partnerStatusEvent.create({ data: { ...applicationScope(app), kind, payloadHash: partnerDigest(payload), payload } });
}
export const summary = (app: { id: string; product: string; status: string; createdAt: Date }) => ({ id: app.id, product: app.product, status: app.status, createdAt: app.createdAt.toISOString() });
export function checkedTerms(offer: { terms: Prisma.JsonValue; termsHash: string; termsVersion: string }) {
  const terms = partnerTermsSchema.parse(offer.terms);
  if (partnerDigest(terms) !== offer.termsHash || terms.version !== offer.termsVersion) throw new FoundationError("CONFLICT"); return terms;
}
