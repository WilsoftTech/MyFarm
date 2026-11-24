import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { quantityUnits } from "@/modules/harvest-inventory/domain/harvest";
import { moneyUnits } from "@/modules/farm-accounting/domain/money";
export const holdMilliseconds = 24 * 60 * 60 * 1000;
export function effectiveStatus(status: string, holdUntil: Date, now: Date): string {
  return status === "RESERVED" && holdUntil <= now ? "EXPIRED" : status;
}
export function activeHold(status: string, holdUntil: Date, now: Date): boolean {
  return ["RESERVED", "COLLECTION", "DISPUTED"].includes(effectiveStatus(status, holdUntil, now));
}
export function measuredQuantity(reserved: string, measured: string, price: string): void {
  const q = quantityUnits(measured);
  if (q <= 0n || q > quantityUnits(reserved) || moneyUnits(price) <= 0n) throw new FoundationError("INVALID_INPUT");
}
