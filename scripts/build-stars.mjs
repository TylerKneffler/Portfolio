// Builds the star data used by the space background from the HYG database.
//
//   node scripts/build-stars.mjs <path-to-hygdata_v41.csv> [magLimit]
//
// Source: HYG Database v4.1 (https://github.com/astronexus/HYG-Database),
// licensed CC BY-SA 4.0. The CSV itself is not committed (34 MB).
//
// Outputs:
//   public/assets/space/stars.bin        packed positions / magnitude / colour
//   src/components/Space/namedStars.json stars with proper names (for captions)
//
// stars.bin layout (little endian), stars sorted brightest first:
//   uint32  count
//   uint16  ra[count]    0..65535 -> 0..360 deg
//   int16   dec[count]   -32767..32767 -> -90..90 deg
//   uint16  dist[count]  (log10(parsecs) + 6) * 5000
//   uint8   abs[count]   (absolute magnitude + 12) * 10
//   uint8   ci[count]    (B-V + 0.5) * 100
// The Sun is included (at distance ~0) so it shows as a star from elsewhere.
// Stars with no measured parallax carry HYG's placeholder distance of 100 kpc.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const csvPath = process.argv[2];
const magLimit = parseFloat(process.argv[3] || '8.0');
if (!csvPath) {
  console.error('usage: node scripts/build-stars.mjs <hygdata.csv> [magLimit]');
  process.exit(1);
}

function parseLine(line) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; } else quoted = false;
      } else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

const lines = fs.readFileSync(csvPath, 'utf8').split(/\r?\n/);
const header = parseLine(lines[0]);
const col = Object.fromEntries(header.map((h, i) => [h, i]));

const stars = [];
const named = [];
for (let i = 1; i < lines.length; i++) {
  if (!lines[i]) continue;
  const f = parseLine(lines[i]);
  const isSun = f[col.id] === '0';
  const mag = parseFloat(f[col.mag]);
  if (!(mag <= magLimit)) continue;
  const ra = parseFloat(f[col.ra]) * 15; // hours -> degrees
  const dec = parseFloat(f[col.dec]);
  if (!isFinite(ra) || !isFinite(dec)) continue;
  let ci = parseFloat(f[col.ci]);
  if (!isFinite(ci)) ci = 0.6;
  const dist = isSun ? 1e-6 : parseFloat(f[col.dist]);
  const absmag = parseFloat(f[col.absmag]);
  if (!(dist > 0) || !isFinite(absmag)) continue;
  const star = { ra, dec, mag, ci, dist, absmag };
  stars.push(star);
  const proper = f[col.proper];
  if (proper && !isSun) {
    named.push({
      star,
      name: proper,
      ra: +ra.toFixed(3),
      dec: +dec.toFixed(3),
      mag: +mag.toFixed(2),
      spect: f[col.spect] || '',
      ly: dist > 0 && dist < 100000 ? Math.round(dist * 3.26156) : null,
      pc: dist > 0 && dist < 100000 ? +dist.toFixed(4) : null,
      abs: +absmag.toFixed(2),
      ci: +ci.toFixed(2),
      con: f[col.con] || '',
      bayer: f[col.bayer] || '',
    });
  }
}

stars.sort((a, b) => a.mag - b.mag);
named.sort((a, b) => a.mag - b.mag);
// Index into stars.bin, so a named star's place is exactly its catalogue point.
stars.forEach((st, i) => { st.index = i; });
named.forEach((nm) => { nm.i = nm.star.index; delete nm.star; });

const n = stars.length;
const buf = Buffer.alloc(4 + n * 8);
buf.writeUInt32LE(n, 0);
let o = 4;
for (const s of stars) { buf.writeUInt16LE(Math.min(65535, Math.round((s.ra / 360) * 65536)) % 65536, o); o += 2; }
for (const s of stars) { buf.writeInt16LE(Math.round((s.dec / 90) * 32767), o); o += 2; }
for (const s of stars) { buf.writeUInt16LE(Math.max(0, Math.min(65535, Math.round((Math.log10(s.dist) + 6) * 5000))), o); o += 2; }
for (const s of stars) { buf.writeUInt8(Math.max(0, Math.min(255, Math.round((s.absmag + 12) * 10))), o); o += 1; }
for (const s of stars) { buf.writeUInt8(Math.max(0, Math.min(255, Math.round((s.ci + 0.5) * 100))), o); o += 1; }

const binDir = path.join(root, 'public', 'assets', 'space');
fs.mkdirSync(binDir, { recursive: true });
fs.writeFileSync(path.join(binDir, 'stars.bin'), buf);
const jsonDir = path.join(root, 'src', 'components', 'Space');
fs.mkdirSync(jsonDir, { recursive: true });
fs.writeFileSync(path.join(jsonDir, 'namedStars.json'), JSON.stringify(named));

console.log(`stars: ${n} (mag <= ${magLimit}), ${(buf.length / 1024).toFixed(0)} KB; named: ${named.length}`);
