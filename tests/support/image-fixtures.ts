// Test-only image builders. Real, decodable PNGs at chosen pixel sizes (SIM_VISION_V1 fixtures key on size), plus
// hand-built JPEG/WebP headers for intake golden cases. Nothing here is imported by application code.
import { crc32, deflateSync } from "node:zlib";

const be32 = (value: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(value >>> 0); return b; };
const chunk = (type: string, data: Buffer) => Buffer.concat([be32(data.length), Buffer.from(type, "ascii"), data, be32(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])))]);
export type Tone = "normal" | "dark" | "flat";
/** A real RGB PNG. "normal" has detail in daylight tones; "dark" is near black; "flat" is one grey. */
export function pngImage(width: number, height: number, options: { tone?: Tone; metadata?: boolean } = {}): Buffer {
  const tone = options.tone ?? "normal", rows: Buffer[] = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 3);
    for (let x = 0; x < width; x++) {
      const stripe = ((x >> 5) + (y >> 5)) % 2 === 0;
      const [r, g, b] = tone === "dark" ? [8, 10, 6] : tone === "flat" ? [128, 128, 128] : stripe ? [60, 150, 50] : [200, 190, 90];
      row[1 + x * 3] = r; row[2 + x * 3] = g; row[3 + x * 3] = b;
    }
    rows.push(row);
  }
  const ihdr = Buffer.concat([be32(width), be32(height), Buffer.from([8, 2, 0, 0, 0])]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr),
    ...(options.metadata ? [chunk("tEXt", Buffer.from("Comment\0GPS 0.3476,32.5825", "latin1"))] : []),
    chunk("IDAT", deflateSync(Buffer.concat(rows))), chunk("IEND", Buffer.alloc(0))]);
}
/** JPEG container structure only (enough for header parsing; not decodable). */
export function jpegHeader(width: number, height: number, options: { exif?: boolean; xmpAfterFrame?: boolean; noFrame?: boolean; truncate?: boolean } = {}): Buffer {
  const segment = (marker: number, data: Buffer) => Buffer.concat([Buffer.from([0xff, marker]), Buffer.from([(data.length + 2) >> 8, (data.length + 2) & 0xff]), data]);
  const sof = Buffer.from([8, height >> 8, height & 0xff, width >> 8, width & 0xff, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  const parts = [Buffer.from([0xff, 0xd8]), segment(0xe0, Buffer.from("JFIF\0\x01\x01\0\0\x01\0\x01\0\0", "latin1"))];
  if (options.exif) parts.push(segment(0xe1, Buffer.from("Exif\0\0MM\0*\0\0\0\x08", "latin1")));
  if (!options.noFrame) parts.push(segment(0xc0, sof));
  if (options.xmpAfterFrame) parts.push(segment(0xe1, Buffer.from("http://ns.adobe.com/xap/1.0/\0<x/>", "latin1")));
  parts.push(segment(0xda, Buffer.from([1, 1, 0, 0, 0x3f, 0])), Buffer.from([0x12, 0x34, 0xff, 0xd9]));
  const all = Buffer.concat(parts);
  return options.truncate ? all.subarray(0, 25) : all;
}
/** WebP RIFF with a VP8X canvas size, a lossy VP8 frame header or a lossless VP8L header. */
export function webpHeader(width: number, height: number, kind: "VP8X" | "VP8 " | "VP8L", options: { exif?: boolean } = {}): Buffer {
  const le32 = (value: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(value >>> 0); return b; };
  const riffChunk = (type: string, data: Buffer) => Buffer.concat([Buffer.from(type, "ascii"), le32(data.length), data, data.length % 2 ? Buffer.from([0]) : Buffer.alloc(0)]);
  let frame: Buffer;
  if (kind === "VP8X") { const d = Buffer.alloc(10); d.writeUIntLE(width - 1, 4, 3); d.writeUIntLE(height - 1, 7, 3); frame = riffChunk("VP8X", d); }
  else if (kind === "VP8 ") { const d = Buffer.alloc(10); d[3] = 0x9d; d[4] = 0x01; d[5] = 0x2a; d.writeUInt16LE(width, 6); d.writeUInt16LE(height, 8); frame = riffChunk("VP8 ", d); }
  else { const d = Buffer.alloc(5); d[0] = 0x2f; d.writeUInt32LE(((width - 1) | ((height - 1) << 14)) >>> 0, 1); frame = riffChunk("VP8L", d); }
  const body = Buffer.concat([Buffer.from("WEBP", "ascii"), frame, ...(options.exif ? [riffChunk("EXIF", Buffer.from("MM\0*", "latin1"))] : [])]);
  return Buffer.concat([Buffer.from("RIFF", "ascii"), le32(body.length), body]);
}
export const sha256Hex = async (bytes: Uint8Array) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array(bytes))), b => b.toString(16).padStart(2, "0")).join("");
