import { detectPhotoType, photoProblem, type PhotoType } from "@/modules/offline-first/domain/commands";
import { OFFLINE_SUPPORT } from "@/modules/offline-first/domain/storage";

/** D-P20-002 (Q30 item 6): the farmer names what the photo shows before anything looks at it. */
export const IMAGE_SUBJECTS = ["LEAF", "FRUIT", "PLANT", "PEST", "ANIMAL"] as const;
export type ImageSubject = typeof IMAGE_SUBJECTS[number];
/** Crop subjects name a crop; an animal photo names an animal type. */
export const subjectNeedsAnimal = (subject: ImageSubject) => subject === "ANIMAL";

/**
 * Phase 7 limits plus header-read dimensions. The browser re-encodes to at most 1600 px on the long edge, so a larger
 * image did not come through that path and may still carry metadata. The short-edge floor keeps thumbnails out.
 */
export const IMAGE_INTAKE = Object.freeze({ maxBytes: OFFLINE_SUPPORT.maxPhotoBytes, minEdge: 240, maxEdge: 1600 });

export interface ImageHeader { type: PhotoType; width: number; height: number; /** EXIF, XMP, IPTC or text metadata present. */ metadata: boolean }

const u16be = (b: Uint8Array, i: number) => (b[i] << 8) | b[i + 1];
const u32be = (b: Uint8Array, i: number) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
const u32le = (b: Uint8Array, i: number) => b[i] + (b[i + 1] << 8) + (b[i + 2] << 16) + ((b[i + 3] << 24) >>> 0);
const u24le = (b: Uint8Array, i: number) => b[i] + (b[i + 1] << 8) + (b[i + 2] << 16);
const ascii = (b: Uint8Array, i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));

// Start-of-frame markers carry the size; C4 (DHT), C8 (JPG) and CC (DAC) are not frames.
const JPEG_FRAMES = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
// APP1 is EXIF or XMP, APP13 is Photoshop/IPTC. APP0 (JFIF) and APP14 (Adobe colour) carry no personal data.
const JPEG_METADATA = new Set([0xe1, 0xed]);
function jpegHeader(b: Uint8Array): ImageHeader | null {
  let i = 2, metadata = false;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null;
    while (b[i] === 0xff && i < b.length) i++;
    const marker = b[i++];
    if (marker === undefined || marker === 0xd9) return null;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (i + 2 > b.length) return null;
    const length = u16be(b, i);
    if (length < 2 || i + length > b.length) return null;
    if (JPEG_METADATA.has(marker)) metadata = true;
    if (JPEG_FRAMES.has(marker)) {
      if (length < 7) return null;
      return { type: "image/jpeg", height: u16be(b, i + 3), width: u16be(b, i + 5), metadata: metadata || hasLaterJpegMetadata(b, i + length) };
    }
    if (marker === 0xda) return null;
    i += length;
  }
  return null;
}
/** Metadata segments may also follow the frame header, before the scan starts. */
function hasLaterJpegMetadata(b: Uint8Array, start: number): boolean {
  let i = start;
  while (i + 4 <= b.length && b[i] === 0xff) {
    while (b[i] === 0xff && i < b.length) i++;
    const marker = b[i++];
    if (marker === 0xda || marker === 0xd9 || marker === undefined) return false;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (JPEG_METADATA.has(marker)) return true;
    i += u16be(b, i);
  }
  return false;
}
const PNG_METADATA = new Set(["eXIf", "tEXt", "iTXt", "zTXt"]);
function pngHeader(b: Uint8Array): ImageHeader | null {
  if (b.length < 33 || u32be(b, 8) !== 13 || ascii(b, 12, 4) !== "IHDR") return null;
  const width = u32be(b, 16), height = u32be(b, 20);
  let i = 8, metadata = false, ended = false;
  while (i + 12 <= b.length) {
    const length = u32be(b, i), type = ascii(b, i + 4, 4);
    if (i + 12 + length > b.length) return null;
    if (PNG_METADATA.has(type)) metadata = true;
    i += 12 + length;
    if (type === "IEND") { ended = true; break; }
  }
  return ended ? { type: "image/png", width, height, metadata } : null;
}
function webpHeader(b: Uint8Array): ImageHeader | null {
  if (b.length < 20 || u32le(b, 4) + 8 > b.length) return null;
  let i = 12, size: { width: number; height: number } | null = null, metadata = false;
  while (i + 8 <= b.length) {
    const type = ascii(b, i, 4), length = u32le(b, i + 4), data = i + 8;
    if (data + length > b.length) return null;
    if (type === "EXIF" || type === "XMP ") metadata = true;
    if (!size && type === "VP8X" && length >= 10) size = { width: u24le(b, data + 4) + 1, height: u24le(b, data + 7) + 1 };
    if (!size && type === "VP8 " && length >= 10 && b[data + 3] === 0x9d && b[data + 4] === 0x01 && b[data + 5] === 0x2a) size = { width: (b[data + 6] | (b[data + 7] << 8)) & 0x3fff, height: (b[data + 8] | (b[data + 9] << 8)) & 0x3fff };
    if (!size && type === "VP8L" && length >= 5 && b[data] === 0x2f) {
      const bits = u32le(b, data + 1);
      size = { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    i = data + length + (length % 2);
  }
  return size ? { type: "image/webp", ...size, metadata } : null;
}
/** Reads only the container structure: no pixel decoding, so a hostile file cannot make the server decode it. */
export function readImageHeader(bytes: Uint8Array): ImageHeader | null {
  const type = detectPhotoType(bytes);
  try {
    if (type === "image/jpeg") return jpegHeader(bytes);
    if (type === "image/png") return pngHeader(bytes);
    if (type === "image/webp") return webpHeader(bytes);
  } catch { return null; }
  return null;
}

export type IntakeProblem = NonNullable<ReturnType<typeof photoProblem>> | "UNREADABLE" | "HAS_METADATA" | "TOO_SMALL" | "TOO_MANY_PIXELS";
/** MYF-P20-AC001 server side: signature, declared type, size, structure, metadata and dimensions, before any inference. */
export function imageIntakeProblem(bytes: Uint8Array, declaredType: string): { problem: IntakeProblem } | { header: ImageHeader } {
  const basic = photoProblem(bytes, declaredType);
  if (basic) return { problem: basic };
  const header = readImageHeader(bytes);
  if (!header || header.width < 1 || header.height < 1) return { problem: "UNREADABLE" };
  if (header.metadata) return { problem: "HAS_METADATA" };
  if (Math.min(header.width, header.height) < IMAGE_INTAKE.minEdge) return { problem: "TOO_SMALL" };
  if (Math.max(header.width, header.height) > IMAGE_INTAKE.maxEdge) return { problem: "TOO_MANY_PIXELS" };
  return { header };
}
