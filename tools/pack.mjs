// Packs a NESO 1-second frequency CSV into a compact binary reference file.
// Format (little-endian): "GPRF" | u32 version=1 | f64 startEpochUTC | u32 count | u32 nominalHz | i16[count] deviation in mHz (-32768 = missing)
import fs from 'node:fs';
const [,, input, output] = process.argv;
const lines = fs.readFileSync(input, 'utf8').split(/\r?\n/);
const rows = [];
for (let i = 1; i < lines.length; i++) {
  const l = lines[i]; if (!l) continue;
  const c = l.indexOf(',');
  let ts = l.slice(0, c); if (ts.length === 10) ts += ' 00:00:00';
  rows.push([Date.parse(ts.replace(' ', 'T') + 'Z') / 1000, parseFloat(l.slice(c + 1))]);
}
const start = rows[0][0], end = rows[rows.length - 1][0];
const count = end - start + 1;
const dev = new Int16Array(count).fill(-32768);
let dup = 0, blank = 0, min = 1e9, max = -1e9;
for (const [t, f] of rows) {
  const k = t - start;
  if (!Number.isFinite(f)) { blank++; continue; } // blank or non-numeric cell: leave the second missing, not 0 mHz
  if (dev[k] !== -32768) dup++;
  const v = Math.round((f - 50) * 1000);
  dev[k] = v; min = Math.min(min, v); max = Math.max(max, v);
}
let missing = 0; for (const v of dev) if (v === -32768) missing++;
const head = Buffer.alloc(24);
head.write('GPRF', 0); head.writeUInt32LE(1, 4); head.writeDoubleLE(start, 8); head.writeUInt32LE(count, 16); head.writeUInt32LE(50, 20);
fs.writeFileSync(output, Buffer.concat([head, Buffer.from(dev.buffer)]));
console.log({ start: new Date(start * 1000).toISOString(), count, rows: rows.length, dup, blank, missing, minmHz: min, maxmHz: max });
