import { IMAGE_INTAKE } from "./intake";

/**
 * D-P20-002 (Q30 item 6): photo quality is guidance computed in the browser, not a server check (no `sharp`). Hints the
 * browser reports are kept with the assessment and make the result "We can't tell", so poor photos never yield a
 * possible condition. Omitting them only affects the person's own result.
 */
export const QUALITY_HINTS = ["TOO_DARK", "TOO_BRIGHT", "LOW_DETAIL", "TOO_SMALL"] as const;
export type QualityHint = typeof QUALITY_HINTS[number];
export interface PixelStats { width: number; height: number; /** 0-255 mean luma of a small sample. */ meanLuma: number; /** Standard deviation of that luma. */ lumaSpread: number }

export const QUALITY_LIMITS = Object.freeze({ darkBelow: 45, brightAbove: 235, flatBelow: 14 });
export function qualityHints(stats: PixelStats): QualityHint[] {
  const hints: QualityHint[] = [];
  if (stats.meanLuma < QUALITY_LIMITS.darkBelow) hints.push("TOO_DARK");
  if (stats.meanLuma > QUALITY_LIMITS.brightAbove) hints.push("TOO_BRIGHT");
  if (stats.lumaSpread < QUALITY_LIMITS.flatBelow) hints.push("LOW_DETAIL");
  if (Math.min(stats.width, stats.height) < IMAGE_INTAKE.minEdge) hints.push("TOO_SMALL");
  return hints;
}
/** Luma statistics of RGBA pixels (a downscaled sample). */
export function pixelStats(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number): PixelStats {
  const count = Math.floor(rgba.length / 4);
  if (count === 0) return { width, height, meanLuma: 0, lumaSpread: 0 };
  let sum = 0, squares = 0;
  for (let i = 0; i < count; i++) {
    const luma = 0.2126 * rgba[i * 4] + 0.7152 * rgba[i * 4 + 1] + 0.0722 * rgba[i * 4 + 2];
    sum += luma; squares += luma * luma;
  }
  const mean = sum / count;
  return { width, height, meanLuma: mean, lumaSpread: Math.sqrt(Math.max(0, squares / count - mean * mean)) };
}
export const QUALITY_TEXT: Record<QualityHint, string> = {
  TOO_DARK: "The photo looks too dark. Move into daylight and try again.",
  TOO_BRIGHT: "The photo looks too bright or washed out. Avoid direct sun on the lens.",
  LOW_DETAIL: "The photo shows very little detail. Hold the phone steady and fill the frame with the leaf, fruit, plant, pest or animal.",
  TOO_SMALL: "The photo is too small. Use the camera at a normal size.",
};
