import { describe, expect, it } from "vitest";
import { interpret, needsReview, type VisionResult } from "@/modules/image-intelligence/domain/assessment";
import { KNOWLEDGE, CONFIRMATION_NOTICE, SYNTHETIC_CONTENT_NOTICE } from "@/modules/image-intelligence/domain/knowledge";
import { simulatedVision, SIM_FIXTURES } from "@/modules/image-intelligence/infrastructure/simulated-vision";

const MAIZE = "f4030005-0000-4000-8000-000000000001", COFFEE = "f4030005-0000-4000-8000-000000000002", CASSAVA = "f4030011-0000-4000-8000-000000000003", CHICKEN = "f4030008-0000-4000-8000-000000000004", DUCK = "f4030008-0000-4000-8000-000000000003";
/** Mirrors the seeded SIM_KNOWLEDGE_2026_12_09 coverage rows (checked against the database in the integration suite). */
const COVERAGE: Record<string, string[]> = {
  [`LEAF:${MAIZE}`]: ["CHEWING_DAMAGE", "LEAF_SPOTS", "LEAF_YELLOWING", "RUST_LIKE_SPOTS"], [`LEAF:${COFFEE}`]: ["LEAF_SPOTS", "RUST_LIKE_SPOTS"],
  [`PLANT:${MAIZE}`]: ["LEAF_YELLOWING", "WILTING"], ["FRUIT:f4030011-0000-4000-8000-000000000011"]: ["FRUIT_ROT"], [`ANIMAL:${CHICKEN}`]: ["BIRD_BREATHING_SIGNS"],
};
const cover = (subject: string, id: string) => COVERAGE[`${subject}:${id}`] ?? [];
const ok = (...candidates: [string, number][]): VisionResult => ({ status: "OK", candidates: candidates.map(([conditionId, score]) => ({ conditionId, score })) });
describe("MYF-P20-AC002 rules (T004): uncertainty, versions and escalation", () => {
  it("shows possible conditions only as qualitative bands, never a score, with catalog risk", () => {
    const r = interpret("LEAF", cover("LEAF", MAIZE), [], ok(["LEAF_SPOTS", 0.82], ["RUST_LIKE_SPOTS", 0.41], ["CHEWING_DAMAGE", 0.12]));
    expect(r).toEqual({ outcome: "POSSIBLE_CONDITIONS", reason: null, riskClass: "ELEVATED", reviewRecommended: false,
      candidates: [{ conditionId: "LEAF_SPOTS", name: "Leaf spots", band: "HIGHER", risk: "LOW" }, { conditionId: "RUST_LIKE_SPOTS", name: "Rust-coloured powdery spots", band: "LOW", risk: "ELEVATED" }] });
    expect(JSON.stringify(r)).not.toMatch(/0\.\d|score|confirm|diagnos/i);
  });
  it("false-confidence corpus: overconfident, unknown, out-of-range, wrong-subject and wrong-crop outputs never become a result", () => {
    const corpus: [string, string, VisionResult][] = [
      ["LEAF", MAIZE, ok(["MIRACLE_BLIGHT", 0.99])],
      ["LEAF", MAIZE, ok(["LEAF_SPOTS", 1.5], ["LEAF_SPOTS", -0.2], ["LEAF_SPOTS", Number.NaN])],
      ["FRUIT", "f4030011-0000-4000-8000-000000000011", ok(["LEAF_SPOTS", 0.97])],
      ["LEAF", COFFEE, ok(["CHEWING_DAMAGE", 0.95])],
      ["ANIMAL", CHICKEN, ok(["LEAF_SPOTS", 0.99])],
      ["LEAF", MAIZE, { status: "OK", candidates: [{ conditionId: "LEAF_SPOTS", score: "0.9" as unknown as number }] }],
      ["LEAF", MAIZE, { status: "OK" } as unknown as VisionResult],
    ];
    for (const [subject, crop, vision] of corpus) expect(interpret(subject as "LEAF", cover(subject, crop), [], vision)).toEqual({ outcome: "CANNOT_TELL", reason: "NOT_RECOGNIZED", candidates: [], riskClass: "UNKNOWN", reviewRecommended: true });
  });
  it("low confidence and unrecognized photos say we can't tell and recommend a reviewer", () => {
    expect(interpret("LEAF", cover("LEAF", MAIZE), [], ok(["LEAF_SPOTS", 0.31]))).toMatchObject({ outcome: "CANNOT_TELL", reason: "LOW_CONFIDENCE", reviewRecommended: true, riskClass: "UNKNOWN" });
    expect(interpret("LEAF", cover("LEAF", MAIZE), [], { status: "UNRECOGNIZED" })).toMatchObject({ outcome: "CANNOT_TELL", reason: "NOT_RECOGNIZED" });
  });
  it("unfamiliar crop or animal never reaches the model output, even when it is confident", () => {
    expect(interpret("LEAF", cover("LEAF", CASSAVA), [], ok(["LEAF_SPOTS", 0.99]))).toMatchObject({ outcome: "CANNOT_TELL", reason: "UNFAMILIAR_SUBJECT", candidates: [] });
    expect(interpret("ANIMAL", cover("ANIMAL", DUCK), [], ok(["BIRD_BREATHING_SIGNS", 0.99]))).toMatchObject({ outcome: "CANNOT_TELL", reason: "UNFAMILIAR_SUBJECT" });
  });
  it("coverage is data: an entry the release does not list for this photo kind is never shown, even if the model reports it", () => {
    expect(interpret("LEAF", ["LEAF_SPOTS"], [], ok(["RUST_LIKE_SPOTS", 0.9], ["LEAF_SPOTS", 0.3]))).toMatchObject({ outcome: "CANNOT_TELL", reason: "LOW_CONFIDENCE" });
    expect(interpret("FRUIT", ["LEAF_SPOTS", "BOGUS"], [], ok(["LEAF_SPOTS", 0.9]))).toMatchObject({ outcome: "CANNOT_TELL", reason: "UNFAMILIAR_SUBJECT" });
  });
  it("photo quality warnings override any model output", () => {
    expect(interpret("LEAF", cover("LEAF", MAIZE), ["TOO_DARK"], ok(["LEAF_SPOTS", 0.99]))).toMatchObject({ outcome: "CANNOT_TELL", reason: "PHOTO_QUALITY", candidates: [] });
  });
  it("provider outage still gives an answer that routes to a human", () => {
    expect(interpret("PLANT", cover("PLANT", MAIZE), [], "UNAVAILABLE")).toEqual({ outcome: "VISION_UNAVAILABLE", reason: "SERVICE_UNAVAILABLE", candidates: [], riskClass: "UNKNOWN", reviewRecommended: true });
  });
  it("animal photos and urgent risk always recommend review; an urgent possibility is never hidden or lowered", () => {
    const animal = interpret("ANIMAL", cover("ANIMAL", CHICKEN), [], ok(["BIRD_BREATHING_SIGNS", 0.58]));
    expect(animal).toMatchObject({ outcome: "POSSIBLE_CONDITIONS", riskClass: "URGENT", reviewRecommended: true, candidates: [{ conditionId: "BIRD_BREATHING_SIGNS", band: "MEDIUM" }] });
    expect(needsReview("ANIMAL", "LOW")).toBe(true); expect(needsReview("LEAF", "URGENT")).toBe(true); expect(needsReview("LEAF", "ELEVATED")).toBe(false);
    // Risk comes from every shown entry: a low-band elevated condition still raises the class.
    expect(interpret("LEAF", cover("LEAF", MAIZE), [], ok(["LEAF_SPOTS", 0.9], ["RUST_LIKE_SPOTS", 0.26])).riskClass).toBe("ELEVATED");
  });
  it("catalog is synthetic, gives no treatment, product or dose, and every entry has a fixed risk", () => {
    expect(SYNTHETIC_CONTENT_NOTICE).toMatch(/not been reviewed/); expect(CONFIRMATION_NOTICE).toMatch(/does not give treatment advice/);
    for (const entry of KNOWLEDGE) {
      expect(entry.summary + entry.name).not.toMatch(/spray|apply|dose|mg|ml\b|litre|kg\/|treat|cure|antibiotic|fungicide|insecticide|pesticide|vaccin|inject|buy/i);
      expect(["LOW", "ELEVATED", "URGENT"]).toContain(entry.risk);
    }
  });
  it("SIM_VISION_V1 is deterministic, keyed only on fixture sizes, and fails closed for real photos", async () => {
    const request = { subject: "LEAF" as const, subjectId: MAIZE, sha256: "a".repeat(64), bytes: new Uint8Array() };
    expect(await simulatedVision.assess({ ...request, width: 641, height: 481 })).toEqual(SIM_FIXTURES["641x481"]);
    expect(await simulatedVision.assess({ ...request, width: 1600, height: 1200 })).toEqual({ status: "UNRECOGNIZED" });
    await expect(simulatedVision.assess({ ...request, width: 661, height: 503 })).rejects.toThrow();
    expect(simulatedVision.adapter).toBe("SIM_VISION_V1");
  });
});
