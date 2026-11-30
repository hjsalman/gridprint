// Gridprint live grid station.
// Part 1: a lightweight real-time ENF estimator (pure JS, no DOM; also imported by bench/station-test.mjs).
// Part 2: the page UI (only runs in a browser).
//
// Estimator, per candidate grid (50 Hz and 60 Hz, five harmonics each; the two sets share no frequency):
//   1. Mix each harmonic h*f0 to baseband with a complex phasor (one complex multiply per sample).
//   2. Decimate by L = fs/f0 with a 2nd-order integrate-and-dump (triangular) filter. Its nulls sit on
//      every multiple of f0, so neighbouring harmonics and the mirror image cancel. Output rate ~f0.
//   3. Every 0.25 s, over a W-second Hann window (default 8 s), search the grid deviation df that maximises the
//      harmonic-weighted sum of noise-normalised periodograms  J(df) = sum_h w_h |Z_h(h*df)|^2 / noise_h,
//      coarse grid (10 mHz) then golden-section refinement. Weights w_h adapt to each harmonic's SNR.
//      Each harmonic is then refined on its own near that peak and the harmonics above 8 dB SNR are combined
//      by inverse variance (Cramer-Rao weights h^2 * SNR), dropping outliers.
//   4. Lock when J clears a threshold for a run of consecutive, consistent estimates.
// Cost at 48 kHz: 10 complex MACs per sample (2 grids x 5 harmonics) plus a few M complex MACs per second of search
// with the default 8 s window; runs ~40-60x faster than real time in Node on a desktop CPU (bench/station-test.mjs).

const TAU = 2 * Math.PI;
export const GRID_HARMONICS = { 50: [1, 2, 3, 4, 5], 60: [1, 2, 3, 4, 5] }; // 50..250 Hz and 60..300 Hz never coincide
export const DEFAULTS = { win: 8, hopsPerSec: 4, range: 0.5, threshold: 7, lockRun: 4, tol: 0.02, step: 0.01 };

class GridChannelBank {
  constructor(f0, fs, win) {
    this.f0 = f0; this.fs = fs;
    this.L = Math.max(8, Math.round(fs / f0));
    this.Rb = fs / this.L;
    this.hs = GRID_HARMONICS[f0].filter(h => h * f0 < fs / 2 - 40);
    this.cap = Math.ceil(this.Rb * (win + 8));
    this.ch = this.hs.map(h => {
      const w = TAU * h * f0 / fs;
      return { h, cr: Math.cos(w), ci: -Math.sin(w), pr: 1, pi: 0, ar: 0, ai: 0, br: 0, bi: 0,
        re: new Float64Array(this.cap), im: new Float64Array(this.cap) };
    });
    this.pos = 0; this.m = 0;
    this.snrEma = this.hs.map(() => 0);
    this.wt = this.hs.map(() => 1 / this.hs.length);
    this.jEma = 0;
  }
  push(x) {
    const L = this.L, cap = this.cap, n = x.length, inv = 1 / (L * L);
    let mEnd = this.m, posEnd = this.pos;
    for (const c of this.ch) {
      let pr = c.pr, pi = c.pi, ar = c.ar, ai = c.ai, br = c.br, bi = c.bi, pos = this.pos, m = this.m;
      const cr = c.cr, ci = c.ci, re = c.re, im = c.im;
      for (let i = 0; i < n; i++) {
        const v = x[i], zr = v * pr, zi = v * pi, wa = L - pos, wb = pos + 1;
        ar += zr * wa; ai += zi * wa; br += zr * wb; bi += zi * wb;
        const t = pr * cr - pi * ci; pi = pr * ci + pi * cr; pr = t;
        if (++pos === L) { const k = m % cap; re[k] = ar * inv; im[k] = ai * inv; m++; ar = br; ai = bi; br = 0; bi = 0; pos = 0; }
      }
      const g = 1 / Math.hypot(pr, pi);
      c.pr = pr * g; c.pi = pi * g; c.ar = ar; c.ai = ai; c.br = br; c.bi = bi;
      mEnd = m; posEnd = pos;
    }
    this.m = mEnd; this.pos = posEnd;
  }
  // Harmonic-weighted deviation search for the window centred on time c (seconds since t0).
  estimate(c, win, range, step) {
    const L = this.L, fs = this.fs, toM = (t) => (t * fs + 0.5) / L;
    const mS = Math.ceil(toM(c - win / 2)), mE = Math.floor(toM(c + win / 2));
    if (mS < 2 || mE >= this.m || mS <= this.m - this.cap) return null;
    const N = mE - mS + 1, H = this.ch.length, dt = L / fs, tau0 = (mS * L - 0.5) / fs - c;
    const w = new Float64Array(N); let sw = 0, sw2 = 0;
    for (let n = 0; n < N; n++) { const s = Math.sin(Math.PI * (n + 0.5) / N); w[n] = s * s; sw += w[n]; sw2 += w[n] * w[n]; }
    const zr = [], zi = [], pw = new Float64Array(H);
    for (let k = 0; k < H; k++) {
      const c2 = this.ch[k], ar = new Float64Array(N), ai = new Float64Array(N); let p = 0;
      for (let n = 0; n < N; n++) {
        const j = (mS + n) % this.cap, a = c2.re[j], b = c2.im[j];
        p += w[n] * (a * a + b * b); ar[n] = w[n] * a; ai[n] = w[n] * b;
      }
      zr.push(ar); zi.push(ai); pw[k] = Math.max(p / sw, 1e-30);
    }
    const Sr = new Float64Array(H), Si = new Float64Array(H), wt = this.wt;
    const score = (df) => {
      let J = 0;
      for (let k = 0; k < H; k++) {
        const om = -TAU * this.hs[k] * df, rr = Math.cos(om * dt), ri = Math.sin(om * dt);
        let qr = Math.cos(om * tau0), qi = Math.sin(om * tau0), sr = 0, si = 0;
        const ar = zr[k], ai = zi[k];
        for (let n = 0; n < N; n++) {
          const a = ar[n], b = ai[n];
          sr += a * qr - b * qi; si += a * qi + b * qr;
          const t = qr * rr - qi * ri; qi = qr * ri + qi * rr; qr = t;
        }
        Sr[k] = sr; Si[k] = si;
        J += wt[k] * (sr * sr + si * si) / (pw[k] * sw2);
      }
      return J;
    };
    let best = -1, bdf = 0;
    for (let df = -range; df <= range + 1e-9; df += step) { const J = score(df); if (J > best) { best = J; bdf = df; } }
    // golden-section refinement around the coarse peak
    const gr = 0.6180339887;
    let a = bdf - step, b = bdf + step, x1 = b - gr * (b - a), x2 = a + gr * (b - a), f1 = score(x1), f2 = score(x2);
    for (let it = 0; it < 24; it++) {
      if (f1 > f2) { b = x2; x2 = x1; f2 = f1; x1 = b - gr * (b - a); f1 = score(x1); }
      else { a = x1; x1 = x2; f1 = f2; x2 = a + gr * (b - a); f2 = score(x2); }
    }
    const df0 = (a + b) / 2, J = score(df0), Neff = sw * sw / sw2;
    // Per-harmonic refinement near the joint peak, then inverse-variance combination. The joint score is
    // used for detection only: its flat low-harmonic lobes are easily pulled by noise in other channels.
    const crlb = 6 * this.Rb * this.Rb / (TAU * TAU * N * (N * N - 1)) * 4.6; // x 1/(h^2 rho): CRLB x 4.6, factor calibrated on synthetic tests (bench/station-test.mjs)
    const one = (k, d) => {
      const om = -TAU * this.hs[k] * d, rr = Math.cos(om * dt), ri = Math.sin(om * dt);
      let qr = Math.cos(om * tau0), qi = Math.sin(om * tau0), sr = 0, si = 0; const ar = zr[k], ai = zi[k];
      for (let n = 0; n < N; n++) { const x0 = ar[n], y0 = ai[n]; sr += x0 * qr - y0 * qi; si += x0 * qi + y0 * qr; const t = qr * rr - qi * ri; qi = qr * ri + qi * rr; qr = t; }
      return (sr * sr + si * si) / (sw * sw);
    };
    const harm = [];
    for (let k = 0; k < H; k++) {
      const h = this.hs[k], span = 0.35 / (win * h);
      let lo = df0 - span, hi = df0 + span, y1 = lo + (1 - gr) * (hi - lo), y2 = lo + gr * (hi - lo), g1 = one(k, y1), g2 = one(k, y2);
      for (let it = 0; it < 22; it++) {
        if (g1 > g2) { hi = y2; y2 = y1; g2 = g1; y1 = lo + (1 - gr) * (hi - lo); g1 = one(k, y1); }
        else { lo = y1; y1 = y2; g1 = g2; y2 = lo + gr * (hi - lo); g2 = one(k, y2); }
      }
      const dk = (lo + hi) / 2, amp2 = one(k, dk);
      const noise = Math.max(pw[k] - amp2, pw[k] * 1e-6), rho = amp2 / noise;
      harm.push({ h, df: dk, rho, var: crlb / (h * h * rho), f: h * (this.f0 + dk), snrDb: 10 * Math.log10(rho * Neff), dbfs: 20 * Math.log10(2 * Math.sqrt(amp2) + 1e-12), used: false });
    }
    const combine = (set) => { let s = 0, v = 0; for (const e of set) { s += e.df / e.var; v += 1 / e.var; } return v ? { df: s / v, sigma: Math.sqrt(1 / v) } : null; };
    let use = harm.filter(e => e.snrDb >= 8);
    let comb = combine(use);
    if (comb) { use = use.filter(e => Math.abs(e.df - comb.df) <= 4 * Math.sqrt(e.var) + 0.004); comb = combine(use) || comb; }
    use.forEach(e => { e.used = true; });
    const df = comb ? comb.df : df0, sigma = comb ? comb.sigma : Math.sqrt(crlb / Math.max(1e-9, harm.reduce((s, e) => s + e.h * e.h * e.rho, 0)));
    return { df, J, Neff, harm, sigma, used: use.length };
  }
  adapt(harm) {
    for (let k = 0; k < harm.length; k++) this.snrEma[k] = 0.85 * this.snrEma[k] + 0.15 * Math.pow(10, harm[k].snrDb / 10);
    const raw = this.snrEma.map(s => Math.max(0.04, (s / 4) / (1 + s / 4)));
    const tot = raw.reduce((p, q) => p + q, 0);
    this.wt = raw.map(r => r / tot);
  }
  relax() { this.wt = this.wt.map(v => 0.97 * v + 0.03 / this.wt.length); }
}

export class LiveENF {
  // fs: sample rate; opts.t0: epoch seconds (UTC) of the first sample; opts.grid: 'auto' | 50 | 60
  constructor(fs, opts = {}) {
    this.o = { ...DEFAULTS }; for (const k in opts) if (opts[k] !== undefined && k in DEFAULTS) this.o[k] = opts[k];
    this.fs = fs; this.t0 = opts.t0 || 0; this.mode = opts.grid || 'auto';
    this.banks = { 50: new GridChannelBank(50, fs, this.o.win), 60: new GridChannelBank(60, fs, this.o.win) };
    this.samples = 0; this.grid = this.mode === 'auto' ? null : +this.mode;
    this.q = Math.ceil((this.t0 + this.o.win / 2 + 0.05) * this.o.hopsPerSec);
    this.run = 0; this.last = null; this.locked = false; this.rmsEma = 0;
  }
  setGrid(mode) { this.mode = mode; this.grid = mode === 'auto' ? this.grid : +mode; this.run = 0; this.locked = false; }
  push(x) {
    let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i];
    this.rmsEma = 0.8 * this.rmsEma + 0.2 * (s / x.length);
    for (const g of Object.values(this.banks)) g.push(x);
    this.samples += x.length;
    const out = [], hp = this.o.hopsPerSec;
    const avail = this.t0 + (this.samples - 2 * this.banks[50].L - 2) / this.fs;
    const oldest = avail - (this.o.win + 5);
    if (this.q / hp - this.o.win / 2 < oldest) this.q = Math.ceil((oldest + this.o.win / 2) * hp);
    while (this.q / hp + this.o.win / 2 <= avail) {
      const e = this._at(this.q);
      if (e) out.push(e);
      this.q++;
    }
    return out;
  }
  levelDb() { return 10 * Math.log10(this.rmsEma + 1e-12); }
  _at(q) {
    const hp = this.o.hopsPerSec, tc = q / hp, c = tc - this.t0, o = this.o;
    const want = this.mode === 'auto' ? [50, 60] : [+this.mode];
    const R = {};
    for (const f0 of want) {
      const r = this.banks[f0].estimate(c, o.win, o.range, o.step);
      if (r) { R[f0] = r; this.banks[f0].jEma = 0.75 * this.banks[f0].jEma + 0.25 * r.J; }
    }
    if (this.mode === 'auto') {
      const j50 = this.banks[50].jEma, j60 = this.banks[60].jEma;
      const hi = j50 >= j60 ? 50 : 60, lo = hi === 50 ? 60 : 50;
      if (this.banks[hi].jEma >= o.threshold * 0.8 && (this.grid === null || (this.grid !== hi && this.banks[hi].jEma > 2 * this.banks[lo].jEma)))
        { if (this.grid !== hi) { this.grid = hi; this.run = 0; this.locked = false; } }
    }
    const g = this.grid || (this.banks[50].jEma >= this.banks[60].jEma ? 50 : 60);
    const r = R[g]; if (!r) return null;
    const bank = this.banks[g];
    const cand = this.grid !== null && r.used > 0 && r.J >= o.threshold && Math.abs(r.df) < o.range - o.step;
    if (cand && this.last && Math.abs(r.df - this.last.df) <= o.tol && q - this.last.q <= hp) this.run++;
    else this.run = cand ? 1 : 0;
    if (cand) this.last = { q, df: r.df };
    const wasLocked = this.locked;
    this.locked = cand && (this.run >= o.lockRun || (wasLocked && this.run >= 1));
    if (this.locked) bank.adapt(r.harm); else bank.relax();
    const q01 = Math.max(0, Math.min(1, (10 * Math.log10(Math.max(r.J, 1e-9)) - 10 * Math.log10(o.threshold)) / 9));
    return {
      t: tc, whole: q % hp === 0, grid: g, auto: this.mode === 'auto', hz: g + r.df, df: r.df, J: r.J,
      sigma: r.sigma, quality: this.locked ? q01 : 0, locked: this.locked, cand, harm: r.harm,
      weights: bank.wt.slice(), j50: this.banks[50].jEma, j60: this.banks[60].jEma,
    };
  }
}

// ---------- export formats ----------
const pad = (n) => String(n).padStart(2, '0');
export function utcStamp(t) { const d = new Date(Math.round(t) * 1000); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`; }
// readings: Map(epochSecond -> Hz). CSV columns match NESO's layout (timestamp, frequency) so tools/pack.mjs-style packers read it.
export function toCSV(readings) {
  const keys = [...readings.keys()].sort((a, b) => a - b);
  return 'utc,hz\n' + keys.map(k => `${utcStamp(k)},${readings.get(k).toFixed(4)}`).join('\n') + '\n';
}
// GPRF v1 (little-endian): "GPRF" | u32 1 | f64 startEpochUTC | u32 count | u32 nominalHz | i16[count] deviation mHz (-32768 = missing)
export function toGPRF(readings, nominal) {
  const keys = [...readings.keys()].sort((a, b) => a - b);
  const start = keys.length ? keys[0] : 0, count = keys.length ? keys[keys.length - 1] - start + 1 : 0;
  const buf = new ArrayBuffer(24 + count * 2), dv = new DataView(buf);
  [71, 80, 82, 70].forEach((c, i) => dv.setUint8(i, c));
  dv.setUint32(4, 1, true); dv.setFloat64(8, start, true); dv.setUint32(16, count, true); dv.setUint32(20, nominal, true);
  const dev = new Int16Array(buf, 24, count); dev.fill(-32768);
  for (const k of keys) dev[k - start] = Math.max(-32767, Math.min(32767, Math.round((readings.get(k) - nominal) * 1000)));
  return buf;
}

// =====================================================================================
// Part 2: page UI
// =====================================================================================
if (typeof document !== 'undefined' && document.getElementById('station')) initStation();

function initStation() {
  const $ = (s) => document.querySelector(s);
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const S = {
    src: null, ctx: null, stream: null, node: null, dsp: null, fs: 48000, gridMode: 'auto', win: 8, span: 60,
    series: [], last: null, started: 0, lastLock: 0, locked: 0, rec: null, saved: null, wake: null, demo: null,
    clk: null, dirty: false, settings: null,
  };
  const KEEP = 960;            // seconds of chart history
  const fmtHz = (v) => v.toFixed(3);
  const fmtDev = (d) => `${d >= 0 ? '+' : '−'}${Math.abs(d * 1000).toFixed(1)} mHz`;
  const dur = (s) => s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor(s % 3600 / 60)} min` : s >= 60 ? `${Math.floor(s / 60)} min ${Math.floor(s % 60)} s` : `${Math.floor(s)} s`;

  // ---------- segmented controls ----------
  function seg(id, fn) {
    const el = $(id);
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      el.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      fn(b.dataset.v);
    });
  }
  seg('#seg-grid', (v) => { S.gridMode = v; if (S.dsp) S.dsp.setGrid(v); render(); });
  seg('#seg-win', (v) => { S.win = +v; if (S.dsp) restartDSP(S.dsp.t0 + S.dsp.samples / S.fs); });
  seg('#seg-span', (v) => { S.span = +v; draw(); });

  // ---------- audio clock vs system clock (least squares over the session) ----------
  function clockReset() { S.clk = { n: 0, sx: 0, sy: 0, sxx: 0, sxy: 0, syy: 0, x0: null, y0: null }; }
  function clockAdd(x, y) {
    const c = S.clk; if (c.x0 === null) { c.x0 = x; c.y0 = y; }
    x -= c.x0; y -= c.y0; c.n++; c.sx += x; c.sy += y; c.sxx += x * x; c.sxy += x * y; c.syy += y * y;
  }
  function clockPpm() {
    const c = S.clk; if (!c || c.n < 200) return null;
    const dx = c.sxx - c.sx * c.sx / c.n; if (dx < 3600) return null;   // dx is the sum of squared time deviations (about n·T²/12), not a span: it passes within seconds, so read se, not this guard, for quality
    const b = (c.sxy - c.sx * c.sy / c.n) / dx, a = (c.sy - b * c.sx) / c.n;
    const res = Math.max(0, c.syy - 2 * a * c.sy - 2 * b * c.sxy + a * a * c.n + 2 * a * b * c.sx + b * b * c.sxx);
    const se = Math.sqrt(res / (c.n - 2) / dx);
    return { ppm: (b - 1) * 1e6, se: se * 1e6 };
  }

  // ---------- estimator plumbing ----------
  function restartDSP(t0) {
    S.dsp = new LiveENF(S.fs, { t0, grid: S.gridMode, win: S.win });
    S.lastLock = 0;
  }
  function feed(x, now) {
    if (!S.dsp) { restartDSP(now - x.length / S.fs); clockReset(); }
    else if (S.src === 'mic') {
      const pred = S.dsp.t0 + (S.dsp.samples + x.length) / S.fs;
      if (Math.abs(now - pred) > 1) { restartDSP(now - x.length / S.fs); clockReset(); S.series.push(null); } // audio paused (tab hidden, call...)
    }
    if (S.src === 'mic') clockAdd((S.dsp.samples + x.length) / S.fs, now);
    for (const e of S.dsp.push(x)) onEstimate(e);
    S.dirty = true;
  }
  function onEstimate(e) {
    S.last = e;
    if (e.locked) { S.lastLock = e.t; if (e.whole) S.locked++; }
    S.series.push({ t: e.t, hz: e.locked ? e.hz : null, truth: S.demo ? S.demo.truthAt(e.t) : null });
    if (S.series.length > KEEP * 4 + 100) S.series.splice(0, S.series.length - KEEP * 4);
    if (S.rec && e.whole && e.locked) {
      if (S.rec.grid === null) S.rec.grid = e.grid;
      if (e.grid === S.rec.grid) S.rec.readings.set(Math.round(e.t), e.hz);
    }
  }

  // ---------- microphone ----------
  async function startMic() {
    stopAll();
    setPill('listen', 'Asking for the microphone…');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { fail('This browser does not give web pages microphone access. Try Safari on iPhone, or Chrome, Edge or Firefox.'); return; }
    if (!window.isSecureContext) { fail('Microphone access needs a secure (https) page.'); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = new AC();
    ctx.resume().catch(() => {}); // inside the tap gesture; resumed again below after the permission prompt
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 }, video: false });
    } catch (err) {
      ctx.close();
      fail(err && err.name === 'NotAllowedError' ? 'Microphone permission was declined. Allow it in your browser’s site settings and try again.' : `Could not open the microphone (${err && err.name || 'error'}).`);
      return;
    }
    S.ctx = ctx; S.stream = stream; S.fs = ctx.sampleRate; S.src = 'mic';
    // iOS can leave the context suspended or interrupted after the permission prompt.
    try { await ctx.resume(); } catch { /* handled by the tap-to-resume state */ }
    ctx.onstatechange = () => { if (S.ctx === ctx && S.src === 'mic') checkRunning(); };
    const src = ctx.createMediaStreamSource(stream);
    let node;
    try {
      if (!ctx.audioWorklet) throw new Error('no worklet');
      await ctx.audioWorklet.addModule('station-worker.js?v=12');
      node = new AudioWorkletNode(ctx, 'gridprint-tap', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit' });
      node.port.onmessage = (ev) => feed(ev.data.x, Date.now() / 1000 - (ctx.baseLatency || 0));
    } catch {
      node = ctx.createScriptProcessor(4096, 1, 1);
      node.onaudioprocess = (ev) => feed(new Float32Array(ev.inputBuffer.getChannelData(0)), Date.now() / 1000 - (ctx.baseLatency || 0));
    }
    const mute = ctx.createGain(); mute.gain.value = 0;
    src.connect(node); node.connect(mute); mute.connect(ctx.destination);
    S.node = node; S.started = Date.now() / 1000;
    const tr = stream.getAudioTracks()[0];
    S.settings = tr && tr.getSettings ? tr.getSettings() : null;
    if (tr) tr.addEventListener('ended', () => { fail('The microphone was disconnected.'); });
    try { if (navigator.wakeLock) S.wake = await navigator.wakeLock.request('screen'); } catch { /* optional */ }
    $('#go').textContent = 'Stop'; $('#demo').disabled = true; $('#rec').disabled = false;
    $('#rec-state').textContent = 'Ready to record.';
    note();
    checkRunning();
    render();
  }
  // Shows a tap-to-resume prompt while the audio context is not running (a resume needs a user gesture on iOS).
  function checkRunning() {
    const ctx = S.ctx; if (!ctx || S.src !== 'mic') return;
    const box = $('#resume-box');
    if (ctx.state === 'running') { if (box) { box.remove(); note(); } return; }
    if (box) return;
    setPill('listen', 'Paused: tap to resume');
    $('#msg').insertAdjacentHTML('afterbegin', `<div class="alert" id="resume-box"><strong>Listening is paused.</strong> The browser suspended audio. <button type="button" class="btn btn-ink" id="resume-btn">Tap to resume</button></div>`);
    $('#resume-btn').addEventListener('click', () => { ctx.resume().then(checkRunning, checkRunning); });
  }

  // ---------- demo: synthetic audio from two hours of real GB grid data (no microphone) ----------
  async function startDemo() {
    stopAll();
    setPill('demo', 'Loading demo…');
    let ref;
    try {
      const { parseReference } = await import('./enf.js?v=12');
      const r = await fetch('data/gb-2026-09-slice.bin'); if (!r.ok) throw new Error(r.status);
      ref = parseReference(await r.arrayBuffer());
    } catch { fail('Could not load the demo data.'); return; }
    const fs = 48000, R = rng32((Math.random() * 2 ** 32) >>> 0);
    const k = 20 + Math.floor(R() * (ref.count - 1200));
    const hzAt = (t) => { const u = t - ref.start, i = Math.floor(u); if (i < 0 || i + 1 >= ref.count) return null; return 50 + ref.hz[i] + (ref.hz[i + 1] - ref.hz[i]) * (u - i); };
    const amps = [0.03, 0.5, 1, 0.4, 0.6].map(a => a * 0.006), phases = amps.map(() => R() * TAU);
    const t0 = ref.start + k;
    let n = 0, ph = 0, lA = 0, lB = 0;
    const aA = 1 - Math.exp(-TAU * 3000 / fs), aB = 1 - Math.exp(-TAU * 200 / fs);
    const gauss = () => { let u = 0; while (u === 0) u = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * R()); };
    const p0 = performance.now();
    S.fs = fs; S.src = 'demo'; S.started = Date.now() / 1000;
    restartDSP(t0); clockReset();
    S.demo = {
      t0, truthAt: hzAt,
      timer: setInterval(() => {
        const target = Math.min(Math.floor((performance.now() - p0) / 1000 * fs), (ref.count - k - 2) * fs);
        while (n + 2048 <= target) {
          const x = new Float32Array(2048);
          for (let i = 0; i < 2048; i++, n++) {
            const t = t0 + n / fs, f = hzAt(t) || 50;
            ph += TAU * f / fs; if (ph > 1e6) ph -= TAU * Math.floor(ph / TAU);
            let s = 0; for (let h = 0; h < 5; h++) s += amps[h] * Math.sin((h + 1) * ph + phases[h]);
            const g = gauss(); lA += aA * (g - lA); lB += aB * (g - lB);
            const env = 0.5 + 0.5 * Math.sin(TAU * 3.7 * n / fs) * Math.sin(TAU * 0.31 * n / fs);
            x[i] = s + 0.02 * (g * 0.7 + 6 * (lA - lB) * (0.15 + 1.7 * env));
          }
          feed(x, t0 + n / fs);
        }
      }, 60),
    };
    $("#legend-truth").hidden = false; $("#legend-meas").textContent = "measured from the synthetic demo audio";
    $('#go').textContent = 'Start listening'; $('#demo').textContent = 'Stop demo';
    $('#rec').disabled = true;
    $('#rec-state').textContent = 'Recording is off in the demo: it is not a real measurement.';
    $('#msg').innerHTML = `<div class="alert"><strong>Demo, synthetic audio.</strong> This is not your microphone. It replays the real GB grid from ${new Date(t0 * 1000).toUTCString().replace('GMT', 'UTC')} (NESO open data) as a faint simulated hum under speech-like noise, and measures it with the same code. The thin line is the official record.</div>`;
    render();
  }
  function rng32(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  function stopAll() {
    if (S.rec) stopRec();
    if (S.node) { try { S.node.disconnect(); if (S.node.port) S.node.port.onmessage = null; } catch { /* */ } }
    if (S.stream) S.stream.getTracks().forEach(t => t.stop());
    if (S.ctx) S.ctx.close().catch(() => {});
    if (S.demo) clearInterval(S.demo.timer);
    if (S.wake) { S.wake.release().catch(() => {}); S.wake = null; }
    const wasDemo = !!S.demo;
    Object.assign(S, { src: null, ctx: null, stream: null, node: null, dsp: null, demo: null, last: null, settings: null });
    if (wasDemo) { S.series = []; S.locked = 0; }
    $('#go').textContent = 'Start listening'; $('#demo').textContent = 'Try a demo'; $('#demo').disabled = false;
    $("#rec").disabled = true; $("#legend-truth").hidden = true; $("#legend-meas").textContent = "measured from your microphone"; $('#msg').innerHTML = '';
    if (!S.saved) $('#rec-state').textContent = 'Start listening to enable recording.';
    render();
  }
  function fail(text) { stopAll(); setPill('none', 'Microphone unavailable'); $('#msg').innerHTML = `<div class="alert"><strong>Can’t listen.</strong> ${text}</div>`; }
  function note() {
    const s = S.settings; const off = [];
    if (s) { if (s.echoCancellation) off.push('echo cancellation'); if (s.noiseSuppression) off.push('noise suppression'); if (s.autoGainControl) off.push('automatic gain'); }
    $('#msg').innerHTML = off.length ? `<div class="alert"><strong>Heads up.</strong> Your browser kept ${off.join(', ')} switched on, which can weaken the hum.</div>` : '';
  }

  $('#go').addEventListener('click', () => { if (S.src === 'mic') stopAll(); else startMic(); });
  $('#demo').addEventListener('click', () => { if (S.src === 'demo') stopAll(); else startDemo(); });
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible' && S.src === 'mic') {
      if (S.ctx && S.ctx.state !== 'running') S.ctx.resume().then(checkRunning, checkRunning);
      try { if (navigator.wakeLock && !S.wake) S.wake = await navigator.wakeLock.request('screen'); } catch { /* */ }
    }
  });

  // ---------- recording ----------
  function startRec() {
    S.rec = { start: Date.now() / 1000, grid: null, readings: new Map() }; S.saved = null;
    const b = $('#rec'); b.className = 'btn btn-accent'; b.innerHTML = '<span class="recdot"></span> Stop recording';
    $('#dl-csv').disabled = $('#dl-bin').disabled = true;
  }
  function stopRec() {
    if (S.rec && S.rec.readings.size) S.saved = S.rec;
    S.rec = null;
    const b = $('#rec'); b.className = 'btn btn-ghost'; b.innerHTML = '<span class="recdot" style="background:var(--accent)"></span> Start recording';
    $('#dl-csv').disabled = $('#dl-bin').disabled = !S.saved;
    render();
  }
  $('#rec').addEventListener('click', () => { if (S.rec) stopRec(); else startRec(); });
  function fileStem(r) { const d = new Date([...r.readings.keys()][0] * 1000).toISOString().replace(/[-:]/g, '').slice(0, 15); return `gridprint-station-${r.grid}hz-${d}Z`; }
  function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
  $('#dl-csv').addEventListener('click', () => { const r = S.saved; if (r) download(new Blob([toCSV(r.readings)], { type: 'text/csv' }), fileStem(r) + '.csv'); });
  $('#dl-bin').addEventListener('click', () => { const r = S.saved; if (r) download(new Blob([toGPRF(r.readings, r.grid)], { type: 'application/octet-stream' }), fileStem(r) + '.bin'); });
  window.addEventListener('beforeunload', (e) => { if (S.rec && S.rec.readings.size > 30) { e.preventDefault(); e.returnValue = ''; } });

  // ---------- rendering ----------
  function setPill(cls, text) { const p = $('#pill'); p.className = 'pill ' + cls; $('#pill-text').textContent = text; }
  function render() {
    const e = S.last, live = !!S.src;
    const since = S.dsp ? (S.dsp.t0 + S.dsp.samples / S.fs) : 0;
    const noHum = live && e && !e.locked && (since - Math.max(S.lastLock, S.dsp.t0)) > 14;
    // pill + grid tag
    if (!live) { if (!$('#msg').innerHTML.includes('Can’t')) setPill('', 'Not listening'); }
    else if (S.src === 'mic' && S.ctx && S.ctx.state !== 'running') setPill('listen', 'Paused: tap to resume');
    else if (S.src === 'demo' && e && e.locked) setPill('lock', `Demo · locked to ${e.grid} Hz grid`);
    else if (e && e.locked) setPill('lock', `Locked to the ${e.grid} Hz grid`);
    else if (noHum) setPill('none', 'No grid hum detected yet');
    else setPill(S.src === 'demo' ? 'demo' : 'listen', S.src === 'demo' ? 'Demo · searching' : 'Listening for the grid…');
    const g = e ? e.grid : null;
    $('#gridtag').textContent = !live ? `Grid: ${S.gridMode === 'auto' ? 'auto-detect' : S.gridMode + ' Hz (manual)'}`
      : e && e.locked ? `${g} Hz grid ${S.gridMode === 'auto' ? 'detected' : '(manual)'}` : S.gridMode === 'auto' ? 'Grid: detecting 50 / 60 Hz' : `Grid: ${S.gridMode} Hz (manual)`;
    $('#tips').hidden = !(noHum && S.src === 'mic');
    // readout
    const hz = $('#hz');
    if (e && e.locked) {
      hz.textContent = fmtHz(e.hz); hz.classList.remove('off');
      $('#subread').innerHTML = `<span><b>${fmtDev(e.df)}</b> from ${e.grid} Hz</span><span>± <b>${(e.sigma * 1000).toFixed(1)}</b> mHz (est.)</span><span>${new Date(e.t * 1000).toISOString().slice(11, 19)} UTC</span>`;
    } else {
      hz.textContent = '--.---'; hz.classList.add('off');
      $('#subread').innerHTML = !live ? '<span>Press <b>Start listening</b> and allow the microphone, or try the demo.</span>'
        : `<span>${noHum ? 'Listening, but no steady 50 or 60 Hz hum yet. See the tips below.' : `Searching for a steady hum… the first reading takes about ${Math.round(S.win / 2 + 2)} s.`}</span>`;
    }
    // stats
    const q = e && e.locked ? e.quality : 0;
    $('#s-q').textContent = !e ? '–' : e.locked ? `${Math.round(q * 100)}%` : 'no lock';
    $('#s-qm').style.setProperty('--v', q);
    if (e) {
      const best = e.harm.reduce((a, b) => b.snrDb > a.snrDb ? b : a);
      $('#s-best').textContent = best.snrDb > 6 ? `${best.h * e.grid} Hz` : '–'; $('#s-best-l').textContent = best.snrDb > 6 ? `Strongest harmonic · ${best.snrDb.toFixed(0)} dB SNR` : 'Strongest harmonic';
    } else $('#s-best').textContent = '–';
    $('#s-level').textContent = S.dsp ? `${S.dsp.levelDb().toFixed(0)} dBFS` : '–';
    $('#s-n').textContent = S.locked.toLocaleString();
    // harmonics
    const H = $('#harm');
    if (e) {
      H.innerHTML = e.harm.map(x => `<div class="hrow${x.used && e.locked ? ' used' : ''}"><span>${x.h * e.grid} Hz</span><i style="--v:${Math.max(0, Math.min(1, x.snrDb / 40)).toFixed(3)}"></i><span>${Math.max(0, x.snrDb).toFixed(0)} dB</span></div>`).join('');
    } else H.innerHTML = [1, 2, 3, 4, 5].map(h => `<div class="hrow"><span>${h} × f₀</span><i style="--v:0"></i><span>–</span></div>`).join('');
    // recording
    const r = S.rec || S.saved;
    if (r) {
      const keys = [...r.readings.keys()], span = keys.length ? keys[keys.length - 1] - keys[0] + 1 : 0;
      const el = S.rec ? Date.now() / 1000 - r.start : span;
      $('#rec-state').textContent = `${S.rec ? 'Recording' : 'Recorded'} ${dur(el)} · ${r.readings.size.toLocaleString()} readings${span ? ` · ${Math.round(r.readings.size / span * 100)}% of seconds locked` : ''}${r.grid ? ` · ${r.grid} Hz grid` : ''}`;
    }
    const c = S.src === 'mic' ? clockPpm() : null;
    $('#clock').textContent = S.src === 'demo' ? 'not measured in the demo' : !S.src ? 'measured while listening' : c && c.se < 8
      ? `${c.ppm >= 0 ? '+' : '−'}${Math.abs(c.ppm).toFixed(0)} ± ${c.se.toFixed(0)} ppm against the system clock (≈ ${(Math.abs(c.ppm) * (g || 60) / 1000).toFixed(1)} mHz constant offset).`
      : 'measuring; needs a few minutes of listening.';
    draw();
  }

  function draw() {
    const el = $('#chart');
    const dpr = Math.min(2, window.devicePixelRatio || 1), w = el.clientWidth, h = el.clientHeight;
    if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) { el.width = Math.round(w * dpr); el.height = Math.round(h * dpr); }
    const g = el.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const ink = css('--ink'), line = css('--line'), accent = css('--accent'), muted = css('--muted');
    const pts = S.series, lastT = pts.length ? (pts.findLast ? pts.findLast(p => p) : [...pts].reverse().find(p => p))?.t : null;
    const t1 = lastT || 0, t0 = t1 - S.span;
    const vis = pts.filter(p => p && p.t >= t0);
    let lo = Infinity, hi = -Infinity;
    for (const p of vis) { for (const v of [p.hz, p.truth]) if (v !== null && v !== undefined) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
    const nom = S.last ? S.last.grid : (S.gridMode === 'auto' ? 60 : +S.gridMode);
    if (lo === Infinity) { lo = nom - 0.02; hi = nom + 0.02; }
    const mid = (lo + hi) / 2, half = Math.max(0.01, (hi - lo) / 2 * 1.2);
    lo = mid - half; hi = mid + half;
    const padL = 0, padR = 64, top = 10, bot = h - 10, X = (t) => padL + (t - t0) / S.span * (w - padL - padR), Y = (v) => bot - (v - lo) / (hi - lo) * (bot - top);
    g.font = '11px "IBM Plex Mono", ui-monospace, monospace'; g.textBaseline = 'middle';
    for (let i = 0; i <= 4; i++) {
      const v = lo + (hi - lo) * i / 4, y = Y(v);
      g.strokeStyle = line; g.lineWidth = 1; g.beginPath(); g.moveTo(0, y); g.lineTo(w - padR + 6, y); g.stroke();
      g.fillStyle = muted; g.fillText(v.toFixed(3), w - padR + 10, y);
    }
    const path = (key, color, width) => {
      g.strokeStyle = color; g.lineWidth = width; g.lineJoin = 'round'; g.beginPath();
      let pen = false, prev = null;
      for (const p of pts) {
        if (!p || p.t < t0) { pen = false; prev = null; continue; }
        const v = p[key];
        if (v === null || v === undefined || (prev && p.t - prev > 0.6)) { pen = false; if (v === null || v === undefined) { prev = null; continue; } }
        const x = X(p.t), y = Y(v);
        if (pen) g.lineTo(x, y); else g.moveTo(x, y);
        pen = true; prev = p.t;
      }
      g.stroke();
    };
    if (S.demo) path('truth', ink, 1.25);
    path('hz', accent, 2);
    const lastLocked = vis.length ? vis[vis.length - 1] : null;
    if (lastLocked && lastLocked.hz !== null) { g.fillStyle = accent; g.beginPath(); g.arc(X(lastLocked.t), Y(lastLocked.hz), 3.5, 0, TAU); g.fill(); }
    $('#axis').innerHTML = `<span>−${S.span >= 60 ? S.span / 60 + ' min' : S.span + ' s'}</span><span>${lastT ? new Date(lastT * 1000).toISOString().slice(11, 19) + ' UTC' : 'now'}</span>`;
  }
  let raf = 0;
  const loop = () => { if (S.dirty) { S.dirty = false; render(); } raf = requestAnimationFrame(loop); };
  raf = requestAnimationFrame(loop);
  setInterval(() => { if (S.src) S.dirty = true; }, 1000);
  window.addEventListener('resize', () => draw());
  if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => draw());
  void raf;
  render();
}
