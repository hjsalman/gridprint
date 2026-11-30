// Gridprint flicker engine: recover the electric network frequency (ENF) from the light
// flicker that a CMOS rolling-shutter camera records, and hand it to engine/enf.js for dating.
//
// Physics. Mains-powered lights flicker at 2 x grid frequency (100 Hz in GB). A rolling shutter
// reads the rows of a frame one after another over the read-out time Tr, so row r of frame n
// is a sample of the light at  t = t_n + (r + 0.5) / R * Tr.  The row index is therefore a fast
// time axis (tens of kHz), and the 30 fps frame rate is no longer the sampling limit.
// Between the last row of one frame and the first row of the next there is an idle gap
// (T_frame - Tr) with no samples. See Su, Hajj-Ahmad, Garg & Wu, ICIP 2014
// (https://www.mast.umd.edu/files/paper_ENF/conf_paper11_ICIP14.pdf) and Vatansever, Dirik &
// Memon, IEEE TIFS 2019 (https://arxiv.org/abs/1903.09889).
//
// Pipeline:  row means -> remove scene (temporal smoothing per row) -> place every row at its
// read-out time on a uniform grid (gaps left at zero) -> estimate Tr if unknown (maximise the
// flicker line's contrast) -> extractENF at nominal 2*f0 -> divide deviation by 2.
// Pure JS, no dependencies. Do not import anything but enf.js.

import { extractENF, fft, analyzeAuto, verdict } from './enf.js?v=16';

export const VIDEO_VERSION = '0.1.0';
const median = (a) => { const s = Float64Array.from(a).sort(); return s.length ? s[s.length >> 1] : 0; };

// Frame rate from timestamps (robust to dropped frames).
export function frameRate(times) {
  const d = []; for (let i = 1; i < times.length; i++) { const x = times[i] - times[i - 1]; if (x > 0) d.push(x); }
  return d.length ? 1 / median(d) : 30;
}

// Where the flicker lands in the frame-rate domain. If it lands near 0 Hz (e.g. 25 fps under
// 100 Hz flicker, or 30/60 fps under 120 Hz) the bands are almost static from frame to frame
// and cannot be separated from the scene by temporal filtering.
export function aliasHz(flickerHz, fps) { return Math.abs(flickerHz - Math.round(flickerHz / fps) * fps); }

// Remove the scene: per row, subtract a smooth temporal average (three cascaded boxes of L
// frames, response sinc^3, so the aliased flicker at `aliasHz` is suppressed by > 40 dB in the
// average and survives intact in the residual). Residual is scaled by the frame's mean level so
// bright rows (which carry more flicker) weigh more. Optionally removes each frame's spatial
// mean (an offset common to all rows of a frame is ambiguous with flicker after gap masking).
export function detrendRows(rows, times, opts = {}) {
  const F = rows.length, R = rows[0].length, fps = opts.fps || frameRate(times);
  const fa = opts.aliasHz ?? aliasHz(opts.flickerHz || 100, fps);
  const L = Math.max(3, Math.min(61, opts.boxFrames || Math.ceil(2 * fps / Math.max(fa, 1)) | 1));
  const out = rows.map(() => new Float32Array(R));
  const a = new Float64Array(F), b = new Float64Array(F), cs = new Float64Array(F + 1);
  const box = (src, dst) => {
    cs[0] = 0; for (let i = 0; i < F; i++) cs[i + 1] = cs[i] + src[i];
    const h = L >> 1;
    for (let i = 0; i < F; i++) { const lo = Math.max(0, i - h), hi = Math.min(F, i + h + 1); dst[i] = (cs[hi] - cs[lo]) / (hi - lo); }
  };
  const level = new Float64Array(F);
  for (let r = 0; r < R; r++) {
    for (let n = 0; n < F; n++) a[n] = rows[n][r];
    box(a, b); box(b, a); box(a, b);
    for (let n = 0; n < F; n++) { out[n][r] = rows[n][r] - b[n]; level[n] += b[n]; }
  }
  for (let n = 0; n < F; n++) {
    const lv = Math.max(1e-6, level[n] / R), o = out[n];
    let m = 0; for (let r = 0; r < R; r++) { o[r] /= lv; m += o[r]; }
    if (opts.frameDC !== false) { m /= R; for (let r = 0; r < R; r++) o[r] -= m; }
  }
  // robust clip: motion edges and specular glints produce large outliers
  const samp = []; for (let n = 0; n < F; n += Math.max(1, F >> 7)) for (let r = 0; r < R; r += 7) samp.push(Math.abs(out[n][r]));
  const sd = median(samp) * 1.4826 + 1e-9, cap = (opts.clip || 5) * sd;
  for (const o of out) for (let r = 0; r < R; r++) o[r] = Math.max(-cap, Math.min(cap, o[r]));
  return { resid: out, boxFrames: L, fps, aliasHz: fa };
}

// Put row samples on a uniform time grid at fsOut. readout (s) > 0: row 0 is read first;
// readout < 0: the supplied rows run against the read-out direction. Empty bins stay 0.
export function reconstruct(resid, times, readout, fsOut = 600, t0 = times[0], t1 = times[times.length - 1] + Math.abs(readout) + 1e-3, frameRange = [0, resid.length]) {
  const N = Math.max(1, Math.floor((t1 - t0) * fsOut)), sum = new Float64Array(N), cnt = new Uint16Array(N);
  const R = resid[0].length, Tr = Math.abs(readout), flip = readout < 0;
  for (let n = frameRange[0]; n < frameRange[1]; n++) {
    const o = resid[n], base = (times[n] - t0) * fsOut;
    for (let r = 0; r < R; r++) {
      const rr = flip ? R - 1 - r : r, j = Math.floor(base + (rr + 0.5) / R * Tr * fsOut);
      if (j >= 0 && j < N) { sum[j] += o[r]; cnt[j]++; }
    }
  }
  const x = new Float32Array(N); let filled = 0;
  for (let j = 0; j < N; j++) if (cnt[j]) { x[j] = sum[j] / cnt[j]; filled++; }
  return { x, fs: fsOut, t0, fill: filled / N };
}

// Contrast of the flicker line: averaged periodogram peak within +/-span of fc, divided by the
// median level of the surrounding band (fc +/- 1.5..12 Hz). Noise ~ 1-3; clear flicker >> 10.
export function lineContrast(x, fs, fc, span = 0.6) {
  const NF = 4096, hop = NF >> 1, P = new Float64Array(NF / 2);
  const w = new Float64Array(NF); for (let i = 0; i < NF; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / NF);
  let segs = 0;
  for (let s = 0; s + NF <= x.length; s += hop) {
    const re = new Float64Array(NF), im = new Float64Array(NF);
    for (let i = 0; i < NF; i++) re[i] = x[s + i] * w[i];
    fft(re, im); for (let k = 0; k < NF / 2; k++) P[k] += re[k] * re[k] + im[k] * im[k]; segs++;
  }
  if (!segs) return { contrast: 0, peakHz: fc };
  const df = fs / NF, bin = (f) => Math.round(f / df);
  let pk = 0, pf = fc; for (let k = bin(fc - span); k <= bin(fc + span); k++) if (P[k] > pk) { pk = P[k]; pf = k * df; }
  const bg = []; for (let k = bin(fc - 12); k <= bin(fc + 12); k++) { const d = Math.abs(k * df - fc); if (d >= 1.5) bg.push(P[k]); }
  return { contrast: pk / (median(bg) || 1e-30), peakHz: pf };
}

// Read-out time estimate: try candidate Tr (both directions) on a <= 40 s excerpt and keep the
// one whose reconstruction gives the sharpest flicker line. A wrong direction scrambles the
// in-frame phase; a magnitude error of a few ms only costs a fraction of a dB, so a coarse
// grid (2.5 % of the frame period) plus parabolic refinement is enough.
export function estimateReadout(resid, times, opts = {}) {
  const fps = opts.fps || frameRate(times), Tf = 1 / fps, fc = opts.flickerHz || 100, fsOut = opts.fsOut || 600;
  const F = resid.length, ex = Math.min(F, Math.round((opts.excerpt || 40) * fps)), f0 = Math.max(0, (F - ex) >> 1);
  const lo = opts.minFrac ?? 0.15, hi = opts.maxFrac ?? 1.0, step = opts.stepFrac ?? 0.025;
  const ta = times[f0], tb = times[f0 + ex - 1] + Tf;
  const tried = [];
  for (const sg of [1, -1]) for (let fr = lo; fr <= hi + 1e-9; fr += step) {
    const Tr = sg * fr * Tf, { x } = reconstruct(resid, times, Tr, fsOut, ta, tb, [f0, f0 + ex]);
    tried.push({ readout: Tr, contrast: lineContrast(x, fsOut, fc).contrast });
  }
  let bi = 0; for (let i = 1; i < tried.length; i++) if (tried[i].contrast > tried[bi].contrast) bi = i;
  let best = tried[bi].readout;
  const nb = (d) => tried[bi + d] && Math.sign(tried[bi + d].readout) === Math.sign(best) ? tried[bi + d].contrast : null;
  const y0 = nb(-1), y1 = tried[bi].contrast, y2 = nb(1);
  if (y0 !== null && y2 !== null) { const den = y0 - 2 * y1 + y2; if (den < 0) best += Math.sign(best) * 0.5 * (y0 - y2) / den * step * Tf; }
  const other = tried.filter(t => Math.sign(t.readout) !== Math.sign(best)).reduce((m, t) => Math.max(m, t.contrast), 0);
  return { readout: best, contrast: y1, otherDirection: other, tried };
}

// Main entry. input: { rows: Float32Array[] (row means per frame), times: seconds per frame,
// cols?: Float32Array[] (column means; used when the read-out axis is unknown, e.g. a portrait
// phone video rotated for display), readout?: seconds (signed, see reconstruct) }.
// Returns an object shaped like extractENF output ({t0, win, freq (grid Hz deviation), conf, ...})
// plus `flicker` diagnostics. Feed it to analyzeAuto(prepareMatcher(smoothReference(ref.hz, ext.win)), ext).
export function videoENF(input, opts = {}) {
  const nominal = opts.nominal || 50, fc = 2 * nominal, fsOut = opts.fsOut || 600;
  const times = Float64Array.from(input.times), fps = frameRate(times);
  const axes = [{ axis: 'rows', data: input.rows }];
  if (input.cols && input.readout === undefined) axes.push({ axis: 'cols', data: input.cols });
  let pick = null;
  for (const a of axes) {
    if (!a.data || !a.data.length) continue;
    const d = detrendRows(a.data, times, { fps, flickerHz: fc, frameDC: opts.frameDC, boxFrames: opts.boxFrames });
    const est = input.readout !== undefined ? null : estimateReadout(d.resid, times, { fps, flickerHz: fc, fsOut });
    const readout = input.readout !== undefined ? input.readout : est.readout;
    const cand = { ...a, d, est, readout, contrast: est ? est.contrast : null };
    if (!pick || (cand.contrast ?? 0) > (pick.contrast ?? 0)) pick = cand;
  }
  const rec = reconstruct(pick.d.resid, times, pick.readout, fsOut);
  const full = lineContrast(rec.x, fsOut, fc);
  // 16 s windows: flicker tracks are usually far cleaner than audio hum, and longer windows
  // smooth away the grid detail that makes a match unique (48 s windows failed on a separate
  // synthetic calibration set). Pass opts.win for weak, noisy footage.
  const win = opts.win || 16;
  const ext = extractENF(rec.x, fsOut, { nominal: fc, harmonics: opts.harmonics || [1, 2], span: 0.6, gridStep: 0.004, maxStep: 6, win, spectrum: opts.spectrum });
  const freq = new Float32Array(ext.freq.length); for (let i = 0; i < freq.length; i++) freq[i] = ext.freq[i] / 2;
  const fa = aliasHz(fc, fps);
  const warnings = [];
  if (fa < 1.5) warnings.push(`frame rate ${fps.toFixed(2)} fps is near a divisor of ${fc} Hz: flicker bands are almost static and are removed with the scene`);
  if (full.contrast < 6) warnings.push('no clear flicker line: no mains-lit flicker found, or exposure cancels it (e.g. 1/100 s anti-banding)');
  return {
    ...ext, freq, nominal, span: 0.3, source: 'video',
    flicker: { axis: pick.axis, readout: pick.readout, readoutEstimated: input.readout === undefined, fps, aliasHz: fa, boxFrames: pick.d.boxFrames, contrast: full.contrast, peakHz: full.peakHz, fill: rec.fill, frames: times.length, warnings, estimate: pick.est ? { contrast: pick.est.contrast, otherDirection: pick.est.otherDirection } : null },
  };
}

// Dating for video tracks: analyzeAuto with a 2 mHz agreement tolerance (video tracks are clean;
// at the audio default of 3 mHz the runner-up also scores ~100 % on smooth stretches).
// Use with P = prepareMatcher(smoothReference(ref.hz, ext.win)).
export function analyzeVideo(P, ext, opts = {}) { return analyzeAuto(P, ext, { tol: 0.002, ...opts }); }

// Verdict for video: the engine's verdict, plus a fit gate. A real match fits the grid to well
// under the tolerance; a coincidental one (found by a 2.6-million-offset search) does not.
// The 2 mHz gate was set on a separate synthetic calibration set, not on bench/video.mjs trials.
export function videoVerdict(res, maxRmseMilliHz = 2) {
  const v = verdict(res);
  if ((v.level === 'match' || v.level === 'likely') && !(res.rmseMilliHz <= maxRmseMilliHz)) return { ...v, level: 'weak', gated: 'fit' };
  return v;
}
