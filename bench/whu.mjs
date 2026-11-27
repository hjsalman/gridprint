// Real-world validation on the ENF-WHU dataset (Hua et al., IEEE TIFS 2021; MIT licence):
// real smartphone / voice-recorder recordings around Wuhan University with simultaneous mains references.
// Each recording is searched blind across several whole days of reference (harder than the dataset's
// own one-day protocol). Ground truth comes from matching the noise-free per-recording reference
// (H1_ref) inside the one-day reference, as the dataset README prescribes.
//   node bench/whu.mjs <whu-dir>
import fs from 'node:fs';
import path from 'node:path';
import * as E from '../engine/enf.js';

const dir = process.argv[2];
const DAYS = [['043-059', 43, 59], ['089-107', 89, 107], ['116-130', 116, 130]];
const GAP = 900; // seconds of filler between days so nothing can match across a boundary

function readWav(file) {
  const b = fs.readFileSync(file);
  let p = 12, fsr = 0, bits = 16, ch = 1, data = null;
  while (p + 8 <= b.length) {
    const id = b.toString('ascii', p, p + 4), size = b.readUInt32LE(p + 4);
    if (id === 'fmt ') { ch = b.readUInt16LE(p + 10); fsr = b.readUInt32LE(p + 12); bits = b.readUInt16LE(p + 22); }
    if (id === 'data') { data = b.subarray(p + 8, p + 8 + Math.min(size, b.length - p - 8)); break; }
    p += 8 + size + (size & 1);
  }
  if (bits !== 16) throw new Error(`${file}: ${bits}-bit not supported`);
  const n = Math.floor(data.length / 2 / ch), x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = data.readInt16LE(i * 2 * ch) / 32768;
  return { x, fs: fsr };
}

// Per-second instantaneous frequency of a clean mains signal: mix 50 Hz to baseband, average
// over 1/50 s blocks (nulls the 100 Hz image), then the phase slope gives the frequency.
function mainsFreq(x, fs) {
  const B = Math.round(fs / 50), nb = Math.floor(x.length / B), re = new Float64Array(nb), im = new Float64Array(nb);
  const w = 2 * Math.PI * 50 / fs;
  for (let b = 0; b < nb; b++) { let a = 0, c = 0; for (let n = b * B; n < b * B + B; n++) { a += x[n] * Math.cos(w * n); c -= x[n] * Math.sin(w * n); } re[b] = a; im[b] = c; }
  const fb = fs / B, secs = Math.floor(nb / fb), out = new Float64Array(secs);
  for (let s = 0; s < secs; s++) {
    let acc = 0, wsum = 0;
    for (let b = Math.round(s * fb) + 1; b < Math.round((s + 1) * fb) && b < nb; b++) {
      let d = Math.atan2(im[b], re[b]) - Math.atan2(im[b - 1], re[b - 1]);
      while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      const a = Math.hypot(re[b], im[b]); acc += a * d; wsum += a;
    }
    out[s] = wsum ? acc / wsum * fb / (2 * Math.PI) : 0;
  }
  return out;
}

function bestLag(day, seg) {
  let best = Infinity, bk = -1;
  for (let k = 0; k + seg.length <= day.length; k++) {
    let s = 0, m = 0; for (let i = 0; i < seg.length; i++) m += seg[i] - day[k + i]; m /= seg.length;
    for (let i = 0; i < seg.length; i++) { const e = seg[i] - day[k + i] - m; s += e * e; if (s > best) break; }
    if (s < best) { best = s; bk = k; }
  }
  return bk;
}

// ---- build the multi-day reference
const parts = [], dayStart = {};
let total = 0;
for (const [name] of DAYS) {
  const { x, fs } = readWav(path.join(dir, 'day', `${name}_ref.wav`));
  const f = mainsFreq(x, fs); dayStart[name] = total + (parts.length ? GAP : 0);
  if (parts.length) { parts.push(new Float64Array(GAP).fill(0.45)); total += GAP; }
  parts.push(f); total += f.length;
  console.log(`day ${name}: ${f.length} s, freq range ${(Math.min(...f) + 50).toFixed(3)}-${(Math.max(...f) + 50).toFixed(3)} Hz`);
}
const hz = new Float64Array(total); { let o = 0; for (const p of parts) { hz.set(p, o); o += p.length; } }
const PC = {}; const PW = (w) => PC[w] ||= E.prepareMatcher(E.smoothReference(hz, w), 4);

// ---- H1: real recordings with ENF
const rows = [];
for (const [name, a, b] of DAYS) {
  const day = hz.subarray(dayStart[name], dayStart[name] + parts[DAYS.findIndex(d => d[0] === name) * 2].length);
  for (let i = a; i <= b; i++) {
    const id = String(i).padStart(3, '0'), rf = path.join(dir, 'h1', `${id}.wav`);
    if (!fs.existsSync(rf)) continue;
    const ref = readWav(path.join(dir, 'ref', `${id}_ref.wav`)), gtLag = bestLag(day, mainsFreq(ref.x, ref.fs));
    const truth = dayStart[name] + gtLag;
    const { x, fs: fsr } = readWav(rf);
    const t = Date.now(), ext = E.extractENF(x, fsr), res = E.analyzeAuto(PW(ext.win), ext), v = E.verdict(res);
    const off = res.ok ? res.startIndex - truth : null;
    const row = { id, seconds: Math.round(x.length / fsr), level: v.level, off, edited: v.level !== 'weak' && v.edited, agree: res.agreement, sigma: res.sigma, ms: Date.now() - t };
    rows.push(row);
    console.log(`H1 ${id} ${row.seconds}s  ${v.level.padEnd(6)} off ${off}  agree ${res.agreement?.toFixed(2)}  sigma ${res.sigma?.toFixed(1)}${row.edited ? '  (flagged edited)' : ''}`);
  }
}

// ---- H0: real recordings without ENF must not be dated
const h0 = [];
for (const f of fs.readdirSync(path.join(dir, 'h0')).filter(f => f.endsWith('.wav')).sort()) {
  const { x, fs: fsr } = readWav(path.join(dir, 'h0', f));
  const ext = E.extractENF(x, fsr), res = E.analyzeAuto(PW(ext.win), ext), v = E.verdict(res);
  h0.push({ f, seconds: Math.round(x.length / fsr), level: v.level });
  console.log(`H0 ${f} ${Math.round(x.length / fsr)}s ${v.level}`);
}

const ok = (r) => r.off !== null && Math.abs(r.off) <= 10;
const claimed = rows.filter(r => r.level !== 'weak' && r.level !== 'none');
const summary = {
  engineVersion: E.VERSION, searchSpaceSeconds: total, recordings: rows.length,
  datedCorrectly: claimed.filter(ok).length, confidentWrong: claimed.filter(r => !ok(r)).length, declined: rows.length - claimed.length,
  bestGuessCorrectEvenWhenDeclined: rows.filter(ok).length,
  exactSecond: claimed.filter(r => r.off === 0).length, within3s: claimed.filter(r => Math.abs(r.off) <= 3).length,
  falseEditFlags: rows.filter(r => r.edited).length,
  noHumRecordings: h0.length, noHumWronglyDated: h0.filter(r => r.level === 'match' || r.level === 'likely').length,
};
fs.writeFileSync(new URL('./whu-results.json', import.meta.url), JSON.stringify({ summary, rows, h0 }, null, 1));
console.log(JSON.stringify(summary, null, 1));
