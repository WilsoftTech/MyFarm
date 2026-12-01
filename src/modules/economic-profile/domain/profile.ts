import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { recognizedEvents } from "@/modules/farm-accounting/domain/accounting";
import { eventsInScope } from "@/modules/farm-accounting/domain/reporting";
import { farmDashboard } from "@/modules/analytics-profitability/domain/profitability";
import { cropMetrics } from "@/modules/analytics-profitability/domain/metrics";
import { quantityUnits, quantityString } from "@/modules/harvest-inventory/domain/harvest";
import { profileFactsSchema, profileBodySchema, profileFields, type ProfileBody, type ProfileField } from "../contracts/profile";
import { assessRecordedCoverage } from "./coverage";
export function profilePeriods(asOfDay: string) {
  const year = Number(asOfDay.slice(0, 4));
  return [year - 3, year - 2, year - 1, year].map(y => ({ label: String(y), from: `${y}-01-01`, through: y === year ? asOfDay : `${y}-12-31`, period: y === year ? "YEAR_TO_DATE" as const : "COMPLETED_CALENDAR_YEAR" as const }));
}
export function buildEconomicProfile(input: unknown): ProfileBody {
  const facts = profileFactsSchema.parse(input), periods = profilePeriods(facts.asOfDay), from = periods[0].from;
  const groups = [facts.records, facts.seasons, facts.cycles, facts.harvests, facts.operations, facts.production];
  if (groups.reduce((n, rows) => n + rows.length, 0) > 10000) throw new FoundationError("UNAVAILABLE");
  for (const rows of groups) {
    const ids = rows.map(row => "recordId" in row ? row.recordId : row.id);
    if (new Set(ids).size !== ids.length) throw new FoundationError("CONFLICT");
  }
  const events = recognizedEvents("ACCRUAL", facts.records, []);
  const reversed = new Set(facts.operations.filter(o => o.type === "REVERSE").map(o => o.targetType + ":" + o.targetId));
  const cycleIds = new Set(facts.cycles.map(c => c.id)), seasonNames = new Map(facts.seasons.map(s => [s.id, s.label]));
  for (const h of facts.harvests) if (!cycleIds.has(h.cycleId)) throw new FoundationError("CONFLICT");
  if (facts.operations.some(o => o.occurredOn > facts.asOfDay)) throw new FoundationError("CONFLICT");
  const harvested = new Map<string, bigint>(), lost = new Map<string, bigint>();
  for (const h of facts.harvests) if (!reversed.has("HARVEST:" + h.id)) {
    harvested.set(h.cycleId, (harvested.get(h.cycleId) ?? 0n) + quantityUnits(h.quantity));
    lost.set(h.cycleId, (lost.get(h.cycleId) ?? 0n) + quantityUnits(h.lossQuantity));
  }
  for (const o of facts.operations) if (o.type === "LOSS" && o.cycleId && !reversed.has("OPERATION:" + o.id)) lost.set(o.cycleId, (lost.get(o.cycleId) ?? 0n) + quantityUnits(o.quantity));
  const evidence = [
    ...facts.records.map(r => ({ kind: "ACCOUNTING_RECORD", id: r.recordId, farmId: facts.farmId, recordedOn: r.occurredOn })),
    ...facts.seasons.map(r => ({ kind: "SEASON", id: r.id, farmId: facts.farmId, recordedOn: r.startDate })),
    ...facts.cycles.map(r => ({ kind: "CROP_CYCLE", id: r.id, farmId: facts.farmId, recordedOn: r.plantingDate })),
    ...facts.harvests.map(r => ({ kind: "HARVEST", id: r.id, farmId: facts.farmId, recordedOn: r.occurredOn })),
    ...facts.production.map(r => ({ kind: "PRODUCTION_EVENT", id: r.id, farmId: facts.farmId, recordedOn: r.occurredOn })),
  ];
  const coverage = assessRecordedCoverage({ farmId: facts.farmId, from, through: facts.asOfDay, asOf: facts.asOfDay, evidence });
  const observations = new Map<string, { type: string; unit: string; quantity: bigint; records: number }>();
  for (const p of facts.production) {
    if (p.occurredOn < from || reversed.has("PRODUCTION:" + p.id)) continue;
    const key = p.type + ":" + p.unit, item = observations.get(key) ?? { type: p.type, unit: p.unit, quantity: 0n, records: 0 };
    item.quantity += quantityUnits(p.quantity); item.records++; observations.set(key, item);
  }
  return profileBodySchema.parse({
    title: "Farm Economic Profile", formulaVersion: "P18_V1", basis: "ACCRUAL", asOfDay: facts.asOfDay,
    history: { farmName: facts.farmName, operatingYears: { status: "UNKNOWN", reason: "NO_VERIFIED_OPERATING_HISTORY" }, recordedSeasons: facts.seasons.map(s => ({ label: s.label, startDate: s.startDate, endDate: s.endDate, status: s.status })) },
    finances: { averageAnnualRevenue: { status: "UNKNOWN", reason: "ANNUAL_COMPLETENESS_NOT_VERIFIED" }, averageMargin: { status: "UNKNOWN", reason: "COMPARABLE_COMPLETE_YEARS_NOT_VERIFIED" }, periods: periods.map(p => {
      const selected = eventsInScope(events, { basis: "ACCRUAL", from: p.from, to: p.through });
      return { ...p, coverage: "NOT_VERIFIED", recordCount: selected.length, currencies: farmDashboard(selected, []).map(c => ({ currency: c.currency, revenue: c.revenue, expenses: c.expenses, directCosts: c.allEnterprises.directCosts, grossMargin: c.allEnterprises.grossMargin, recordedSurplus: c.recordedSurplus, surplusMargin: c.surplusMargin })) };
    }) },
    production: { scope: "WHOLE_RECORDED_CYCLES", consistency: { status: "UNKNOWN", reason: "NO_VERIFIED_CONSISTENCY_ASSESSMENT" }, cycles: facts.cycles.map(c => {
      if (!seasonNames.has(c.seasonId)) throw new FoundationError("CONFLICT");
      const m = cropMetrics([{ ...c, cycleId: c.id, harvestedKg: quantityString(harvested.get(c.id) ?? 0n), lostKg: quantityString(lost.get(c.id) ?? 0n) }], [], "ALL_RECORDS")[0];
      return { crop: c.cropName, season: seasonNames.get(c.seasonId), plantedOn: c.plantingDate, soFar: m.soFar, harvestedKg: m.harvestedKg, keptKg: m.keptKg, acres: m.acres, yieldPerAcre: m.yieldPerAcre };
    }), observations: [...observations.values()].sort((a, b) => a.type.localeCompare(b.type) || a.unit.localeCompare(b.unit)).map(p => ({ ...p, quantity: quantityString(p.quantity) })) },
    transactions: { assessment: "NOT_SCORED", periods: periods.map(p => {
      const dates = events.filter(e => e.recognizedOn >= p.from && e.recognizedOn <= p.through).map(e => e.recognizedOn).sort();
      return { label: p.label, records: dates.length, firstRecordedOn: dates[0] ?? null, lastRecordedOn: dates.at(-1) ?? null };
    }) }, repayment: { status: "UNKNOWN", reason: "NO_VERIFIED_LOAN_SOURCE" }, coverage,
  });
}
export function discloseProfile(body: ProfileBody, selected: readonly ProfileField[]) {
  const fields = profileFields.parse(selected), has = (field: ProfileField) => fields.includes(field);
  return { title: body.title, formulaVersion: body.formulaVersion, basis: body.basis, asOfDay: body.asOfDay,
    ...(has("HISTORY") ? { history: body.history } : {}), ...(has("FINANCES") ? { finances: body.finances } : {}),
    ...(has("PRODUCTION") ? { production: body.production } : {}), ...(has("TRANSACTIONS") ? { transactions: body.transactions } : {}),
    ...(has("REPAYMENT") ? { repayment: body.repayment } : {}), ...(has("COVERAGE") ? { coverage: body.coverage } : {}) };
}
