import { farmToday } from "@/modules/farm-activities/domain/activity";
import { minimumConfirmedStock } from "@/modules/market-linkages/domain/availability";
import { describe, it, expect } from "vitest";
import { marketQuantityKg, kilogramsAsTonnes, unreservedKilograms, aggregateAvailableKilograms, availabilityAgainstDemand } from "@/modules/market-linkages/domain/availability";
const hold = (quantityKg: string) => ({ id: crypto.randomUUID(), quantityKg });
describe("Phase 16 policy-independent exact quantities and available stock", () => {
  it("matches the source's 1250 kg/1.25 tonne supply against 20 tonnes demand", () => {
    expect(kilogramsAsTonnes("1250")).toBe("1.25");
    expect(marketQuantityKg("1.25", "TONNE")).toBe("1250");
    expect(marketQuantityKg("20", "TONNE")).toBe("20000");
    expect(aggregateAvailableKilograms([{ sourceKey: "published bucket", eligible: true, stockKg: "1250", reservations: [] }])).toEqual({ kilograms: "1250", tonnes: "1.25", sources: 1 });
  });
  it("preserves every stored decimal place through a tonne round trip without floats", () => {
    for (const kg of ["0", "0.000001", "0.123456", "999999999999.999999"]) expect(marketQuantityKg(kilogramsAsTonnes(kg), "TONNE")).toBe(kg);
    expect(kilogramsAsTonnes("0.000001")).toBe("0.000000001");
  });
  it.each([["1", "BAG"], ["1", "T"], [1.25, "TONNE"], ["-1", "KG"], ["1e3", "KG"], ["1,250", "KG"], ["0.0000001", "KG"], ["0.0000000001", "TONNE"], ["1000000000", "TONNE"], ["1000000000000", "KG"]])("rejects unsupported or inexact quantity %s %s", (quantity, unit) => {
    expect(() => marketQuantityKg(quantity, unit)).toThrow();
  });
  it("subtracts exact active reservations rather than advertising all stock", () => {
    expect(unreservedKilograms("1250", [hold("249.999999"), hold("0.000001")])).toBe("1000");
    expect(unreservedKilograms("1", [hold("1")])).toBe("0");
  });
  it("deduplicates one reservation identity, including different UUID casing", () => {
    const row = hold("250");
    expect(unreservedKilograms("1250", [row, { ...row, id: row.id.toUpperCase(), quantityKg: "250.0" }])).toBe("1000");
    expect(() => unreservedKilograms("1250", [row, { ...row, quantityKg: "251" }])).toThrowError(expect.objectContaining({ code: "CONFLICT" }));
  });
  it("fails closed on oversubscription, malformed facts and zero-sized holds", () => {
    expect(() => unreservedKilograms("1", [hold("1.000001")])).toThrowError(expect.objectContaining({ code: "CONFLICT" }));
    expect(() => unreservedKilograms("1", [hold("0")])).toThrow();
    expect(() => unreservedKilograms("1", [{ ...hold("1"), tenantId: crypto.randomUUID() }])).toThrow();
  });
  it("aggregates only server-declared eligible unreserved buckets", () => {
    const facts = [{ sourceKey: "a", eligible: true, stockKg: "1250", reservations: [] }, { sourceKey: "b", eligible: true, stockKg: "2900", reservations: [hold("100")] }, { sourceKey: "c", eligible: true, stockKg: "1400", reservations: [] }, { sourceKey: "expired-or-ineligible", eligible: false, stockKg: "9999", reservations: [] }];
    expect(aggregateAvailableKilograms(facts)).toEqual({ kilograms: "5450", tonnes: "5.45", sources: 3 });
  });
  it("never counts two offers against the same physical stock bucket twice", () => {
    const row = { sourceKey: "same physical stock", eligible: true, stockKg: "1250", reservations: [] };
    expect(() => aggregateAvailableKilograms([row, row])).toThrowError(expect.objectContaining({ code: "CONFLICT" }));
  });
  it("returns genuine empty/fully reserved availability and permits exact large report totals", () => {
    expect(aggregateAvailableKilograms([])).toEqual({ kilograms: "0", tonnes: "0", sources: 0 });
    expect(aggregateAvailableKilograms([{ sourceKey: "held", eligible: true, stockKg: "1", reservations: [hold("1")] }]).sources).toBe(0);
    const totals = aggregateAvailableKilograms(["a", "b"].map(sourceKey => ({ sourceKey, eligible: true, stockKg: "999999999999", reservations: [] })));
    expect(totals.kilograms).toBe("1999999999998");
    expect(totals.tonnes).toBe("1999999999.998");
  });
  it("compares the source supply with demand exactly without reserving or mutating it", () => {
    const facts = [{ sourceKey: "maize", eligible: true, stockKg: "1250", reservations: [] }];
    const before = structuredClone(facts);
    expect(availabilityAgainstDemand(facts, "20", "TONNE")).toEqual({
      demandKilograms: "20000", availableKilograms: "1250", shortfallKilograms: "18750", covered: false,
    });
    expect(facts).toEqual(before);
  });
  it("compares only unreserved eligible supply and preserves the smallest shortfall", () => {
    const facts = [{ sourceKey: "maize", eligible: true, stockKg: "1", reservations: [hold("0.000001")] }, { sourceKey: "expired", eligible: false, stockKg: "2", reservations: [] }];
    expect(availabilityAgainstDemand(facts, "1", "KG")).toEqual({
      demandKilograms: "1", availableKilograms: "0.999999", shortfallKilograms: "0.000001", covered: false,
    });
    expect(availabilityAgainstDemand([], "1", "KG").shortfallKilograms).toBe("1");
  });
  it("caps shortfall at zero for equal or surplus supply including large aggregates", () => {
    const facts = ["a", "b"].map(sourceKey => ({ sourceKey, eligible: true, stockKg: "999999999999", reservations: [] }));
    expect(availabilityAgainstDemand(facts, "999999999999", "KG")).toEqual({
      demandKilograms: "999999999999", availableKilograms: "1999999999998", shortfallKilograms: "0", covered: true,
    });
    expect(availabilityAgainstDemand([facts[0]], "999999999999", "KG").covered).toBe(true);
  });
  it("requires a positive, valid demand before comparing supply", () => {
    for (const quantity of ["0", "0.0", "-1", "1.0000001"]) expect(() => availabilityAgainstDemand([], quantity, "KG")).toThrowError(expect.objectContaining({ code: "INVALID_INPUT" }));
    expect(() => availabilityAgainstDemand([], "1", "BAG")).toThrow();
  });
  it("uses the approved Uganda farm day at midnight instead of delaying stock until UTC midnight", () => {
    const rows=[{quantityDelta:"10",occurredOn:"2026-11-25"}];
    expect(minimumConfirmedStock(rows,farmToday(new Date("2026-11-24T20:59:59Z")))).toBe(0n);
    expect(minimumConfirmedStock(rows,farmToday(new Date("2026-11-24T21:00:00Z")))).toBe(10_000_000n);
  });
  it("never backs present availability with future receipts or ignores future commitments", () => {
    const rows=[{quantityDelta:"10",occurredOn:"2026-11-25"},{quantityDelta:"-8",occurredOn:"2026-11-26"},{quantityDelta:"100",occurredOn:"2026-11-27"}];
    expect(minimumConfirmedStock(rows,"2026-11-25")).toBe(2_000_000n);
    expect(minimumConfirmedStock(rows,"2026-11-24")).toBe(0n);
  });

});
