import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const buildDir = path.resolve(__dirname, '../build');

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter none
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function pointInTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const v0x = cx - ax;
  const v0y = cy - ay;
  const v1x = bx - ax;
  const v1y = by - ay;
  const v2x = px - ax;
  const v2y = py - ay;

  const dot00 = v0x * v0x + v0y * v0y;
  const dot01 = v0x * v1x + v0y * v1y;
  const dot02 = v0x * v2x + v0y * v2y;
  const dot11 = v1x * v1x + v1y * v1y;
  const dot12 = v1x * v2x + v1y * v2y;

  const invDenom = 1 / (dot00 * dot11 - dot01 * dot01);
  const u = (dot11 * dot02 - dot01 * dot12) * invDenom;
  const v = (dot00 * dot12 - dot01 * dot02) * invDenom;
  return u >= 0 && v >= 0 && u + v <= 1;
}

function renderIconRgba(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const radius = size * 0.22;
  const pad = size * 0.04;
  const inner = size - pad * 2;

  const ax = size * 0.34;
  const ay = size * 0.27;
  const bx = size * 0.34;
  const by = size * 0.73;
  const cx = size * 0.74;
  const cy = size * 0.5;

  const dotX = size * 0.73;
  const dotY = size * 0.27;
  const dotR = size * 0.085;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;

      // Rounded rect distance test
      const rx = Math.max(pad + radius - x, 0, x - (pad + inner - radius));
      const ry = Math.max(pad + radius - y, 0, y - (pad + inner - radius));
      const distCorner = Math.hypot(rx, ry);

      if (distCorner > radius + 0.5) {
        rgba[idx + 3] = 0;
        continue;
      }

      const t = (x + y) / (size * 2);
      let r = Math.round(109 + (79 - 109) * t); // #6D28D9 -> #4F46E5
      let g = Math.round(40 + (70 - 40) * t);
      let b = Math.round(217 + (229 - 217) * t);
      let a = distCorner > radius - 0.5 ? Math.round((radius + 0.5 - distCorner) * 255) : 255;

      // Subtle lavender border inside edge
      if (distCorner >= radius - size * 0.02 && distCorner <= radius) {
        r = Math.round(r * 0.65 + 167 * 0.35);
        g = Math.round(g * 0.65 + 139 * 0.35);
        b = Math.round(b * 0.65 + 250 * 0.35);
      }

      // Play symbol (#F5F3FF)
      if (pointInTriangle(x, y, ax, ay, bx, by, cx, cy)) {
        r = 245;
        g = 243;
        b = 255;
      }

      // Amber accent dot (#FACC15)
      const dotDist = Math.hypot(x - dotX, y - dotY);
      if (dotDist <= dotR) {
        r = 250;
        g = 204;
        b = 21;
      }

      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = Math.max(0, Math.min(255, a));
    }
  }

  return rgba;
}

function buildIcoFromPngs(entries) {
  const count = entries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // icon type
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  let offset = 6 + count * 16;

  for (const { size, png } of entries) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...entries.map((e) => e.png)]);
}

fs.mkdirSync(buildDir, { recursive: true });

const png512 = encodePng(512, 512, renderIconRgba(512));
fs.writeFileSync(path.join(buildDir, 'icon.png'), png512);

const icoPngs = [256, 64, 32].map((size) => ({
  size,
  png: encodePng(size, size, renderIconRgba(size))
}));
fs.writeFileSync(path.join(buildDir, 'icon.ico'), buildIcoFromPngs(icoPngs));

console.log('Generated build/icon.png and build/icon.ico');
