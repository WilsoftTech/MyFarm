import "server-only";
import { createHash } from "node:crypto";
import type { PrismaClient, PaymentWallet } from "@/generated/prisma/client";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { activeAccount, member } from "@/modules/cooperatives/infrastructure/access";
import { ownerFarm } from "@/modules/extension-officers/infrastructure/repository";
import { procurementTotal } from "@/modules/cooperatives/domain/operations";
import { moneyUnits } from "@/modules/farm-accounting/domain/money";
import { claimCommandReceipt } from "@/modules/engineering-foundation/infrastructure/command-receipts";
import { operation, authorizeOperation, lockWallet, walletOwner, balances, post, intent, type Tx, type Operation } from "./access";
import type { PaymentCommand, Scenario } from "../contracts/payment";
export const paymentDigest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export async function refundable(tx: Tx, parent: Operation, exclude?: string) {
  const rows = await tx.paymentOperation.findMany({ where: { paymentId: parent.id, kind: "REFUND", status: { in: ["PENDING", "SUCCEEDED"] }, ...(exclude ? { id: { not: exclude } } : {}) }, take: 10_001 });
  if (rows.length > 10_000) throw new FoundationError("UNAVAILABLE");
  return moneyUnits(parent.amount.toString()) - rows.reduce((sum, row) => sum + moneyUnits(row.amount.toString()), 0n);
}
async function outgoing(tx: Tx, actor: string, op: Operation) {
  await walletOwner(tx, actor, op.wallet);
  if (moneyUnits((await balances(tx, op.wallet)).available) < moneyUnits(op.amount.toString())) throw new FoundationError("CONFLICT");
  if (op.kind === "REFUND") {
    if (!op.paymentId) throw new FoundationError("CONFLICT");
    const parent = await operation(tx, op.paymentId);
    if (!await tx.paymentOperation.findFirst({ where: { paymentId: parent.id, kind: "SETTLEMENT", status: "SUCCEEDED" } }) || moneyUnits(op.amount.toString()) > await refundable(tx, parent, op.id)) throw new FoundationError("CONFLICT");
  }
}
async function paymentWallet(tx: Tx, actor: string, cmd: Extract<PaymentCommand, { type: "PAY" }>): Promise<PaymentWallet> {
  const order = await tx.marketOrder.findUnique({ where: { id: cmd.orderId }, include: { offer: true, request: true, collections: { orderBy: { sequence: "desc" }, take: 1 } } });
  if (!order) throw new FoundationError("FORBIDDEN");
  await member(tx, actor, order.request.organizationId, ["MANAGER", "BUYER"]);
  const scopeKey = order.offer.farmId ? "FARM:" + order.offer.farmId : "ORG:" + order.offer.organizationId;
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"payment-scope:" + scopeKey + ":" + order.currency},0))::text`;
  if (order.offer.farmId) {
    const farm = await tx.farm.findUnique({ where: { id: order.offer.farmId }, include: { owner: true } });
    if (!farm) throw new FoundationError("FORBIDDEN"); await ownerFarm(tx, farm.owner.userId, farm.id);
  } else {
    if (!order.offer.organizationId || !await tx.cooperativeMember.findFirst({ where: { organizationId: order.offer.organizationId, role: "MANAGER", status: "ACTIVE", user: { status: "ACTIVE" } } })) throw new FoundationError("FORBIDDEN");
  }
  const existing = await tx.paymentWallet.findUnique({ where: { scopeKey_currency: { scopeKey, currency: order.currency } } });
  return existing ?? tx.paymentWallet.create({ data: { scopeKey, currency: order.currency, farmId: order.offer.farmId, tenantId: order.offer.tenantId, organizationId: order.offer.organizationId, createdBy: actor } });
}
export function preparePayment(db: PrismaClient, actor: string, cmd: PaymentCommand) {
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"payment-command:" + actor + ":" + cmd.requestId},0))::text`;
    await activeAccount(tx, actor);
    const hash = paymentDigest(cmd), prior = await tx.paymentCommand.findUnique({ where: { actorId_requestId: { actorId: actor, requestId: cmd.requestId } } });
    if (prior) {
      if (prior.requestHash !== hash) throw new FoundationError("CONFLICT");
      await lockWallet(tx, (await operation(tx, prior.operationId)).walletId);
      const op = await operation(tx, prior.operationId); await authorizeOperation(tx, actor, op);
      const attempt = await tx.paymentAttempt.findUniqueOrThrow({ where: { id: prior.attemptId } });
      const latest = await tx.paymentAttempt.findFirst({ where: { operationId: op.id }, orderBy: { sequence: "desc" } });
      return { operationId: op.id, attemptId: attempt.id, intent: intent(op, attempt), scenario: cmd.scenario, dispatch: !prior.applied && op.status === "PENDING" && latest?.id === attempt.id };
    }
    let op: Operation;
    if (cmd.type === "PAY") {
      const wallet = await paymentWallet(tx, actor, cmd); await lockWallet(tx, wallet.id);
      await tx.$queryRaw`SELECT id FROM "MarketOrder" WHERE id=${cmd.orderId}::uuid FOR UPDATE`;
      const order = await tx.marketOrder.findUniqueOrThrow({ where: { id: cmd.orderId }, include: { request: true, collections: { orderBy: { sequence: "desc" }, take: 1 } } });
      await member(tx, actor, order.request.organizationId, ["MANAGER", "BUYER"]);
      const receipt = order.collections[0];
      if (order.status !== "COLLECTED" || !receipt || receipt.id !== cmd.collectionId || receipt.receiptHash !== cmd.receiptHash || receipt.disputed || receipt.cancel || !receipt.sellerApproved || !receipt.buyerApproved || cmd.currency !== order.currency || procurementTotal(receipt.quantity.toString(), receipt.unitPrice.toString(), "KG") !== cmd.expectedAmount || await tx.paymentOperation.findFirst({ where: { orderId: order.id } })) throw new FoundationError("CONFLICT");
      op = await tx.paymentOperation.create({ data: { walletId: wallet.id, kind: "PAYMENT", orderId: order.id, collectionId: receipt.id, receiptHash: receipt.receiptHash, payerOrganizationId: order.request.organizationId, amount: cmd.expectedAmount, currency: order.currency, createdBy: actor }, include: { wallet: true } });
    } else {
      const source = cmd.type === "PAYOUT" ? await tx.paymentWallet.findUnique({ where: { id: cmd.walletId } }) : (await operation(tx, "paymentId" in cmd ? cmd.paymentId : cmd.operationId)).wallet;
      if (!source) throw new FoundationError("FORBIDDEN"); await lockWallet(tx, source.id);
      if (cmd.type === "RETRY" || cmd.type === "RECONCILE") {
        op = await operation(tx, cmd.operationId); await authorizeOperation(tx, actor, op);
        if (op.version !== cmd.expectedVersion) throw new FoundationError("CONFLICT");
        if (cmd.type === "RECONCILE") {
          const attempt = await tx.paymentAttempt.findFirstOrThrow({ where: { operationId: op.id }, orderBy: { sequence: "desc" } });
          await tx.paymentCommand.create({ data: { actorId: actor, requestId: cmd.requestId, requestHash: hash, payload: cmd, operationId: op.id, attemptId: attempt.id } });
          return { operationId: op.id, attemptId: attempt.id, intent: intent(op, attempt), scenario: cmd.scenario, dispatch: true };
        }
        if (op.status !== "FAILED") throw new FoundationError("CONFLICT");
        if (op.kind === "PAYMENT") {
          if (!op.payerOrganizationId) throw new FoundationError("CONFLICT");
          await member(tx, actor, op.payerOrganizationId, ["MANAGER", "BUYER"]);
        }
        if (["PAYOUT", "REFUND"].includes(op.kind)) await outgoing(tx, actor, op);
        await tx.paymentOperation.update({ where: { id: op.id }, data: { status: "PENDING", version: { increment: 1 } } });
        op = await operation(tx, op.id);
      } else {
        await walletOwner(tx, actor, source);
        const parent = cmd.type === "PAYOUT" ? null : await operation(tx, cmd.paymentId);
        if (parent && (parent.kind !== "PAYMENT" || parent.status !== "SUCCEEDED")) throw new FoundationError("CONFLICT");
        if (cmd.type === "SETTLE" && (await tx.paymentOperation.findFirst({ where: { paymentId: cmd.paymentId, kind: "SETTLEMENT" } }))) throw new FoundationError("CONFLICT");
        if (cmd.type === "SETTLE" && !parent) throw new FoundationError("CONFLICT");
        const amount = cmd.type === "SETTLE" && parent ? parent.amount.toString() : "amount" in cmd ? cmd.amount : "0";
        op = await tx.paymentOperation.create({ data: { walletId: source.id, kind: cmd.type === "SETTLE" ? "SETTLEMENT" : cmd.type, paymentId: parent?.id ?? null, amount, currency: source.currency, createdBy: actor }, include: { wallet: true } });
        if (["PAYOUT", "REFUND"].includes(op.kind)) await outgoing(tx, actor, op);
      }
    }
    const previous = await tx.paymentAttempt.findFirst({ where: { operationId: op.id }, orderBy: { sequence: "desc" } });
    const attempt = await tx.paymentAttempt.create({ data: { operationId: op.id, walletId: op.walletId, currency: op.currency, sequence: (previous?.sequence ?? 0) + 1, commandId: cmd.requestId, createdBy: actor } });
    if (["PAYOUT", "REFUND"].includes(op.kind)) await post(tx, actor, op, attempt.id, "RESERVE");
    await tx.paymentCommand.create({ data: { actorId: actor, requestId: cmd.requestId, requestHash: hash, payload: cmd, operationId: op.id, attemptId: attempt.id } });
    const tenantId = op.wallet.organizationId ?? op.wallet.tenantId;
    if (!tenantId) throw new FoundationError("CONFLICT");
    await claimCommandReceipt(tx, { actorId: actor, tenantId, action: "SIMULATION_" + cmd.type, targetId: op.id, requestId: cmd.requestId });
    return { operationId: op.id, attemptId: attempt.id, intent: intent(op, attempt), scenario: cmd.scenario, dispatch: true };
  }, { timeout: 30_000 });
}
export type PreparedPayment = Awaited<ReturnType<typeof preparePayment>>;
export type SimulationObserver = (intent: PreparedPayment["intent"], scenario: Scenario) => Promise<unknown>;
