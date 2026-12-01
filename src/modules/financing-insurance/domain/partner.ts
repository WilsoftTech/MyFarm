import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { PARTNER_PRODUCTS, PARTNER_REVIEW_VERSION, SIMULATED_PARTNER_CODE, SIMULATED_PARTNER_ID, offerReviewInputSchema, productLabels, simulatedProducts, type PartnerCatalog } from "../contracts/partner";

/** Only compares frozen review references. No disclosure, authorization or contract effect. */
export function matchOfferReview(input: unknown) {
  const parsed = offerReviewInputSchema.safeParse(input);
  if (!parsed.success) throw new FoundationError("INVALID_INPUT");
  const { current, reviewed, now } = parsed.data;
  for (const key of ["actorId", "tenantId", "farmId", "partnerId", "applicationId", "offerId"] as const)
    if (current[key] !== reviewed[key]) throw new FoundationError("FORBIDDEN");
  if (current.termsVersion !== reviewed.termsVersion || current.termsHash !== reviewed.termsHash || current.expiresAt !== reviewed.expiresAt || current.expiresAt <= now)
    throw new FoundationError("CONFLICT");
  return current;
}
export function partnerCatalog(partner: { id: string; code: string; name: string; status: string; reviewVersion: string; capabilities: string[] }): PartnerCatalog {
  const reviewed = partner.id === SIMULATED_PARTNER_ID && partner.code === SIMULATED_PARTNER_CODE && partner.status === "SIMULATION" && partner.reviewVersion === PARTNER_REVIEW_VERSION;
  return { id: partner.id, name: partner.name, products: PARTNER_PRODUCTS.map(product => ({ product, label: productLabels[product],
    available: reviewed && simulatedProducts.some(value => value === product) && partner.capabilities.includes(product) })) };
}
