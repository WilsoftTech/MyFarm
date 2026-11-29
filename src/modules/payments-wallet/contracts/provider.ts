import { z } from "zod";
import { idSchema } from "@/modules/engineering-foundation/contracts/identity";
import { amountSchema, currencySchema } from "@/modules/farm-accounting/contracts/accounting";

const id = idSchema.transform(value => value.toLowerCase());
export const paymentOperationKindSchema = z.enum(["PAYMENT", "PAYOUT", "SETTLEMENT", "REFUND"]);

/** Expected server-owned identity, not a public payment command or authorization proof. */
export const providerIntentSchema = z.object({
  operationId: id,
  attemptId: id,
  commandId: id,
  adapterId: z.string().trim().min(1).max(80),
  kind: paymentOperationKindSchema,
  amount: amountSchema,
  currency: currencySchema,
}).strict();

/** VERIFIED is supplied only by a trusted verification adapter, never by a browser/webhook body. */
export const providerEvidenceSchema = z.discriminatedUnion("verification", [
  providerIntentSchema.extend({
    verification: z.literal("VERIFIED"),
    providerReference: z.string().trim().min(1).max(200),
    status: z.enum(["SUCCEEDED", "FAILED", "UNKNOWN"]),
  }).strict(),
  z.object({ verification: z.literal("UNVERIFIED") }).strict(),
  z.object({
    verification: z.literal("UNAVAILABLE"),
    reason: z.enum(["TIMEOUT", "MISSING_EVENT", "PROVIDER_UNAVAILABLE"]),
  }).strict(),
]);

export type ProviderIntent = z.output<typeof providerIntentSchema>;
export type ProviderEvidence = z.output<typeof providerEvidenceSchema>;
export type ProviderAssessment =
  | { outcome: "PENDING"; reason: "TIMEOUT" | "MISSING_EVENT" | "PROVIDER_UNAVAILABLE" | "UNVERIFIED" | "UNKNOWN_STATUS" }
  | { outcome: "CONFIRMED_SUCCESS" | "CONFIRMED_FAILURE"; providerReference: string };

/** Future server adapter must verify authenticity and bind evidence to the expected attempt. */
export interface ProviderObservationPort {
  observe(intent: ProviderIntent): Promise<ProviderEvidence>;
}
