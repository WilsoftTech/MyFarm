import { z } from "zod";
import { idSchema } from "@/modules/engineering-foundation/contracts/identity";
import { isCalendarDate } from "@/modules/enterprises-seasons/domain/production";

const id = idSchema.transform(value => value.toLowerCase());
const date = z.string().refine(isCalendarDate, "Use a valid calendar date.");
/** Source references are supplied by an authorized repository, not accepted as an access grant. */
export const economicEvidenceSchema = z.object({
  kind: z.enum(["ACCOUNTING_RECORD", "HARVEST", "PRODUCTION_EVENT", "SEASON", "CROP_CYCLE"]),
  id,
  farmId: id,
  recordedOn: date,
}).strict();

/** Explicit boundaries only: this contract does not choose an annual reporting policy. */
export const economicCoverageInputSchema = z.object({
  farmId: id,
  from: date,
  through: date,
  asOf: date,
  evidence: z.array(economicEvidenceSchema).max(10_000),
}).strict().refine(value => value.from <= value.through && value.through <= value.asOf, {
  message: "Use an ordered window ending no later than its as-of date.", path: ["through"],
});

export type EconomicEvidence = z.output<typeof economicEvidenceSchema>;
export interface RecordedCoverage {
  from: string;
  through: string;
  asOf: string;
  recordCount: number;
  firstRecordedOn: string | null;
  lastRecordedOn: string | null;
  completeness: "NOT_VERIFIED";
  reason: "NO_RECORDS" | "RECORDED_ROWS_ONLY";
}
