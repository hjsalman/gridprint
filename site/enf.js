// Gridprint ENF engine: extract the mains-hum frequency from a recording and
// find when it was recorded by matching against a grid frequency reference.
// Pure JS, no dependencies. Runs in browsers (module or worker) and Node.

export const VERSION = '0.2.1';

// Longer analysis windows average out noise; pick the longest the clip can afford.
export function windowFor(seconds) { return seconds >= 240 ? 48 : seconds >= 150 ? 32 : 24; }

// ---------- reference ----------

export function parseReference(buf) {
  const dv = new DataView(buf instanceof ArrayBuffer ? buf : buf.buffer, buf.byteOffset || 0);
  const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (magic !== 'GPRF') throw new Error('not a Gridprint reference file');
  const start = dv.getFloat64(8, true), count = dv.getUint32(16, true), nominal = dv.getUint32(20, true);
  const base = (buf instanceof ArrayBuffer ? buf : buf.buffer).slice((buf.byteOffset || 0) + 24, (buf.byteOffset || 0) + 24 + count * 2);
  const dev = new Int16Array(base);
  const hz = new Float64Array(count);
  let last = 0;
  for (let i = 0; i < count; i++) { const v = dev[i]; if (v !== -32768) last = v / 1000; hz[i] = last; }
  return { start, count, nominal, hz };
}

// Smooth the 1-second reference with the same weighting the extractor applies.
export function smoothReference(hz, win = 16) {
  const half = Math.floor(win / 2), k = [];
  for (let j = -half; j <= half; j++) { const h = 0.5 + 0.5 * Math.cos(Math.PI * j / (half + 1)); k.push(h * h); }
  const ks = k.reduce((a, b) => a + b, 0);
  const out = new Float64Array(hz.length);
  for (let i = 0; i < hz.length; i++) {
    let s = 0, w = 0;
    for (let j = -half; j <= half; j++) { const p = i + j; if (p < 0 || p >= hz.length) continue; s += hz[p] * k[j + half]; w += k[j + half]; }
    out[i] = s / w;
  }
  void ks;
  return out;
}

// ---------- extraction ----------

// Returns per-second hum frequency deviation (Hz from nominal) plus confidence.
export function extractENF(x, fs, opts = {}) {
  const nominal = opts.nominal || 50, win = opts.win || windowFor(x.length / fs), span = opts.span || 0.3;
  const harmonics = (opts.harmonics || [1, 2, 3, 4]).filter(h => h * nominal < fs / 2 - 10);
  // Mix each harmonic to baseband, then decimate with a 3rd-order CIC-style filter
  // (nulls at every multiple of nominal/2, so neighbouring harmonics cancel; sidelobes ~ -39 dB).
  const Bs = Math.max(1, Math.round(fs / (2 * nominal))), D = 4, B = Bs * D, fb = fs / B;
  const nsub = Math.floor(x.length / Bs), nb = Math.floor(nsub / D);
  const taps = [1, 3, 6, 10, 12, 12, 10, 6, 3, 1], tsum = 64 * B;
  const bb = harmonics.map(h => {
    const sr = new Float64Array(nsub), si = new Float64Array(nsub);
    const w = 2 * Math.PI * h * nominal / fs, cw = Math.cos(w), sw = Math.sin(w);
    for (let b = 0; b < nsub; b++) {
      const n0 = b * Bs, ph = (w * n0) % (2 * Math.PI);
      let c = Math.cos(ph), s = Math.sin(ph), ar = 0, ai = 0;
      for (let n = n0, e = n0 + Bs; n < e; n++) {
        const v = x[n]; ar += v * c; ai -= v * s;
        const c2 = c * cw - s * sw; s = s * cw + c * sw; c = c2;
      }
      sr[b] = ar; si[b] = ai;
    }
    const re = new Float64Array(nb), im = new Float64Array(nb);
    for (let b = 0; b < nb; b++) {
      // centre the 10-tap kernel on sub-block b*D + 1.5 (the block centre)
      let ar = 0, ai = 0;
      for (let t = 0; t < 10; t++) { const p = b * D + t - 3; if (p < 0 || p >= nsub) continue; ar += taps[t] * sr[p]; ai += taps[t] * si[p]; }
      re[b] = ar / tsum; im[b] = ai / tsum;
    }
    return { h, re, im };
  });

  const M = Math.round(win * fb), dur = x.length / fs;
  const hann = new Float64Array(M);
  for (let i = 0; i < M; i++) hann[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * (i + 0.5) / M);
  const t0 = Math.ceil(win / 2), t1 = Math.floor(dur - win / 2);
  const n = Math.max(0, t1 - t0 + 1);
  const freq = new Float32Array(n), conf = new Float32Array(n);
  const SPEC_BINS = 61;
  const harmPower = harmonics.map(() => 0);
  const wr = harmonics.map(() => new Float64Array(M)), wi = harmonics.map(() => new Float64Array(M)), energy = new Float64Array(harmonics.length);
  const specRaw = [];

  const score = (d) => {
    let s = 0;
    for (let k = 0; k < harmonics.length; k++) {
      if (energy[k] <= 0) continue;
      const nu = harmonics[k] * d, a = -2 * Math.PI * nu / fb, ca = Math.cos(a), sa = Math.sin(a);
      let c = 1, sn = 0, xr = 0, xi = 0; const r = wr[k], im = wi[k];
      for (let i = 0; i < M; i++) {
        xr += r[i] * c - im[i] * sn; xi += r[i] * sn + im[i] * c;
        const c2 = c * ca - sn * sa; sn = sn * ca + c * sa; c = c2;
      }
      s += (xr * xr + xi * xi) / energy[k];
    }
    return s / harmonics.length;
  };
  const harmScore = (k, d) => {
    const nu = harmonics[k] * d, a = -2 * Math.PI * nu / fb, ca = Math.cos(a), sa = Math.sin(a);
    let c = 1, sn = 0, xr = 0, xi = 0; const r = wr[k], im = wi[k];
    for (let i = 0; i < M; i++) {
      xr += r[i] * c - im[i] * sn; xi += r[i] * sn + im[i] * c;
      const c2 = c * ca - sn * sa; sn = sn * ca + c * sa; c = c2;
    }
    return energy[k] > 0 ? (xr * xr + xi * xi) / energy[k] : 0;
  };

  // Score surface on a 2 mHz grid for each harmonic, then weight harmonics by how tonal
  // they are and follow the most plausible continuous path (Viterbi): the grid frequency
  // physically cannot jump more than a few mHz per second.
  const GSTEP = opts.gridStep || 0.002, G = Math.round(2 * span / GSTEP) + 1, H = harmonics.length;
  const cosT = [], sinT = [];
  for (let k = 0; k < H; k++) {
    const c = new Float32Array(G * M), s = new Float32Array(G * M);
    for (let g = 0; g < G; g++) {
      const a = -2 * Math.PI * harmonics[k] * (-span + g * GSTEP) / fb;
      for (let i = 0; i < M; i++) { c[g * M + i] = Math.cos(a * i); s[g * M + i] = Math.sin(a * i); }
    }
    cosT.push(c); sinT.push(s);
  }
  const S = harmonics.map(() => new Float32Array(n * G));
  for (let j = 0; j < n; j++) {
    const t = t0 + j, i0 = Math.round(t * fb - M / 2);
    for (let k = 0; k < H; k++) {
      const z = bb[k]; let e = 0;
      for (let i = 0; i < M; i++) {
        const p = i0 + i, ok = p >= 0 && p < nb;
        const a = ok ? z.re[p] * hann[i] : 0, b = ok ? z.im[p] * hann[i] : 0;
        wr[k][i] = a; wi[k][i] = b; e += a * a + b * b;
      }
      energy[k] = e * M;
      const r = wr[k], im = wi[k], c = cosT[k], s = sinT[k], row = S[k], off = j * G;
      for (let g = 0; g < G; g++) {
        let xr = 0, xi = 0; const o = g * M;
        for (let i = 0; i < M; i++) { const cc = c[o + i], ss = s[o + i]; xr += r[i] * cc - im[i] * ss; xi += r[i] * ss + im[i] * cc; }
        row[off + g] = energy[k] > 0 ? (xr * xr + xi * xi) / energy[k] : 0;
      }
    }
  }
  // harmonic weights from tonality (peak minus mean, averaged over time)
  const wts = harmonics.map((_, k) => {
    let acc = 0;
    for (let j = 0; j < n; j++) { let mx = 0, mean = 0; const off = j * G; for (let g = 0; g < G; g++) { const v = S[k][off + g]; mean += v; if (v > mx) mx = v; } acc += mx - mean / G; }
    return Math.max(1e-6, acc / Math.max(1, n));
  });
  const wsum = wts.reduce((a, b) => a + b, 0);
  for (let k = 0; k < H; k++) harmPower[k] = wts[k];
  const C = new Float32Array(n * G), rowMean = new Float32Array(n), rowSd = new Float32Array(n);
  for (let j = 0; j < n; j++) {
    let m1 = 0, m2 = 0; const off = j * G;
    for (let g = 0; g < G; g++) { let v = 0; for (let k = 0; k < H; k++) v += wts[k] * wts[k] * S[k][off + g]; v /= wsum * wsum / H; C[off + g] = v; m1 += v; m2 += v * v; }
    rowMean[j] = m1 / G; rowSd[j] = Math.sqrt(Math.max(1e-12, m2 / G - (m1 / G) ** 2));
  }
  // Viterbi on per-row standardized scores
  const maxStep = opts.maxStep || 6, lambda = opts.lambda ?? 0.5;
  let prev = new Float64Array(G), cur = new Float64Array(G);
  const back = new Int16Array(n * G);
  for (let g = 0; g < G; g++) prev[g] = n ? (C[g] - rowMean[0]) / rowSd[0] : 0;
  for (let j = 1; j < n; j++) {
    const off = j * G;
    for (let g = 0; g < G; g++) {
      let best = -Infinity, bg = g;
      for (let d = -maxStep; d <= maxStep; d++) { const p = g + d; if (p < 0 || p >= G) continue; const v = prev[p] - lambda * Math.abs(d); if (v > best) { best = v; bg = p; } }
      cur[g] = best + (C[off + g] - rowMean[j]) / rowSd[j]; back[off + g] = bg;
    }
    [prev, cur] = [cur, prev];
  }
  let g = 0; for (let q = 1; q < G; q++) if (prev[q] > prev[g]) g = q;
  const path = new Int16Array(n);
  for (let j = n - 1; j >= 0; j--) { path[j] = g; if (j > 0) g = back[j * G + g]; }
  for (let j = 0; j < n; j++) {
    const off = j * G, b = path[j];
    let fd = -span + b * GSTEP;
    if (b > 0 && b < G - 1) { const y0 = C[off + b - 1], y1 = C[off + b], y2 = C[off + b + 1], den = y0 - 2 * y1 + y2; if (den < 0) fd += 0.5 * (y0 - y2) / den * GSTEP; }
    freq[j] = fd; conf[j] = (C[off + b] - rowMean[j]) / rowSd[j];
    if (opts.spectrum) { const row = new Float32Array(SPEC_BINS); for (let q = 0; q < SPEC_BINS; q++) row[q] = C[off + Math.round(q * (G - 1) / (SPEC_BINS - 1))]; specRaw.push(row); }
  }
  void score; void harmScore;
  return { t0, win, freq, conf, fs, harmonics, harmPower: harmPower.map(p => p / wsum), spectrum: opts.spectrum ? specRaw : null, span };
}

// ---------- FFT ----------

const twiddleCache = new Map();
function twiddles(N) {
  let t = twiddleCache.get(N);
  if (!t) {
    const c = new Float64Array(N / 2), s = new Float64Array(N / 2);
    for (let i = 0; i < N / 2; i++) { c[i] = Math.cos(2 * Math.PI * i / N); s[i] = Math.sin(2 * Math.PI * i / N); }
    t = { c, s }; twiddleCache.set(N, t);
  }
  return t;
}
export function fft(re, im, inverse = false) {
  const N = re.length; const { c, s } = twiddles(N);
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  const sg = inverse ? 1 : -1;
  for (let len = 2; len <= N; len <<= 1) {
    const half = len >> 1, step = N / len;
    for (let i = 0; i < N; i += len) {
      for (let k = 0, w = 0; k < half; k++, w += step) {
        const wr = c[w], wi = sg * s[w];
        const a = i + k, b = a + half;
        const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
      }
    }
  }
  if (inverse) for (let i = 0; i < N; i++) { re[i] /= N; im[i] /= N; }
}

// ---------- matching ----------
// Score = RMS difference (Hz) between the recording's hum and the grid at each start offset,
// after removing a constant bias (the recorder's sample-clock error), limited to +/- maxBias.

// decim > 1 runs the full-month search on block averages (much less memory, e.g. for phones);
// candidates are then refined at 1-second resolution.
export function prepareMatcher(rsFull, decim = 4) {
  const rs = decim > 1 ? blockMean(rsFull, null, decim).v : rsFull;
  let N = 1; while (N < rs.length * 1.25) N <<= 1;
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < rs.length; i++) { re[i] = rs[i]; im[i] = rs[i] * rs[i]; }
  fft(re, im);
  const Xr = new Float64Array(N), Xi = new Float64Array(N), Yr = new Float64Array(N), Yi = new Float64Array(N);
  for (let k = 0; k < N; k++) {
    const m = (N - k) % N;
    Xr[k] = 0.5 * (re[k] + re[m]); Xi[k] = 0.5 * (im[k] - im[m]);
    Yr[k] = 0.5 * (im[k] + im[m]); Yi[k] = -0.5 * (re[k] - re[m]);
  }
  return { N, rs, rsFull, decim, Xr, Xi, Yr, Yi };
}

export function blockMean(x, m, D) {
  const n = Math.floor(x.length / D), v = new Float64Array(n), w = new Float64Array(n);
  for (let j = 0; j < n; j++) {
    let s = 0, c = 0;
    for (let i = j * D; i < j * D + D; i++) { const mi = m ? m[i] : 1; s += mi * x[i]; c += mi; }
    v[j] = c ? s / c : 0; w[j] = c >= D / 2 ? 1 : 0;
  }
  return { v, w };
}

export function maskOf(conf, thr) { const m = new Float64Array(conf.length); for (let i = 0; i < conf.length; i++) m[i] = conf[i] >= thr ? 1 : 0; return m; }

// Choose the confidence threshold: keep seconds clearly above the noise floor.
export function autoThreshold(conf) {
  const s = Array.from(conf).sort((a, b) => a - b);
  void s; return 3;
}

export function rmseAll(P, q, m, maxBias = 0.005) {
  const { N, Xr, Xi, Yr, Yi, rs } = P, L = q.length;
  let n = 0, sq = 0, sqq = 0;
  for (let i = 0; i < L; i++) { n += m[i]; sq += m[i] * q[i]; sqq += m[i] * q[i] * q[i]; }
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < L; i++) { re[i] = m[i] * q[i]; im[i] = m[i]; }
  fft(re, im);
  const c1r = new Float64Array(N), c1i = new Float64Array(N), c2r = new Float64Array(N), c2i = new Float64Array(N);
  for (let k = 0; k < N; k++) {
    const j = (N - k) % N;
    const Ar = 0.5 * (re[k] + re[j]), Ai = 0.5 * (im[k] - im[j]);
    const Mr = 0.5 * (im[k] + im[j]), Mi = -0.5 * (re[k] - re[j]);
    const pr = Ar * Xr[k] + Ai * Xi[k], pi = Ar * Xi[k] - Ai * Xr[k];   // conj(A) X  -> corr(mq, r)
    const qr = Mr * Yr[k] + Mi * Yi[k], qi = Mr * Yi[k] - Mi * Yr[k];   // conj(M) Y  -> corr(m, r^2)
    c1r[k] = pr - qi; c1i[k] = pi + qr;
    c2r[k] = Mr * Xr[k] + Mi * Xi[k]; c2i[k] = Mr * Xi[k] - Mi * Xr[k]; // conj(M) X -> corr(m, r)
  }
  fft(c1r, c1i, true); fft(c2r, c2i, true);
  const K = Math.max(0, rs.length - L + 1), err = new Float32Array(K);
  for (let k = 0; k < K; k++) {
    const sqr = c1r[k], sr2 = c1i[k], sr = c2r[k];
    const d = (sq - sr) / n, b = Math.max(-maxBias, Math.min(maxBias, d));
    const sse = sqq - 2 * sqr + sr2 - 2 * b * (sq - sr) + n * b * b;
    err[k] = Math.sqrt(Math.max(0, sse) / n);
  }
  return { err, n };
}

// Shape agreement (Pearson correlation on locked seconds): insensitive to a constant pitch bias.
export function shapeAt(rs, q, m, k) {
  let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < q.length; i++) { if (!m[i]) continue; const x = q[i], y = rs[k + i]; n++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; }
  const vx = sxx - sx * sx / n, vy = syy - sy * sy / n;
  return n > 2 && vx > 0 && vy > 0 ? (sxy - sx * sy / n) / Math.sqrt(vx * vy) : -1;
}

export function rmseAt(rs, q, m, k, maxBias = 0.005) {
  let n = 0, sd = 0;
  for (let i = 0; i < q.length; i++) if (m[i]) { n++; sd += q[i] - rs[k + i]; }
  if (!n) return { rmse: Infinity, bias: 0, n };
  const b = Math.max(-maxBias, Math.min(maxBias, sd / n));
  let se = 0; for (let i = 0; i < q.length; i++) if (m[i]) { const e = q[i] - b - rs[k + i]; se += e * e; }
  return { rmse: Math.sqrt(se / n), bias: b, n };
}

// Best (lowest-error) distinct offsets plus robust null statistics.
export function bestOffsets(err, count = 5, guard = 60, lo = 0, hi = err.length) {
  const cand = [];
  for (let k = Math.max(lo, 1); k < Math.min(hi, err.length - 1); k++) if (err[k] <= err[k - 1] && err[k] <= err[k + 1]) cand.push(k);
  cand.sort((a, b) => err[a] - err[b]);
  const peaks = [];
  for (const k of cand) { if (!peaks.some(p => Math.abs(p.k - k) < guard)) peaks.push({ k, err: err[k] }); if (peaks.length >= count) break; }
  const sample = []; for (let k = lo; k < hi; k += 13) sample.push(err[k]);
  sample.sort((a, b) => a - b);
  const med = sample[Math.floor(sample.length / 2)], p1 = sample[Math.floor(sample.length * 0.01)];
  return { peaks, median: med, p1 };
}

// ---------- full analysis ----------

export function medianFilter(q, w = 7) {
  const h = w >> 1, out = new Float32Array(q.length), buf = [];
  for (let i = 0; i < q.length; i++) {
    buf.length = 0; for (let j = Math.max(0, i - h); j <= Math.min(q.length - 1, i + h); j++) buf.push(q[j]);
    buf.sort((a, b) => a - b); out[i] = buf[buf.length >> 1];
  }
  return out;
}

// Seconds where the hum track is locked (agrees with its own local median).
export function lockMask(q, tol = 0.003) {
  const med = medianFilter(q, 7), m = new Float64Array(q.length);
  for (let i = 0; i < q.length; i++) m[i] = Math.abs(q[i] - med[i]) < tol ? 1 : 0;
  return { m, med };
}

// Robust agreement: share of seconds within tol of the grid (after clock-bias removal).
export function agreementAt(rs, q, k, tol = 0.003, maxBias = 0.0025) {
  const L = q.length, d = new Float32Array(L);
  for (let i = 0; i < L; i++) d[i] = q[i] - rs[k + i];
  const s = Array.from(d).sort((a, b) => a - b), b = Math.max(-maxBias, Math.min(maxBias, s[L >> 1]));
  let hit = 0; for (let i = 0; i < L; i++) if (Math.abs(d[i] - b) < tol) hit++;
  return { score: hit / L, bias: b };
}

export function analyze(P, ext, opts = {}) {
  const maxBias = opts.maxBias ?? 0.0025, tol = opts.tol ?? 0.003;
  const { m, med } = lockMask(ext.freq);
  const q = med;
  let n = 0; for (let i = 0; i < m.length; i++) n += m[i];
  if (q.length < 30 || n < 15) return { ok: false, reason: 'no-hum', usable: n, length: q.length };
  const D = P.decim || 1, RS = P.rsFull || P.rs;
  const qd = D > 1 ? blockMean(q, m, D) : { v: q, w: m };
  const { err } = rmseAll(P, qd.v, qd.w, maxBias);
  const kmax = RS.length - q.length;
  let lo = 0, hi = kmax + 1;
  if (opts.range) { lo = Math.max(0, opts.range[0] - ext.t0); hi = Math.min(hi, opts.range[1] - ext.t0); }
  const { peaks, median } = bestOffsets(err, opts.candidates || 300, Math.ceil(30 / D), Math.floor(lo / D), Math.ceil(hi / D));
  if (!peaks.length) return { ok: false, reason: 'no-match', usable: n, length: q.length };
  const scored = [];
  for (const p of peaks) {
    let best = { score: -1 }, bk = p.k * D;
    for (let d = -D - 3; d <= D + 3; d++) { const k = p.k * D + d; if (k < lo || k >= hi) continue; const a = agreementAt(RS, q, k, tol, maxBias); if (a.score > best.score) { best = a; bk = k; } }
    scored.push({ k: bk, score: best.score, bias: best.bias, rmse: p.err });
  }
  scored.sort((a, b) => b.score - a.score);
  const top = scored[0];
  // fine alignment: least squared error near the winning candidate
  { let be = -Infinity, bk = top.k; for (let d = -10; d <= 10; d++) { const k = top.k + d; if (k < lo || k >= hi) continue; const c = shapeAt(RS, q, m, k); if (c > be) { be = c; bk = k; } } top.k = bk; top.bias = rmseAt(RS, q, m, bk, maxBias).bias; }
  const rivals = scored.filter(s => Math.abs(s.k - top.k) > 30);
  const runner = rivals[0] || { score: 0 };
  const rs2 = rivals.slice(0, 50).map(s => s.score), mu = rs2.reduce((a, b) => a + b, 0) / Math.max(1, rs2.length);
  const sd = Math.sqrt(rs2.reduce((a, b) => a + (b - mu) ** 2, 0) / Math.max(1, rs2.length)) || 0.01;
  const tl = q.length >= 150 ? timeline(RS, q, top.k, { maxBias, tol }) : [];
  const res = {
    ok: true, usable: n, length: q.length, startIndex: top.k - ext.t0, k: top.k,
    agreement: top.score, runnerUp: runner.score, sigma: (top.score - mu) / sd,
    rmseMilliHz: rmseAt(RS, q, m, top.k, maxBias).rmse * 1000, medianMilliHz: median * 1000,
    clockPpm: top.bias / 50 * 1e6,
    alternatives: rivals.slice(0, 4).map(s => ({ startIndex: s.k - ext.t0, agreement: s.score })),
    candidates: scored.map(s => ({ k: s.k, score: s.score })),
    timeline: tl, segments: tl.length ? segments(tl) : [], q,
  };
  return finishSegments(res, RS);
}

// Chunk-by-chunk alignment around the global match: reveals cuts and splices.
export function timeline(rs, q, kGlobal, opts = {}) {
  const C = opts.chunk || 60, step = opts.step || 20, R = opts.radius || 1800, tol = opts.tol ?? 0.003, maxBias = opts.maxBias ?? 0.0025;
  const out = [];
  for (let s = 0; s + C <= q.length; s += step) {
    const qs = q.subarray(s, s + C);
    const expect = kGlobal + s, lo = Math.max(0, expect - R), hi = Math.min(rs.length - C, expect + R);
    let best = -1, bk = expect; const vals = new Float32Array(hi - lo + 1);
    for (let k = lo; k <= hi; k++) { const a = agreementAt(rs, qs, k, tol, maxBias).score; vals[k - lo] = a; if (a > best) { best = a; bk = k; } }
    let second = 0; for (let k = lo; k <= hi; k++) if (Math.abs(k - bk) > 20 && vals[k - lo] > second) second = vals[k - lo];
    const ones = new Float64Array(C).fill(1); let be = Infinity, fk = bk;
    for (let d = -8; d <= 8; d++) { const k = bk + d; if (k < 0 || k > rs.length - C) continue; const e = rmseAt(rs, qs, ones, k, maxBias).rmse; if (e < be) { be = e; fk = k; } }
    out.push({ s, delta: fk - expect, agreement: best, second });
  }
  return out;
}

// Smallest jump in recording time reported as a cut (seconds): below this, alignment noise dominates.
export const MIN_CUT = 15;
export function segments(tl, chunk = 60) {
  const good = tl.filter(c => c.agreement >= 0.45 && c.agreement - c.second >= 0.2);
  const med = (a) => { const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };
  let segs = [];
  for (const c of good) {
    const last = segs[segs.length - 1];
    if (last && Math.abs(med(last.d) - c.delta) < MIN_CUT) { last.end = c.s + chunk; last.d.push(c.delta); }
    else segs.push({ start: c.s, end: c.s + chunk, d: [c.delta] });
  }
  // merge neighbours whose typical offsets are closer than the smallest reportable cut
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 1; i < segs.length; i++) if (Math.abs(med(segs[i].d) - med(segs[i - 1].d)) < MIN_CUT) { segs[i - 1].end = segs[i].end; segs[i - 1].d.push(...segs[i].d); segs.splice(i, 1); changed = true; break; }
  }
  segs = segs.map(s => ({ start: s.start, end: s.end, delta: med(s.d), n: s.d.length }));
  const solid = segs.filter(s => s.n >= 2 || segs.length === 1);
  // drop segments that only reappear after merging noise
  for (let i = 1; i < solid.length; i++) if (Math.abs(solid[i].delta - solid[i - 1].delta) < MIN_CUT) { solid[i - 1].end = solid[i].end; solid[i - 1].n += solid[i].n; solid.splice(i--, 1); }
  return solid;
}

// Plain-language verdict thresholds (calibrated by bench/bench.mjs).
export function verdict(res) {
  if (!res.ok) return { level: 'none' };
  if (res.conflict) return { level: 'weak', edited: false, conflict: true };
  const gap = res.agreement - res.runnerUp;
  const level = res.sigma >= 8 && gap >= 0.15 ? 'match' : res.sigma >= 5 && gap >= 0.08 ? 'likely' : 'weak';
  return { level, edited: res.segments.length > 1 };
}

// ---------- synthesis (demo clips and benchmark) ----------

export function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// Builds a recording whose hum follows the real grid from `pieces`: [{k, dur}] (spliced in order).
export function synthesize(hz, pieces, fs, o = {}) {
  const R = rng(o.seed || 1), nominal = o.nominal || 50, clock = 1 + (o.clockPpm || 0) * 1e-6;
  const total = pieces.reduce((a, p) => a + p.dur, 0), N = Math.floor(total * fs);
  const x = new Float32Array(N), hum = new Float32Array(N);
  const amps = o.humAmps || [1, 0.6, 0.45, 0.25], ph = amps.map(() => R() * 2 * Math.PI);
  let n = 0, phase = R() * 2 * Math.PI;
  for (const p of pieces) {
    const pn = Math.floor(p.dur * fs);
    for (let i = 0; i < pn && n < N; i++, n++) {
      const t = i / fs, s = Math.floor(t), fr = t - s;
      const f = nominal + hz[p.k + s] * (1 - fr) + hz[p.k + s + 1] * fr;
      phase += 2 * Math.PI * f * clock / fs;
      let v = 0; for (let h = 0; h < amps.length; h++) if ((h + 1) * nominal < fs / 2) v += amps[h] * Math.cos((h + 1) * phase + ph[h]);
      hum[n] = v;
    }
    if (o.phaseJump) phase += R() * 2 * Math.PI;
  }
  // program material: speech-like voiced syllables + pink noise
  let b0 = 0, b1 = 0, b2 = 0, prog2 = 0;
  const prog = new Float32Array(N);
  let f0 = 120 + R() * 80, env = 0, target = 0, nextChange = 0, vph = 0;
  for (let i = 0; i < N; i++) {
    if (i >= nextChange) { target = R() < 0.55 ? 0.3 + R() * 0.7 : 0; f0 = 85 + R() * 170; nextChange = i + Math.floor(fs * (0.12 + R() * 0.35)); }
    env += (target - env) * 0.004;
    f0 *= 1 + (R() - 0.5) * 0.0008;
    vph += 2 * Math.PI * f0 / fs;
    let v = 0; for (let h = 1; h * f0 < Math.min(3000, fs / 2); h++) v += Math.sin(h * vph) / h;
    const w = R() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526;
    const pink = (b0 + b1 + b2 + w * 0.1848) * 0.08;
    prog[i] = env * v * 0.5 + pink;
    prog2 += prog[i] * prog[i];
  }
  let h2 = 0; for (let i = 0; i < N; i++) h2 += hum[i] * hum[i];
  const gain = Math.sqrt(prog2 / Math.max(1e-12, h2)) * Math.pow(10, (o.humDb ?? -30) / 20);
  let y1 = 0, xprev = 0; const hpA = o.highpass ? Math.exp(-2 * Math.PI * o.highpass / fs) : 0;
  let peak = 0;
  for (let i = 0; i < N; i++) {
    let v = prog[i] + gain * hum[i];
    if (o.highpass) { const y = hpA * (y1 + v - xprev); xprev = v; y1 = y; v = y; }
    x[i] = v; peak = Math.max(peak, Math.abs(v));
  }
  for (let i = 0; i < N; i++) x[i] = x[i] / peak * 0.9;
  return x;
}

// When the whole file doesn't fit one moment, date its halves separately: two confident
// dates that don't join up mean a cut (or splice), and the gap measures what was removed.
export function analyzeAuto(P, ext, opts = {}) {
  const whole = analyze(P, ext, opts);
  if (ext.freq.length < 300) return whole;
  const L = ext.freq.length, h = Math.floor(L / 2), part = (s, e) => ({ ...ext, t0: ext.t0 + s, freq: ext.freq.subarray(s, e), conf: ext.conf.subarray(s, e) });
  const a = analyze(P, part(0, h), opts), b = analyze(P, part(h, L), opts);
  const vw = verdict(whole).level, va = verdict(a).level, vb = verdict(b).level;
  const wholeEdited = whole.ok && whole.segments && whole.segments.length > 1;
  // the file's opening half confidently belongs somewhere else than the whole-file match: the
  // whole-file answer describes a later part, so it must not be reported as the start time
  const startConflict = vw !== 'weak' && va !== 'weak' && Math.abs(a.k - whole.k) > 10 && !wholeEdited;
  if (va === 'weak' || vb === 'weak') return startConflict ? { ...whole, conflict: true } : whole;
  const RS = P.rsFull || P.rs, kA = a.k, gap = b.k - (kA + h);
  if (Math.abs(gap) < MIN_CUT || (vw !== 'weak' && wholeEdited)) return startConflict ? { ...whole, conflict: true } : whole;
  const { m, med } = lockMask(ext.freq);
  // scan each chunk near the two known alignments only (a wide radius would be very slow for far-apart splices)
  const to = { radius: 1800, maxBias: opts.maxBias ?? 0.0025, tol: opts.tol ?? 0.003 };
  const tA = timeline(RS, med, kA, to), tB = timeline(RS, med, kA + gap, to);
  const tl = tA.map((c, i) => { const d = tB[i]; return d && d.agreement > c.agreement ? { ...d, delta: d.delta + gap } : c; });
  let segs = segments(tl);
  if (segs.length < 2) segs = [{ start: 0, end: h, delta: 0, n: 1 }, { start: h, end: L, delta: gap, n: 1 }];
  const res = finishSegments({
    ...a, length: L, usable: a.usable + b.usable, q: med, timeline: tl, segments: segs, piecewise: true,
    agreement: Math.min(a.agreement, b.agreement), runnerUp: Math.max(a.runnerUp, b.runnerUp), sigma: Math.min(a.sigma, b.sigma),
  }, RS);
  res.rmseMilliHz = alignedRmse(med, m, res.gridAligned, res.clockPpm * 50e-6) * 1000;
  return res;
}

// RMS error against the grid as each segment experienced it (meaningful for edited files).
export function alignedRmse(q, m, al, bias = 0) {
  if (!al) return NaN;
  let se = 0, n = 0;
  for (let i = 0; i < q.length; i++) if (m[i] && Number.isFinite(al[i])) { const e = q[i] - bias - al[i]; se += e * e; n++; }
  return n ? Math.sqrt(se / n) : NaN;
}

// Re-base a result on the file's first segment, and pin each cut to the second where the
// fit switches from one alignment to the next.
export function finishSegments(res, RS) {
  const segs = res.segments;
  if (!res.ok || !segs || segs.length < 2) return res;
  const q = res.q, m = lockMask(q).m, base = segs[0].delta, cap = 0.01;
  for (let i = 1; i < segs.length; i++) {
    const k1 = res.k + segs[i - 1].delta, k2 = res.k + segs[i].delta;
    const lo = segs[i - 1].start, hi = Math.min(q.length, segs[i].end);
    let best = Infinity, bp = segs[i].start;
    for (let p = lo; p <= hi; p++) {
      let c = 0;
      for (let j = lo; j < hi; j++) { if (!m[j]) continue; const r = j < p ? RS[k1 + j] : RS[k2 + j]; if (r === undefined) { c += cap; continue; } c += Math.min(cap, Math.abs(q[j] - r)); }
      if (c < best) { best = c; bp = p; }
    }
    segs[i].cutAt = bp;
  }
  res.k += base; res.startIndex += base;
  for (const s of segs) s.delta -= base;
  if (res.timeline) for (const c of res.timeline) c.delta -= base;
  // grid as the recording actually experienced it: each segment aligned to its own moment
  const al = new Float32Array(q.length);
  for (let i = 0; i < segs.length; i++) {
    const from = i === 0 ? 0 : segs[i].cutAt, to = i + 1 < segs.length ? segs[i + 1].cutAt : q.length;
    for (let j = from; j < to; j++) al[j] = RS[res.k + segs[i].delta + j] ?? NaN;
  }
  res.gridAligned = al; res.cuts = segs.slice(1).map(s => s.cutAt);
  return res;
}
