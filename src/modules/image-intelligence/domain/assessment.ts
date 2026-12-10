import type { ImageSubject } from "./intake";
import type { QualityHint } from "./quality";
import { conditionEntry, RISK_ORDER, type ConditionId, type RiskClass } from "./knowledge";

/**
 * D-P20-002 (Q30 items 1, 2 and 4). Raw vision scores never reach a person. They become "possible conditions" in
 * three qualitative, unvalidated bands, or "We can't tell". Risk comes only from the reviewed catalog entry.
 */
export const RULES_VERSION = "Q30_RULES_V1";
export const BANDS = ["LOW", "MEDIUM", "HIGHER"] as const;
export type Band = typeof BANDS[number];
export const OUTCOMES = ["POSSIBLE_CONDITIONS", "CANNOT_TELL", "VISION_UNAVAILABLE"] as const;
export type Outcome = typeof OUTCOMES[number];
export const REASONS = ["PHOTO_QUALITY", "UNFAMILIAR_SUBJECT", "NOT_RECOGNIZED", "LOW_CONFIDENCE", "SERVICE_UNAVAILABLE"] as const;
export type Reason = typeof REASONS[number];
export type AssessedRisk = RiskClass | "UNKNOWN";

export interface VisionRequest { subject: ImageSubject; subjectId: string; width: number; height: number; sha256: string; bytes: Uint8Array }
export type VisionResult = { status: "OK"; candidates: { conditionId: string; score: number }[] } | { status: "UNRECOGNIZED" };
/** Port for any image model. Only the simulated SIM_VISION_V1 adapter exists (no provider is approved). */
export interface VisionAdapter { readonly adapter: string; readonly modelVersion: string; assess(request: VisionRequest): Promise<VisionResult> }

export interface Candidate { conditionId: ConditionId; name: string; band: Band; risk: RiskClass }
export interface Interpretation { outcome: Outcome; reason: Reason | null; candidates: Candidate[]; riskClass: AssessedRisk; reviewRecommended: boolean }

export const SCORE_RULES = Object.freeze({ showFrom: 0.25, possibleFrom: 0.45, mediumFrom: 0.5, higherFrom: 0.75, maxShown: 3 });
const band = (score: number): Band => score >= SCORE_RULES.higherFrom ? "HIGHER" : score >= SCORE_RULES.mediumFrom ? "MEDIUM" : "LOW";
const unknown = (outcome: Exclude<Outcome, "POSSIBLE_CONDITIONS">, reason: Reason): Interpretation => ({ outcome, reason, candidates: [], riskClass: "UNKNOWN", reviewRecommended: true });
/** Catalog entries the knowledge release covers for this kind of photo of this crop or animal. */
const usable = (subject: ImageSubject, covered: readonly string[]) => new Set(covered.filter(id => conditionEntry(id)?.subjects.includes(subject)));
/**
 * Whether the vision step should run at all: poor photos, and subjects the knowledge release does not cover, cannot be
 * helped by it. `covered` is the condition IDs the versioned coverage data lists for the chosen crop or animal.
 */
export function precheck(subject: ImageSubject, covered: readonly string[], hints: readonly QualityHint[]): Interpretation | null {
  if (hints.length > 0) return unknown("CANNOT_TELL", "PHOTO_QUALITY");
  if (usable(subject, covered).size === 0) return unknown("CANNOT_TELL", "UNFAMILIAR_SUBJECT");
  return null;
}
export function interpret(subject: ImageSubject, covered: readonly string[], hints: readonly QualityHint[], vision: VisionResult | "UNAVAILABLE"): Interpretation {
  const early = precheck(subject, covered, hints), allowed = usable(subject, covered);
  if (early) return early;
  if (vision === "UNAVAILABLE") return unknown("VISION_UNAVAILABLE", "SERVICE_UNAVAILABLE");
  if (vision.status !== "OK" || !Array.isArray(vision.candidates)) return unknown("CANNOT_TELL", "NOT_RECOGNIZED");
  // Only catalog conditions that apply to this subject and crop or animal survive; anything else the model says is dropped.
  const best = new Map<ConditionId, number>();
  for (const item of vision.candidates.slice(0, 50)) {
    const entry = conditionEntry(item?.conditionId), score = item?.score;
    if (!entry || typeof score !== "number" || !Number.isFinite(score) || score < 0 || score > 1) continue;
    if (!allowed.has(entry.id)) continue;
    best.set(entry.id, Math.max(best.get(entry.id) ?? 0, score));
  }
  const ranked = [...best].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (ranked.length === 0) return unknown("CANNOT_TELL", "NOT_RECOGNIZED");
  if (ranked[0][1] < SCORE_RULES.possibleFrom) return unknown("CANNOT_TELL", "LOW_CONFIDENCE");
  const eligible = ranked.filter(([, score]) => score >= SCORE_RULES.showFrom);
  const shown = eligible.slice(0, SCORE_RULES.maxShown);
  // An urgent possibility is never hidden by the display limit.
  const urgent = eligible.find(([id]) => conditionEntry(id)!.risk === "URGENT");
  if (urgent && !shown.includes(urgent)) shown[shown.length - 1] = urgent;
  const candidates = shown.map(([id, score]) => { const entry = conditionEntry(id)!; return { conditionId: entry.id, name: entry.name, band: band(score), risk: entry.risk }; });
  const riskClass = candidates.reduce<RiskClass>((top, item) => RISK_ORDER[item.risk] > RISK_ORDER[top] ? item.risk : top, "LOW");
  return { outcome: "POSSIBLE_CONDITIONS", reason: null, candidates, riskClass, reviewRecommended: needsReview(subject, riskClass) };
}
/** Q30 item 4: animal photos, urgent and unknown results always recommend a human reviewer. */
export const needsReview = (subject: ImageSubject, risk: AssessedRisk) => subject === "ANIMAL" || risk === "URGENT" || risk === "UNKNOWN";
