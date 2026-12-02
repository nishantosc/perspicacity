// Draws the PNG app icons (no dependencies): node tools/make-icons.mjs
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function crc32(buf) { let c, crc = ~0; for (const b of buf) { c = (crc ^ b) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; } return ~crc >>> 0; }
function chunk(type, data) { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); }
function png(size) {
  const px = Buffer.alloc(size * (size * 4 + 1));
  const s = size / 64, bg = [79, 70, 200], fg = [255, 255, 255], soft = [201, 197, 255];
  for (let y = 0; y < size; y++) {
    px[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const u = (x + .5) / s, v = (y + .5) / s; let col = bg;
      const d = Math.hypot(u - 32, v - 32);
      if (Math.abs(d - 13) < 2) col = fg; if (d < 4.5) col = fg;
      for (const [cx, cy, r] of [[14, 15, 2.2], [51, 12, 1.8], [52, 50, 2.4], [11, 48, 1.6]]) if (Math.hypot(u - cx, v - cy) < r) col = soft;
      const o = y * (size * 4 + 1) + 1 + x * 4; px[o] = col[0]; px[o + 1] = col[1]; px[o + 2] = col[2]; px[o + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(px)), chunk('IEND', Buffer.alloc(0))]);
}
for (const n of [192, 512]) writeFileSync(join(root, `icon-${n}.png`), png(n));
console.log('icons written');
