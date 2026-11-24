import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { quantityUnits } from "@/modules/harvest-inventory/domain/harvest";
import { type StockDelta } from "@/modules/harvest-inventory/domain/stock";
import { minimumConfirmedStock } from "../domain/availability";
import { farmToday } from "@/modules/farm-activities/domain/activity";
export const farmSourceKey = (item: string, location: string) => "farm:" + item + ":" + location;
export const orgSourceKey = (lot: string, location: string) => "org:" + JSON.stringify([lot, location]);
export const holding = (now: Date): Prisma.MarketOrderWhereInput => ({ OR: [{ status: "RESERVED", holdUntil: { gt: now } }, { status: { in: ["COLLECTION", "DISPUTED"] } }] });
export async function marketNow(tx: Prisma.TransactionClient): Promise<Date> {
  const [row] = await tx.$queryRaw<{now:Date}[]>`SELECT clock_timestamp() AS now`;
  return row.now;
}
export async function heldUnits(tx: Prisma.TransactionClient, sourceKey: string, now?: Date): Promise<bigint> {
  const rows = await tx.marketOrder.findMany({ where: { offer: { sourceKey }, ...holding(now ?? await marketNow(tx)) }, select: { quantity: true }, take: 10_001 });
  if (rows.length > 10_000) throw new FoundationError("UNAVAILABLE");
  return rows.reduce((sum, r) => sum + quantityUnits(r.quantity.toString()), 0n);
}
export async function protectFarmHolds(tx: Prisma.TransactionClient, itemId: string, rows: readonly StockDelta[]) {
  const now = await marketNow(tx), today = farmToday(now);
  for (const location of new Set(rows.map(r => r.locationId))) {
    const held = await heldUnits(tx, farmSourceKey(itemId, location), now);
    if (held > 0n && minimumConfirmedStock(rows.filter(r => r.locationId === location), today) < held) throw new FoundationError("CONFLICT");
  }
}
export async function protectOrganizationHolds(tx: Prisma.TransactionClient, organizationId: string) {
  const offers = await tx.marketOffer.findMany({ where: { organizationId }, select: { lotId: true, location: true, sourceKey: true }, distinct: ["sourceKey"], take: 10_001 });
  if (offers.length > 10_000) throw new FoundationError("UNAVAILABLE");
  const now = await marketNow(tx);
  for (const offer of offers) {
    const held = await heldUnits(tx, offer.sourceKey, now);
    if (held === 0n) continue;
    const rows = await tx.cooperativeEntry.findMany({ where: { organizationId, lotId: offer.lotId!, kind: "STOCK", location: offer.location }, take: 10_001 });
    if (rows.length > 10_000) throw new FoundationError("UNAVAILABLE");
    if (minimumConfirmedStock(rows.map(r => ({ quantityDelta: r.quantityDelta.toString(), occurredOn: r.occurredOn.toISOString().slice(0,10) })), farmToday(now)) < held) throw new FoundationError("CONFLICT");
  }
}
