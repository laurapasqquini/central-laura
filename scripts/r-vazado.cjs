// Gera r-vazado.png: o R da RANKEN só em contorno (como os ícones de linha do menu), a partir da silhueta de r-branco.png
const fs = require('fs'), zlib = require('zlib');
const lerPng = (f) => {
  const b = fs.readFileSync(f); let p = 8, w, h, idat = [];
  while (p < b.length) { const n = b.readUInt32BE(p), t = b.toString('ascii', p + 4, p + 8); if (t === 'IHDR') { w = b.readUInt32BE(p + 8); h = b.readUInt32BE(p + 12); } if (t === 'IDAT') idat.push(b.subarray(p + 8, p + 8 + n)); p += 12 + n; }
  const raw = zlib.inflateSync(Buffer.concat(idat)), bpp = 4, st = w * bpp, out = Buffer.alloc(h * st);
  for (let y = 0; y < h; y++) { const ft = raw[y * (st + 1)]; for (let x = 0; x < st; x++) { const v = raw[y * (st + 1) + 1 + x], a = x >= bpp ? out[y * st + x - bpp] : 0, u = y ? out[(y - 1) * st + x] : 0, c = x >= bpp && y ? out[(y - 1) * st + x - bpp] : 0;
    out[y * st + x] = (ft === 0 ? v : ft === 1 ? v + a : ft === 2 ? v + u : ft === 3 ? v + ((a + u) >> 1) : v + (() => { const q = a + u - c, pa = Math.abs(q - a), pb = Math.abs(q - u), pc = Math.abs(q - c); return pa <= pb && pa <= pc ? a : pb <= pc ? u : c; })()) & 255; } }
  return { w, h, d: out };
};
const crc = (buf) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let r = 0xffffffff; for (const x of buf) r = t[(r ^ x) & 255] ^ (r >>> 8); return (r ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const { w, h, d } = lerPng('public/marcas/r-branco.png');
const E = +process.argv[2] || 14; // espessura do traço (px do original)
const dentro = (x, y) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 127;
const m = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m[y * w + x] = dentro(x, y) ? 1 : 0;
// distância até a borda (chanfro 2 passadas, aproximada) → traço = pixels da silhueta a menos de E da borda
const INF = 1e9, dist = new Float32Array(w * h).fill(INF);
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) { const borda = !dentro(x - 1, y) || !dentro(x + 1, y) || !dentro(x, y - 1) || !dentro(x, y + 1); if (borda) dist[y * w + x] = 0; }
const rel = (i, j, c) => { if (dist[j] + c < dist[i]) dist[i] = dist[j] + c; };
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!m[i]) continue; if (x) rel(i, i - 1, 1); if (y) rel(i, i - w, 1); if (x && y) rel(i, i - w - 1, 1.414); if (y && x < w - 1) rel(i, i - w + 1, 1.414); }
for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (!m[i]) continue; if (x < w - 1) rel(i, i + 1, 1); if (y < h - 1) rel(i, i + w, 1); if (x < w - 1 && y < h - 1) rel(i, i + w + 1, 1.414); if (y < h - 1 && x) rel(i, i + w - 1, 1.414); }
const out = Buffer.alloc(h * (w * 4 + 1));
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, o = y * (w * 4 + 1) + 1 + x * 4; if (m[i]) { const a = Math.max(0, Math.min(1, E - dist[i] + 0.5)); out[o] = out[o + 1] = out[o + 2] = 255; out[o + 3] = Math.round(a * 255); } }
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
fs.writeFileSync('public/marcas/r-vazado.png', Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(out)), chunk('IEND', Buffer.alloc(0))]));
console.log('ok', w, h, E);
