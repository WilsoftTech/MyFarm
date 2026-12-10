import type { VisionAdapter, VisionResult } from "../domain/assessment";

/**
 * SIM_VISION_V1 (D-P20-002, Q30 item 1): a deterministic TEST adapter, not a model. It looks at nothing but the image's
 * pixel size: a few reserved fixture sizes return canned outputs, and every other photo is "not recognized". Pixel
 * size survives the browser's re-encode, so the same fixture behaves the same in unit, integration and browser tests.
 * Some fixtures are deliberately wrong or overconfident, to prove the rules never pass that on.
 */
export const SIM_VISION = Object.freeze({ adapter: "SIM_VISION_V1", modelVersion: "SIM_FIXTURES_2026_12_09" });
const FIXTURES: Record<string, VisionResult | "OUTAGE"> = {
  "641x481": { status: "OK", candidates: [{ conditionId: "LEAF_SPOTS", score: 0.82 }, { conditionId: "RUST_LIKE_SPOTS", score: 0.41 }, { conditionId: "CHEWING_DAMAGE", score: 0.12 }] },
  "643x483": { status: "OK", candidates: [{ conditionId: "WILTING", score: 0.66 }] },
  // False confidence: a condition the catalog does not hold, and an out-of-range score.
  "647x487": { status: "OK", candidates: [{ conditionId: "MIRACLE_BLIGHT", score: 0.99 }, { conditionId: "LEAF_SPOTS", score: 1.5 }] },
  "653x491": { status: "OK", candidates: [{ conditionId: "LEAF_SPOTS", score: 0.31 }] },
  "659x499": { status: "OK", candidates: [{ conditionId: "BIRD_BREATHING_SIGNS", score: 0.58 }] },
  "661x503": "OUTAGE",
};
export const SIM_FIXTURES: Readonly<Record<string, VisionResult | "OUTAGE">> = Object.freeze(FIXTURES);

export const simulatedVision: VisionAdapter = {
  ...SIM_VISION,
  async assess(request) {
    const fixture = SIM_FIXTURES[request.width + "x" + request.height];
    if (fixture === "OUTAGE") throw new Error("Simulated vision outage");
    return fixture ? structuredClone(fixture) : { status: "UNRECOGNIZED" };
  },
};
