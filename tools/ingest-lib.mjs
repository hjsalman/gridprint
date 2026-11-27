// Shared helpers for the ingest-*.mjs tools: accumulate samples into 1-second bins,
// validate (gaps, duplicates, range), and write the GPRF reference format used by tools/pack.mjs.
//
// GPRF v1 (little-endian): "GPRF" | u32 version=1 | f64 startEpochUTC (s) | u32 count | u32 nominalHz
//                          | i16[count] deviation from nominal in mHz (-32768 = missing)
import fs from 'node:fs';
import readline from 'node:readline';

export const MISSING = -32768;

// Accumulates (utcSeconds, deviation_mHz) samples. Several samples in the same second are averaged
// (used for 10 Hz sources); a second written by two different *rows* at 1 Hz counts as a duplicate.
export class SecondBins {
  constructor({ dupIsAverage = false } = {}) {
    this.sum = new Map(); this.n = new Map();
    this.dupIsAverage = dupIsAverage; this.rows = 0; this.dup = 0; this.rejected = 0; this.backwards = 0;
    this.lastT = -Infinity;
  }
  add(t, mHz) {
    this.rows++;
    if (!Number.isFinite(t) || !Number.isFinite(mHz) || Math.abs(mHz) > 5000) { this.rejected++; return; }
    if (t < this.lastT) this.backwards++;
    this.lastT = t;
    const k = Math.round(t);
    const s = this.sum.get(k);
    if (s === undefined) { this.sum.set(k, mHz); this.n.set(k, 1); return; }
    if (!this.dupIsAverage) this.dup++;
    this.sum.set(k, s + mHz); this.n.set(k, this.n.get(k) + 1);
  }
  keys() { return [...this.sum.keys()].sort((a, b) => a - b); }
}

// Build the GPRF buffer, optionally clipped to [from, to) epoch seconds.
export function toGPRF(bins, nominal, { from = -Infinity, to = Infinity } = {}) {
  const keys = bins.keys().filter(k => k >= from && k < to);
  if (!keys.length) throw new Error('no samples in range');
  const start = keys[0], end = keys[keys.length - 1], count = end - start + 1;
  const dev = new Int16Array(count).fill(MISSING);
  let min = Infinity, max = -Infinity, sumsq = 0;
  for (const k of keys) {
    const v = Math.max(-32767, Math.min(32767, Math.round(bins.sum.get(k) / bins.n.get(k))));
    dev[k - start] = v; min = Math.min(min, v); max = Math.max(max, v); sumsq += v * v;
  }
  const head = Buffer.alloc(24);
  head.write('GPRF', 0); head.writeUInt32LE(1, 4); head.writeDoubleLE(start, 8);
  head.writeUInt32LE(count, 16); head.writeUInt32LE(nominal, 20);
  const buf = Buffer.concat([head, Buffer.from(dev.buffer)]);
  return { buf, report: validate(dev, start, nominal, { rows: bins.rows, dup: bins.dup, rejected: bins.rejected, backwards: bins.backwards, minmHz: min, maxmHz: max, rmsmHz: +Math.sqrt(sumsq / keys.length).toFixed(1) }) };
}

// Gap statistics for an i16 deviation array.
export function validate(dev, start, nominal, extra = {}) {
  let missing = 0, gaps = 0, longest = 0, run = 0, flat = 0, longestFlat = 0, prev = null;
  for (const v of dev) {
    if (v === MISSING) { missing++; run++; if (run === 1) gaps++; longest = Math.max(longest, run); prev = null; continue; }
    run = 0;
    if (prev === v) { flat++; longestFlat = Math.max(longestFlat, flat); } else flat = 0;
    prev = v;
  }
  return {
    start: new Date(start * 1000).toISOString(), end: new Date((start + dev.length - 1) * 1000).toISOString(),
    nominalHz: nominal, count: dev.length, missing, missingPct: +(100 * missing / dev.length).toFixed(3),
    gaps, longestGapS: longest, longestFlatRunS: longestFlat + (longestFlat ? 1 : 0), ...extra,
  };
}

export function writeGPRF(out, buf) { fs.writeFileSync(out, buf); return buf.length; }

export async function* lines(file) {
  const rl = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
  for await (const l of rl) yield l;
}

// "YYYY-MM-DD HH:MM:SS(.fff)" interpreted as UTC -> epoch seconds (float).
export function parseUTC(s) {
  const y = +s.slice(0, 4), mo = +s.slice(5, 7), d = +s.slice(8, 10);
  const h = +s.slice(11, 13), mi = +s.slice(14, 16), sec = parseFloat(s.slice(17)) || 0;
  return Date.UTC(y, mo - 1, d, h, mi) / 1000 + sec;
}

// Offset (seconds east of UTC) of an IANA zone at a given UTC instant.
const fmtCache = new Map();
export function zoneOffset(zone, utcSec) {
  let f = fmtCache.get(zone);
  if (!f) { f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }); fmtCache.set(zone, f); }
  const p = Object.fromEntries(f.formatToParts(new Date(Math.floor(utcSec) * 1000)).map(x => [x.type, x.value]));
  return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) / 1000) - Math.floor(utcSec);
}

// Local wall-clock seconds (parsed as if UTC) -> UTC seconds for an IANA zone.
// For the repeated hour at the end of DST, `prevUtc` resolves the ambiguity (time must not go backwards).
export function localToUTC(zone, wallSec, prevUtc = -Infinity) {
  const o1 = zoneOffset(zone, wallSec - zoneOffset(zone, wallSec));
  const o2 = zoneOffset(zone, wallSec - o1);
  const cands = [...new Set([o1, o2, o1 + 3600, o1 - 3600])]
    .map(o => wallSec - o).filter(u => zoneOffset(zone, u) === wallSec - u).sort((a, b) => a - b);
  if (!cands.length) return wallSec - o2; // in the skipped spring-forward hour (should not occur)
  for (const u of cands) if (u >= prevUtc - 1) return u;
  return cands[cands.length - 1];
}
