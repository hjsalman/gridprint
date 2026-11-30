// Runs the Gridprint engine off the main thread.
import * as E from './enf.js?v=16';

let REF = null, OTHER = null, READY = false;
const PC = {};
function matcher(win) { if (!PC[win]) { const rs = E.smoothReference(REF.hz, win); PC[win] = { rs, P: E.prepareMatcher(rs, 4) }; } return PC[win]; }
const post = (type, data = {}) => self.postMessage({ type, ...data });

async function load(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('could not load ' + url);
  return E.parseReference(await r.arrayBuffer());
}

async function init() {
  if (READY) return;
  post('stage', { stage: 'ref', label: 'Loading 2,678,400 seconds of grid data' });
  REF = await load('data/gb-2026-10.bin');
  READY = true;
  post('ready', { start: REF.start, count: REF.count, overview: overview(REF.hz, 1400), live: liveSlice() });
}

// One hour of the real October record that matches today's day of month and time of day (UTC),
// for the replay ticker on the home page.
function liveSlice() {
  const now = new Date(), H = 3600;
  let i = (now.getUTCDate() - 1) * 86400 + now.getUTCHours() * 3600 + now.getUTCMinutes() * 60 + now.getUTCSeconds();
  i = Math.max(0, Math.min(REF.count - H, i - 60)); // start a minute back so the sparkline is full at once
  return { index: i, startMs: (REF.start + i) * 1000, values: Float32Array.from(REF.hz.subarray(i, i + H)) };
}

// min/max envelope of the month for drawing
function overview(hz, bins) {
  const out = new Float32Array(bins * 2), per = hz.length / bins;
  for (let b = 0; b < bins; b++) {
    let lo = 1, hi = -1;
    for (let i = Math.floor(b * per); i < Math.floor((b + 1) * per); i++) { const v = hz[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    out[b * 2] = lo; out[b * 2 + 1] = hi;
  }
  return out;
}


async function analyze(samples, fs, meta) {
  await init();
  post('stage', { stage: 'extract', label: 'Isolating the mains hum' });
  const ext = E.extractENF(samples, fs, { spectrum: true });
  post('stage', { stage: 'search', label: 'Searching every second of October 2026' });
  const { rs: RS, P } = matcher(ext.win);
  const res = E.analyzeAuto(P, ext);
  const v = E.verdict(res);
  const out = { verdict: v, meta, t0: ext.t0, freq: ext.freq, harmPower: ext.harmPower, harmonics: ext.harmonics, span: ext.span };
  out.spectrum = ext.spectrum ? ext.spectrum.filter((_, i) => i % Math.max(1, Math.ceil(ext.spectrum.length / 300)) === 0) : null;
  if (res.ok) {
    post('stage', { stage: 'cuts', label: 'Checking for cuts and splices' });
    out.res = { ...res, q: undefined, candidates: undefined, gridAligned: undefined };
    out.track = res.q;
    out.grid = RS.slice(res.k, res.k + res.q.length);
    out.startEpoch = REF.start + res.k - ext.t0;
    out.candidates = (res.candidates || []).map(c => [c.k / RS.length, c.score]);
    out.gridAligned = res.gridAligned || null; out.cuts = res.cuts || [];
    out.refStart = REF.start; out.refCount = REF.count;
  } else out.res = res;
  post('result', out);
}

async function sample(kind, seed) {
  await init();
  const R = E.rng(seed), fs = 8000;
  let pieces, hz = REF.hz, truth = {}, label;
  if (kind === 'mystery') {
    const k = 3600 + Math.floor(R() * (REF.count - 7200));
    pieces = [{ k, dur: 300 }]; truth = { startEpoch: REF.start + k, kind };
    label = 'Mystery recording (5 min)';
  } else if (kind === 'edited') {
    const k = 3600 + Math.floor(R() * (REF.count - 9000)), cut = 120 + Math.floor(R() * 300);
    pieces = [{ k, dur: 300 }, { k: k + 300 + cut, dur: 300 }]; truth = { startEpoch: REF.start + k, cutAt: 300, cutSeconds: cut, kind };
    label = 'Edited recording (10 min, something removed)';
  } else {
    if (!OTHER) OTHER = await load('data/gb-2026-09-slice.bin');
    const k = Math.floor(R() * (OTHER.count - 400));
    hz = OTHER.hz; pieces = [{ k, dur: 300 }]; truth = { startEpoch: OTHER.start + k, kind, outside: true };
    label = 'Recording from September (not in the database)';
  }
  post('stage', { stage: 'synth', label: 'Building the sample recording' });
  const x = E.synthesize(hz, pieces, fs, { seed, humDb: -27, clockPpm: (R() - 0.5) * 50, highpass: 90 });
  post('sample', { samples: x, fs, truth, label }, );
  await analyze(x, fs, { label, truth });
}

self.onmessage = async (e) => {
  const d = e.data;
  try {
    if (d.type === 'init') await init();
    else if (d.type === 'analyze') await analyze(d.samples, d.fs, d.meta);
    else if (d.type === 'sample') await sample(d.kind, d.seed);
  } catch (err) { post('error', { message: String(err && err.message || err) }); }
};
