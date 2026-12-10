import { describe, expect, it } from "vitest";
import { imageIntakeProblem, readImageHeader, IMAGE_INTAKE } from "@/modules/image-intelligence/domain/intake";
import { pixelStats, qualityHints } from "@/modules/image-intelligence/domain/quality";
import { createAssessmentSchema } from "@/modules/image-intelligence/contracts/assessment";
import { jpegHeader, pngImage, webpHeader } from "../support/image-fixtures";

const problem = (bytes: Uint8Array, type: string) => { const r = imageIntakeProblem(bytes, type); return "problem" in r ? r.problem : null; };
describe("MYF-P20-AC001 intake golden cases (T001)", () => {
  it("reads pixel size from JPEG, PNG and all three WebP headers without decoding pixels", () => {
    expect(readImageHeader(jpegHeader(641, 481))).toEqual({ type: "image/jpeg", width: 641, height: 481, metadata: false });
    expect(readImageHeader(pngImage(300, 260))).toEqual({ type: "image/png", width: 300, height: 260, metadata: false });
    for (const kind of ["VP8X", "VP8 ", "VP8L"] as const) expect(readImageHeader(webpHeader(800, 600, kind))).toMatchObject({ type: "image/webp", width: 800, height: 600 });
  });
  it("accepts a clean re-encoded photo in the allowed size range", () => {
    expect(imageIntakeProblem(jpegHeader(1600, 1200), "image/jpeg")).toEqual({ header: { type: "image/jpeg", width: 1600, height: 1200, metadata: false } });
    expect(problem(pngImage(240, 240), "image/png")).toBeNull();
  });
  it("rejects EXIF/XMP/text metadata in every format, including XMP placed after the frame header", () => {
    expect(problem(jpegHeader(800, 600, { exif: true }), "image/jpeg")).toBe("HAS_METADATA");
    expect(problem(jpegHeader(800, 600, { xmpAfterFrame: true }), "image/jpeg")).toBe("HAS_METADATA");
    expect(problem(pngImage(300, 300, { metadata: true }), "image/png")).toBe("HAS_METADATA");
    expect(problem(webpHeader(800, 600, "VP8X", { exif: true }), "image/webp")).toBe("HAS_METADATA");
  });
  it("rejects corrupt, truncated and frameless files as unreadable", () => {
    expect(problem(jpegHeader(800, 600, { truncate: true }), "image/jpeg")).toBe("UNREADABLE");
    expect(problem(jpegHeader(800, 600, { noFrame: true }), "image/jpeg")).toBe("UNREADABLE");
    const png = pngImage(300, 300); expect(problem(png.subarray(0, png.length - 12), "image/png")).toBe("UNREADABLE");
    const webp = webpHeader(800, 600, "VP8X"); webp.writeUInt32LE(9999, 16); expect(problem(webp, "image/webp")).toBe("UNREADABLE");
  });
  it("rejects tiny, oversized, empty, huge, disguised and mismatched uploads (upload attack cases)", () => {
    expect(problem(jpegHeader(200, 800), "image/jpeg")).toBe("TOO_SMALL");
    expect(problem(jpegHeader(4000, 3000), "image/jpeg")).toBe("TOO_MANY_PIXELS");
    expect(problem(jpegHeader(65535, 65535), "image/jpeg")).toBe("TOO_MANY_PIXELS");
    expect(problem(new Uint8Array(), "image/jpeg")).toBe("EMPTY");
    expect(problem(new Uint8Array(IMAGE_INTAKE.maxBytes + 1).fill(0xff), "image/jpeg")).toBe("TOO_LARGE");
    expect(problem(new TextEncoder().encode("<svg onload=alert(1)>"), "image/svg+xml")).toBe("NOT_AN_IMAGE");
    expect(problem(new TextEncoder().encode("<html><script>"), "image/jpeg")).toBe("NOT_AN_IMAGE");
    expect(problem(pngImage(300, 300), "image/jpeg")).toBe("TYPE_MISMATCH");
    expect(problem(jpegHeader(0, 0), "image/jpeg")).toBe("UNREADABLE");
  });
  it("requires a subject and crop or animal, and rejects extra or forged fields", () => {
    const base = { requestId: crypto.randomUUID(), subject: "LEAF", subjectId: crypto.randomUUID(), contentType: "image/jpeg", byteSize: 10, sha256: "a".repeat(64), qualityHints: [] };
    expect(createAssessmentSchema.safeParse(base).success).toBe(true);
    for (const bad of [{ ...base, subject: "PERSON" }, { ...base, subjectId: undefined }, { ...base, tenantId: crypto.randomUUID() }, { ...base, qualityHints: ["TOO_DARK", "TOO_DARK"] }, { ...base, qualityHints: ["BLURRY_FACE"] }, { ...base, byteSize: IMAGE_INTAKE.maxBytes + 1 }])
      expect(createAssessmentSchema.safeParse(bad).success).toBe(false);
  });
});
describe("browser quality guidance (guidance only, D-P20-002)", () => {
  const sample = (r: number, g: number, b: number, spread = 0) => { const px = new Uint8Array(64 * 64 * 4); for (let i = 0; i < 64 * 64; i++) { const d = i % 2 ? spread : -spread; px.set([r + d, g + d, b + d, 255], i * 4); } return px; };
  it("flags dark, washed-out, featureless and small photos; passes a normal one", () => {
    expect(qualityHints(pixelStats(sample(10, 10, 10, 2), 800, 600))).toEqual(["TOO_DARK", "LOW_DETAIL"]);
    expect(qualityHints(pixelStats(sample(250, 250, 250, 3), 800, 600))).toEqual(["TOO_BRIGHT", "LOW_DETAIL"]);
    expect(qualityHints(pixelStats(sample(120, 120, 120, 2), 800, 600))).toEqual(["LOW_DETAIL"]);
    expect(qualityHints(pixelStats(sample(120, 140, 90, 40), 200, 600))).toEqual(["TOO_SMALL"]);
    expect(qualityHints(pixelStats(sample(120, 140, 90, 40), 800, 600))).toEqual([]);
  });
});
