import { z } from "zod";
import { idSchema } from "@/modules/engineering-foundation/contracts/identity";
import { currencySchema } from "@/modules/farm-accounting/contracts/accounting";
import { isNonNegativeDecimal } from "@/modules/farmer-registry/domain/rules";
import { moneyString, moneyUnits } from "@/modules/farm-accounting/domain/money";
import { isCalendarDate } from "@/modules/enterprises-seasons/domain/production";
import { profileBodySchema } from "@/modules/economic-profile/contracts/profile";

export const partnerId = idSchema.transform(value => value.toLowerCase());
export const partnerInstant = z.iso.datetime({ offset: true }).transform(value => new Date(value).toISOString());
export const partnerHash = z.string().regex(/^[a-fA-F0-9]{64}$/).transform(value => value.toLowerCase());
const text = (max: number) => z.string().trim().min(1).max(max);
const money = z.string().refine(value => isNonNegativeDecimal(value, 16, 4), { abort: true }).transform(value => moneyString(moneyUnits(value)));
const positiveMoney = money.refine(value => moneyUnits(value) > 0n);
const day = z.string().refine(isCalendarDate);
export const PARTNER_PRODUCTS = ["INPUT_FINANCING", "EQUIPMENT_FINANCING", "SEASONAL_LOAN", "CROP_INSURANCE", "LIVESTOCK_INSURANCE", "SAVINGS"] as const;
export const partnerProduct = z.enum(PARTNER_PRODUCTS);
export type PartnerProduct = z.output<typeof partnerProduct>;
export const SIMULATED_PARTNER_ID = "a9190001-0000-4000-8000-000000000001";
export const SIMULATED_PARTNER_CODE = "MYFARM_TEST_PARTNER";
export const PARTNER_REVIEW_VERSION = "Q29_SIM_V1";
export const simulatedProducts = ["INPUT_FINANCING", "CROP_INSURANCE"] as const;
export const productLabels: Record<PartnerProduct, string> = {
  INPUT_FINANCING: "Input financing", EQUIPMENT_FINANCING: "Equipment financing", SEASONAL_LOAN: "Seasonal loans",
  CROP_INSURANCE: "Crop insurance", LIVESTOCK_INSURANCE: "Livestock insurance", SAVINGS: "Savings",
};
const fee = z.object({ label: text(80), amount: money }).strict();
const termsBase = { mode: z.literal("SIMULATION"), noRealContract: z.literal(true), currency: currencySchema,
  fees: z.array(fee).min(1).max(20), conditions: z.array(text(500)).min(1).max(12) };
export const partnerTermsSchema = z.discriminatedUnion("kind", [
  z.object({ ...termsBase, kind: z.literal("INPUT_FINANCING"), version: z.literal("SIM_INPUT_V1"), principal: positiveMoney,
    interestAmount: money, repayments: z.array(z.object({ dueOn: day, amount: positiveMoney }).strict()).min(1).max(60) }).strict(),
  z.object({ ...termsBase, kind: z.literal("CROP_INSURANCE"), version: z.literal("SIM_CROP_V1"), premium: positiveMoney,
    coverageLimit: positiveMoney, coveredEvents: z.array(text(500)).min(1).max(12), exclusions: z.array(text(500)).min(1).max(12), claimsProcedure: text(500) }).strict(),
]).superRefine((terms, context) => {
  const fees = terms.fees.reduce((sum, value) => sum + moneyUnits(value.amount), 0n);
  if (terms.kind === "INPUT_FINANCING") {
    if (terms.repayments.reduce((sum, value) => sum + moneyUnits(value.amount), 0n) !== moneyUnits(terms.principal) + moneyUnits(terms.interestAmount) + fees)
      context.addIssue({ code: "custom", message: "Every declared charge must reconcile with the repayment schedule." });
  } else if (fees > moneyUnits(terms.premium)) context.addIssue({ code: "custom", message: "Included fees exceed the total premium." });
});
export type PartnerTerms = z.output<typeof partnerTermsSchema>;
// Identity comes from current authorized repositories. Matching is not authentication or acceptance.
export const offerReviewBindingSchema = z.object({ actorId: partnerId, tenantId: partnerId, farmId: partnerId,
  partnerId, applicationId: partnerId, offerId: partnerId, termsVersion: z.string().min(1).max(100).refine(value => value.trim().length > 0),
  termsHash: partnerHash, expiresAt: partnerInstant }).strict();
export const offerReviewInputSchema = z.object({ current: offerReviewBindingSchema, reviewed: offerReviewBindingSchema, now: partnerInstant }).strict();
export const disclosedProfileSchema = profileBodySchema.partial().required({ title: true, formulaVersion: true, basis: true, asOfDay: true });
export const partnerSubmissionSchema = z.object({ mode: z.literal("SIMULATION"), applicationId: partnerId, partnerId,
  product: partnerProduct, submittedAt: partnerInstant, purpose: text(500), disclosureHash: partnerHash, profile: disclosedProfileSchema }).strict();
export type PartnerSubmission = z.output<typeof partnerSubmissionSchema>;
export const partnerReplySchema = z.object({ mode: z.literal("SIMULATION"), eventId: text(100), applicationId: partnerId, partnerId,
  disclosureHash: partnerHash, expiresAt: partnerInstant, terms: partnerTermsSchema, proof: partnerHash }).strict();
export type PartnerReply = z.output<typeof partnerReplySchema>;
const base = { requestId: partnerId, confirmed: z.literal(true) };
const versioned = { ...base, applicationId: partnerId, expectedVersion: z.int().positive() };
export const partnerCommandSchema = z.discriminatedUnion("type", [
  z.object({ ...base, type: z.literal("SUBMIT"), consentId: partnerId, expectedConsentHash: partnerHash, partnerId, product: partnerProduct }).strict(),
  z.object({ ...versioned, type: z.literal("RETRY") }).strict(),
  z.object({ ...versioned, type: z.literal("ACCEPT"), offerId: partnerId, expectedTermsVersion: z.string().min(1).max(100).refine(value => value.trim().length > 0), expectedTermsHash: partnerHash, expectedExpiresAt: partnerInstant }).strict(),
  z.object({ ...versioned, type: z.literal("DECLINE"), reason: text(500) }).strict(),
  z.object({ ...versioned, type: z.literal("WITHDRAW"), reason: text(500) }).strict(),
  z.object({ ...versioned, type: z.literal("SUPPORT"), note: text(500) }).strict(),
]);
export type PartnerCommand = z.output<typeof partnerCommandSchema>;
export const partnerReadSchema = z.union([
  z.object({ farmId: partnerId, cursor: partnerId.optional(), consentCursor: partnerId.optional() }).strict(),
  z.object({ consentId: partnerId }).strict(),
  z.object({ applicationId: partnerId, cursor: partnerId.optional() }).strict(),
  z.object({ received: z.literal("true"), cursor: partnerId.optional() }).strict(),
]);
export type PartnerRead = z.output<typeof partnerReadSchema>;
export interface PartnerCatalog { id: string; name: string; products: { product: PartnerProduct; label: string; available: boolean }[] }
export interface ApplicationSummary { id: string; product: string; status: string; createdAt: string }
export interface ApplicationConsent { id: string; recipientLabel: string; purpose: string; fields: string[]; expiresAt: string; asOfDay: string }
export type PartnerView =
  | { kind: "FARM"; actorId: string; farmId: string; farmName: string; consents: ApplicationConsent[]; applications: ApplicationSummary[]; nextCursor: string | null; nextConsentCursor: string | null; catalog: PartnerCatalog }
  | { kind: "CONSENT"; actorId: string; farm: { id: string; name: string }; consent: ApplicationConsent; consentHash: string; profile: z.output<typeof disclosedProfileSchema>; catalog: PartnerCatalog }
  | { kind: "RECEIVED"; actorId: string; applications: ApplicationSummary[]; nextCursor: string | null }
  | { kind: "APPLICATION"; actorId: string; owner: boolean; farm: { id: string; name: string } | null; application: ApplicationSummary & { version: number; attempts: number; lastAttemptAt: string | null };
      purpose: string; profile: z.output<typeof disclosedProfileSchema>; offer: { id: string; terms: PartnerTerms; termsHash: string; expiresAt: string; expired: boolean } | null;
      acceptance: { termsHash: string; acceptedAt: string } | null; nextCursor: string | null; events: { id: string; kind: string; createdAt: string; ownerNote: string | null }[] };
