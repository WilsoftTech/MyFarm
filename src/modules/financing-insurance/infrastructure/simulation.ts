import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { partnerReplySchema, partnerSubmissionSchema, partnerTermsSchema, type PartnerReply, type PartnerSubmission } from "../contracts/partner";
import type { PartnerAdapter } from "../application/partners";
import { farmToday } from "@/modules/farm-activities/domain/activity";
// Public test key, never a real partner credential. No public webhook accepts this proof.
const testKey = "myfarm-local-synthetic-partner-only";
export function syntheticProof(value: unknown) { return createHmac("sha256", testKey).update(JSON.stringify(value)).digest("hex"); }
export function syntheticOffer(input: PartnerSubmission): PartnerReply {
  const s = partnerSubmissionSchema.parse(input), created = new Date(s.submittedAt);
  // Explicit local provider fixture: its offers expire 24 hours after submission. Not a live/default policy.
  const expiresAt = new Date(created.getTime() + 86400000).toISOString(), dueOn = farmToday(new Date(created.getTime() + 30 * 86400000));
  const base = { mode: "SIMULATION", noRealContract: true, currency: "UGX", conditions: ["Synthetic example only. No money is advanced, no debt is created and no insurance is bound."] };
  const terms = partnerTermsSchema.parse(s.product === "INPUT_FINANCING"
    ? { ...base, kind: s.product, version: "SIM_INPUT_V1", principal: "100000", interestAmount: "0", fees: [{ label: "Demonstration service fee", amount: "1000" }], repayments: [{ dueOn, amount: "101000" }] }
    : s.product === "CROP_INSURANCE" ? { ...base, kind: s.product, version: "SIM_CROP_V1", premium: "2000", coverageLimit: "100000", fees: [{ label: "Other demonstration charges included in premium", amount: "0" }],
      coveredEvents: ["A fictional crop-loss scenario for testing only."], exclusions: ["All real-world losses. This example provides no actual cover."], claimsProcedure: "Record a local support note for this synthetic exercise. No real insurer receives a claim." } : null);
  const reply = { mode: "SIMULATION", eventId: "SIM_OFFER_" + s.applicationId, applicationId: s.applicationId, partnerId: s.partnerId, disclosureHash: s.disclosureHash, expiresAt, terms };
  return partnerReplySchema.parse({ ...reply, proof: syntheticProof(reply) });
}
export const syntheticPartner: PartnerAdapter = {
  submit: async submission => syntheticOffer(submission),
  verify(submission, input) {
    const parsed = partnerReplySchema.safeParse(input);
    if (!parsed.success) throw new FoundationError("UNAVAILABLE");
    const { proof, ...reply } = parsed.data, expected = syntheticProof(reply);
    if (!timingSafeEqual(Buffer.from(proof, "hex"), Buffer.from(expected, "hex")) || reply.applicationId !== submission.applicationId || reply.partnerId !== submission.partnerId || reply.disclosureHash !== submission.disclosureHash || reply.terms.kind !== submission.product || reply.expiresAt <= submission.submittedAt)
      throw new FoundationError("UNAVAILABLE");
    return parsed.data;
  },
};
