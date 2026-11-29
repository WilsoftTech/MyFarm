import { describe, expect, it } from "vitest";
import { providerIntentSchema, providerEvidenceSchema } from "@/modules/payments-wallet/contracts/provider";
import { assessProviderObservation } from "@/modules/payments-wallet/domain/provider-observation";

const intent = {
  operationId: "a7170001-0000-4000-8000-000000000001",
  attemptId: "a7170001-0000-4000-8000-000000000002",
  commandId: "a7170001-0000-4000-8000-000000000003",
  adapterId: "synthetic-fixture", kind: "PAYMENT", amount: "100000", currency: "UGX",
};
const verified = { ...intent, verification: "VERIFIED", providerReference: "fixture-reference", status: "SUCCEEDED" };

describe("Phase 17 provider-independent evidence assessment", () => {
  it.each(["PAYMENT", "PAYOUT", "SETTLEMENT", "REFUND"])("assesses verified %s evidence without posting or interpreting wallet policy", kind => {
    const expected = { ...intent, kind }, observation = { ...verified, kind };
    expect(assessProviderObservation(expected, observation)).toEqual({ outcome: "CONFIRMED_SUCCESS", providerReference: "fixture-reference" });
    expect(assessProviderObservation(expected, { ...observation, status: "FAILED" })).toEqual({ outcome: "CONFIRMED_FAILURE", providerReference: "fixture-reference" });
    expect(assessProviderObservation(expected, { ...observation, status: "UNKNOWN" })).toEqual({ outcome: "PENDING", reason: "UNKNOWN_STATUS" });
  });
  it.each(["TIMEOUT", "MISSING_EVENT", "PROVIDER_UNAVAILABLE"])("%s remains pending instead of becoming an assumed decline or success", reason => {
    expect(assessProviderObservation(intent, { verification: "UNAVAILABLE", reason })).toEqual({ outcome: "PENDING", reason });
  });
  it("cannot treat unverified evidence as confirmation", () => {
    expect(assessProviderObservation(intent, { verification: "UNVERIFIED" })).toEqual({ outcome: "PENDING", reason: "UNVERIFIED" });
    expect(providerEvidenceSchema.safeParse({ ...verified, verification: "UNVERIFIED" }).success).toBe(false);
    expect(providerEvidenceSchema.safeParse({ ...verified, verification: true }).success).toBe(false);
  });
  it.each([
    ["operationId", "a7170001-0000-4000-8000-000000000099"],
    ["attemptId", "a7170001-0000-4000-8000-000000000099"],
    ["commandId", "a7170001-0000-4000-8000-000000000099"],
    ["adapterId", "another-adapter"], ["kind", "PAYOUT"], ["amount", "100000.0001"], ["currency", "USD"],
  ])("refuses a verified observation for a different %s", (key, value) => {
    expect(() => assessProviderObservation(intent, { ...verified, [key]: value })).toThrow(expect.objectContaining({ code: "CONFLICT" }));
  });
  it("does not overlook mismatched identity when the provider outcome is unknown", () => {
    expect(() => assessProviderObservation(intent, { ...verified, amount: "99999", status: "UNKNOWN" })).toThrow(expect.objectContaining({ code: "CONFLICT" }));
  });
  it("compares canonical UUIDs, currency and exact decimal representations", () => {
    expect(assessProviderObservation(intent, { ...verified, operationId: intent.operationId.toUpperCase(), amount: "0100000.0000", currency: "ugx" }).outcome).toBe("CONFIRMED_SUCCESS");
  });
  it("preserves precision at the approved numeric boundary", () => {
    const amount = "9999999999999999.9999";
    expect(assessProviderObservation({ ...intent, amount }, { ...verified, amount }).outcome).toBe("CONFIRMED_SUCCESS");
    expect(() => assessProviderObservation({ ...intent, amount }, { ...verified, amount: "9999999999999999.9998" })).toThrow(expect.objectContaining({ code: "CONFLICT" }));
  });
  it.each(["0", "-1", "0.00001", "10000000000000000", "1e5", "100,000", Infinity, NaN, 0.1])("rejects invalid or imprecise amount %s", amount => {
    expect(providerIntentSchema.safeParse({ ...intent, amount }).success).toBe(false);
  });
  it.each(["userId", "tenantId", "farmId", "role", "balance", "verified"])("rejects a caller-supplied %s authority claim", key => {
    expect(providerIntentSchema.safeParse({ ...intent, [key]: "forged" }).success).toBe(false);
  });
  it("rejects malformed, unsupported or unbound evidence", () => {
    for (const input of [null, {}, { ...verified, status: "PAID" }, { ...verified, providerReference: "" }, { ...verified, attemptId: "guessed" }, { ...verified, currency: "XXX?" }]) {
      expect(() => assessProviderObservation(intent, input)).toThrow(expect.objectContaining({ code: "INVALID_INPUT" }));
    }
  });
});
