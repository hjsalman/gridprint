// SYNTHETIC benchmark for video (light-flicker) dating. The flicker follows the REAL GB grid
// frequency (data/gb-2026-10.bin, NESO 1-second data), but the videos themselves are simulated
// row means, not camera footage. Real-camera validation is still outstanding (docs/flicker.md).
//
// Each trial: a rolling-shutter camera (30 or 29.97 fps, 720 or 1080 rows, read-out 35-90 % of
// the frame period, either read-out direction, exposure 1/4000..1/150 s with its sinc
// attenuation) films a scene lit by mains light whose flicker depth is 0.5-3 %. The scene has a
// textured row profile, moving objects, camera shake, auto-exposure gain changes, sensor and
// compression noise; frames are captured with clock error and timing jitter and ~0.5 % are
// dropped, while the container timestamps stay nominal. The analyser gets only row means and
// timestamps: read-out time and direction are estimated blind, then the whole month is searched.
//
// usage: node bench/video.mjs [--quick]
import fs from 'node:fs';
import * as E from '../engine/enf.js';
import { videoENF, analyzeVideo, videoVerdict } from '../engine/video.js';

const quick = process.argv.includes('--quick');
const load = (p) => E.parseReference(fs.readFileSync(new URL(p, import.meta.url)));
const ref = load('../site/data/gb-2026-10.bin');                  // the reference we search
const other = load('../site/data/gb-2026-09-slice.bin');          // 2 h of Sept 2026: NOT in the reference
const PC = {}; const PW = (w) => PC[w] ||= E.prepareMatcher(E.smoothReference(ref.hz, w));

// cumulative flicker phase (rad) at whole seconds: flicker is at 2 x grid frequency
function phaseTable(R) {
  const P = new Float64Array(R.count + 1);
  for (let s = 0; s < R.count; s++) P[s + 1] = P[s] + 2 * Math.PI * 2 * (R.nominal + 0.5 * (R.hz[s] + R.hz[Math.min(R.count - 1, s + 1)]));
  return (t) => { const s = Math.floor(t), fr = t - s, h0 = R.hz[s], h1 = R.hz[Math.min(R.count - 1, s + 1)]; return P[s] + 2 * Math.PI * 2 * (R.nominal * fr + h0 * fr + (h1 - h0) * fr * fr / 2); };
}
const PH = { ref: phaseTable(ref), other: phaseTable(other) };
const sinc = (x) => Math.abs(x) < 1e-9 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);

function makeVideo(o) {
  const R = E.rng(o.seed), gauss = () => Math.sqrt(-2 * Math.log(R() + 1e-12)) * Math.cos(2 * Math.PI * R());
  const phase = PH[o.src || 'ref'], fpsNom = o.fps, Tf = (1 / fpsNom) * (1 + o.clockPpm * 1e-6);
  const rows = o.rows, F = Math.floor(o.dur * fpsNom), Tr = o.readoutFrac * Tf, E1 = o.exposure;
  const a1 = sinc(2 * ref.nominal * E1), a2 = sinc(4 * ref.nominal * E1), th2 = R() * 2 * Math.PI;
  // scene row profile
  const base = new Float64Array(rows).fill(80 + R() * 60);
  for (let g = 0; g < 6; g++) { const c = R() * rows, w = 20 + R() * 180, a = (R() - 0.5) * 100; for (let r = 0; r < rows; r++) base[r] += a * Math.exp(-0.5 * ((r - c) / w) ** 2); }
  for (let s = 0; s < 3; s++) { const c = Math.floor(R() * rows), a = (R() - 0.5) * 60; for (let r = c; r < rows; r++) base[r] += a; }
  for (let r = 0; r < rows; r++) base[r] = Math.max(12, Math.min(235, base[r] + 4 * gauss()));
  const objs = Array.from({ length: o.motion === 'high' ? 3 : 1 }, () => ({ c: R() * rows, v: 0, w: 30 + R() * 100, a: (R() - 0.3) * (o.motion === 'high' ? 70 : 35) }));
  let shift = 0, sv = 0, gain = 1, gTarget = 1, nextStep = 0;
  const data = [], times = [], buf = new Float64Array(rows);
  for (let n = 0; n < F; n++) {
    // scene dynamics (per frame)
    sv = 0.9 * sv + (o.motion === 'high' ? 0.6 : 0.2) * gauss(); shift = 0.995 * shift + sv;
    for (const b of objs) { b.v = 0.97 * b.v + (o.motion === 'high' ? 1.5 : 0.5) * gauss(); b.c += b.v; if (b.c < -b.w) b.c = rows + b.w; if (b.c > rows + b.w) b.c = -b.w; }
    if (n >= nextStep) { gTarget = 1 + (R() - 0.5) * 0.12; nextStep = n + Math.floor(fpsNom * (5 + R() * 25)); }
    gain += (gTarget - gain) * 0.08;
    const tCap = n * Tf + o.jitter * gauss();               // true capture time of row 0
    if (R() < o.dropRate) continue;
    for (let r = 0; r < rows; r++) {
      const p = r + shift, i0 = Math.floor(p), fr = p - i0, a = base[Math.max(0, Math.min(rows - 1, i0))], b = base[Math.max(0, Math.min(rows - 1, i0 + 1))];
      let v = a + (b - a) * fr;
      for (const ob of objs) v += ob.a * Math.exp(-0.5 * ((r - ob.c) / ob.w) ** 2);
      buf[r] = Math.max(2, v) * gain;
    }
    const out = new Float32Array(rows);
    for (let r = 0; r < rows; r++) {
      const rr = o.flip ? rows - 1 - r : r;                   // stored row order vs read-out order
      const t = o.k + tCap + (r + 0.5) / rows * Tr + E1 / 2;
      let fl = 0;
      if (o.depth > 0) { const ph = phase(t); fl = o.depth * (a1 * Math.cos(ph) + 0.3 * a2 * Math.cos(2 * ph + th2)); }
      out[rr] = Math.min(255, buf[rr] * (1 + fl) + o.noise * gauss());
    }
    data.push(out); times.push(n / fpsNom);                  // container timestamps are nominal
  }
  return { rows: data, times, truth: { readout: (o.flip ? -1 : 1) * Tr } };
}

const T = E.rng(7), pick = (a) => a[Math.floor(T() * a.length)], U = (a, b) => a + (b - a) * T();
const trials = [];
const DUR = quick ? [300] : [120, 300, 600], DEP = quick ? [0.01] : [0.005, 0.01, 0.03], REPS = quick ? 2 : 3;
let seed = 500;
const common = () => ({ fps: pick([30, 30000 / 1001]), rows: pick([720, 1080]), readoutFrac: U(0.35, 0.9), flip: T() < 0.3,
  exposure: Math.exp(U(Math.log(1 / 4000), Math.log(1 / 150))), noise: U(0.2, 0.6), motion: T() < 0.5 ? 'high' : 'low',
  clockPpm: U(-30, 30), jitter: 1e-4, dropRate: 0.005, seed: seed++ });
for (const dur of DUR) for (const depth of DEP) for (let i = 0; i < REPS; i++) trials.push({ kind: 'dated', dur, depth, k: Math.floor(U(10, ref.count - dur - 10)), ...common() });
for (let i = 0; i < (quick ? 2 : 6); i++) { const dur = [120, 300, 600][i % 3]; trials.push({ kind: 'no-flicker', dur, depth: 0, k: Math.floor(U(10, ref.count - dur - 10)), ...common() }); }
for (let i = 0; i < (quick ? 1 : 3); i++) { const dur = [120, 300, 600][i % 3]; trials.push({ kind: 'anti-banding-1/100s', dur, depth: 0.03, k: Math.floor(U(10, ref.count - dur - 10)), ...common(), exposure: 0.01 }); }
for (let i = 0; i < (quick ? 1 : 4); i++) { const dur = [120, 300, 600, 600][i]; trials.push({ kind: 'impostor', src: 'other', dur, depth: 0.03, k: Math.floor(U(10, other.count - dur - 10)), ...common() }); }

// stress tier: where does it break? 300 s, 0.5 % depth, row-mean noise far above the default
// (stands in for heavy compression / dark scenes; real codecs are not modelled)
const STRESS = quick ? [] : [2, 5, 10, 20];
for (const noise of STRESS) for (let i = 0; i < 2; i++) trials.push({ kind: 'stress', dur: 300, depth: 0.005, k: Math.floor(U(10, ref.count - 310)), ...common(), noise });

const out = [];
for (const tr of trials) {
  const t0 = Date.now(), v = makeVideo(tr);
  const ext = videoENF({ rows: v.rows, times: v.times });
  const res = analyzeVideo(PW(ext.win), ext), vd = videoVerdict(res);
  const off = res.ok ? res.startIndex - tr.k : null, claimed = vd.level === 'match' || vd.level === 'likely';
  const row = { kind: tr.kind, dur: tr.dur, depth: tr.depth, fps: +tr.fps.toFixed(3), rows: tr.rows, exposureMs: +(tr.exposure * 1000).toFixed(3), motion: tr.motion, noise: +tr.noise.toFixed(2),
    readoutTrueMs: +(v.truth.readout * 1000).toFixed(2), readoutEstMs: +(ext.flicker.readout * 1000).toFixed(2), contrast: +ext.flicker.contrast.toFixed(1),
    level: vd.level, gated: vd.gated || null, claimed, offsetSeconds: tr.kind === 'impostor' ? null : off, correct: tr.kind === 'dated' || tr.kind === 'stress' || tr.kind.startsWith('anti') ? claimed && off !== null && Math.abs(off) <= 10 : null,
    sigma: res.sigma !== undefined ? +res.sigma.toFixed(2) : null, agreement: res.agreement !== undefined ? +res.agreement.toFixed(3) : null, edited: claimed && vd.edited, rmseMilliHz: res.rmseMilliHz !== undefined ? +res.rmseMilliHz.toFixed(2) : null, seconds: (Date.now() - t0) / 1000 };
  out.push(row);
  console.log(row.kind.padEnd(20), String(row.dur).padStart(4) + 's', `d=${(row.depth * 100).toFixed(1)}%`, `exp=${row.exposureMs}ms`, row.motion, `Tr ${row.readoutTrueMs}/${row.readoutEstMs}ms`, `C=${row.contrast}`, row.level, 'off', row.offsetSeconds, row.correct === null ? '' : row.correct ? 'OK' : 'MISS', `${row.seconds}s`);
}
const dated = out.filter(r => r.kind === 'dated');
const cell = (rows) => ({ n: rows.length, correct: rows.filter(r => r.correct).length, claimed: rows.filter(r => r.claimed).length, wrongClaims: rows.filter(r => r.claimed && !r.correct).length });
const summary = { synthetic: true, note: 'Simulated rolling-shutter row means; flicker phase driven by real GB grid frequency (NESO, Oct 2026). Not real camera footage.', dated: cell(dated), byDuration: {}, byDepth: {},
  noFlicker: { n: out.filter(r => r.kind === 'no-flicker').length, claimed: out.filter(r => r.kind === 'no-flicker' && r.claimed).length },
  antiBanding: cell(out.filter(r => r.kind.startsWith('anti'))),
  impostor: { n: out.filter(r => r.kind === 'impostor').length, falseMatch: out.filter(r => r.kind === 'impostor' && r.level === 'match').length, falseLikely: out.filter(r => r.kind === 'impostor' && r.level === 'likely').length },
  stress: Object.fromEntries(STRESS.map(n => [`noise ${n} DN`, cell(out.filter(r => r.kind === 'stress' && r.noise === n))])),
  falseEditsOnCleanFiles: dated.filter(r => r.edited).length,
  readoutAbsErrorMs: (() => { const e = dated.map(r => Math.abs(r.readoutEstMs - r.readoutTrueMs)).sort((a, b) => a - b); return { median: e[e.length >> 1], max: e[e.length - 1], wrongDirection: dated.filter(r => Math.sign(r.readoutEstMs) !== Math.sign(r.readoutTrueMs)).length }; })(),
  timingErrorSeconds: (() => { const e = dated.filter(r => r.claimed).map(r => Math.abs(r.offsetSeconds)).sort((a, b) => a - b); return e.length ? { median: e[e.length >> 1], max: e[e.length - 1] } : null; })() };
for (const d of DUR) summary.byDuration[`${d}s`] = cell(dated.filter(r => r.dur === d));
for (const d of DEP) summary.byDepth[`${d * 100}%`] = cell(dated.filter(r => r.depth === d));
if (!quick) fs.writeFileSync(new URL('./video-results.json', import.meta.url), JSON.stringify({ summary, trials: out }, null, 1));
console.log(JSON.stringify(summary, null, 1));
