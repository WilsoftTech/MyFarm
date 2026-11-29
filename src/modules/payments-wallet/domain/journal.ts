import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { moneyString, moneyUnits, signedMoneyString } from "@/modules/farm-accounting/domain/money";
export type WalletBucket = "PENDING" | "AVAILABLE" | "RESERVED" | "CLEARING";
export interface JournalLine { account: WalletBucket; delta: string }
export function journalLines(kind: string, stage: string, amount: string): JournalLine[] {
  const value = moneyUnits(amount); if (value <= 0n) throw new FoundationError("INVALID_INPUT");
  let from: WalletBucket, to: WalletBucket;
  if (stage === "CAPTURE" && kind === "PAYMENT") { from = "CLEARING"; to = "PENDING"; }
  else if (stage === "SETTLE" && kind === "SETTLEMENT") { from = "PENDING"; to = "AVAILABLE"; }
  else if (["PAYOUT", "REFUND"].includes(kind) && stage === "RESERVE") { from = "AVAILABLE"; to = "RESERVED"; }
  else if (["PAYOUT", "REFUND"].includes(kind) && stage === "COMPLETE") { from = "RESERVED"; to = "CLEARING"; }
  else if (["PAYOUT", "REFUND"].includes(kind) && stage === "COMPENSATE") { from = "RESERVED"; to = "AVAILABLE"; }
  else throw new FoundationError("INVALID_INPUT");
  return [{ account: from, delta: signedMoneyString(-value) }, { account: to, delta: moneyString(value) }];
}
export function walletBalances(rows: readonly { id: string; journalId: string; account: string; delta: string; currency: string }[], currency: string) {
  if (rows.length > 10_000) throw new FoundationError("UNAVAILABLE");
  const totals = { PENDING: 0n, AVAILABLE: 0n, RESERVED: 0n, CLEARING: 0n }, journals = new Map<string, bigint>(), ids = new Set<string>();
  for (const row of rows) {
    if (ids.has(row.id) || row.currency !== currency || !Object.hasOwn(totals, row.account)) throw new FoundationError("CONFLICT");
    ids.add(row.id);
    const value = row.delta.startsWith("-") ? -moneyUnits(row.delta.slice(1)) : moneyUnits(row.delta);
    if (value === 0n) throw new FoundationError("CONFLICT");
    switch (row.account) { case "PENDING": totals.PENDING += value; break; case "AVAILABLE": totals.AVAILABLE += value; break; case "RESERVED": totals.RESERVED += value; break; case "CLEARING": totals.CLEARING += value; }
    journals.set(row.journalId, (journals.get(row.journalId) ?? 0n) + value);
  }
  if ([...journals.values()].some(value => value !== 0n) || totals.PENDING < 0n || totals.AVAILABLE < 0n || totals.RESERVED < 0n) throw new FoundationError("CONFLICT");
  for (const value of Object.values(totals)) moneyUnits(moneyString(value < 0n ? -value : value));
  return { pending: moneyString(totals.PENDING), available: moneyString(totals.AVAILABLE), reserved: moneyString(totals.RESERVED) };
}
