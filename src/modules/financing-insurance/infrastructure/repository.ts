import "server-only";
import type { PrismaClient, PartnerApplication } from "@/generated/prisma/client";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { activeAccount } from "@/modules/cooperatives/infrastructure/access";
import { claimCommandReceipt } from "@/modules/engineering-foundation/infrastructure/command-receipts";
import { matchOfferReview } from "../domain/partner";
import { partnerReplySchema } from "../contracts/partner";
import type { PartnerRepository } from "../application/partners";
import { application, applicationOwner, applicationConsent, applicationScope, checkedTerms, consent, lockProfile, partnerDigest, profileClock, statusEvent, submission, supported } from "./access";
import { readPartners } from "./queries";

export function partnerRepository(db: PrismaClient): PartnerRepository {
  return {
    read: (actor, query) => readPartners(db, actor, query),
    command: (actor, cmd) => db.$transaction(async tx => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"partner-command:" + actor + ":" + cmd.requestId},0))::text`;
      await activeAccount(tx, actor);
      const prior = await tx.partnerCommand.findUnique({ where: { actorId_requestId: { actorId: actor, requestId: cmd.requestId } } });
      if (prior) {
        const app = await application(tx, prior.applicationId); await lockProfile(tx, app.farmId); await applicationOwner(tx, actor, app);
        if (prior.requestHash !== partnerDigest(cmd)) throw new FoundationError("CONFLICT");
        return { applicationId: app.id };
      }
      let app: PartnerApplication;
      if (cmd.type === "SUBMIT") {
        const initial = await tx.economicProfileConsent.findUnique({ where: { id: cmd.consentId } });
        if (!initial || initial.ownerId !== actor) throw new FoundationError("FORBIDDEN");
        await lockProfile(tx, initial.farmId);
        const current = await consent(tx, cmd.consentId, actor); await supported(tx, cmd.partnerId, cmd.product);
        if (current.hash !== cmd.expectedConsentHash) throw new FoundationError("CONFLICT");
        const c = current.row;
        app = await tx.partnerApplication.create({ data: { farmId: c.farmId, tenantId: c.tenantId, ownerId: actor, recipientId: c.recipientId, partnerId: cmd.partnerId,
          snapshotId: c.snapshotId, consentId: c.id, product: cmd.product, consentHash: current.hash, disclosureHash: partnerDigest(current.profile), disclosure: current.profile,
          purpose: c.purpose, createdAt: await profileClock(tx) } });
        await statusEvent(tx, app, "SUBMITTED");
      } else {
        const initial = await application(tx, cmd.applicationId); await lockProfile(tx, initial.farmId);
        app = await application(tx, initial.id); await applicationOwner(tx, actor, app);
        if (app.version !== cmd.expectedVersion) throw new FoundationError("CONFLICT");
        if (cmd.type === "RETRY") {
          if (!["PENDING", "UNKNOWN"].includes(app.status)) throw new FoundationError("CONFLICT");
          await applicationConsent(tx, app);
        } else if (cmd.type === "ACCEPT") {
          await applicationConsent(tx, app);
          const offer = await tx.partnerOffer.findUnique({ where: { applicationId: app.id } });
          if (app.status !== "OFFERED" || !offer || offer.id !== cmd.offerId) throw new FoundationError("CONFLICT");
          checkedTerms(offer);
          const current = { actorId: actor, tenantId: app.tenantId, farmId: app.farmId, partnerId: app.partnerId, applicationId: app.id, offerId: offer.id,
            termsVersion: offer.termsVersion, termsHash: offer.termsHash, expiresAt: offer.expiresAt.toISOString() };
          matchOfferReview({ current, reviewed: { ...current, termsHash: cmd.expectedTermsHash, termsVersion: cmd.expectedTermsVersion, expiresAt: cmd.expectedExpiresAt }, now: (await profileClock(tx)).toISOString() });
          await tx.partnerOfferAcceptance.create({ data: { offerId: offer.id, applicationId: app.id, farmId: app.farmId, tenantId: app.tenantId, ownerId: actor, acceptedBy: actor, termsHash: offer.termsHash, createdAt: await profileClock(tx) } });
          await tx.partnerApplication.update({ where: { id: app.id }, data: { status: "SIMULATED_ACCEPTED", version: { increment: 1 } } });
          await statusEvent(tx, app, "ACCEPTED_SIMULATION");
        } else if (cmd.type === "SUPPORT") {
          await tx.partnerApplication.update({ where: { id: app.id }, data: { version: { increment: 1 } } });
          await statusEvent(tx, app, "SUPPORT_LOCAL", { note: cmd.note });
        } else {
          if (["SIMULATED_ACCEPTED", "WITHDRAWN", "DECLINED"].includes(app.status) || (cmd.type === "DECLINE" && app.status !== "OFFERED")) throw new FoundationError("CONFLICT");
          const status = cmd.type === "WITHDRAW" ? "WITHDRAWN" : "DECLINED";
          await tx.partnerApplication.update({ where: { id: app.id }, data: { status, version: { increment: 1 } } });
          await statusEvent(tx, app, status, { reason: cmd.reason });
        }
      }
      await tx.partnerCommand.create({ data: { actorId: actor, requestId: cmd.requestId, requestHash: partnerDigest(cmd), kind: cmd.type, applicationId: app.id, farmId: app.farmId, tenantId: app.tenantId } });
      await claimCommandReceipt(tx, { actorId: actor, tenantId: app.tenantId, requestId: cmd.requestId, action: "PARTNER_" + cmd.type, targetId: app.id });
      return { applicationId: app.id };
    }, { timeout: 30000 }),
    prepareDispatch: (actor, id) => db.$transaction(async tx => {
      const initial = await application(tx, id); await lockProfile(tx, initial.farmId); await activeAccount(tx, actor);
      const app = await application(tx, id); await applicationOwner(tx, actor, app);
      if (!["PENDING", "UNKNOWN"].includes(app.status)) return null;
      await applicationConsent(tx, app);
      const payload = submission(app);
      await tx.partnerApplication.update({ where: { id }, data: { status: "UNKNOWN", attemptCount: { increment: 1 }, lastAttemptAt: await profileClock(tx), version: { increment: 1 } } });
      await statusEvent(tx, app, "DISPATCH_ATTEMPTED");
      return payload;
    }, { timeout: 30000 }),
    applyReply: (actor, sent, input) => db.$transaction(async tx => {
      const initial = await application(tx, sent.applicationId); await lockProfile(tx, initial.farmId); await activeAccount(tx, actor);
      const app = await application(tx, initial.id); await applicationOwner(tx, actor, app); await applicationConsent(tx, app);
      const reply = partnerReplySchema.parse(input), current = submission(app);
      if (partnerDigest(sent) !== partnerDigest(current) || reply.applicationId !== app.id || reply.partnerId !== app.partnerId || reply.disclosureHash !== app.disclosureHash || reply.terms.kind !== app.product || reply.expiresAt <= app.createdAt.toISOString()) throw new FoundationError("CONFLICT");
      const prior = await tx.partnerStatusEvent.findUnique({ where: { partnerId_providerEventId: { partnerId: reply.partnerId, providerEventId: reply.eventId } } });
      const hash = partnerDigest(reply);
      if (prior) { if (prior.applicationId !== app.id || prior.payloadHash !== hash) throw new FoundationError("CONFLICT"); return; }
      if (app.status !== "UNKNOWN" || app.attemptCount < 1) throw new FoundationError("CONFLICT");
      await tx.partnerOffer.create({ data: { id: app.id, ...applicationScope(app), termsVersion: reply.terms.version, termsHash: partnerDigest(reply.terms), terms: reply.terms, expiresAt: new Date(reply.expiresAt) } });
      await tx.partnerStatusEvent.create({ data: { ...applicationScope(app), kind: "OFFER_RECEIVED", providerEventId: reply.eventId, payloadHash: hash, payload: {} } });
      await tx.partnerApplication.update({ where: { id: app.id }, data: { status: "OFFERED", version: { increment: 1 } } });
      await tx.auditEvent.create({ data: { actorId: actor, tenantId: app.tenantId, requestId: crypto.randomUUID(), action: "PARTNER_OFFER_RECEIVED", targetId: app.id } });
    }, { timeout: 30000 }),
  };
}
