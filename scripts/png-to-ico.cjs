/**
 * png-to-ico.cjs
 * Converts public/icon-512.png → build-resources/icon.ico
 *
 * Uses the `sharp` package if available; otherwise falls back to
 * a pure-Node ICO writer that embeds the 256×256 PNG directly
 * (the ICO spec allows raw PNG data for sizes ≥ 256px — this is
 * what Chrome, Edge, and Windows Explorer all use).
 *
 * Run:  node scripts/png-to-ico.cjs
 */

'use strict';

const fs   = require('fs');
const path = require('path');

const srcPng   = path.resolve(__dirname, '..', 'public', 'icon-512.png');
const outDir   = path.resolve(__dirname, '..', 'build-resources');
const outIco   = path.join(outDir, 'icon.ico');

fs.mkdirSync(outDir, { recursive: true });

// ─── ICO format writer ──────────────────────────────────────────────────────
// The ICO spec allows raw PNG data for images ≥ 256×256.
// We embed the source PNG directly at 256×256 (NSIS/Windows treats it fine).
function writePngIco(pngBuffer, destPath) {
  const SIZE    = 256;   // report 0 for 256 per ICO spec (0 means 256)
  const PLANES  = 1;
  const BITCOUNT= 32;    // reported bit count
  const numImages = 1;

  // ICO header (6 bytes)
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0,          0); // reserved
  header.writeUInt16LE(1,          2); // type: 1 = ICO
  header.writeUInt16LE(numImages,  4); // number of images

  // ICONDIRENTRY (16 bytes per image)
  const entry = Buffer.alloc(16);
  const dataOffset = 6 + 16 * numImages;  // = 22

  entry.writeUInt8(0,           0);  // width  (0 = 256)
  entry.writeUInt8(0,           1);  // height (0 = 256)
  entry.writeUInt8(0,           2);  // color count (0 = >256 colors)
  entry.writeUInt8(0,           3);  // reserved
  entry.writeUInt16LE(PLANES,   4);
  entry.writeUInt16LE(BITCOUNT, 6);
  entry.writeUInt32LE(pngBuffer.length, 8);
  entry.writeUInt32LE(dataOffset,      12);

  const ico = Buffer.concat([header, entry, pngBuffer]);
  fs.writeFileSync(destPath, ico);
  console.log(`[png-to-ico] Written: ${destPath}  (${(ico.length / 1024).toFixed(1)} KB)`);
}

// ─── Try sharp for multi-size ICO, fall back to single-size ─────────────────
(async () => {
  let sharpOk = false;
  try {
    const sharp = require('sharp');   // optional dependency
    // Sizes to embed: 16, 24, 32, 48, 64, 128, 256
    const sizes = [16, 24, 32, 48, 64, 128, 256];
    const pngBuffers = await Promise.all(
      sizes.map(s => sharp(srcPng).resize(s, s).png().toBuffer())
    );

    // Build multi-size ICO
    const numImages = sizes.length;
    const headerBuf = Buffer.alloc(6);
    headerBuf.writeUInt16LE(0,          0);
    headerBuf.writeUInt16LE(1,          2);
    headerBuf.writeUInt16LE(numImages,  4);

    const entrySize = 16;
    let dataOffset = 6 + entrySize * numImages;
    const entries  = [];
    for (let i = 0; i < numImages; i++) {
      const e = Buffer.alloc(16);
      const w = sizes[i] === 256 ? 0 : sizes[i];
      e.writeUInt8(w, 0);
      e.writeUInt8(w, 1);
      e.writeUInt8(0, 2);
      e.writeUInt8(0, 3);
      e.writeUInt16LE(1,  4);
      e.writeUInt16LE(32, 6);
      e.writeUInt32LE(pngBuffers[i].length, 8);
      e.writeUInt32LE(dataOffset,          12);
      dataOffset += pngBuffers[i].length;
      entries.push(e);
    }

    const ico = Buffer.concat([headerBuf, ...entries, ...pngBuffers]);
    fs.writeFileSync(outIco, ico);
    console.log(`[png-to-ico] Multi-size ICO written: ${outIco}  (${(ico.length / 1024).toFixed(1)} KB)`);
    sharpOk = true;
  } catch {
    // sharp not available — use the PNG-in-ICO fallback
  }

  if (!sharpOk) {
    console.log('[png-to-ico] sharp not found — using single-size PNG-in-ICO fallback.');
    const pngBuffer = fs.readFileSync(srcPng);
    writePngIco(pngBuffer, outIco);
  }
})();
