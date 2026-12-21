// 외부 의존성 없이 확장 아이콘 PNG 생성 (검정 둥근 사각형 + 흰 '@' 느낌의 링)
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public', 'icon');
mkdirSync(outDir, { recursive: true });

const crcTable = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
const crc32 = (buf) => {
  let c = -1;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

function render(size) {
  const px = Buffer.alloc(size * size * 4);
  const r = size * 0.22; // corner radius
  const cx = size / 2, cy = size / 2;
  const ringR = size * 0.30, ringW = size * 0.09;
  const dotR = size * 0.11;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      // rounded square mask
      const dx = Math.max(Math.abs(x + 0.5 - cx) - (size / 2 - r), 0);
      const dy = Math.max(Math.abs(y + 0.5 - cy) - (size / 2 - r), 0);
      const inside = Math.sqrt(dx * dx + dy * dy) <= r;
      if (!inside) { px[i + 3] = 0; continue; }
      let R = 17, G = 17, B = 17;
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      const onRing = Math.abs(d - ringR) <= ringW / 2 && !(x + 0.5 > cx && y + 0.5 > cy && Math.abs(d - ringR) <= ringW / 2 && (x + 0.5 - cx) > (y + 0.5 - cy) * 0.2);
      const onDot = Math.hypot(x + 0.5 - (cx + ringR * 0.55), y + 0.5 - cy) <= dotR;
      if (onRing || onDot) { R = G = B = 255; }
      px[i] = R; px[i + 1] = G; px[i + 2] = B; px[i + 3] = 255;
    }
  }
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const s of [16, 32, 48, 96, 128]) {
  writeFileSync(join(outDir, `${s}.png`), render(s));
}
console.log('icons written to', outDir);
