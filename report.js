// Gridprint Examination Report: builds a standalone, printable (A4) HTML document from an
// engine result. Pure string building, no DOM, no dependencies: runs in the browser and in Node.
//
// ---------------------------------------------------------------------------------------------
// HOW TO CALL (website team: wire this to a "Download report" button; do not change the engine)
//
//   import { buildReport, sha256Hex } from './report.js';
//
//   const buf = await file.arrayBuffer();                  // the ORIGINAL uploaded file bytes
//   const html = buildReport({
//     fileName: file.name,
//     fileSize: file.size,                                 // bytes
//     sha256: await sha256Hex(buf),                        // hash of the original file
//     result: {                                            // engine analyzeAuto() result, plus:
//       ...d.res,                                          //   ok, startIndex, k, agreement, runnerUp, sigma,
//                                                          //   rmseMilliHz, clockPpm, usable, length, segments,
//                                                          //   cuts, timeline, alternatives, piecewise
//       q: d.track,                                        //   per-second hum (Hz from nominal), Float32Array
//       grid: d.grid,                                      //   reference at the global match, same length as q
//       gridAligned: d.gridAligned,                        //   (optional) reference re-aligned per segment
//       t0: d.t0,                                          //   ext.t0: recording second of q[0]
//     },
//     verdict: d.verdict,                                  // engine verdict(): { level, edited }
//     engineVersion: E.VERSION,                            // '0.2.0'
//     reference: { grid: 'GB', start: d.refStart, count: d.refCount, sha256: refHash },
//     params: { win: ext.win, nominal: 50, harmonics: ext.harmonics, fs, channels, bits,
//               durationSeconds, maxBias: 0.0025, tol: 0.003, decim: 4 },
//     generatedAt: new Date().toISOString(),
//   });
//   const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
//   // <a download="gridprint-report.html" href={url}>  (the user can then print it to PDF)
//
// When the engine finds no hum (result.ok === false) pass the same object; q may be omitted.
// tools/gridprint-cli.mjs --report out.html calls this exact function and is a working example.
// ---------------------------------------------------------------------------------------------

export async function sha256Hex(arrayBuffer) {
  const data = arrayBuffer instanceof ArrayBuffer ? arrayBuffer : arrayBuffer.buffer.slice(arrayBuffer.byteOffset, arrayBuffer.byteOffset + arrayBuffer.byteLength);
  const h = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(h), b => b.toString(16).padStart(2, '0')).join('');
}

// Local civil time zone for each supported synchronous grid.
const GRID_TZ = { GB: 'Europe/London', CE: 'Europe/Berlin', NORDIC: 'Europe/Stockholm', ERCOT: 'America/Chicago', EI: 'America/New_York', WI: 'America/Los_Angeles', JP50: 'Asia/Tokyo', JP60: 'Asia/Tokyo', CN: 'Asia/Shanghai' };
const GRID_NAME = { GB: 'Great Britain (National Energy System Operator)' };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const num = (v, d = 2) => fin(v) ? v.toFixed(d) : '–';

function fmtUTC(epoch) {
  if (!fin(epoch)) return '–';
  const d = new Date(Math.round(epoch) * 1000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} UTC`;
}
function fmtLocal(epoch, grid) {
  const tz = GRID_TZ[String(grid || '').toUpperCase()];
  if (!tz || !fin(epoch)) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZoneName: 'short' }).formatToParts(new Date(Math.round(epoch) * 1000));
    const g = (t) => (parts.find(p => p.type === t) || {}).value;
    return `${g('year')}-${g('month')}-${g('day')} ${g('hour')}:${g('minute')}:${g('second')} ${g('timeZoneName')} (${tz})`;
  } catch { return null; }
}
function dur(s) {
  if (!fin(s)) return '–';
  s = Math.round(Math.abs(s));
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60;
  return h ? `${h} h ${m} min ${x} s` : m ? `${m} min ${x} s` : `${x} s`;
}
const mmss = (s) => { if (!fin(s)) return '–'; const r = Math.round(s); return `${Math.floor(r / 60)}:${pad(r % 60)}`; };
function bytes(n) { if (!fin(n)) return '–'; return n >= 1048576 ? `${(n / 1048576).toFixed(2)} MB (${n.toLocaleString('en-GB')} bytes)` : `${n.toLocaleString('en-GB')} bytes`; }

// ---------- inline SVG charts ----------

const W = 680, H = 210, ML = 54, MR = 14, MT = 14, MB = 30;
function scale(lo, hi, a, b) { const k = hi > lo ? (b - a) / (hi - lo) : 0; return (v) => a + (v - lo) * k; }
function niceTicks(lo, hi, n = 5) {
  const span = hi - lo || 1, raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 5, 10].map(m => m * mag).find(s => s >= raw) || raw;
  const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}
function pathOf(xs, ys, X, Y) {
  let d = '', pen = false;
  for (let i = 0; i < xs.length; i++) {
    const v = ys[i];
    if (!fin(v)) { pen = false; continue; }
    d += `${pen ? 'L' : 'M'}${X(xs[i]).toFixed(1)} ${Y(v).toFixed(1)}`; pen = true;
  }
  return d;
}
function frame(xlo, xhi, ylo, yhi, xlab, ylab, body, xfmt = (v) => v, yfmt = (v) => v) {
  const X = scale(xlo, xhi, ML, W - MR), Y = scale(ylo, yhi, H - MB, MT);
  let g = '';
  for (const t of niceTicks(ylo, yhi)) g += `<line x1="${ML}" x2="${W - MR}" y1="${Y(t).toFixed(1)}" y2="${Y(t).toFixed(1)}" class="grid"/><text x="${ML - 6}" y="${(Y(t) + 3.5).toFixed(1)}" text-anchor="end" class="tick">${esc(yfmt(t))}</text>`;
  for (const t of niceTicks(xlo, xhi, 7)) g += `<line x1="${X(t).toFixed(1)}" x2="${X(t).toFixed(1)}" y1="${H - MB}" y2="${H - MB + 4}" class="axis"/><text x="${X(t).toFixed(1)}" y="${H - MB + 16}" text-anchor="middle" class="tick">${esc(xfmt(t))}</text>`;
  g += `<line x1="${ML}" x2="${W - MR}" y1="${H - MB}" y2="${H - MB}" class="axis"/>`;
  g += `<text x="${(ML + W - MR) / 2}" y="${H - 2}" text-anchor="middle" class="lab">${esc(xlab)}</text>`;
  g += `<text x="12" y="${(MT + H - MB) / 2}" text-anchor="middle" class="lab" transform="rotate(-90 12 ${(MT + H - MB) / 2})">${esc(ylab)}</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" xmlns="http://www.w3.org/2000/svg">${g}${body(X, Y)}</svg>`;
}
function range(arrs, padFrac = 0.08) {
  let lo = Infinity, hi = -Infinity;
  for (const a of arrs) if (a) for (const v of a) if (fin(v)) { if (v < lo) lo = v; if (v > hi) hi = v; }
  if (!fin(lo)) return [-1, 1];
  const p = (hi - lo || 1) * padFrac; return [lo - p, hi + p];
}

function humChart(q, grid, t0, bias, cutsT, showGrid) {
  const n = q.length, xs = Array.from({ length: n }, (_, i) => t0 + i);
  const hum = Array.from(q, v => v * 1000), gr = grid ? Array.from({ length: n }, (_, i) => fin(grid[i]) ? (grid[i] + bias) * 1000 : NaN) : null;
  const [lo, hi] = range([hum, showGrid ? gr : null]);
  return frame(t0, t0 + n - 1, lo, hi, 'time into recording (min:s)', 'mHz from nominal', (X, Y) => {
    let s = '';
    for (const c of cutsT) s += `<line x1="${X(c).toFixed(1)}" x2="${X(c).toFixed(1)}" y1="${MT}" y2="${H - MB}" class="cut"/><text x="${(X(c) + 4).toFixed(1)}" y="${MT + 10}" class="cutlab">cut</text>`;
    if (showGrid && gr) s += `<path d="${pathOf(xs, gr, X, Y)}" class="ref"/>`;
    s += `<path d="${pathOf(xs, hum, X, Y)}" class="hum"/>`;
    return s;
  }, mmss, (v) => v.toFixed(0));
}

function residualChart(q, grid, t0, bias, tolMHz, cutsT) {
  const n = q.length, xs = Array.from({ length: n }, (_, i) => t0 + i);
  const r = Array.from({ length: n }, (_, i) => fin(grid[i]) ? (q[i] - grid[i] - bias) * 1000 : NaN);
  let [lo, hi] = range([r]); lo = Math.max(-25, Math.min(lo, -tolMHz * 2)); hi = Math.min(25, Math.max(hi, tolMHz * 2));
  const rc = r.map(v => fin(v) ? Math.max(lo, Math.min(hi, v)) : v);
  return frame(t0, t0 + n - 1, lo, hi, 'time into recording (min:s)', 'hum − grid (mHz)', (X, Y) => {
    let s = `<rect x="${ML}" width="${W - MR - ML}" y="${Y(tolMHz).toFixed(1)}" height="${(Y(-tolMHz) - Y(tolMHz)).toFixed(1)}" class="band"/>`;
    for (const c of cutsT) s += `<line x1="${X(c).toFixed(1)}" x2="${X(c).toFixed(1)}" y1="${MT}" y2="${H - MB}" class="cut"/>`;
    s += `<path d="${pathOf(xs, rc, X, Y)}" class="res"/>`;
    return s;
  }, mmss, (v) => v.toFixed(0));
}

function continuityChart(tl, t0, chunk, cutsT) {
  const ok = (c) => c.agreement >= 0.45 && c.agreement - c.second >= 0.2;
  const xs = tl.map(c => t0 + c.s + chunk / 2);
  // scale to the reliable chunks; ambiguous ones (often far-off spurious alignments) are pinned to the edge
  const rel = tl.filter(ok).map(c => c.delta);
  let [lo, hi] = range([rel.length ? rel : tl.map(c => c.delta)], 0.15);
  if (hi - lo < 40) { const m = (hi + lo) / 2; lo = m - 20; hi = m + 20; }
  const ys = tl.map(c => Math.max(lo, Math.min(hi, c.delta)));
  const x0 = t0, x1 = t0 + (tl.length ? tl[tl.length - 1].s + chunk : 1);
  return frame(x0, x1, lo, hi, 'time into recording (min:s), 60 s chunks every 20 s', 'grid offset (s)', (X, Y) => {
    let s = '';
    for (const c of cutsT) s += `<line x1="${X(c).toFixed(1)}" x2="${X(c).toFixed(1)}" y1="${MT}" y2="${H - MB}" class="cut"/>`;
    tl.forEach((c, i) => {
      const reliable = ok(c);
      s += `<circle cx="${X(xs[i]).toFixed(1)}" cy="${Y(ys[i]).toFixed(1)}" r="${reliable ? 3.2 : 2.4}" class="${reliable ? 'dot' : 'dot weak'}"/>`;
    });
    return s;
  }, mmss, (v) => v.toFixed(0));
}

// ---------- report ----------

const LEVEL = {
  match: { label: 'Match', tone: 'ok', head: 'Recording time established' },
  likely: { label: 'Likely match', tone: 'mid', head: 'Recording time probable' },
  weak: { label: 'No reliable match', tone: 'low', head: 'Recording time not established' },
  none: { label: 'No usable hum', tone: 'low', head: 'No determination possible' },
};

export function buildReport({ fileName, fileSize, sha256, result, verdict, engineVersion, reference = {}, params = {}, generatedAt } = {}) {
  const res = result || { ok: false }, v = verdict || { level: res.ok ? 'weak' : 'none' };
  const level = LEVEL[v.level] ? v.level : 'none', L = LEVEL[level];
  const grid = String(reference.grid || 'GB').toUpperCase(), gridName = GRID_NAME[grid] || grid;
  const gen = generatedAt ? new Date(generatedAt) : new Date();
  const genISO = isNaN(gen) ? String(generatedAt) : gen.toISOString();
  const q = res.q || res.track || null;
  const t0 = fin(res.t0) ? res.t0 : fin(params.t0) ? params.t0 : fin(params.win) ? Math.ceil(params.win / 2) : 0;
  const duration = fin(params.durationSeconds) ? params.durationSeconds : null;
  const refEnd = fin(reference.start) && fin(reference.count) ? reference.start + reference.count - 1 : null;
  const startEpoch = res.ok && fin(reference.start) && fin(res.startIndex) ? reference.start + res.startIndex : null;
  const asserted = level === 'match' || level === 'likely';
  const segs = res.ok && Array.isArray(res.segments) ? res.segments : [];
  const edited = asserted && !!v.edited && segs.length > 1;
  const cuts = edited ? segs.slice(1).map((s, i) => {
    const at = t0 + (fin(s.cutAt) ? s.cutAt : s.start), jump = s.delta - segs[i].delta;
    return { at, jump, gridBefore: startEpoch + segs[i].delta + at, gridAfter: startEpoch + s.delta + at };
  }) : [];
  const cutsT = cuts.map(c => c.at);
  const tolMHz = (params.tol ?? 0.003) * 1000, bias = res.ok && fin(res.clockPpm) ? res.clockPpm * 50 / 1e6 : 0;
  const reportId = `GP-${String(sha256 || '').slice(0, 8).toUpperCase() || 'NOHASH'}-${genISO.slice(0, 10).replace(/-/g, '')}`;
  const timelineChecked = Array.isArray(res.timeline) && res.timeline.length > 0;

  // ----- plain-language case summary
  let summary;
  const localStart = fmtLocal(startEpoch, grid);
  if (level === 'match') {
    summary = `The mains hum captured in this file matches the ${esc(gridName)} grid-frequency record at one moment in the reference period and at no other. On that basis the recording began at <b>${fmtUTC(startEpoch)}</b>${localStart ? ` (${esc(localStart)})` : ''}.`;
  } else if (level === 'likely') {
    summary = `The mains hum captured in this file is most consistent with the ${esc(gridName)} grid record at <b>${fmtUTC(startEpoch)}</b>${localStart ? ` (${esc(localStart)})` : ''}. The match stands out from the alternatives, but by less than the margin required for a full match, so this time should be treated as probable and corroborated by other evidence.`;
  } else if (level === 'weak') {
    summary = `A frequency track was extracted near ${esc(params.nominal ?? 50)} Hz, but it does not match any single moment of the reference period clearly enough to assert a recording time. Possible explanations include: the file contains no genuine mains hum (the tracker then follows background noise), the recording was made outside the reference period (${fmtUTC(reference.start)} to ${fmtUTC(refEnd)}) or on a different synchronous grid, or the hum is too weak or too distorted. <b>This result is not evidence that the file was edited.</b>`;
  } else {
    summary = `The file does not contain enough stable mains hum (${res.usable ?? 0} locked seconds; at least 15 are required) for any comparison against the grid record. No recording time can be determined. <b>The absence of hum is not, by itself, evidence of editing</b>: battery-powered recorders away from mains wiring, noise suppression and some codecs remove it.`;
  }
  if (asserted) {
    summary += edited
      ? ` The hum is <b>not continuous</b>: ${cuts.length === 1 ? 'one discontinuity was' : `${cuts.length} discontinuities were`} found where the recording jumps to a different moment of the grid record (details in section 3). This is consistent with material having been removed or rearranged.`
      : timelineChecked
        ? ' Minute-by-minute realignment found no discontinuity of 15 s or more; the hum is consistent with one continuous recording.'
        : ' The file is shorter than 150 s, so the minute-by-minute continuity check was not run.';
  }

  // ----- statistics table
  const gap = res.ok ? res.agreement - res.runnerUp : null;
  const stat = (k, val, note) => `<tr><th>${k}</th><td class="mono">${val}</td><td class="note">${note}</td></tr>`;
  const stats = res.ok ? [
    stat('Agreement', `${num(res.agreement * 100, 1)} %`, `Share of the hum track within ±${num(tolMHz, 1)} mHz of the grid at the matched time, after removing a constant recorder clock offset.`),
    stat('Best rival', `${num(res.runnerUp * 100, 1)} %`, 'Highest agreement at any other time more than 30 s away from the match.'),
    stat('Margin', `${num(gap * 100, 1)} points`, `Agreement minus best rival. Required: ≥ 15 for Match, ≥ 8 for Likely.`),
    stat('Separation (σ)', num(res.sigma, 1), 'Standard deviations between the match and the 50 strongest rival candidates. Required: ≥ 8 for Match, ≥ 5 for Likely. An empirical score, not a calibrated probability.'),
    stat('RMS deviation', `${num(res.rmseMilliHz, 2)} mHz`, 'Root-mean-square difference between hum and grid over locked seconds at the match.'),
    stat('Recorder clock offset', `${num(res.clockPpm, 1)} ppm`, 'Constant sample-clock error absorbed by the fit (limit ±50 ppm).'),
    stat('Usable seconds', `${res.usable} of ${res.length}`, 'Seconds where the frequency track was stable (within 3 mHz of its own 7-second median). A stable track is necessary but not proof that genuine mains hum is present.'),
    stat('Analysis mode', res.piecewise ? 'piecewise (halves)' : 'whole file', res.piecewise ? 'The whole file fitted no single moment, so its halves were dated separately.' : 'The file was dated as a single block.'),
  ].join('') : stat('Usable seconds', `${res.usable ?? 0} of ${res.length ?? 0}`, 'Seconds where a stable hum could be tracked.');

  // ----- findings
  let findings;
  if (!asserted) findings = `<p>No continuity finding is made: continuity can only be assessed once the recording has been placed in time.</p>`;
  else if (!edited) findings = timelineChecked
    ? `<p>No discontinuity found. Every reliable 60-second chunk of the hum aligns with the grid at the same offset (within 15 s). Cuts shorter than about 15 s, and edits that preserve the hum (for example a splice of material recorded moments apart), cannot be excluded by this method.</p>`
    : `<p>Not assessed: the continuity check requires at least 150 s of hum.</p>`;
  else {
    findings = `<table class="tbl"><thead><tr><th>#</th><th>Position in file</th><th>Grid time before</th><th>Grid time after</th><th>Jump</th></tr></thead><tbody>${cuts.map((c, i) => `<tr><td>${i + 1}</td><td class="mono">${mmss(c.at)}</td><td class="mono">${fmtUTC(c.gridBefore)}</td><td class="mono">${fmtUTC(c.gridAfter)}</td><td class="mono">${c.jump > 0 ? `${dur(c.jump)} missing` : `${dur(c.jump)} backwards`}</td></tr>`).join('')}</tbody></table>
    <p class="small">A forward jump means the grid clock advanced by more than the file did: about that much real time is absent from the file at that point. A backward jump means material recorded earlier appears later. The position is located to the second where the fit switches from one alignment to the next and carries roughly the uncertainty of the analysis window (${params.win ?? '–'} s).</p>`;
    findings += `<table class="tbl"><thead><tr><th>Segment</th><th>File time</th><th>Recorded (UTC)</th></tr></thead><tbody>${segs.map((s, i) => { const a = i ? cuts[i - 1].at : 0, b = i < cuts.length ? cuts[i].at : (duration ?? t0 + (q ? q.length : 0)); return `<tr><td>${i + 1}</td><td class="mono">${mmss(a)} – ${mmss(b)}</td><td class="mono">${fmtUTC(startEpoch + s.delta + a)} → ${fmtUTC(startEpoch + s.delta + b)}</td></tr>`; }).join('')}</tbody></table>`;
  }

  // ----- charts
  let charts = '';
  if (q && q.length > 1) {
    const g = res.gridAligned || res.grid || null, showGrid = !!(g && res.ok);
    charts += `<figure><figcaption><b>Figure 1.</b> Hum frequency extracted from the file (<span class="k-hum">●</span> orange)${showGrid ? ` and the ${esc(grid)} grid record at the ${asserted ? 'matched' : 'best candidate, not asserted,'} time (<span class="k-ref">●</span> grey), offset by the fitted clock error` : ''}. Smoothed with a ${params.win ?? '–'} s window.</figcaption>${humChart(q, g, t0, bias, cutsT, showGrid)}</figure>`;
    if (showGrid && asserted) charts += `<figure><figcaption><b>Figure 2.</b> Residual: hum minus grid. The shaded band is the ±${num(tolMHz, 0)} mHz agreement tolerance. A genuine match stays inside it; a cut shows as a run of large residuals.</figcaption>${residualChart(q, g, t0, bias, tolMHz, cutsT)}</figure>`;
    if (asserted && timelineChecked) charts += `<figure><figcaption><b>Figure 3.</b> Continuity: each dot is a 60 s chunk of the file aligned independently against ±30 min of grid around the match. A continuous recording stays on one horizontal line; a step marks a cut. Hollow dots are chunks too ambiguous to rely on (drawn at the chart edge when they fall outside it).</figcaption>${continuityChart(res.timeline, t0, 60, cutsT)}</figure>`;
  } else charts = '<p>No hum track available to plot.</p>';

  const alts = res.ok && Array.isArray(res.alternatives) && res.alternatives.length ? `<p class="small">Strongest rival candidates: ${res.alternatives.map(a => `${fmtUTC(reference.start + a.startIndex)} (${num(a.agreement * 100, 0)} %)`).join('; ')}.</p>` : '';

  const pjson = esc(JSON.stringify(params, null, 1));
  const dateBlock = asserted
    ? `<div class="when"><div class="mono big">${fmtUTC(startEpoch)}</div>${localStart ? `<div class="mono">${esc(localStart)}</div>` : ''}<div class="small">Start of recording. ${duration ? `End ≈ ${fmtUTC(startEpoch + duration + (edited ? cuts.reduce((a, c) => a + c.jump, 0) : 0))}.` : ''} Validation tolerance ±10 s.</div></div>`
    : `<div class="when"><div class="big">No time asserted</div>${res.ok && fin(startEpoch) ? `<div class="small">Best candidate, for reference only: ${fmtUTC(startEpoch)}</div>` : ''}</div>`;

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Gridprint Examination Report ${esc(reportId)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;600&family=IBM+Plex+Sans:wght@400;600;700&display=swap" rel="stylesheet">
<style>
:root{--paper:#fff;--ink:#111;--muted:#5d5d5d;--line:#e3e3e3;--soft:#f5f4fa;--accent:#6d5ae6;--ok:#127a3a;--mid:#a86400;--low:#6b6b6b}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--paper:#121212;--ink:#eee;--muted:#a3a3a3;--line:#2c2c2c;--soft:#1b1b1b;--ok:#4cc27a;--mid:#e0a243;--low:#9a9a9a}}
:root[data-theme="dark"]{--paper:#121212;--ink:#eee;--muted:#a3a3a3;--line:#2c2c2c;--soft:#1b1b1b;--ok:#4cc27a;--mid:#e0a243;--low:#9a9a9a}
@page{size:A4;margin:16mm 15mm 18mm;@bottom-left{content:"Gridprint Examination Report ${esc(reportId)}";font:8pt "IBM Plex Sans", system-ui,sans-serif;color:#777}@bottom-right{content:"Page " counter(page) " of " counter(pages);font:8pt "IBM Plex Sans", system-ui,sans-serif;color:#777}}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:10.5pt/1.5 "IBM Plex Sans", system-ui,system-ui,sans-serif}
main{max-width:190mm;margin:0 auto;padding:24px 16px 48px}
h1{font:400 30pt/1.05 'IBM Plex Sans',Georgia,serif;margin:6px 0 4px}
h2{font:400 17pt/1.2 'IBM Plex Sans',Georgia,serif;margin:26px 0 8px;padding-top:8px;border-top:1px solid var(--line);break-after:avoid}
p{margin:6px 0}.small,.note{font-size:8.6pt;color:var(--muted)}.mono{font-family:'IBM Plex Mono',ui-monospace,monospace;font-size:9pt}
.eyebrow{font:600 8pt "IBM Plex Sans", system-ui,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:var(--accent)}
.meta{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:4px 18px;margin:12px 0;font-size:8.8pt}
.meta div b{display:block;font-weight:600;color:var(--muted);font-size:7.6pt;text-transform:uppercase;letter-spacing:.06em}
.verdict{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr);gap:16px;background:var(--soft);border-left:4px solid var(--accent);padding:14px 16px;margin:14px 0;break-inside:avoid}
.pill{display:inline-block;font:600 9pt "IBM Plex Sans", system-ui,sans-serif;padding:3px 10px;border-radius:99px;border:1.5px solid currentColor}
.ok{color:var(--ok)}.mid{color:var(--mid)}.low{color:var(--low)}
.verdict h3{font:400 18pt/1.15 'IBM Plex Sans',Georgia,serif;margin:8px 0 0}
.big{font-size:13pt;font-weight:600}.when .mono.big{font-size:12.5pt}
table{border-collapse:collapse;width:100%;margin:8px 0}
th,td{text-align:left;vertical-align:top;padding:5px 8px 5px 0;border-bottom:1px solid var(--line)}
.stats th{width:24%;font-weight:600}.stats td.mono{width:18%;white-space:nowrap}
.tbl th{font-size:8pt;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);font-weight:600}
figure{margin:12px 0;break-inside:avoid}figcaption{font-size:8.6pt;color:var(--muted);margin-bottom:4px}
.chart{width:100%;height:auto;display:block}
.chart .grid{stroke:var(--line);stroke-width:1}.chart .axis{stroke:var(--muted);stroke-width:1}
.chart .tick{font:9px 'IBM Plex Mono',monospace;fill:var(--muted)}.chart .lab{font:9.5px "IBM Plex Sans", system-ui,sans-serif;fill:var(--muted)}
.chart .hum{fill:none;stroke:var(--accent);stroke-width:1.6}.chart .ref{fill:none;stroke:var(--muted);stroke-width:2.6;opacity:.45}
.chart .res{fill:none;stroke:var(--ink);stroke-width:1}.chart .band{fill:var(--ok);opacity:.12}
.chart .cut{stroke:var(--accent);stroke-width:1.2;stroke-dasharray:4 3}.chart .cutlab{font:600 9px "IBM Plex Sans", system-ui,sans-serif;fill:var(--accent)}
.chart .dot{fill:var(--ink)}.chart .dot.weak{fill:none;stroke:var(--muted);stroke-width:1}
.k-hum{color:var(--accent)}.k-ref{color:var(--muted)}
ul{margin:6px 0;padding-left:18px}li{margin:3px 0}
pre{background:var(--soft);padding:8px 10px;font:8pt/1.45 'IBM Plex Mono',monospace;white-space:pre-wrap;word-break:break-all;margin:6px 0}
.sign{display:grid;grid-template-columns:1fr 1fr 1fr;gap:18px;margin-top:22px}.sign div{border-top:1px solid var(--ink);padding-top:4px;font-size:8.4pt;color:var(--muted)}
@media (max-width:640px){.verdict{grid-template-columns:1fr}.sign{grid-template-columns:1fr}.stats th{width:auto}}
@media print{body{background:#fff;color:#111}main{padding:0;max-width:none}h2{break-after:avoid}.verdict{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style></head>
<body><main>
<div class="eyebrow">Gridprint · Electric network frequency examination</div>
<h1>Examination Report</h1>
<div class="meta">
<div><b>Report ID</b><span class="mono">${esc(reportId)}</span></div>
<div><b>Generated</b><span class="mono">${esc(fmtUTC(Date.parse(genISO) / 1000))}</span></div>
<div><b>Exhibit</b>${esc(fileName || 'unnamed file')}</div>
<div><b>Size</b>${bytes(fileSize)}</div>
<div><b>Duration</b>${duration ? `${dur(duration)}` : '–'}${params.fs ? ` · ${esc(params.fs)} Hz` : ''}${params.channels ? ` · ${esc(params.channels)} ch` : ''}${params.bits ? ` · ${esc(params.bits)}-bit` : ''}</div>
<div><b>Reference</b>${esc(grid)} grid, ${fmtUTC(reference.start).slice(0, 10)} to ${fmtUTC(refEnd).slice(0, 10)}</div>
</div>
<p class="small">SHA-256 of exhibit: <span class="mono">${esc(sha256 || 'not computed')}</span></p>

<section class="verdict">
<div><span class="pill ${L.tone}">${L.label}${edited ? ' · edit detected' : ''}</span><h3>${L.head}</h3></div>
${dateBlock}
</section>

<h2>1. Summary</h2>
<p>${summary}</p>
<p class="small">This report is the output of an automated measurement. It is intended to support, not replace, the opinion of a qualified examiner, who should review the figures, the limitations in section 5, and the original exhibit.</p>

<h2>2. Match statistics${res.ok && !asserted ? ' (best candidate, not asserted)' : ''}</h2>
<table class="stats">${stats}</table>
${alts}

<h2>3. Continuity and edit findings</h2>
${findings}

<h2>4. Evidence plots</h2>
${charts}

<h2>5. Method</h2>
<p>Recordings made near mains-powered equipment pick up a faint hum at the grid's nominal frequency (${esc(params.nominal ?? 50)} Hz) and its harmonics. The grid frequency wanders by a few millihertz per second and tens of millihertz over minutes, identically everywhere on a synchronous grid, and the system operator logs it. That wander acts as a timestamp.</p>
<ul>
<li><b>Extraction.</b> Each harmonic (${esc((params.harmonics || [1, 2, 3, 4]).map(h => h * (params.nominal ?? 50) + ' Hz').join(', '))}) is mixed to baseband and decimated with a 3rd-order comb filter. A ${params.win ?? '–'} s Hann-windowed frequency scan, scored across harmonics weighted by how tonal each one is, gives a score surface on a 2 mHz grid. A Viterbi path then follows the most plausible continuous track, because the grid frequency cannot jump more than a few millihertz per second.</li>
<li><b>Locking.</b> Seconds where the track disagrees with its own 7 s median by more than 3 mHz are excluded.</li>
<li><b>Search.</b> An FFT least-squares search compares the track with every second of the reference, allowing a constant clock offset of up to ±${num((params.maxBias ?? 0.0025) * 1000, 1)} mHz. The best 300 candidates are re-scored by robust agreement and the winner is fine-aligned by correlation.</li>
<li><b>Decision.</b> Match: σ ≥ 8 and margin ≥ 15 points. Likely: σ ≥ 5 and margin ≥ 8 points. Anything below that is reported as no reliable match. The thresholds were calibrated on synthetic benchmarks and checked on the public ENF-WHU field recordings (see docs/methodology.md).</li>
<li><b>Continuity.</b> 60 s chunks every 20 s are realigned independently within ±30 min. If the whole file fits no single moment, its halves are dated separately. Jumps of 15 s or more are reported as cuts, located to the second where the fit switches alignment.</li>
</ul>

<h2>6. Limitations</h2>
<ul>
<li>The reference covers only the ${esc(grid)} grid from ${fmtUTC(reference.start)} to ${fmtUTC(refEnd)}. A recording made at any other time, or on another grid, cannot be dated and should produce "no reliable match".</li>
<li>Every location on the same synchronous grid sees the same frequency, so a match establishes <i>when</i>, not <i>where</i>, beyond "on this grid".</li>
<li>The hum may come from a mains-powered recorder, nearby wiring, lighting or the playback chain. Re-recording a playback, or adding a synthetic hum, can produce a matching hum that does not reflect the original event. ENF analysis cannot detect such deliberate forgery on its own.</li>
<li>Cuts shorter than about 15 s, splices between recordings made close together in time, and edits inside sections without usable hum are not detectable. Finding no cut is not proof of integrity.</li>
<li>Lossy compression, noise suppression, automatic gain control and speed changes can degrade or remove the hum. Large speed errors (beyond ±50 ppm) are not modelled.</li>
<li>σ and margin are empirical separation scores with thresholds calibrated on test data. They are not calibrated error probabilities.</li>
<li>Validation to date: synthetic recordings built from real grid data, and the public ENF-WHU field dataset (a different grid). Error rates on casework-like material from this grid have not yet been independently established.</li>
</ul>

<h2>7. Reproducibility</h2>
<table class="stats">
${stat('Engine', `Gridprint ${esc(engineVersion || 'unknown')}`, 'engine/enf.js; deterministic. The same inputs give the same output.')}
${stat('Reference data', esc(grid), `${esc(gridName)}; 1-second frequency, ${fin(reference.count) ? reference.count.toLocaleString('en-GB') : '–'} seconds from ${fmtUTC(reference.start)}.`)}
${stat('Reference SHA-256', `<span style="word-break:break-all">${esc(reference.sha256 || 'not supplied')}</span>`, 'Hash of the GPRF reference file used.')}
${stat('Exhibit SHA-256', `<span style="word-break:break-all">${esc(sha256 || 'not supplied')}</span>`, 'Hash of the exact bytes examined.')}
</table>
<p class="small">Parameters:</p>
<pre>${pjson}</pre>
<p class="small">To reproduce: <span class="mono">node tools/gridprint-cli.mjs &lt;exhibit&gt; --ref &lt;reference.bin&gt; --json</span>, and confirm that both hashes match.</p>

<div class="sign"><div>Examiner</div><div>Signature</div><div>Date</div></div>
<p class="small" style="margin-top:18px">Gridprint · hsalman@email.sc.edu · Report generated ${esc(genISO)}</p>
</main></body></html>`;
}
