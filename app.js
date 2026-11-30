// Gridprint web app: UI, decoding and charts. Heavy maths runs in worker.js.
import { buildReport, sha256Hex } from './report.js?v=16';
import { VERSION as ENGINE_VERSION, windowFor } from './enf.js?v=16';
const $ = (s, r = document) => r.querySelector(s);
const worker = new Worker('worker.js?v=16', { type: 'module' });
let REF = null, busy = false, lastSampleUrl = null;
// What the current result was computed from, for the examination report.
let SOURCE = null, LAST = null, reportUrl = null, refHashP = null;
const REF_FILE = 'data/gb-2026-10.bin';

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const fmtUTC = (t) => new Date(t * 1000).toLocaleString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const fmtUK = (t) => new Date(t * 1000).toLocaleString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'short' });
const mmss = (s) => { const r = Math.round(s); return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`; };
const dur = (s) => s >= 60 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : `${Math.round(s)} s`;

// ---------- canvas helpers ----------
function canvas(el) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), w = el.clientWidth, h = el.clientHeight;
  el.width = Math.round(w * dpr); el.height = Math.round(h * dpr);
  const g = el.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  return { g, w, h };
}
function line(g, pts, color, width = 1.5) {
  g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
  g.strokeStyle = color; g.lineWidth = width; g.lineJoin = 'round'; g.stroke();
}

// ---------- hero: the real month of grid frequency ----------
let heroAnim = 0, heroFocus = null;
function drawHero(progress = 1) {
  const el = $('#hero-trace'); if (!el) return;
  const { g, w, h } = canvas(el);
  const ink = css('--ink'), faint = css('--line'), accent = css('--accent');
  g.strokeStyle = faint; g.lineWidth = 1;
  for (let i = 0; i <= 4; i++) { const y = 12 + (h - 24) * i / 4; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  if (!REF) return;
  const ov = REF.overview, bins = ov.length / 2, lim = 0.28;
  const Y = (v) => h / 2 - v / lim * (h / 2 - 14);
  const upto = Math.floor(bins * progress);
  { const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, "#1a1a1a"); gr.addColorStop(0.6, "#8a8a8a"); gr.addColorStop(1, "#1a1a1a"); g.fillStyle = gr; } g.globalAlpha = 0.9;
  for (let b = 0; b < upto; b++) {
    const x = b / bins * w, y1 = Y(ov[b * 2 + 1]), y2 = Y(ov[b * 2]);
    g.fillRect(x, y1, Math.max(0.6, w / bins), Math.max(0.8, y2 - y1));
  }
  g.globalAlpha = 1;
  if (heroFocus !== null && progress >= 1) {
    const x = heroFocus * w;
    g.fillStyle = accent; g.globalAlpha = 0.12; g.fillRect(x - 6, 0, 12, h); g.globalAlpha = 1;
    g.fillStyle = accent; g.fillRect(x - 1, 0, 2, h);
  }
}
function animateHero() {
  const t0 = performance.now();
  const step = (t) => { const p = Math.min(1, (t - t0) / 1800); drawHero(1 - Math.pow(1 - p, 3)); if (p < 1) heroAnim = requestAnimationFrame(step); };
  cancelAnimationFrame(heroAnim); heroAnim = requestAnimationFrame(step);
}

// ---------- stages ----------
const STAGES = ['decode', 'synth', 'ref', 'extract', 'search', 'cuts'];
function resetStages() { $('#stages').innerHTML = ''; $('#stages').hidden = false; }
function stage(name, label) {
  const list = $('#stages');
  list.querySelectorAll('li').forEach(li => li.classList.add('done'));
  if (!STAGES.includes(name)) return;
  const li = document.createElement('li'); li.textContent = label; list.appendChild(li);
}

// ---------- input ----------
const MAX_BYTES = 400 * 1024 * 1024;
// Decode through an OfflineAudioContext at a low rate so the browser resamples for us:
// a 30-minute file then needs ~60 MB instead of ~700 MB (important on iPhone).
async function decodeFile(file) {
  if (file.size > MAX_BYTES) throw new Error(`This file is ${(file.size / 1048576).toFixed(0)} MB. Please use a file under 400 MB, or trim it to the part you want to check (5–30 minutes is ideal).`);
  const buf = await file.arrayBuffer();
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  let audio = null;
  for (const rate of [8000, 16000, 22050]) {
    if (!OAC) break;
    try { const ctx = new OAC(1, 1, rate); audio = await new Promise((res, rej) => { const p = ctx.decodeAudioData(buf.slice(0), res, rej); if (p && p.catch) p.catch(rej); }); break; } catch (e) { audio = null; }
  }
  if (!audio) {
    const AC = window.AudioContext || window.webkitAudioContext, ac = new AC();
    audio = await new Promise((res, rej) => { const p = ac.decodeAudioData(buf, res, rej); if (p && p.catch) p.catch(rej); });
    ac.close && ac.close();
  }
  const fs = audio.sampleRate, n = audio.length, ch = audio.numberOfChannels;
  const D = Math.max(1, Math.floor(fs / 8000)), out = new Float32Array(Math.floor(n / D));
  const chans = []; for (let c = 0; c < ch; c++) chans.push(audio.getChannelData(c));
  for (let i = 0; i < out.length; i++) { let s = 0; for (let c = 0; c < ch; c++) for (let j = i * D, e = j + D; j < e; j++) s += chans[c][j]; out[i] = s / (D * ch); }
  return { samples: out, fs: fs / D, seconds: n / fs, channels: ch, sourceRate: fs };
}

async function handleFile(file) {
  if (busy || !file) return;
  busy = true; clearResult(); resetStages(); stage('decode', `Reading “${file.name}”`);
  try {
    const { samples, fs, seconds, channels, sourceRate } = await decodeFile(file);
    if (seconds < 60) throw new Error(`This file is ${Math.round(seconds)} s long. Gridprint needs at least 1 minute, ideally 5 minutes or more.`);
    if (seconds > 1800) throw new Error('Please use a recording shorter than 30 minutes.');
    $('#player').hidden = true;
    SOURCE = { kind: 'file', file, name: file.name, size: file.size, fs, channels, sourceRate, seconds: samples.length / fs };
    worker.postMessage({ type: 'analyze', samples, fs, meta: { label: file.name } }, [samples.buffer]);
  } catch (e) { fail(e.message || 'Could not read this file. Try an MP3, M4A, WAV or MP4.'); }
}

function runSample(kind) {
  if (busy) return; busy = true; clearResult(); resetStages(); SOURCE = null;
  worker.postMessage({ type: 'sample', kind, seed: (Math.random() * 1e9) | 0 });
}

function fail(msg) { busy = false; $('#stages').hidden = true; const r = $('#result'); r.hidden = false; r.innerHTML = `<div class="verdict weak"><div class="v-kicker">Couldn’t analyse</div><p class="v-body">${msg}</p></div>`; }
function clearResult() { const r = $('#result'); r.hidden = true; r.innerHTML = ''; LAST = null; if (reportUrl) { URL.revokeObjectURL(reportUrl); reportUrl = null; } }

// ---------- WAV for sample playback ----------
function wav(samples, fs) {
  const n = samples.length, b = new ArrayBuffer(44 + n * 2), v = new DataView(b);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, fs, true); v.setUint32(28, fs * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
  return new Blob([b], { type: 'audio/wav' });
}

// ---------- results ----------
function render(d) {
  busy = false; $('#stages').hidden = true;
  const r = $('#result'); r.hidden = false;
  const res = d.res, v = d.verdict, truth = d.meta && d.meta.truth;
  if (!res.ok) {
    r.innerHTML = `<div class="verdict weak"><div class="v-kicker">No hum found</div><h3 class="v-time">This recording doesn’t carry a usable mains hum.</h3><p class="v-body">That happens with battery-powered recorders far from mains wiring, heavy noise suppression, or very short clips. Try a longer recording made indoors near powered equipment. This result is not evidence that the file was edited.</p></div>${reportBar()}`;
    LAST = d; wireReport();
    return;
  }
  const level = v.level, start = d.startEpoch, len = res.length;
  const head = level === 'match' ? 'Recorded' : level === 'likely' ? 'Probably recorded' : 'No confident match';
  const when = level === 'weak'
    ? `<h3 class="v-time">No reliable match in the GB October 2026 record</h3><p class="v-body">${res.conflict ? 'Different parts of this file point to different moments, so Gridprint can’t say when the recording starts. That can mean it was spliced together from separate recordings. ' : ''}The best candidate scored ${(res.agreement * 100).toFixed(0)}% agreement, not clearly ahead of the nearest rival (${(res.runnerUp * 100).toFixed(0)}%). Possible reasons: the hum is too faint, the recording was made at another time, or on another grid. This is not evidence against a claimed time. Gridprint won’t guess.</p>`
    : `<h3 class="v-time">${fmtUTC(start)} <span class="tz">UTC</span></h3><p class="v-sub">${fmtUK(start)} in the UK · ±10 seconds</p>`;
  let truthHtml = '';
  if (truth) {
    const correct = truth.outside ? level === 'weak' : level !== 'weak' && Math.abs(start - truth.startEpoch) <= 10;
    const tt = truth.outside ? `Actually recorded ${fmtUTC(truth.startEpoch)} UTC: September, outside the database. The right answer is “no match”.` : `Actually recorded ${fmtUTC(truth.startEpoch)} UTC${truth.cutSeconds ? `, with ${dur(truth.cutSeconds)} cut out at ${mmss(truth.cutAt)}` : ''}.`;
    truthHtml = `<div class="truth ${correct ? 'ok' : 'bad'}"><span>${correct ? 'Correct' : 'Missed'}</span> ${tt} The engine never saw this.</div>`;
  }
  const segs = res.segments || [];
  let editHtml = '';
  if (level !== 'weak' && segs.length > 1) {
    const parts = [];
    for (let i = 1; i < segs.length; i++) {
      const jump = segs[i].delta - segs[i - 1].delta, at = d.t0 + (segs[i].cutAt ?? (segs[i - 1].end + segs[i].start) / 2);
      parts.push(jump > 0 ? `About ${dur(jump)} of real time is missing near ${mmss(at)} into the file.` : `The section near ${mmss(at)} was recorded ${dur(-jump)} earlier than what precedes it.`);
    }
    editHtml = `<div class="alert"><strong>Edit detected.</strong> ${parts.join(' ')}</div>`;
  } else if (level !== 'weak' && segs.length === 1 && len >= 150) {
    editHtml = `<div class="clean">No cuts found: the hum runs continuously from start to finish.</div>`;
  }
  const harm = d.harmonics.map((h, i) => `<div class="hbar"><span>${h * 50} Hz</span><i style="--v:${Math.min(1, d.harmPower[i] * 2.2)}"></i></div>`).join('');
  r.innerHTML = `
    <div class="verdict ${level}">
      <div class="v-kicker">${head}</div>${when}${truthHtml}${editHtml}
    </div>
    <div class="stats">
      <div><b>${(res.agreement * 100).toFixed(0)}%</b><span>of seconds agree with the grid (best rival ${(res.runnerUp * 100).toFixed(0)}%)</span></div>
      <div><b>${res.sigma.toFixed(1)}σ</b><span>above the best impostor moments</span></div>
      <div><b>${dur(len)}</b><span>of hum analysed, ${res.usable} s locked</span></div>
      <div><b>${res.clockPpm >= 0 ? '+' : ''}${res.clockPpm.toFixed(0)} ppm</b><span>recorder clock error, measured from the hum</span></div>
    </div>
    ${reportBar()}
    <figure class="chart"><figcaption><b>The fingerprint.</b> Hum frequency in the recording <i class="k a"></i> against the grid at the matched moment <i class="k g"></i>.</figcaption><canvas id="c-track"></canvas><div class="axis"><span>0:00</span><span>${mmss(len)}</span></div></figure>
    <figure class="chart"><figcaption><b>The search.</b> The 300 best-fitting moments of October 2026, out of 2.6 million, scored by the share of seconds that agree. ${level === 'weak' ? 'No moment stands out.' : 'One moment stands out.'}</figcaption><canvas id="c-land"></canvas><div class="axis"><span>1 Oct</span><span>16 Oct</span><span>31 Oct</span></div></figure>
    ${res.timeline && res.timeline.length ? `<figure class="chart"><figcaption><b>Continuity.</b> Each minute of the file, placed on the grid clock. A straight line means untouched; a step means time is missing.</figcaption><canvas id="c-tl"></canvas><div class="axis"><span>0:00</span><span>${mmss(len)}</span></div></figure>` : ''}
    <figure class="chart"><figcaption><b>The hum itself.</b> A zoomed spectrogram, ±${(d.span * 1000).toFixed(0)} mHz around 50 Hz, with harmonic strength.</figcaption><canvas id="c-spec"></canvas><div class="harm">${harm}</div></figure>`;
  LAST = d; wireReport();
  requestAnimationFrame(() => { drawTrack(d); drawLand(d); drawTimeline(d); drawSpec(d); });
  if (level !== 'weak' && REF) { heroFocus = (start - REF.start) / REF.count; drawHero(1); }
  r.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function drawTrack(d) {
  const el = $('#c-track'); if (!el || level(d) === 'weak') { if (el) drawTrackOnly(d, el); return; }
  const { g, w, h } = canvas(el), q = d.track, gr = d.grid, bias = d.res.clockPpm * 50e-6;
  let lo = Infinity, hi = -Infinity; const src = d.gridAligned || gr; for (let i = 0; i < src.length; i++) if (Number.isFinite(src[i])) { lo = Math.min(lo, src[i]); hi = Math.max(hi, src[i]); }
  const pad = Math.max(0.004, (hi - lo) * 0.15); lo -= pad; hi += pad;
  const X = (i) => i / (q.length - 1) * w, Y = (v) => h - 8 - (v - lo) / (hi - lo) * (h - 16);
  grid(g, w, h);
  if (d.gridAligned) {
    g.setLineDash([3, 5]); g.globalAlpha = 0.5; line(g, Array.from(gr, (v, i) => [X(i), Y(v)]), css('--muted'), 1.2); g.setLineDash([]); g.globalAlpha = 1;
    const al = d.gridAligned; let seg = [];
    for (let i = 0; i < al.length; i++) { if (Number.isFinite(al[i]) && !(d.cuts || []).includes(i)) seg.push([X(i), Y(al[i])]); else { if (seg.length) line(g, seg, css('--muted'), 2.4); seg = Number.isFinite(al[i]) ? [[X(i), Y(al[i])]] : []; } }
    if (seg.length) line(g, seg, css('--muted'), 2.4);
    for (const c of d.cuts || []) { g.fillStyle = css('--accent'); g.fillRect(X(c) - 1, 0, 2, h); g.font = '600 11px "IBM Plex Sans", system-ui, sans-serif'; g.fillText('CUT', Math.min(w - 30, X(c) + 6), 14); }
  } else line(g, Array.from(gr, (v, i) => [X(i), Y(v)]), css('--muted'), 2.4);
  const pts = []; for (let i = 0; i < q.length; i++) pts.push([X(i), Y(q[i] - bias)]);
  g.globalAlpha = 0.9; line(g, pts, css('--accent'), 1.2); g.globalAlpha = 1;
  g.fillStyle = css('--muted'); g.font = '11px "IBM Plex Mono", monospace';
  g.fillText(`${(50 + hi).toFixed(3)} Hz`, 6, 14); g.fillText(`${(50 + lo).toFixed(3)} Hz`, 6, h - 12);
}
function drawTrackOnly(d, el) {
  const { g, w, h } = canvas(el), q = d.track || d.freq; grid(g, w, h);
  let lo = Infinity, hi = -Infinity; for (const v of q) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const pad = Math.max(0.004, (hi - lo) * 0.15); lo -= pad; hi += pad;
  line(g, Array.from(q, (v, i) => [i / (q.length - 1) * w, h - 8 - (v - lo) / (hi - lo) * (h - 16)]), css('--accent'), 1.4);
}
const level = (d) => d.verdict.level;
function grid(g, w, h) { g.strokeStyle = css('--line'); g.lineWidth = 1; for (let i = 1; i < 4; i++) { const y = h * i / 4; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } }

function drawLand(d) {
  const el = $('#c-land'); if (!el) return;
  const { g, w, h } = canvas(el), C = d.candidates || [], weak = level(d) === 'weak';
  grid(g, w, h);
  g.fillStyle = css('--line'); g.fillRect(0, h - 1, w, 1);
  let best = 0; C.forEach((c, i) => { if (c[1] > C[best][1]) best = i; });
  const order = C.map((c, i) => i).sort((a, b) => (a === best) - (b === best));
  for (const i of order) {
    const [x, s] = C[i], bh = Math.max(2, s * (h - 14)), top = i === best && !weak;
    g.fillStyle = top ? css('--accent') : css('--ink'); g.globalAlpha = top ? 1 : 0.32;
    g.fillRect(x * w - (top ? 1.5 : 1), h - bh, top ? 3 : 2, bh);
  }
  g.globalAlpha = 1; g.fillStyle = css('--muted'); g.font = '11px "IBM Plex Mono", monospace';
  g.fillText('100% agreement', 6, 14);
  if (C.length && !weak) { const [x, s] = C[best]; const label = `${Math.round(s * 100)}%`; g.fillStyle = css('--accent'); g.fillText(label, Math.min(w - 40, Math.max(4, x * w + 6)), h - s * (h - 14) + 12); }
}
function drawTimeline(d) {
  const el = $('#c-tl'); if (!el) return;
  const { g, w, h } = canvas(el), tl = d.res.timeline, len = d.res.length;
  const deltas = tl.filter(c => c.agreement >= 0.45 && c.agreement - c.second >= 0.2).map(c => c.delta);
  const lo = Math.min(0, ...deltas) - 30, hi = Math.max(0, ...deltas) + 30;
  const X = (s) => s / len * w, Y = (v) => h - 10 - (v - lo) / (hi - lo) * (h - 20);
  grid(g, w, h);
  g.setLineDash([4, 4]); line(g, [[0, Y(0)], [w, Y(0)]], css('--muted'), 1); g.setLineDash([]);
  for (const c of tl) {
    const good = c.agreement >= 0.45 && c.agreement - c.second >= 0.2;
    g.fillStyle = good ? (Math.abs(c.delta) > 2 ? css('--warn') : css('--ink')) : css('--line');
    g.beginPath(); g.arc(X(c.s + 30), good ? Y(c.delta) : h - 6, good ? 4 : 2.5, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = css('--muted'); g.font = '11px "IBM Plex Mono", monospace';
  if (hi - lo > 80) { g.fillText(`+${Math.round(hi)} s`, 6, 14); g.fillText(`${Math.round(lo)} s`, 6, h - 14); }
}

function drawSpec(d) {
  const el = $('#c-spec'); if (!el || !d.spectrum || !d.spectrum.length) return;
  const { g, w, h } = canvas(el), rows = d.spectrum, B = rows[0].length;
  let mx = 0; rows.forEach(r => r.forEach(v => mx = Math.max(mx, v)));
  const img = g.createImageData(rows.length, B);
  const ink = hex(css('--ink')), acc = hex(css('--accent')), bg = hex(css('--paper'));
  rows.forEach((r, x) => {
    let rm = 0; r.forEach(v => rm = Math.max(rm, v));
    for (let y = 0; y < B; y++) {
      const v = Math.pow(r[y] / (rm || 1), 3), o = ((B - 1 - y) * rows.length + x) * 4;
      const c = v > 0.7 ? acc : ink;
      img.data[o] = bg[0] + (c[0] - bg[0]) * v; img.data[o + 1] = bg[1] + (c[1] - bg[1]) * v; img.data[o + 2] = bg[2] + (c[2] - bg[2]) * v; img.data[o + 3] = 255;
    }
  });
  const tmp = document.createElement('canvas'); tmp.width = rows.length; tmp.height = B; tmp.getContext('2d').putImageData(img, 0, 0);
  g.imageSmoothingEnabled = true; g.drawImage(tmp, 0, 0, w, h);
  void mx; void ink;
}
function hex(c) { c = c.replace('#', ''); if (c.length === 3) c = [...c].map(x => x + x).join(''); return [0, 2, 4].map(i => parseInt(c.slice(i, i + 2), 16)); }


// ---------- live grid replay ticker ----------
function startLive(live) {
  const box = $("#live"); if (!box || !live) return;
  const v = live.values, n = v.length, hzEl = $("#live-hz"), when = $("#live-when"), sp = $("#live-spark");
  let k = 60;
  const fmtT = (ms) => new Date(ms).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "UTC" });
  const tick = () => {
    const x = v[k % n];
    hzEl.textContent = (50 + x).toFixed(3);
    when.textContent = "the real GB grid at " + fmtT(live.startMs + (k % n) * 1000) + " UTC";
    const { g, w, h } = canvas(sp), a = [];
    for (let j = k - 59; j <= k; j++) a.push(v[((j % n) + n) % n]);
    const lo = Math.min(...a) - 0.002, hi = Math.max(...a) + 0.002;
    line(g, a.map((y, i) => [i / 59 * w, h - 2 - (y - lo) / (hi - lo) * (h - 4)]), css("--accent"), 1.4);
    k++;
  };
  box.hidden = false; tick(); setInterval(tick, 1000);
}

// ---------- hover readout on the month chart ----------
function startScrub() {
  const el = $("#hero-trace"), sc = $("#scrub"), lab = $("#scrub-lab"); if (!el || !sc || !REF) return;
  const ov = REF.overview, bins = ov.length / 2;
  const show = (clientX) => {
    const r = el.getBoundingClientRect(), f = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    const b = Math.min(bins - 1, Math.floor(f * bins)), t = (REF.start + f * REF.count) * 1000;
    const d = new Date(t).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
    lab.textContent = d + " UTC · " + (50 + ov[b * 2]).toFixed(3) + "–" + (50 + ov[b * 2 + 1]).toFixed(3) + " Hz";
    sc.style.left = (f * 100) + "%"; sc.hidden = false;
    const lw = lab.offsetWidth / 2, px = f * r.width, shift = Math.min(r.width - lw, Math.max(lw, px)) - px;
    lab.style.transform = `translate(calc(-50% + ${shift}px), -100%)`;
  };
  el.addEventListener("pointermove", (e) => show(e.clientX));
  el.addEventListener("pointerdown", (e) => show(e.clientX));
  el.addEventListener("pointerleave", () => { sc.hidden = true; });
  el.style.cursor = "crosshair"; el.style.touchAction = "pan-y";
}

// ---------- worker wiring ----------
worker.onerror = () => { busy = false; const st = $('#status'); if (st) st.textContent = 'This browser can’t run the analysis engine. It needs Safari 15+, Chrome 80+ or Firefox 114+.'; };
worker.onmessage = (e) => {
  const d = e.data;
  if (d.type === 'ready') { REF = d; drawHero(0); animateHero(); startLive(d.live); startScrub(); $('#status').textContent = `Database ready · Great Britain grid · ${REF.count.toLocaleString()} seconds of October 2026`; }
  else if (d.type === 'stage') stage(d.stage, d.label);
  else if (d.type === 'sample') {
    if (lastSampleUrl) URL.revokeObjectURL(lastSampleUrl);
    const blob = wav(d.samples, d.fs);
    lastSampleUrl = URL.createObjectURL(blob);
    const p = $('#player'); p.hidden = false;
    SOURCE = { kind: 'sample', blob, name: `gridprint-sample-${(d.truth && d.truth.kind) || 'demo'}.wav`, fs: d.fs, channels: 1, bits: 16, seconds: d.samples.length / d.fs, label: d.label };
    p.innerHTML = `<span>${d.label}</span><audio controls preload="none" src="${lastSampleUrl}"></audio><a href="${lastSampleUrl}" download="${SOURCE.name}">Download WAV</a>`;
  } else if (d.type === 'result') render(d);
  else if (d.type === 'error') fail(d.message);
};
worker.postMessage({ type: 'init' });

// ---------- events ----------
document.querySelectorAll('[data-sample]').forEach(b => b.addEventListener('click', () => runSample(b.dataset.sample)));
const drop = $('#drop'), input = $('#file');
drop.addEventListener('click', () => input.click());
drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
input.addEventListener('change', () => handleFile(input.files[0]));
['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(t => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', (e) => handleFile(e.dataTransfer.files[0]));
let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { drawHero(1); }, 150); });
// ---------- examination report (site/report.js) ----------
function reportBar() {
  return `<div class="report-bar"><button class="btn btn-ink" id="dl-report" type="button">Download report</button><p id="dl-note">A printable examination report: verdict, statistics, figures, limitations and the SHA-256 of your file and of the grid reference. Built on this device; print it to PDF from your browser.</p></div>`;
}
function wireReport() { const b = $('#dl-report'); if (b) b.addEventListener('click', downloadReport); }
const refHash = () => refHashP || (refHashP = fetch(REF_FILE).then(r => { if (!r.ok) throw new Error('reference not available'); return r.arrayBuffer(); }).then(sha256Hex).catch(e => { refHashP = null; throw e; }));

async function downloadReport() {
  const btn = $('#dl-report'), note = $('#dl-note'), d = LAST, src = SOURCE;
  if (!btn || !d) return;
  if (!src) { note.textContent = 'The source of this result is no longer available. Run the analysis again.'; return; }
  btn.disabled = true; btn.textContent = 'Building report…';
  try {
    const bytes = src.kind === 'file' ? await src.file.arrayBuffer() : await src.blob.arrayBuffer();
    const [fileHash, rh] = await Promise.all([sha256Hex(bytes), refHash()]);
    const result = d.res.ok ? { ...d.res, q: d.track, grid: d.grid, gridAligned: d.gridAligned || undefined, t0: d.t0 } : { ...d.res, t0: d.t0 };
    const html = buildReport({
      fileName: src.name, fileSize: bytes.byteLength, sha256: fileHash, result, verdict: d.verdict, engineVersion: ENGINE_VERSION,
      reference: { grid: 'GB', start: d.refStart ?? (REF && REF.start), count: d.refCount ?? (REF && REF.count), sha256: rh, bin: REF_FILE },
      params: { win: windowFor(src.seconds), nominal: 50, harmonics: d.harmonics, fs: src.fs, channels: src.channels, bits: src.bits,
        durationSeconds: src.seconds, maxBias: 0.0025, tol: 0.003, decim: 4,
        decoder: src.kind === 'file' ? `browser decodeAudioData, ${src.sourceRate} Hz, channels averaged, block-averaged to ${src.fs} Hz` : 'synthetic sample generated in the browser (engine synthesize)',
        source: src.kind === 'sample' ? `SYNTHETIC sample: ${src.label}` : 'user file' },
      generatedAt: new Date().toISOString(),
    });
    if (reportUrl) URL.revokeObjectURL(reportUrl);
    reportUrl = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    const a = document.createElement('a');
    a.href = reportUrl; a.download = `gridprint-report-${fileHash.slice(0, 8)}.html`; a.className = 'btn btn-ghost'; a.textContent = 'Save report again';
    document.body.appendChild(a); a.click(); a.remove();
    note.innerHTML = `Report built: <span class="mono">${fileHash.slice(0, 16)}…</span> · <a href="${reportUrl}" target="_blank" rel="noopener">open it</a> · <a href="${reportUrl}" download="gridprint-report-${fileHash.slice(0, 8)}.html">save again</a>`;
  } catch (e) {
    note.textContent = 'Could not build the report: ' + (e && e.message || e);
  } finally { btn.disabled = false; btn.textContent = 'Download report'; }
}

// ---------- evidence summary (numbers come from the benchmark result files) ----------
const getJSON = (u) => fetch(u, { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null);
const setNum = (id, text) => { const el = $('#' + id); if (!el) return; el.textContent = text; el.classList.remove('pending'); };
const setPending = (ids) => ids.forEach(id => { const el = $('#' + id); if (el) { el.textContent = 'pending'; el.classList.add('pending'); } });
getJSON('bench.json').then(b => {
  const s = b && b.summary;
  if (!s || !s.datingTotal || !s.impostor) return setPending(['b-total', 'b-wrong', 'b-imp']);
  const t = s.datingTotal, imp = s.impostor;
  setNum('b-total', `${t.correct}/${t.n}`);
  setNum('b-wrong', `${t.wrongClaims + imp.falseMatches + imp.falseLikely}`);
  setNum('b-imp', `${imp.n - imp.falseMatches - imp.falseLikely}/${imp.n}`);
});
getJSON('whu.json').then(w => {
  const s = w && w.summary;
  if (!s || s.recordings === undefined) return setPending(['w-dated', 'w-wrong', 'w-h0']);
  setNum('w-dated', `${s.datedCorrectly}/${s.recordings}`);
  setNum('w-wrong', `${s.confidentWrong}`);
  setNum('w-h0', `${s.noHumWronglyDated}/${s.noHumRecordings}`);
});
