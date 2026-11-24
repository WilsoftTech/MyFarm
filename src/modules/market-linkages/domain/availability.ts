import { signedQuantityUnits } from "@/modules/harvest-inventory/domain/stock";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { quantityString, quantityUnits } from "@/modules/harvest-inventory/domain/harvest";
import { activeReservationFactSchema, availabilityFactsSchema, marketQuantitySchema } from "../contracts/availability";

const microKgPerTonne = 1_000_000_000n;
function tonnesString(units: bigint): string {
  const fraction = (units % microKgPerTonne).toString().padStart(9, "0").replace(/0+$/, "");
  return (units / microKgPerTonne).toString() + (fraction ? "." + fraction : "");
}
/** Exact conversion only. Publication, grade eligibility and reservation expiry
 * policies are separate; this function never authorizes an offer or a sale.
 */
export function marketQuantityKg(quantity: unknown, unit: unknown): string {
  const parsed = marketQuantitySchema.safeParse({ quantity, unit });
  if (!parsed.success) throw new FoundationError("INVALID_INPUT");
  if (parsed.data.unit === "KG") return quantityString(quantityUnits(parsed.data.quantity));
  const [whole, fraction = ""] = parsed.data.quantity.split(".");
  const units = BigInt(whole) * microKgPerTonne + BigInt(fraction.padEnd(9, "0"));
  const kilograms = quantityString(units);
  quantityUnits(kilograms); // Same storage overflow/precision contract as existing farm stock.
  return kilograms;
}
export function kilogramsAsTonnes(kilograms: string): string {
  return tonnesString(quantityUnits(kilograms));
}
/** Caller must load current active holds with trusted server authority. No
 * duration, expiry, dispute release or order-acceptance policy is inferred here.
 */
export function unreservedKilograms(stockKg: string, input: unknown): string {
  const parsed = activeReservationFactSchema.array().max(10_000).safeParse(input);
  if (!parsed.success) throw new FoundationError("INVALID_INPUT");
  const stock = quantityUnits(stockKg), seen = new Map<string, bigint>();
  for (const row of parsed.data) {
    const units = quantityUnits(row.quantityKg);
    if (units <= 0n) throw new FoundationError("INVALID_INPUT");
    const prior = seen.get(row.id);
    if (prior !== undefined && prior !== units) throw new FoundationError("CONFLICT");
    seen.set(row.id, units);
  }
  const reserved = [...seen.values()].reduce((sum, value) => sum + value, 0n);
  if (reserved > stock) throw new FoundationError("CONFLICT");
  return quantityString(stock - reserved);
}
/** Pure bounded projection, never an authorization boundary. The future service
 * must authenticate, load only permitted publications and determine eligibility.
 * Duplicate stock buckets fail closed instead of double-counting multiple offers.
 */
function availableUnits(input: unknown): { units: bigint; sources: number } {
  const parsed = availabilityFactsSchema.safeParse(input);
  if (!parsed.success) throw new FoundationError("INVALID_INPUT");
  const seen = new Set<string>(); let units = 0n, sources = 0;
  for (const row of parsed.data) {
    if (seen.has(row.sourceKey)) throw new FoundationError("CONFLICT");
    seen.add(row.sourceKey);
    if (!row.eligible) continue;
    const free = quantityUnits(unreservedKilograms(row.stockKg, row.reservations));
    if (free > 0n) { units += free; sources++; }
  }
  return { units, sources };
}
export function aggregateAvailableKilograms(input: unknown): { kilograms: string; tonnes: string; sources: number } {
  const { units, sources } = availableUnits(input);
  // Aggregated report totals can exceed one stored row's numeric(18,6) range.
  return { kilograms: quantityString(units), tonnes: tonnesString(units), sources };
}

/** Read-only demand comparison; never allocates or reserves the supplied stock.
 * Eligibility and authorization remain the caller's responsibility as above.
 */
export function availabilityAgainstDemand(input: unknown, quantity: unknown, unit: unknown): {
  demandKilograms: string; availableKilograms: string; shortfallKilograms: string; covered: boolean;
} {
  const demandKilograms = marketQuantityKg(quantity, unit);
  const demand = quantityUnits(demandKilograms);
  if (demand === 0n) throw new FoundationError("INVALID_INPUT");
  const { units: supply } = availableUnits(input);
  return {
    demandKilograms, availableKilograms: quantityString(supply),
    shortfallKilograms: quantityString(demand > supply ? demand - supply : 0n),
    covered: supply >= demand,
  };
}

/** Current/future closing stock that can back a present hold. Future receipts
 * cannot back current availability; calendar-day policy belongs to the caller. */
export function minimumConfirmedStock(rows: { quantityDelta: string; occurredOn: string }[], today: string): bigint {
  const days = new Map<string, bigint>();
  for (const row of rows) days.set(row.occurredOn, (days.get(row.occurredOn) ?? 0n) + signedQuantityUnits(row.quantityDelta));
  let total = 0n;
  for (const day of [...days.keys()].filter(d => d <= today).sort()) total += days.get(day)!;
  let minimum = total;
  for (const day of [...days.keys()].filter(d => d > today).sort()) { total += days.get(day)!; if (total < minimum) minimum = total; }
  return minimum;
}
