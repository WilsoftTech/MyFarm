import "server-only";
import type { PrismaClient, Prisma } from "@/generated/prisma/client";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { ownerFarm } from "@/modules/extension-officers/infrastructure/repository";
import { member } from "@/modules/cooperatives/infrastructure/access";
import { procurementTotal } from "@/modules/cooperatives/domain/operations";
import { balances } from "./access";
import type { PaymentScope, PaymentView } from "../contracts/payment";
export function readPayments(db: PrismaClient, actor: string, scope: PaymentScope, cursor: string | null): Promise<PaymentView> {
  return db.$transaction(async tx => {
    const role = "farmId" in scope ? null : (await member(tx, actor, scope.organizationId, ["MANAGER", "BUYER"])).role;
    const label = "farmId" in scope ? (await ownerFarm(tx, actor, scope.farmId)).name : (await tx.organization.findUniqueOrThrow({ where: { id: scope.organizationId } })).name;
    const scopeKey = "farmId" in scope ? "FARM:" + scope.farmId : "ORG:" + scope.organizationId;
    const owner = "farmId" in scope || role === "MANAGER";
    const wallets = owner ? await tx.paymentWallet.findMany({ where: { scopeKey }, orderBy: { id: "asc" }, take: 51 }) : [];
    if (wallets.length > 50) throw new FoundationError("UNAVAILABLE");
    const walletIds = wallets.map(w => w.id);
    const payer: Prisma.PaymentOperationWhereInput | null = "organizationId" in scope ? { OR: [{ payerOrganizationId: scope.organizationId }, { kind: "REFUND", payment: { payerOrganizationId: scope.organizationId } }] } : null;
    const where: Prisma.PaymentOperationWhereInput = payer ? { OR: [{ walletId: { in: walletIds } }, payer] } : { walletId: { in: walletIds } };
    if (cursor && !await tx.paymentOperation.findFirst({ where: { AND: [where, { id: cursor }] } })) throw new FoundationError("FORBIDDEN");
    const operations = await tx.paymentOperation.findMany({ where, orderBy: { id: "asc" }, take: 51, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}), include: { attempts: { orderBy: { sequence: "desc" }, take: 1 }, children: { where: { kind: "SETTLEMENT" }, select: { status: true }, take: 1 } } });
    const result: PaymentView = { actorId: actor, label, wallets: [], operations: [], nextCursor: operations.length > 50 ? operations[49].id : null, history: [], receipts: [] };
    for (const wallet of wallets) result.wallets.push({ id: wallet.id, currency: wallet.currency, ...await balances(tx, wallet) });
    for (const op of operations.slice(0, 50)) {
      const attempt = op.attempts[0]; if (!attempt) throw new FoundationError("CONFLICT");
      const ownWallet = walletIds.includes(op.walletId), ownPayment = op.kind === "PAYMENT" && "organizationId" in scope && op.payerOrganizationId === scope.organizationId;
      result.operations.push({ id: op.id, kind: op.kind, paymentId: op.paymentId, amount: op.amount.toString(), currency: op.currency, status: op.status, version: op.version, attemptId: attempt.id, attemptStatus: attempt.status, canManage: ownWallet || ownPayment, canRetry: op.kind === "PAYMENT" ? ownPayment : ownWallet, canSettle: ownWallet && op.kind === "PAYMENT" && op.status === "SUCCEEDED" && !op.children.length, canRefund: ownWallet && op.kind === "PAYMENT" && op.children[0]?.status === "SUCCEEDED", createdAt: op.createdAt.toISOString() });
    }
    const entries = await tx.walletEntry.findMany({ where: { walletId: { in: walletIds } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 50 });
    result.history = entries.map(e => ({ id: e.id, journalId: e.journalId, account: e.account, delta: e.delta.toString(), currency: e.currency, createdAt: e.createdAt.toISOString() }));
    if ("organizationId" in scope) {
      const orders = await tx.marketOrder.findMany({ where: { request: { organizationId: scope.organizationId }, status: "COLLECTED", payment: null }, include: { offer: true, collections: { orderBy: { sequence: "desc" }, take: 1 } }, orderBy: { id: "asc" }, take: 51 });
      if (orders.length > 50) throw new FoundationError("UNAVAILABLE");
      for (const order of orders) { const c = order.collections[0]; if (c?.receiptHash && !c.disputed && !c.cancel) result.receipts.push({ orderId: order.id, collectionId: c.id, receiptHash: c.receiptHash, amount: procurementTotal(c.quantity.toString(), c.unitPrice.toString(), "KG"), currency: order.currency, sellerName: order.offer.sellerName }); }
    }
    return result;
  }, { isolationLevel: "RepeatableRead", timeout: 30_000 });
}
