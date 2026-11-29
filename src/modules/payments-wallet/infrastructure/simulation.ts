import "server-only";
import type { Scenario } from "../contracts/payment";
import type { ProviderEvidence, ProviderIntent } from "../contracts/provider";
/** Trusted local test adapter. These observations are synthetic and cannot establish real provider authenticity. */
export async function observeSimulation(intent: ProviderIntent, scenario: Scenario): Promise<ProviderEvidence> {
  if (scenario === "TIMEOUT" || scenario === "MISSING_EVENT") return { verification: "UNAVAILABLE", reason: scenario };
  return { ...intent, verification: "VERIFIED", providerReference: "SIMULATION-" + intent.attemptId, status: scenario === "SUCCESS" ? "SUCCEEDED" : scenario === "UNKNOWN" ? "UNKNOWN" : "FAILED" };
}
