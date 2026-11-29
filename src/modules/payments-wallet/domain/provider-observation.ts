import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { providerEvidenceSchema, providerIntentSchema, type ProviderAssessment } from "../contracts/provider";

/** Pure assessment of trusted adapter evidence. It neither verifies a provider nor posts money or changes state. */
export function assessProviderObservation(intent: unknown, evidence: unknown): ProviderAssessment {
  const expected = providerIntentSchema.safeParse(intent), observed = providerEvidenceSchema.safeParse(evidence);
  if (!expected.success || !observed.success) throw new FoundationError("INVALID_INPUT");
  const result = observed.data;
  if (result.verification === "UNAVAILABLE") return { outcome: "PENDING", reason: result.reason };
  if (result.verification === "UNVERIFIED") return { outcome: "PENDING", reason: "UNVERIFIED" };
  for (const key of ["operationId", "attemptId", "commandId", "adapterId", "kind", "amount", "currency"] as const) {
    if (result[key] !== expected.data[key]) throw new FoundationError("CONFLICT");
  }
  if (result.status === "UNKNOWN") return { outcome: "PENDING", reason: "UNKNOWN_STATUS" };
  return { outcome: result.status === "SUCCEEDED" ? "CONFIRMED_SUCCESS" : "CONFIRMED_FAILURE", providerReference: result.providerReference };
}
