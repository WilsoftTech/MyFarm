import "server-only";
import type { MarketOffer, Prisma } from "@/generated/prisma/client";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { ownerFarm } from "@/modules/extension-officers/infrastructure/repository";
import { member } from "@/modules/cooperatives/infrastructure/access";
import { lockStockItem } from "@/modules/harvest-inventory/infrastructure/stock-repository";
import { heldUnits } from "./holds";
import { minimumConfirmedStock } from "../domain/availability";
import { farmToday } from "@/modules/farm-activities/domain/activity";
export type Tx = Prisma.TransactionClient;
export async function seller(tx: Tx, actor: string, offer: MarketOffer) {
  if (offer.organizationId) await member(tx, actor, offer.organizationId, ["MANAGER"]);
  else { const farm = await ownerFarm(tx, actor, offer.farmId!); if (farm.tenantId !== offer.tenantId) throw new FoundationError("FORBIDDEN"); }
}
export async function lockSource(tx: Tx, offer: MarketOffer) {
  if (offer.organizationId) await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"cooperative:" + offer.organizationId},0))::text`;
  else await lockStockItem(tx, { actorId: offer.createdBy, tenantId: offer.tenantId!, farmId: offer.farmId! }, offer.itemId!);
}
export async function stockAvailable(tx: Tx, offer: MarketOffer, now: Date): Promise<bigint> {
  let rows: { quantityDelta: string; occurredOn: string }[];
  if (offer.organizationId) {
    const lot = await tx.cooperativeLot.findFirst({ where: { id: offer.lotId!, organizationId: offer.organizationId, unit: "KG" } });
    if (!lot || lot.product !== offer.product || lot.grade !== offer.grade) throw new FoundationError("CONFLICT");
    const all = await tx.cooperativeEntry.findMany({ where: { organizationId: offer.organizationId, lotId: lot.id, location: offer.location, kind: "STOCK" }, take: 10_001 });
    if (all.length > 10_000) throw new FoundationError("UNAVAILABLE");
    rows = all.map(r => ({ quantityDelta: r.quantityDelta.toString(), occurredOn: r.occurredOn.toISOString().slice(0,10) }));
  } else {
    await ownerFarm(tx, offer.createdBy, offer.farmId!);
    const item = await tx.inventoryItem.findFirst({ where: { id: offer.itemId!, farmId: offer.farmId!, tenantId: offer.tenantId!, unit: "KG", kind: "CROP" } });
    if (!item) throw new FoundationError("FORBIDDEN");
    const all = await tx.stockMovement.findMany({ where: { itemId: item.id, farmId: offer.farmId!, tenantId: offer.tenantId!, locationId: offer.storageLocationId! }, take: 10_001 });
    if (all.length > 10_000) throw new FoundationError("UNAVAILABLE");
    rows = all.map(r => ({ quantityDelta: r.quantityDelta.toString(), occurredOn: r.occurredOn.toISOString().slice(0,10) }));
  }
  const available = minimumConfirmedStock(rows, farmToday(now)) - await heldUnits(tx, offer.sourceKey, now);
  if (available < 0n) throw new FoundationError("CONFLICT");
  return available;
}
