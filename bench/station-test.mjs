// SYNTHETIC test of the live station estimator (site/station.js).
// Audio is synthesised: a mains hum whose frequency follows (a) the REAL GB grid frequency path for
// 50 Hz tests (a random stretch of data/gb-2026-10.bin) or (b) a synthetic random-walk path for 60 Hz
// tests (no 60 Hz reference data is in the repo), plus white or speech-like ("babble") noise.
// The audio is fed in 2048-sample blocks exactly like the browser AudioWorklet does.
// Usage: node bench/station-test.mjs [--quick]   -> bench/station-results.json
import fs from 'node:fs';
import { LiveENF, toGPRF, toCSV } from '../site/station.js';
import { parseReference, rng } from '../site/enf.js';

const QUICK = process.argv.includes('--quick');
const WIN = +(process.argv.find(a => a.startsWith('--win='))?.slice(6) || 0) || undefined;
const here = (p) => new URL(p, import.meta.url);
const GB = parseReference(fs.readFileSync(here('../site/data/gb-2026-10.bin')));

function gauss(R) { let u = 0; while (u === 0) u = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * R()); }
const TAU = 2 * Math.PI;

// Frequency path, one value per second (absolute Hz).
function path(nominal, dur, R) {
  const p = new Float64Array(dur + 4);
  if (nominal === 50) { const k = 10 + Math.floor(R() * (GB.count - dur - 20)); for (let i = 0; i < p.length; i++) p[i] = 50 + GB.hz[k + i]; return p; }
  // synthetic 60 Hz: Ornstein-Uhlenbeck random walk, ~15 mHz standard deviation, ~1 mHz/s steps
  let d = (R() - 0.5) * 0.03;
  for (let i = 0; i < p.length; i++) { d += -d / 120 + gauss(R) * 0.0018; p[i] = 60 + d; }
  return p;
}

const PROFILES = {           // relative amplitude of harmonics 1..5 (dB)
  full: [0, -4, -2, -8, -6],
  phone: [-30, -6, 0, -8, -4], // fundamental mostly removed by a phone-style high-pass
  odd: [-12, -20, 0, -24, -6],
};

function run({ nominal, fs, dur, humDb, profile, noise, ppm = 0, seed }) {
  const R = rng(seed), P = path(nominal, dur, R), amps = PROFILES[profile].map(db => Math.pow(10, db / 20));
  const ampPow = amps.reduce((s, a) => s + a * a / 2, 0);
  const humScale = humDb === null ? 0 : Math.sqrt(Math.pow(10, humDb / 10) / ampPow); // hum power relative to noise power 1
  const noiseScale = 0.02, phases = amps.map(() => R() * TAU);
  const fsTrue = fs * (1 + ppm * 1e-6);               // the device's real sample clock
  const est = new LiveENF(fs, { t0: 0, win: WIN });
  const B = 2048, total = Math.floor(dur * fs), x = new Float32Array(B);
  // "babble": speech-band (200-3000 Hz) noise with syllable-rate (~4 Hz) and phrase-rate loudness changes,
  // normalised to the same total power as the white noise
  const aA = 1 - Math.exp(-TAU * 3000 / fs), aB = 1 - Math.exp(-TAU * 200 / fs);
  let lA = 0, lB = 0;
  const bab = (t, g) => { lA += aA * (g - lA); lB += aB * (g - lB); const env = 0.5 + 0.5 * Math.sin(TAU * 3.7 * t) * Math.sin(TAU * 0.31 * t); return (lA - lB) * (0.15 + 1.7 * env); };
  let bscale = 1;
  if (noise === 'babble') { const R2 = rng(seed + 99); let p = 0; const M = 4 * fs; for (let i = 0; i < M; i++) { const v = bab(i / fs, gauss(R2)); p += v * v; } bscale = Math.sqrt(M / p); lA = lB = 0; }
  let ph = 0, firstLock = null;
  const readings = [], grids = [];
  const t1 = performance.now();
  for (let n0 = 0; n0 < total; n0 += B) {
    const nb = Math.min(B, total - n0), xb = nb === B ? x : x.subarray(0, nb);
    for (let i = 0; i < nb; i++) {
      const t = (n0 + i) / fsTrue, s = Math.floor(t), fr = t - s, f = P[s] + (P[s + 1] - P[s]) * fr;
      ph += TAU * f / fsTrue; if (ph > 1e6) ph -= TAU * Math.floor(ph / TAU);
      let hum = 0;
      for (let k = 0; k < 5; k++) hum += amps[k] * Math.sin((k + 1) * ph + phases[k]);
      let nz = gauss(R);
      if (noise === 'babble') nz = 0.95 * bscale * bab(t, nz) + 0.31 * gauss(R);
      xb[i] = noiseScale * (nz + humScale * hum);
    }
    for (const e of est.push(xb)) {
      grids.push(e.grid);
      if (e.locked && firstLock === null) firstLock = e.t;
      if (e.whole && e.locked) {
        const tt = e.t * fs / fsTrue, s = Math.floor(tt), truth = P[s] + (P[s + 1] - P[s]) * (tt - s);
        // also the Hann-weighted mean of the true frequency over the analysis window (what the estimator sees)
        let sw = 0, sf = 0; const W = est.o.win;
        for (let j = 0; j <= 64; j++) { const u = (j + 0.5) / 65, ts = (e.t - W / 2 + u * W) * fs / fsTrue, s2 = Math.floor(ts), w = Math.sin(Math.PI * u) ** 2; sw += w; sf += w * (P[s2] + (P[s2 + 1] - P[s2]) * (ts - s2)); }
        readings.push({ t: e.t, hz: e.hz, err: e.hz - truth, errW: e.hz - sf / sw, sigma: e.sigma, grid: e.grid });
      }
    }
  }
  const cpu = (performance.now() - t1) / 1000;
  const settled = Math.max(0, dur - 10), got = readings.filter(r => r.t >= 10).length;
  const right = readings.filter(r => r.grid === nominal);
  const errs = right.map(r => Math.abs(r.err) * 1000).sort((a, b) => a - b);
  const q = (p) => errs.length ? errs[Math.min(errs.length - 1, Math.floor(p * errs.length))] : null;
  const errsW = right.map(r => Math.abs(r.errW) * 1000).sort((a, b) => a - b);
  const rmseW = errsW.length ? Math.sqrt(errsW.reduce((s, e) => s + e * e, 0) / errsW.length) : null;
  const rmse = errs.length ? Math.sqrt(errs.reduce((s, e) => s + e * e, 0) / errs.length) : null;
  const sig = right.map(r => r.sigma * 1000).sort((a, b) => a - b);
  const bias = right.length ? right.reduce((s, r) => s + r.err, 0) / right.length * 1000 : null;
  return {
    nominal, fs, dur, humDb, profile, noise, ppm,
    finalGrid: grids.at(-1) ?? null, gridOk: humDb === null ? null : grids.at(-1) === nominal,
    firstLockS: firstLock, coverage: settled ? got / settled : 0, wrongGridReadings: readings.length - right.length,
    medianAbsErr_mHz: q(0.5), rmseVsWindowMean_mHz: rmseW, p95AbsErr_mHz: q(0.95), rmse_mHz: rmse, meanBias_mHz: bias,
    medianSigma_mHz: sig.length ? sig[Math.floor(sig.length / 2)] : null, lockedSeconds: readings.length,
    realtimeFactor: dur / cpu,
  };
}

const cases = [];
let seed = 7000;
const DUR = QUICK ? 60 : 180;
for (const nominal of [50, 60]) for (const fs of [48000, 44100]) for (const humDb of [-15, -25, -30, -35, -40])
  for (const profile of ['full', 'phone', 'odd']) for (const noise of ['white', 'babble']) {
    if (QUICK && (fs === 44100 || profile === 'odd')) continue;
    cases.push({ nominal, fs, dur: DUR, humDb, profile, noise, seed: seed++ });
  }
for (const nominal of [50, 60]) cases.push({ nominal, fs: 48000, dur: DUR, humDb: -25, profile: 'phone', noise: 'white', ppm: 40, seed: seed++ });
for (let i = 0; i < (QUICK ? 4 : 12); i++) cases.push({ nominal: i % 2 ? 60 : 50, fs: i % 3 ? 48000 : 44100, dur: DUR, humDb: null, profile: 'full', noise: i % 2 ? 'babble' : 'white', seed: seed++ });

const results = [];
for (const c of cases) {
  const r = run(c); results.push(r);
  const f = (v, d = 2) => v === null || v === undefined ? '  -  ' : v.toFixed(d);
  console.log(`${r.nominal}Hz fs=${r.fs} hum=${r.humDb ?? 'none'}dB ${r.profile}/${r.noise}${r.ppm ? ' ppm=' + r.ppm : ''} -> grid ${r.finalGrid} lock@${f(r.firstLockS, 1)}s cov ${(r.coverage * 100).toFixed(0)}% med ${f(r.medianAbsErr_mHz)} p95 ${f(r.p95AbsErr_mHz)} rmse ${f(r.rmse_mHz)} bias ${f(r.meanBias_mHz)} sigma ${f(r.medianSigma_mHz)} mHz  x${r.realtimeFactor.toFixed(0)} realtime`);
}

// GPRF / CSV round trip through the engine's own parser
const m = new Map(); for (let i = 0; i < 50; i++) if (i !== 20) m.set(1795000000 + i, 60 + 0.001 * Math.round(Math.sin(i) * 30));
const back = parseReference(new Uint8Array(toGPRF(m, 60)));
let rt = back.count === 50 && back.nominal === 60 && back.start === 1795000000;
for (const [k, v] of m) rt &&= Math.abs(60 + back.hz[k - 1795000000] - v) < 1e-9;
const csvOk = toCSV(m).split('\n')[1] === '2026-11-18 11:06:40,60.0000';

// summary by hum level (signal cases)
const summary = {};
for (const r of results.filter(r => r.humDb !== null && !r.ppm)) {
  const k = `${r.nominal}Hz ${r.humDb}dB`; const s = summary[k] ||= { runs: 0, gridOk: 0, coverage: 0, medErr: [], rmse: [], ratio: [], rmseW: [] };
  s.runs++; s.gridOk += r.gridOk ? 1 : 0; s.coverage += r.coverage;
  if (r.medianAbsErr_mHz !== null) { s.medErr.push(r.medianAbsErr_mHz); s.rmse.push(r.rmse_mHz); if (r.medianSigma_mHz) s.ratio.push(r.rmseVsWindowMean_mHz / r.medianSigma_mHz); s.rmseW.push(r.rmseVsWindowMean_mHz); }
}
const med = (a) => a.length ? a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)] : null;
for (const k in summary) { const s = summary[k]; summary[k] = { runs: s.runs, gridCorrect: `${s.gridOk}/${s.runs}`, meanCoverage: +(s.coverage / s.runs).toFixed(3), medianOfMedianAbsErr_mHz: med(s.medErr), medianRmse_mHz: med(s.rmse), medianRmseVsWindowMean_mHz: med(s.rmseW), rmseWOverPredictedSigma: med(s.ratio) }; }
const noiseOnly = results.filter(r => r.humDb === null);
const falseLock = { runs: noiseOnly.length, runsWithAnyLock: noiseOnly.filter(r => r.lockedSeconds > 0).length, lockedSeconds: noiseOnly.reduce((s, r) => s + r.lockedSeconds, 0), totalSeconds: noiseOnly.reduce((s, r) => s + r.dur, 0) };
console.log('\nSUMMARY (synthetic):'); console.table(summary);
console.log('noise-only false locks:', falseLock, '\nGPRF round trip:', rt, ' CSV format:', csvOk);
fs.writeFileSync(here('station-results.json'), JSON.stringify({
  note: 'SYNTHETIC audio. 50 Hz paths are real GB grid frequency (NESO, Oct 2026); 60 Hz paths are a synthetic random walk. Hum level = hum power / broadband noise power at the stated sample rate. 4 estimates/s, one reading per second. Errors are measured against the true instantaneous frequency at each whole second (rmse) and against the Hann-weighted mean of the true frequency over the analysis window (rmseVsWindowMean).',
  generated: new Date().toISOString(), windowSeconds: WIN || 8, summary, falseLock, gprfRoundTrip: rt, csvFormat: csvOk, results,
}, null, 1));
