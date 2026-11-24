import { z } from "zod";
import { idSchema } from "@/modules/engineering-foundation/contracts/identity";
import { isNonNegativeDecimal } from "@/modules/farmer-registry/domain/rules";

// KG uses the existing numeric(18,6) stock precision. One precision unit
// is 0.000001 kg = 0.000000001 tonnes; conversion must not round it away.
export const marketUnitSchema = z.enum(["KG", "TONNE"]);
export const marketQuantitySchema = z.object({
  quantity: z.string(), unit: marketUnitSchema,
}).strict().refine(value => value.unit === "KG"
  ? isNonNegativeDecimal(value.quantity, 12, 6)
  : isNonNegativeDecimal(value.quantity, 9, 9), "Use an exact supported quantity.");

export const activeReservationFactSchema = z.object({
  id: idSchema.transform(value => value.toLowerCase()),
  quantityKg: z.string().refine(value => isNonNegativeDecimal(value, 12, 6)),
}).strict();
export type ActiveReservationFact = z.infer<typeof activeReservationFactSchema>;
export const availabilityFactSchema = z.object({
  // A server-derived stock-bucket identity, not an offer ID. Multiple offers
  // against one bucket must never turn the same physical stock into extra supply.
  sourceKey: z.string().min(1).max(240),
  eligible: z.boolean(),
  stockKg: z.string().refine(value => isNonNegativeDecimal(value, 12, 6)),
  reservations: z.array(activeReservationFactSchema).max(10_000),
}).strict();
export const availabilityFactsSchema = z.array(availabilityFactSchema).max(10_000);
export type AvailabilityFact = z.infer<typeof availabilityFactSchema>;
