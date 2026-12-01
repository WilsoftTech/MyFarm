import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { activeAccount } from "@/modules/cooperatives/infrastructure/access";
import { ownerFarm } from "@/modules/extension-officers/infrastructure/repository";
import { REQUEST_LIMITS } from "@/modules/engineering-foundation/domain/request-limits";
import { farmToday } from "@/modules/farm-activities/domain/activity";
import type { PartnerRead, PartnerView } from "../contracts/partner";
import { application, applicationConsent, applicationOwner, catalog, checkedTerms, consent, lockProfile, profileClock, submission, summary } from "./access";
const consentSummary = (c: { id: string; recipientLabel: string; purpose: string; fields: string[]; expiresAt: Date; snapshot: { asOf: Date } }) => ({ id: c.id, recipientLabel: c.recipientLabel, purpose: c.purpose, fields: c.fields, expiresAt: c.expiresAt.toISOString(), asOfDay: farmToday(c.snapshot.asOf) });
export function readPartners(db: PrismaClient, actor: string, query: PartnerRead): Promise<PartnerView> {
  return db.$transaction(async tx => {
    await activeAccount(tx, actor);
    if ("farmId" in query) {
      const farm = await ownerFarm(tx, actor, query.farmId), now = await profileClock(tx);
      if (query.cursor && !await tx.partnerApplication.findFirst({ where: { id: query.cursor, farmId: farm.id, ownerId: actor } })) throw new FoundationError("FORBIDDEN");
      if (query.consentCursor && !await tx.economicProfileConsent.findFirst({ where: { id: query.consentCursor, farmId: farm.id, ownerId: actor } })) throw new FoundationError("FORBIDDEN");
      const applications = await tx.partnerApplication.findMany({ where: { farmId: farm.id, tenantId: farm.tenantId, ownerId: actor, ...(query.cursor ? { id: { gt: query.cursor } } : {}) }, orderBy: { id: "asc" }, take: 51, select: { id: true, product: true, status: true, createdAt: true } });
      const consents = await tx.economicProfileConsent.findMany({ where: { farmId: farm.id, ownerId: actor, tenantId: farm.tenantId, revokedAt: null, expiresAt: { gt: now }, recipient: { status: "ACTIVE" }, ...(query.consentCursor ? { id: { gt: query.consentCursor } } : {}) }, include: { snapshot: { select: { asOf: true } } }, orderBy: { id: "asc" }, take: 51 });
      return { kind: "FARM", actorId: actor, farmId: farm.id, farmName: farm.name, catalog: await catalog(tx), applications: applications.slice(0, 50).map(summary), consents: consents.slice(0, 50).map(consentSummary), nextCursor: applications.length > 50 ? applications[49].id : null, nextConsentCursor: consents.length > 50 ? consents[49].id : null };
    }
    if ("consentId" in query) {
      const current = await consent(tx, query.consentId, actor);
      const farm = await ownerFarm(tx, actor, current.row.farmId);
      return { kind: "CONSENT", actorId: actor, farm: { id: farm.id, name: farm.name }, consent: consentSummary({ ...current.row, snapshot: { asOf: current.snapshot.asOf } }), consentHash: current.hash, profile: current.profile, catalog: await catalog(tx) };
    }
    if ("received" in query) {
      if (query.cursor && !await tx.partnerApplication.findFirst({ where: { id: query.cursor, recipientId: actor } })) throw new FoundationError("FORBIDDEN");
      const apps = await tx.$queryRaw<{ id: string; product: string; status: string; createdAt: Date }[]>`SELECT a.id,a.product,a.status,a."createdAt" FROM "PartnerApplication" a WHERE a."recipientId"=${actor}::uuid AND a."attemptCount">0 AND myfarm_private.partner_application_current(a.id) AND (${query.cursor ?? null}::uuid IS NULL OR a.id>${query.cursor ?? null}::uuid) ORDER BY a.id LIMIT 51`;
      return { kind: "RECEIVED", actorId: actor, applications: apps.slice(0, 50).map(summary), nextCursor: apps.length > 50 ? apps[49].id : null };
    }
    const initial = await application(tx, query.applicationId); await lockProfile(tx, initial.farmId); await activeAccount(tx, actor);
    const app = await application(tx, initial.id), owner = actor === app.ownerId;
    let farm: { id: string; name: string } | null = null;
    if (owner) { const owned = await applicationOwner(tx, actor, app); farm = { id: owned.id, name: owned.name }; }
    else {
      if (app.recipientId !== actor || app.attemptCount < 1) throw new FoundationError("FORBIDDEN");
      await applicationConsent(tx, app);
      const account = await tx.user.findUniqueOrThrow({ where: { id: actor }, select: { authSubject: true } });
      const maxima = REQUEST_LIMITS.SAVE.map(value => value.max), seconds = REQUEST_LIMITS.SAVE.map(value => value.seconds);
      const [limit] = await tx.$queryRaw<{ ok: boolean }[]>`SELECT myfarm_private.myfarm_take_request(${account.authSubject}::uuid,'PARTNER_APPLICATION_READ',NULL,${maxima}::integer[],${seconds}::integer[],true) AS ok`;
      if (!limit?.ok) throw new FoundationError("RATE_LIMITED");
      await tx.auditEvent.create({ data: { actorId: actor, tenantId: app.tenantId, requestId: crypto.randomUUID(), action: "PARTNER_APPLICATION_DISCLOSED", targetId: app.id } });
    }
    if (query.cursor && !await tx.partnerStatusEvent.findFirst({ where: { id: query.cursor, applicationId: app.id, ...(!owner ? { kind: { not: "SUPPORT_LOCAL" } } : {}) } })) throw new FoundationError("FORBIDDEN");
    const offer = await tx.partnerOffer.findUnique({ where: { applicationId: app.id } }), accepted = await tx.partnerOfferAcceptance.findUnique({ where: { applicationId: app.id } });
    const events = await tx.partnerStatusEvent.findMany({ where: { applicationId: app.id, ...(!owner ? { kind: { not: "SUPPORT_LOCAL" } } : {}), ...(query.cursor ? { id: { gt: query.cursor } } : {}) }, orderBy: { id: "asc" }, take: 51 });
    return { kind: "APPLICATION", actorId: actor, owner, farm, application: { ...summary(app), version: app.version, attempts: app.attemptCount, lastAttemptAt: app.lastAttemptAt?.toISOString() ?? null }, purpose: app.purpose, profile: submission(app).profile,
      offer: offer ? { id: offer.id, terms: checkedTerms(offer), termsHash: offer.termsHash, expiresAt: offer.expiresAt.toISOString(), expired: offer.expiresAt <= await profileClock(tx) } : null,
      acceptance: accepted ? { termsHash: accepted.termsHash, acceptedAt: accepted.createdAt.toISOString() } : null,
      events: events.slice(0, 50).map(event => { const payload = event.payload, note = owner && payload && typeof payload === "object" && !Array.isArray(payload) ? payload.note ?? payload.reason : null;
        return { id: event.id, kind: event.kind, createdAt: event.createdAt.toISOString(), ownerNote: typeof note === "string" ? note : null }; }), nextCursor: events.length > 50 ? events[49].id : null };
  }, { timeout: 30000 });
}
