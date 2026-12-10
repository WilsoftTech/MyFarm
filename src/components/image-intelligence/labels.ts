import type { Band, Outcome, Reason, AssessedRisk } from "@/modules/image-intelligence/domain/assessment";
import type { ImageSubject, IntakeProblem } from "@/modules/image-intelligence/domain/intake";
import type { ReviewOutcome, ShareState } from "@/modules/image-intelligence/contracts/assessment";

export const SUBJECT_LABELS: Record<ImageSubject, string> = { LEAF: "Leaf", FRUIT: "Fruit, pod or berry", PLANT: "Whole plant", PEST: "Pest or insect", ANIMAL: "Animal or bird" };
export const BAND_LABELS: Record<Band, string> = { LOW: "Low possibility", MEDIUM: "Medium possibility", HIGHER: "Higher possibility" };
export const RISK_LABELS: Record<AssessedRisk, string> = {
  LOW: "Lower risk", ELEVATED: "Elevated risk: keep watching and consider asking a reviewer",
  URGENT: "Urgent: get a qualified person to look as soon as possible", UNKNOWN: "Risk unknown",
};
export const OUTCOME_HEADINGS: Record<Outcome, string> = { POSSIBLE_CONDITIONS: "Possible conditions", CANNOT_TELL: "We can't tell - ask a reviewer", VISION_UNAVAILABLE: "We can't tell - ask a reviewer" };
export const REASON_TEXT: Record<Reason, string> = {
  PHOTO_QUALITY: "The photo was too dark, too bright, too small or too unclear to check.",
  UNFAMILIAR_SUBJECT: "MyFarm has nothing to compare for this crop or animal and this kind of photo yet.",
  NOT_RECOGNIZED: "The check did not recognise anything it knows in this photo.",
  LOW_CONFIDENCE: "The check was too unsure to suggest anything.",
  SERVICE_UNAVAILABLE: "The photo check was not available. Your photo is saved.",
};
export const SHARE_STATE_LABELS: Record<ShareState, string> = { PENDING: "Waiting for a reply", ANSWERED: "Reviewed", WITHDRAWN: "Withdrawn" };
export const REVIEW_OUTCOME_LABELS: Record<ReviewOutcome, string> = {
  LOOKS_REASONABLE: "The suggested possibility looks reasonable", DIFFERENT_CONDITION: "Looks like something different",
  NEEDS_FIELD_VISIT: "Needs a visit to check", CANNOT_TELL_FROM_PHOTO: "Can't tell from this photo",
};
export const INTAKE_TEXT: Record<IntakeProblem, string> = {
  EMPTY: "The photo is empty. Take it again.", TOO_LARGE: "The photo is too large even after shrinking. Take it again closer.",
  NOT_AN_IMAGE: "This file is not a JPEG, PNG or WebP photo.", TYPE_MISMATCH: "This file is not the kind of photo it claims to be.",
  UNREADABLE: "The photo could not be read. It may be damaged. Take it again.", HAS_METADATA: "The photo still carries location or camera details. Take it again in MyFarm.",
  TOO_SMALL: "The photo is too small. Use the camera at a normal size.", TOO_MANY_PIXELS: "The photo is too large. Take it again in MyFarm.",
};
export const SIMULATION_NOTICE = "Simulated test check. This is not a real image analysis, and it never confirms a diagnosis.";
export const UNVALIDATED_NOTICE = "Possibility levels are not validated for any crop or region.";
