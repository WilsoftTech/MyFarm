import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { claimCommandReceipt } from "@/modules/engineering-foundation/infrastructure/command-receipts";
import { providerEvidenceSchema } from "../contracts/provider";
import { assessProviderObservation } from "../domain/provider-observation";
import { authorizeOperation, operation, lockWallet, intent, post } from "./access";
import { paymentDigest } from "./repository";
export function applyPaymentEvidence(db: PrismaClient, actor: string, requestId: string, input: unknown) {
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"payment-command:" + actor + ":" + requestId},0))::text`;
    const command = await tx.paymentCommand.findUnique({ where: { actorId_requestId: { actorId: actor, requestId } } });
    if (!command) throw new FoundationError("FORBIDDEN");
    await lockWallet(tx, (await operation(tx, command.operationId)).walletId);
    const op = await operation(tx, command.operationId); await authorizeOperation(tx, actor, op);
    const attempt = await tx.paymentAttempt.findUniqueOrThrow({ where: { id: command.attemptId } });
    const parsed = providerEvidenceSchema.safeParse(input);
    if (!parsed.success) throw new FoundationError("INVALID_INPUT");
    const assessment = assessProviderObservation(intent(op, attempt), parsed.data), digest = paymentDigest(parsed.data);
    const prior = await tx.paymentProviderEvent.findUnique({ where: { actorId_requestId: { actorId: actor, requestId } } });
    if (prior) { if (prior.payloadHash !== digest || prior.attemptId !== attempt.id) throw new FoundationError("CONFLICT"); return; }
    const latest = await tx.paymentAttempt.findFirstOrThrow({ where: { operationId: op.id }, orderBy: { sequence: "desc" } });
    if (latest.id !== attempt.id) throw new FoundationError("CONFLICT");
    const state = assessment.outcome === "PENDING" ? "PENDING" : assessment.outcome === "CONFIRMED_SUCCESS" ? "SUCCEEDED" : "FAILED";
    if (attempt.status !== "PENDING" && state !== attempt.status) throw new FoundationError("CONFLICT");
    if (attempt.status === "PENDING" && state !== "PENDING") {
      if (state === "SUCCEEDED") await post(tx, actor, op, attempt.id, op.kind === "PAYMENT" ? "CAPTURE" : op.kind === "SETTLEMENT" ? "SETTLE" : "COMPLETE");
      else if (["PAYOUT", "REFUND"].includes(op.kind)) await post(tx, actor, op, attempt.id, "COMPENSATE");
      await tx.paymentAttempt.update({ where: { id: attempt.id }, data: { status: state } });
      await tx.paymentOperation.update({ where: { id: op.id }, data: { status: state, version: { increment: 1 } } });
    }
    await tx.paymentProviderEvent.create({ data: { actorId: actor, requestId, attemptId: attempt.id, payloadHash: digest, evidence: parsed.data } });
    await tx.paymentCommand.update({ where: { id: command.id }, data: { applied: true } });
    const tenantId = op.wallet.organizationId ?? op.wallet.tenantId;
    if (!tenantId) throw new FoundationError("CONFLICT");
    await claimCommandReceipt(tx, { actorId: actor, tenantId, action: "SIMULATION_OBSERVED", targetId: op.id, requestId });
  }, { timeout: 30_000 });
}
