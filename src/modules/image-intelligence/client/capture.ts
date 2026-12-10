import { compressPhoto } from "@/modules/offline-first/client/photo-capture";
import { imageIntakeProblem, type IntakeProblem } from "../domain/intake";
import { pixelStats, qualityHints, type QualityHint } from "../domain/quality";

export interface PreparedPhoto { blob: Blob; bytes: Uint8Array; sha256: string; width: number; height: number; hints: QualityHint[] }
/** Re-encodes in the browser (drops EXIF and GPS), then measures a 64 px sample for quality guidance. */
export async function preparePhoto(file: Blob): Promise<PreparedPhoto | { problem: IntakeProblem }> {
  const blob = await compressPhoto(file);
  if (!blob) return { problem: "UNREADABLE" };
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const intake = imageIntakeProblem(bytes, blob.type);
  if ("problem" in intake) return intake;
  let hints: QualityHint[] = [];
  try {
    const bitmap = await createImageBitmap(blob), canvas = document.createElement("canvas");
    canvas.width = 64; canvas.height = 64;
    const context = canvas.getContext("2d");
    if (context) { context.drawImage(bitmap, 0, 0, 64, 64); hints = qualityHints(pixelStats(context.getImageData(0, 0, 64, 64).data, bitmap.width, bitmap.height)); }
    bitmap.close();
  } catch { hints = ["LOW_DETAIL"]; }
  const sha256 = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), b => b.toString(16).padStart(2, "0")).join("");
  return { blob, bytes, sha256, width: intake.header.width, height: intake.header.height, hints };
}
