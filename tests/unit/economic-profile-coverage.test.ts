import { describe, expect, it } from "vitest";
import { assessRecordedCoverage } from "@/modules/economic-profile/domain/coverage";
import { economicEvidenceSchema } from "@/modules/economic-profile/contracts/provenance";

const farmId = "a8180001-0000-4000-8000-000000000001";
const row = (recordedOn = "2026-06-15") => ({ kind: "ACCOUNTING_RECORD", id: crypto.randomUUID(), farmId, recordedOn });
const input = () => ({ farmId, from: "2026-01-01", through: "2026-11-30", asOf: "2026-11-30", evidence: [row()] });

describe("Farm Economic Profile recorded coverage", () => {
  it("keeps absent evidence unknown instead of fabricating economic history", () => {
    expect(assessRecordedCoverage({ ...input(), evidence: [] })).toMatchObject({
      recordCount: 0, firstRecordedOn: null, lastRecordedOn: null, completeness: "NOT_VERIFIED", reason: "NO_RECORDS",
    });
  });
  it("does not turn records at both year boundaries into a complete or verified operating year", () => {
    expect(assessRecordedCoverage({ ...input(), through: "2026-12-31", asOf: "2026-12-31", evidence: [row("2026-01-01"), row("2026-12-31")] })).toMatchObject({
      recordCount: 2, firstRecordedOn: "2026-01-01", lastRecordedOn: "2026-12-31", completeness: "NOT_VERIFIED", reason: "RECORDED_ROWS_ONLY",
    });
  });
  it("retains inclusive explicit boundaries without annualizing a partial year", () => {
    const result = assessRecordedCoverage({ ...input(), evidence: [row("2025-12-31"), row("2026-01-01"), row("2026-11-30")] });
    expect(result).toEqual({ from: "2026-01-01", through: "2026-11-30", asOf: "2026-11-30", recordCount: 2,
      firstRecordedOn: "2026-01-01", lastRecordedOn: "2026-11-30", completeness: "NOT_VERIFIED", reason: "RECORDED_ROWS_ONLY" });
  });
  it("is reproducible regardless of source row order", () => {
    const data = { ...input(), evidence: [row("2026-11-30"), row("2026-02-01"), row("2026-06-15")] };
    expect(assessRecordedCoverage(data)).toEqual(assessRecordedCoverage({ ...data, evidence: [...data.evidence].reverse() }));
  });
  it("canonicalizes UUIDs before comparing scope and duplicate identity", () => {
    const evidence = row();
    expect(assessRecordedCoverage({ ...input(), farmId: farmId.toUpperCase(), evidence: [evidence] }).recordCount).toBe(1);
    expect(() => assessRecordedCoverage({ ...input(), evidence: [evidence, { ...evidence, id: evidence.id.toUpperCase() }] })).toThrow();
  });
  it("rejects another farm even when its row falls outside the reporting window", () => {
    expect(() => assessRecordedCoverage({ ...input(), evidence: [{ ...row("2025-01-01"), farmId: crypto.randomUUID() }] })).toThrow();
  });
  it("rejects duplicate identities with altered dates rather than double-counting", () => {
    const evidence = row();
    expect(() => assessRecordedCoverage({ ...input(), evidence: [evidence, { ...evidence, recordedOn: "2026-07-01" }] })).toThrow();
  });
  it("does not accept future source dates in an as-of view", () => {
    expect(() => assessRecordedCoverage({ ...input(), evidence: [row("2026-12-01")] })).toThrow();
  });
  it.each(["PAYMENT_OPERATION", "WALLET_ENTRY", "PROVIDER_EVENT", "CREDIT_SCORE", "REPAYMENT", "VERIFIED_YEARS"])("rejects unsupported evidence %s", kind => {
    expect(economicEvidenceSchema.safeParse({ ...row(), kind }).success).toBe(false);
  });
  it.each(["2026-02-29", "2026-13-01", "2026-01-01T00:00:00Z", "guess"])("rejects invalid source date %s", recordedOn => {
    expect(() => assessRecordedCoverage({ ...input(), evidence: [row(recordedOn)] })).toThrow();
  });
  it.each([{ from: "2027-01-01" }, { through: "2026-12-31" }, { asOf: "2025-12-31" }, { completeness: "COMPLETE" }])("rejects invalid boundaries or claimed completeness %j", extra => {
    expect(() => assessRecordedCoverage({ ...input(), ...extra })).toThrow();
  });
  it("rejects authority and sample-value claims in source references", () => {
    for (const extra of [{ tenantId: crypto.randomUUID() }, { verified: true }, { yearsOperating: 5 }, { revenue: "18200000" }])
      expect(economicEvidenceSchema.safeParse({ ...row(), ...extra }).success).toBe(false);
  });
  it("refuses oversized evidence sets instead of returning a truncated count", () => {
    expect(() => assessRecordedCoverage({ ...input(), evidence: Array.from({ length: 10_001 }, () => row()) })).toThrow();
  });
});
