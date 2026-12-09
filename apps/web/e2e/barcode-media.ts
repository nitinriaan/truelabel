import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { deflateSync } from 'node:zlib';

const L_CODES = [
  '0001101',
  '0011001',
  '0010011',
  '0111101',
  '0100011',
  '0110001',
  '0101111',
  '0111011',
  '0110111',
  '0001011',
] as const;

const G_CODES = [
  '0100111',
  '0110011',
  '0011011',
  '0100001',
  '0011101',
  '0111001',
  '0000101',
  '0010001',
  '0001001',
  '0010111',
] as const;

const R_CODES = [
  '1110010',
  '1100110',
  '1101100',
  '1000010',
  '1011100',
  '1001110',
  '1010000',
  '1000100',
  '1001000',
  '1110100',
] as const;

const PARITY_PATTERNS = [
  'LLLLLL',
  'LLGLGG',
  'LLGGLG',
  'LLGGGL',
  'LGLLGG',
  'LGGLLG',
  'LGGGLL',
  'LGLGLG',
  'LGLGGL',
  'LGGLGL',
] as const;

/**
 * Encodes a 13-digit valid EAN-13 barcode (including quiet zones) into a binary bit array (`1` = bar).
 */
export function encodeEan13Bits(ean13: string): number[] {
  if (!/^\d{13}$/.test(ean13)) {
    throw new Error(`Expected 13-digit EAN-13 code, got "${ean13}"`);
  }

  const digits = Array.from(ean13, Number);
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += digits[i]! * (i % 2 === 0 ? 1 : 3);
  }
  const expectedCheck = (10 - (sum % 10)) % 10;
  if (digits[12] !== expectedCheck) {
    throw new Error(`Invalid EAN-13 check digit for ${ean13} (expected ${expectedCheck})`);
  }

  const parity = PARITY_PATTERNS[digits[0]!]!;
  let bits = '00000000000'; // left quiet zone
  bits += '101'; // start guard

  for (let i = 0; i < 6; i += 1) {
    const d = digits[i + 1]!;
    bits += parity[i] === 'L' ? L_CODES[d]! : G_CODES[d]!;
  }

  bits += '01010'; // center guard

  for (let i = 7; i < 13; i += 1) {
    bits += R_CODES[digits[i]!]!;
  }

  bits += '101'; // end guard
  bits += '00000000000'; // right quiet zone

  return Array.from(bits, (ch) => (ch === '1' ? 1 : 0));
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i]!;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function renderBarcodeFramePixels(
  bits: number[],
  width: number,
  height: number,
  samplePixel: (isBar: boolean) => [number, number, number],
): number[][] {
  const moduleWidth = Math.max(2, Math.floor((width * 0.72) / bits.length));
  const barcodeWidth = moduleWidth * bits.length;
  const startX = Math.floor((width - barcodeWidth) / 2);
  const topY = Math.floor(height * 0.25);
  const bottomY = Math.floor(height * 0.75);

  const rows: number[][] = [];
  for (let y = 0; y < height; y += 1) {
    const row: number[] = [];
    const inBand = y >= topY && y < bottomY;
    for (let x = 0; x < width; x += 1) {
      let isBar = false;
      if (inBand && x >= startX && x < startX + barcodeWidth) {
        const bitIdx = Math.floor((x - startX) / moduleWidth);
        isBar = bits[bitIdx] === 1;
      }
      const [c0] = samplePixel(isBar);
      row.push(c0);
    }
    rows.push(row);
  }
  return rows;
}

/**
 * Generates an uncompressed YUV4MPEG2 (.y4m) video file usable directly by Chromium's
 * `--use-file-for-fake-video-capture` flag, plus a matching PNG image file.
 */
export function ensureFakeBarcodeMedia(
  ean13: string,
  outDir: string,
): { y4mPath: string; pngPath: string } {
  mkdirSync(outDir, { recursive: true });
  const bits = encodeEan13Bits(ean13);
  const width = 640;
  const height = 480;

  const y4mPath = resolve(outDir, `fake-camera-${ean13}.y4m`);
  const pngPath = resolve(outDir, `barcode-${ean13}.png`);

  // Build Y4M (YUV420p) with 5 frames at 5 fps.
  const yPlane = Buffer.alloc(width * height, 245);
  const rows = renderBarcodeFramePixels(bits, width, height, (isBar) =>
    isBar ? [16, 16, 16] : [245, 245, 245],
  );
  for (let y = 0; y < height; y += 1) {
    const row = rows[y]!;
    for (let x = 0; x < width; x += 1) {
      yPlane[y * width + x] = row[x]!;
    }
  }
  const uvSize = (width / 2) * (height / 2);
  const uPlane = Buffer.alloc(uvSize, 128);
  const vPlane = Buffer.alloc(uvSize, 128);
  const frameHeader = Buffer.from('FRAME\n', 'ascii');
  const frameData = Buffer.concat([frameHeader, yPlane, uPlane, vPlane]);
  const y4mHeader = Buffer.from(`YUV4MPEG2 W${width} H${height} F5:1 Ip A1:1 C420mpeg2\n`, 'ascii');
  const y4mBuffer = Buffer.concat([
    y4mHeader,
    frameData,
    frameData,
    frameData,
    frameData,
    frameData,
  ]);
  mkdirSync(dirname(y4mPath), { recursive: true });
  writeFileSync(y4mPath, y4mBuffer);

  // Build matching RGBA PNG for image-upload fallback testing.
  const rawPng = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (width * 4 + 1);
    rawPng[rowStart] = 0;
    const row = rows[y]!;
    for (let x = 0; x < width; x += 1) {
      const px = rowStart + 1 + x * 4;
      const val = row[x] === 16 ? 0 : 255;
      rawPng[px] = val;
      rawPng[px + 1] = val;
      rawPng[px + 2] = val;
      rawPng[px + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const pngBuffer = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', deflateSync(rawPng)),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
  writeFileSync(pngPath, pngBuffer);

  return { y4mPath, pngPath };
}
