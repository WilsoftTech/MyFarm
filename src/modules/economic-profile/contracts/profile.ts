import { z } from "zod";
import { idSchema } from "@/modules/engineering-foundation/contracts/identity";
import { isCalendarDate } from "@/modules/enterprises-seasons/domain/production";
import { amountSchema, currencySchema } from "@/modules/farm-accounting/contracts/accounting";
import { ACCOUNTING_RECORD_KINDS } from "@/modules/farm-accounting/domain/accounting";
export const profileId = idSchema.transform(v => v.toLowerCase());
export const profileDate = z.string().refine(isCalendarDate);
export const PROFILE_FIELDS = ["HISTORY", "FINANCES", "PRODUCTION", "TRANSACTIONS", "REPAYMENT", "COVERAGE"] as const;
export const profileFields = z.array(z.enum(PROFILE_FIELDS)).min(1).max(PROFILE_FIELDS.length)
  .refine(values => new Set(values).size === values.length).transform(values => [...values].sort());
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const base = { requestId: profileId, confirmed: z.literal(true) };
export const profileCommandSchema = z.discriminatedUnion("type", [
  z.object({ ...base, type: z.literal("BUILD"), farmId: profileId, expectedAsOfDay: profileDate }).strict(),
  z.object({ ...base, type: z.literal("GRANT"), snapshotId: profileId, expectedContentHash: hash, recipientId: profileId,
    recipientLabel: z.string().trim().min(1).max(80), purpose: z.string().trim().min(1).max(500), fields: profileFields,
    expiresAt: z.iso.datetime({ offset: true }).transform(v => new Date(v).toISOString()) }).strict(),
  z.object({ ...base, type: z.literal("REVOKE"), consentId: profileId, expectedVersion: z.int().positive() }).strict(),
]);
export const profileReadSchema = z.union([
  z.object({ farmId: profileId, cursor: profileId.optional() }).strict(),
  z.object({ snapshotId: profileId, cursor: profileId.optional() }).strict(),
  z.object({ shareId: profileId }).strict(),
  z.object({ received: z.literal("true"), cursor: profileId.optional() }).strict(),
]);
const quantity = z.string().regex(/^\d{1,30}(?:\.\d{1,6})?$/);
const version = z.int().positive();
export const profileFactsSchema = z.object({
  farmId: profileId, farmName: z.string().min(1).max(120), asOfDay: profileDate,
  records: z.array(z.object({ recordId: profileId, kind: z.enum(ACCOUNTING_RECORD_KINDS), amount: amountSchema, currency: currencySchema,
    occurredOn: profileDate, status: z.enum(["POSTED", "REVERSED"]), enterpriseId: profileId.nullable(), seasonId: profileId.nullable(), version }).strict()).max(10000),
  seasons: z.array(z.object({ id: profileId, label: z.string(), startDate: profileDate, endDate: profileDate.nullable(), status: z.enum(["ACTIVE", "CLOSED"]), version }).strict()).max(10000),
  cycles: z.array(z.object({ id: profileId, enterpriseId: profileId, seasonId: profileId, cropId: profileId, cropName: z.string(),
    plantingDate: profileDate, areaPlanted: quantity, areaUnit: z.enum(["ACRE", "HECTARE", "SQUARE_METRE"]), status: z.enum(["ACTIVE", "CLOSED"]), version }).strict()).max(10000),
  harvests: z.array(z.object({ id: profileId, cycleId: profileId, occurredOn: profileDate, quantity, lossQuantity: quantity, version }).strict()).max(10000),
  operations: z.array(z.object({ id: profileId, type: z.enum(["LOSS", "REVERSE"]), targetType: z.string().nullable(), targetId: profileId.nullable(), cycleId: profileId.nullable(), quantity, occurredOn: profileDate, version }).strict()).max(10000),
  production: z.array(z.object({ id: profileId, type: z.string(), quantity, unit: z.string(), occurredOn: profileDate, version }).strict()).max(10000),
}).strict();
const metric = z.union([z.object({ status: z.literal("AVAILABLE"), value: z.string() }).strict(),
  z.object({ status: z.literal("UNAVAILABLE"), reason: z.string() }).strict()]);
const unknown = z.object({ status: z.literal("UNKNOWN"), reason: z.string() }).strict();
export const profileBodySchema = z.object({
  title: z.literal("Farm Economic Profile"), formulaVersion: z.literal("P18_V1"), basis: z.literal("ACCRUAL"), asOfDay: profileDate,
  history: z.object({ farmName: z.string(), operatingYears: unknown, recordedSeasons: z.array(z.object({ label: z.string(), startDate: profileDate, endDate: profileDate.nullable(), status: z.string() }).strict()) }).strict(),
  finances: z.object({ averageAnnualRevenue: unknown, averageMargin: unknown, periods: z.array(z.object({ label: z.string(), from: profileDate, through: profileDate, period: z.enum(["COMPLETED_CALENDAR_YEAR", "YEAR_TO_DATE"]), coverage: z.literal("NOT_VERIFIED"), recordCount: z.int().nonnegative(),
    currencies: z.array(z.object({ currency: currencySchema, revenue: z.string(), expenses: z.string(), directCosts: z.string(), grossMargin: z.string(), recordedSurplus: z.string(), surplusMargin: metric }).strict()) }).strict()) }).strict(),
  production: z.object({ scope: z.literal("WHOLE_RECORDED_CYCLES"), consistency: unknown, cycles: z.array(z.object({ crop: z.string(), season: z.string(), plantedOn: profileDate, soFar: z.boolean(), harvestedKg: z.string(), keptKg: z.string(), acres: metric, yieldPerAcre: metric }).strict()), observations: z.array(z.object({ type: z.string(), unit: z.string(), quantity: z.string(), records: z.int().positive() }).strict()) }).strict(),
  transactions: z.object({ assessment: z.literal("NOT_SCORED"), periods: z.array(z.object({ label: z.string(), records: z.int().nonnegative(), firstRecordedOn: profileDate.nullable(), lastRecordedOn: profileDate.nullable() }).strict()) }).strict(),
  repayment: unknown,
  coverage: z.object({ from: profileDate, through: profileDate, asOf: profileDate, recordCount: z.int().nonnegative(), firstRecordedOn: profileDate.nullable(), lastRecordedOn: profileDate.nullable(), completeness: z.literal("NOT_VERIFIED"), reason: z.enum(["NO_RECORDS", "RECORDED_ROWS_ONLY"]) }).strict(),
}).strict();
export type ProfileFacts = z.output<typeof profileFactsSchema>;
export type ProfileBody = z.output<typeof profileBodySchema>;
export type ProfileCommand = z.output<typeof profileCommandSchema>;
export type ProfileRead = z.output<typeof profileReadSchema>;
export type ProfileField = typeof PROFILE_FIELDS[number];
export interface SnapshotSummary { id: string; createdAt: string; asOfDay: string; contentHash: string }
export interface ConsentView { id: string; recipientLabel: string; purpose: string; fields: ProfileField[]; expiresAt: string; revokedAt: string | null; version: number }
export type ProfileView =
  | { kind: "FARM"; actorId: string; farmId: string; farmName: string; asOfDay: string; snapshots: SnapshotSummary[]; nextCursor: string | null }
  | { kind: "SNAPSHOT"; actorId: string; snapshot: SnapshotSummary; body: ProfileBody; sourceHash: string; sourceCheckpoint: string; consents: ConsentView[]; nextCursor: string | null }
  | { kind: "SHARED"; actorId: string; consentId: string; purpose: string; expiresAt: string; profile: ReturnType<typeof import("../domain/profile").discloseProfile> }
  | { kind: "RECEIVED"; actorId: string; shares: { id: string; purpose: string; expiresAt: string }[]; nextCursor: string | null };
