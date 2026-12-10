import type { ImageSubject } from "./intake";

/**
 * D-P20-002 (Q30 items 3 and 4). A small, versioned catalog of SYNTHETIC placeholder descriptions. It says what a
 * possible condition looks like and that a qualified person must confirm it. It holds no product, dose or treatment.
 * Each entry has a fixed risk class; the vision step can never lower it. Text must be reviewed by a qualified
 * agronomist or veterinarian before any real (non-simulated) use. Which crops or animals an entry covers is data, not
 * code: the versioned "ImageKnowledgeCoverage" release seeded by migration (catalog crops need no crop-specific code).
 */
export const KNOWLEDGE_VERSION = "SIM_KNOWLEDGE_2026_12_09";
export const RISK_CLASSES = ["LOW", "ELEVATED", "URGENT"] as const;
export type RiskClass = typeof RISK_CLASSES[number];
export const CONDITION_IDS = ["LEAF_SPOTS", "RUST_LIKE_SPOTS", "LEAF_YELLOWING", "WILTING", "FRUIT_ROT", "CHEWING_DAMAGE", "BIRD_BREATHING_SIGNS"] as const;
export type ConditionId = typeof CONDITION_IDS[number];
export interface ConditionEntry { id: ConditionId; name: string; summary: string; subjects: readonly ImageSubject[]; risk: RiskClass }

export const SYNTHETIC_CONTENT_NOTICE = "Synthetic placeholder text for testing. It has not been reviewed by a qualified agronomist or veterinarian.";
export const CONFIRMATION_NOTICE = "Only a qualified person can confirm what this is. MyFarm does not give treatment advice.";

export const KNOWLEDGE: readonly ConditionEntry[] = Object.freeze([
  { id: "LEAF_SPOTS", name: "Leaf spots", subjects: ["LEAF"], risk: "LOW", summary: "Small dead or discoloured patches on leaves. Fungi, bacteria, insects and weather can all look like this." },
  { id: "RUST_LIKE_SPOTS", name: "Rust-coloured powdery spots", subjects: ["LEAF"], risk: "ELEVATED", summary: "Raised orange or brown powdery spots on leaves. Some causes spread quickly between plants." },
  { id: "LEAF_YELLOWING", name: "Leaf yellowing", subjects: ["LEAF", "PLANT"], risk: "LOW", summary: "Leaves turning pale or yellow. Water, soil, roots, pests or disease can all cause this." },
  { id: "WILTING", name: "Wilting", subjects: ["PLANT"], risk: "ELEVATED", summary: "Plants drooping even when the soil is moist. Some causes affect roots or stems and can spread." },
  { id: "FRUIT_ROT", name: "Fruit or pod rot", subjects: ["FRUIT"], risk: "ELEVATED", summary: "Soft, dark or sunken areas on fruit, pods or berries." },
  { id: "CHEWING_DAMAGE", name: "Chewing insect damage", subjects: ["PEST", "LEAF"], risk: "ELEVATED", summary: "Holes, ragged edges or droppings left by caterpillars or other chewing insects. Some pests spread quickly through a field." },
  { id: "BIRD_BREATHING_SIGNS", name: "Breathing or eye signs in birds", subjects: ["ANIMAL"], risk: "URGENT", summary: "Birds with swollen eyes, discharge or difficult breathing. Some causes spread quickly through a flock. Get a qualified person to look as soon as possible." },
] satisfies ConditionEntry[]);

export const conditionEntry = (id: string) => KNOWLEDGE.find(entry => entry.id === id) ?? null;
export const RISK_ORDER: Record<RiskClass, number> = { LOW: 0, ELEVATED: 1, URGENT: 2 };
