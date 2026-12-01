import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { economicCoverageInputSchema, type RecordedCoverage } from "../contracts/provenance";

/** Counts source evidence in an explicit window; record presence never proves complete history. */
export function assessRecordedCoverage(input: unknown): RecordedCoverage {
  const parsed = economicCoverageInputSchema.safeParse(input);
  if (!parsed.success) throw new FoundationError("INVALID_INPUT");
  const { farmId, from, through, asOf, evidence } = parsed.data;
  const identities = new Set<string>();
  let recordCount = 0, firstRecordedOn: string | null = null, lastRecordedOn: string | null = null;
  for (const row of evidence) {
    if (row.farmId !== farmId) throw new FoundationError("CONFLICT");
    const key = row.kind + ":" + row.id;
    if (identities.has(key) || row.recordedOn > asOf) throw new FoundationError("CONFLICT");
    identities.add(key);
    if (row.recordedOn < from || row.recordedOn > through) continue;
    recordCount++;
    if (firstRecordedOn === null || row.recordedOn < firstRecordedOn) firstRecordedOn = row.recordedOn;
    if (lastRecordedOn === null || row.recordedOn > lastRecordedOn) lastRecordedOn = row.recordedOn;
  }
  return { from, through, asOf, recordCount, firstRecordedOn, lastRecordedOn,
    completeness: "NOT_VERIFIED", reason: recordCount ? "RECORDED_ROWS_ONLY" : "NO_RECORDS" };
}
