import "server-only";
import { createHash } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { ownerFarm } from "@/modules/extension-officers/infrastructure/repository";
import { farmToday } from "@/modules/farm-activities/domain/activity";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { profileFactsSchema } from "../contracts/profile";
import { buildEconomicProfile, profilePeriods } from "../domain/profile";
export const profileDigest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const day = (d: Date) => d.toISOString().slice(0, 10);
/** Separate read transaction: no nested transaction or connection held while waiting for another pool slot. */
export function captureProfile(db: PrismaClient, actor: string, farmId: string, expectedDay: string) {
  return db.$transaction(async tx => {
    const farm = await ownerFarm(tx, actor, farmId);
    const [stamp] = await tx.$queryRaw<{ at: Date; checkpoint: string }[]>`SELECT transaction_timestamp() AS at, txid_current_snapshot()::text AS checkpoint`;
    const asOfDay = farmToday(stamp.at); if (asOfDay !== expectedDay) throw new FoundationError("CONFLICT");
    const from = profilePeriods(asOfDay)[0].from, where = { farmId, tenantId: farm.tenantId }, until = new Date(asOfDay + "T00:00:00Z"), start = new Date(from + "T00:00:00Z");
    const [records, seasons, operations, production] = await Promise.all([
      tx.accountingRecord.findMany({ where: { ...where, occurredOn: { gte: start, lte: until } }, orderBy: { id: "asc" }, take: 10001, select: { id: true, kind: true, amount: true, currency: true, occurredOn: true, status: true, enterpriseId: true, seasonId: true, version: true } }),
      tx.season.findMany({ where: { ...where, startDate: { lte: until }, OR: [{ endDate: null }, { endDate: { gte: start } }] }, orderBy: { id: "asc" }, take: 10001 }),
      tx.stockOperation.findMany({ where: { ...where, type: { in: ["LOSS", "REVERSE"] }, occurredOn: { lte: until } }, orderBy: { id: "asc" }, take: 10001, include: { item: { select: { cropCycleId: true } } } }),
      tx.productionEvent.findMany({ where: { ...where, occurredOn: { gte: start, lte: until } }, orderBy: { id: "asc" }, take: 10001, select: { id: true, type: true, quantity: true, unit: true, occurredOn: true, version: true } }),
    ]);
    const cycles = await tx.cropCycle.findMany({ where: { ...where, seasonId: { in: seasons.map(s => s.id) }, plantingDate: { lte: until } }, orderBy: { id: "asc" }, take: 10001 });
    const harvests = await tx.harvest.findMany({ where: { ...where, cropCycleId: { in: cycles.map(c => c.id) }, harvestDate: { lte: until } }, orderBy: { id: "asc" }, take: 10001 });
    if ([records, seasons, cycles, harvests, operations, production].reduce((n, rows) => n + rows.length, 0) > 10000) throw new FoundationError("UNAVAILABLE");
    const source = profileFactsSchema.parse({ farmId, farmName: farm.name, asOfDay,
      records: records.map(r => ({ recordId: r.id, kind: r.kind, amount: r.amount.toString(), currency: r.currency, occurredOn: day(r.occurredOn), status: r.status, enterpriseId: r.enterpriseId, seasonId: r.seasonId, version: r.version })),
      seasons: seasons.map(s => ({ id: s.id, label: s.label, startDate: day(s.startDate), endDate: s.endDate ? day(s.endDate) : null, status: s.status, version: s.version })),
      cycles: cycles.map(c => ({ id: c.id, enterpriseId: c.enterpriseId, seasonId: c.seasonId, cropId: c.cropId, cropName: c.cropName, plantingDate: day(c.plantingDate), areaPlanted: c.areaPlanted.toString(), areaUnit: c.areaUnit, status: c.status, version: c.version })),
      harvests: harvests.map(h => ({ id: h.id, cycleId: h.cropCycleId, occurredOn: day(h.harvestDate), quantity: h.quantity.toString(), lossQuantity: h.lossQuantity.toString(), version: h.version })),
      operations: operations.map(o => ({ id: o.id, type: o.type, targetType: o.targetType, targetId: o.targetId, cycleId: o.item?.cropCycleId ?? null, quantity: o.quantity.toString(), occurredOn: day(o.occurredOn), version: o.version })),
      production: production.map(p => ({ id: p.id, type: p.type, quantity: p.quantity.toString(), unit: p.unit, occurredOn: day(p.occurredOn), version: p.version })),
    });
    const body = buildEconomicProfile(source);
    return { farm, asOf: stamp.at, sourceCheckpoint: stamp.checkpoint, formulaVersion: body.formulaVersion, source, body, sourceHash: profileDigest(source), contentHash: profileDigest(body) };
  }, { isolationLevel: "RepeatableRead", timeout: 30000 });
}
