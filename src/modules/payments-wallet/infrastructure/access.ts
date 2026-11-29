import "server-only";
import type { Prisma, PaymentWallet, PaymentOperation } from "@/generated/prisma/client";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { activeAccount, member } from "@/modules/cooperatives/infrastructure/access";
import { ownerFarm } from "@/modules/extension-officers/infrastructure/repository";
import { journalLines, walletBalances } from "../domain/journal";
import type { ProviderIntent } from "../contracts/provider";
export type Tx = Prisma.TransactionClient;
export type Operation = PaymentOperation & { wallet: PaymentWallet };
export async function walletOwner(tx: Tx, actor: string, wallet: PaymentWallet) {
  await activeAccount(tx, actor);
  if (wallet.farmId) { const farm = await ownerFarm(tx, actor, wallet.farmId); if (farm.tenantId !== wallet.tenantId) throw new FoundationError("FORBIDDEN"); }
  else if (wallet.organizationId) await member(tx, actor, wallet.organizationId, ["MANAGER"]);
  else throw new FoundationError("FORBIDDEN");
}
export async function operation(tx: Tx, id: string): Promise<Operation> {
  const row = await tx.paymentOperation.findUnique({ where: { id }, include: { wallet: true } });
  if (!row) throw new FoundationError("FORBIDDEN"); return row;
}
export async function authorizeOperation(tx: Tx, actor: string, op: Operation) {
  if (op.kind === "PAYMENT" && op.payerOrganizationId) {
    try { await member(tx, actor, op.payerOrganizationId, ["MANAGER", "BUYER"]); return; }
    catch (e) { if (!(e instanceof FoundationError) || e.code !== "FORBIDDEN") throw e; }
  }
  await walletOwner(tx, actor, op.wallet);
}
export async function lockWallet(tx: Tx, walletId: string) { await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"payment-wallet:" + walletId},0))::text`; }
export async function balances(tx: Tx, wallet: PaymentWallet) {
  const rows = await tx.walletEntry.findMany({ where: { walletId: wallet.id }, take: 10_001 });
  return walletBalances(rows.map(r => ({ ...r, delta: r.delta.toString() })), wallet.currency);
}
export async function post(tx: Tx, actor: string, op: Operation, attemptId: string, stage: string) {
  const reserve = stage === "COMPENSATE" ? await tx.walletJournal.findUnique({ where: { attemptId_stage: { attemptId, stage: "RESERVE" } } }) : null;
  if (stage === "COMPENSATE" && !reserve) throw new FoundationError("CONFLICT");
  const journal = await tx.walletJournal.create({ data: { walletId: op.walletId, operationId: op.id, attemptId, currency: op.currency, stage, reversalOfId: reserve?.id ?? null, createdBy: actor } });
  await tx.walletEntry.createMany({ data: journalLines(op.kind, stage, op.amount.toString()).map(line => ({ ...line, journalId: journal.id, walletId: op.walletId, currency: op.currency })) });
  await balances(tx, op.wallet);
}
export function intent(op: Operation, attempt: { id: string; commandId: string }): ProviderIntent {
  if (!["PAYMENT", "SETTLEMENT", "PAYOUT", "REFUND"].includes(op.kind)) throw new FoundationError("CONFLICT");
  return { operationId: op.id, attemptId: attempt.id, commandId: attempt.commandId, adapterId: "LOCAL_SIMULATION_V1", kind: op.kind === "PAYMENT" ? "PAYMENT" : op.kind === "SETTLEMENT" ? "SETTLEMENT" : op.kind === "PAYOUT" ? "PAYOUT" : "REFUND", amount: op.amount.toString(), currency: op.currency };
}
