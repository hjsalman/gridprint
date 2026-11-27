#!/usr/bin/env node
// Gridprint command line: date a WAV recording against the grid-frequency reference and check it for cuts.
//
//   node tools/gridprint-cli.mjs <file.wav> [--ref data/gb-2026-10.bin] [--grid GB] [--json] [--report out.html]
//
// Reads PCM WAV (8/16/24/32-bit integer, 32/64-bit float, WAVE_FORMAT_EXTENSIBLE), any channel count
// (channels are averaged) and any sample rate. Exit code: 0 = match/likely, 1 = error, 2 = weak/none.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../engine/enf.js';
import { buildReport, sha256Hex } from '../site/report.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const USAGE = 'usage: node tools/gridprint-cli.mjs <file.wav> [--ref data/gb-2026-10.bin] [--grid GB] [--json] [--report out.html]';

function parseArgs(argv) {
  const o = { ref: null, grid: 'GB', json: false, report: null, file: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') o.json = true;
    else if (a === '--ref') o.ref = argv[++i];
    else if (a === '--grid') o.grid = argv[++i];
    else if (a === '--report') o.report = argv[++i];
    else if (a === '-h' || a === '--help') { console.log(USAGE); process.exit(0); }
    else if (a.startsWith('--')) throw new Error(`unknown option ${a}\n${USAGE}`);
    else if (!o.file) o.file = a;
    else throw new Error(`unexpected argument ${a}\n${USAGE}`);
  }
  if (!o.file) throw new Error(USAGE);
  if (o.ref === undefined || o.report === undefined || o.grid === undefined) throw new Error(`option needs a value\n${USAGE}`);
  return o;
}

export function readWav(b) {
  if (b.length < 12 || b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') throw new Error('not a RIFF/WAVE file');
  let p = 12, fmt = null, data = null;
  while (p + 8 <= b.length) {
    const id = b.toString('ascii', p, p + 4); let size = b.readUInt32LE(p + 4);
    if (id === 'fmt ') {
      let tag = b.readUInt16LE(p + 8);
      if (tag === 0xFFFE && size >= 40) tag = b.readUInt16LE(p + 8 + 24);   // extensible: first 2 bytes of SubFormat GUID
      fmt = { tag, ch: b.readUInt16LE(p + 10), fs: b.readUInt32LE(p + 12), align: b.readUInt16LE(p + 20), bits: b.readUInt16LE(p + 22) };
    } else if (id === 'data') {
      if (size === 0xFFFFFFFF || p + 8 + size > b.length) size = b.length - p - 8;   // streamed / truncated writers
      data = b.subarray(p + 8, p + 8 + size); break;
    }
    p += 8 + size + (size & 1);
  }
  if (!fmt) throw new Error('WAV has no fmt chunk');
  if (!data) throw new Error('WAV has no data chunk');
  const { tag, ch, fs: rate, bits } = fmt, bps = bits / 8, align = fmt.align || ch * bps;
  if (tag !== 1 && tag !== 3) throw new Error(`unsupported WAV encoding (format tag ${tag}); convert to PCM first, e.g. ffmpeg -i in -c:a pcm_s16le out.wav`);
  if (!ch || !rate) throw new Error('WAV header has zero channels or sample rate');
  const rd = tag === 3
    ? (bits === 32 ? (o) => data.readFloatLE(o) : bits === 64 ? (o) => data.readDoubleLE(o) : null)
    : bits === 8 ? (o) => (data[o] - 128) / 128
    : bits === 16 ? (o) => data.readInt16LE(o) / 32768
    : bits === 24 ? (o) => data.readIntLE(o, 3) / 8388608
    : bits === 32 ? (o) => data.readInt32LE(o) / 2147483648 : null;
  if (!rd) throw new Error(`unsupported bit depth ${bits} for format tag ${tag}`);
  const n = Math.floor(data.length / align), x = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; const o = i * align; for (let c = 0; c < ch; c++) s += rd(o + c * bps); x[i] = s / ch; }
  return { x, fs: rate, channels: ch, bits, float: tag === 3 };
}

const fmtUTC = (e) => new Date(Math.round(e) * 1000).toISOString().replace('T', ' ').replace('.000Z', ' UTC');
const mmss = (s) => { const r = Math.round(s); return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`; };

async function main() {
  const o = parseArgs(process.argv.slice(2));
  const refPath = o.ref ? path.resolve(o.ref) : path.join(ROOT, 'data', 'gb-2026-10.bin');
  const fileBuf = fs.readFileSync(o.file), refBuf = fs.readFileSync(refPath);
  const toAB = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  const [fileHash, refHash] = await Promise.all([sha256Hex(toAB(fileBuf)), sha256Hex(toAB(refBuf))]);
  const ref = E.parseReference(refBuf);
  const wav = readWav(fileBuf), seconds = wav.x.length / wav.fs;
  if (seconds < 60) throw new Error(`recording is ${seconds.toFixed(1)} s; at least 60 s (ideally 5+ min) is needed`);

  const t = Date.now(), nominal = ref.nominal || 50, win = E.windowFor(seconds);
  const ext = E.extractENF(wav.x, wav.fs, { nominal, win });
  const RS = E.smoothReference(ref.hz, ext.win), P = E.prepareMatcher(RS, 4);
  const res = E.analyzeAuto(P, ext), v = E.verdict(res), ms = Date.now() - t;

  const params = { win: ext.win, t0: ext.t0, nominal, harmonics: ext.harmonics, fs: wav.fs, channels: wav.channels, bits: wav.bits, sampleFormat: wav.float ? 'float' : 'int', durationSeconds: +seconds.toFixed(3), maxBias: 0.0025, tol: 0.003, decim: 4, candidates: 300, harmonicWeights: ext.harmPower.map(p => +p.toFixed(4)) };
  const reference = { grid: o.grid.toUpperCase(), start: ref.start, count: ref.count, sha256: refHash, file: path.basename(refPath) };
  const startEpoch = res.ok ? ref.start + res.startIndex : null;
  const asserted = v.level === 'match' || v.level === 'likely';
  const segs = res.ok ? res.segments || [] : [];
  const cuts = asserted && v.edited ? segs.slice(1).map((s, i) => ({ atSeconds: ext.t0 + (s.cutAt ?? s.start), jumpSeconds: s.delta - segs[i].delta })) : [];

  if (o.report) {
    const full = res.ok ? { ...res, t0: ext.t0, grid: RS.slice(res.k, res.k + res.q.length) } : { ...res, t0: ext.t0, q: ext.freq };
    const html = buildReport({ fileName: path.basename(o.file), fileSize: fileBuf.length, sha256: fileHash, result: full, verdict: v, engineVersion: E.VERSION, reference, params, generatedAt: new Date().toISOString() });
    fs.writeFileSync(o.report, html);
  }

  const out = {
    file: path.basename(o.file), sha256: fileHash, durationSeconds: params.durationSeconds, sampleRate: wav.fs, channels: wav.channels, bits: wav.bits,
    engine: E.VERSION, reference, verdict: v.level, edited: asserted ? !!v.edited : null,
    start: asserted ? { epoch: startEpoch, utc: new Date(startEpoch * 1000).toISOString() } : null,
    bestCandidate: res.ok && !asserted ? { epoch: startEpoch, utc: new Date(startEpoch * 1000).toISOString(), note: 'not asserted' } : null,
    stats: res.ok ? { agreement: +res.agreement.toFixed(4), runnerUp: +res.runnerUp.toFixed(4), margin: +(res.agreement - res.runnerUp).toFixed(4), sigma: +res.sigma.toFixed(2), rmseMilliHz: +res.rmseMilliHz.toFixed(3), clockPpm: +res.clockPpm.toFixed(2), usableSeconds: res.usable, trackSeconds: res.length, piecewise: !!res.piecewise } : { usableSeconds: res.usable, trackSeconds: res.length, reason: res.reason },
    cuts, segments: res.ok ? segs.map(s => ({ evidenceFrom: s.start + ext.t0, evidenceTo: s.end + ext.t0, gridOffsetSeconds: s.delta, cutAt: s.cutAt !== undefined ? s.cutAt + ext.t0 : undefined })) : [],
    alternatives: res.ok ? (res.alternatives || []).map(a => ({ utc: new Date((ref.start + a.startIndex) * 1000).toISOString(), agreement: +a.agreement.toFixed(4) })) : [],
    params, report: o.report ? path.resolve(o.report) : null, elapsedMs: ms,
  };

  if (o.json) console.log(JSON.stringify(out, null, 2));
  else {
    const L = { match: 'MATCH', likely: 'LIKELY MATCH', weak: 'NO RELIABLE MATCH', none: 'NO USABLE HUM' }[v.level];
    const lines = [
      `Gridprint ${E.VERSION}  ${out.file}  (${seconds.toFixed(1)} s, ${wav.fs} Hz, ${wav.channels} ch, ${wav.bits}-bit)`,
      `  sha256     ${fileHash}`,
      `  reference  ${reference.grid} ${fmtUTC(ref.start)} .. ${fmtUTC(ref.start + ref.count - 1)}  (${reference.file}, sha256 ${refHash.slice(0, 16)}...)`,
      `  verdict    ${L}`,
    ];
    if (asserted) lines.push(`  recorded   ${fmtUTC(startEpoch)}  (start of file)`);
    else if (res.ok) lines.push(`  best guess ${fmtUTC(startEpoch)}  (not asserted: not distinct from alternatives)`);
    if (res.ok) lines.push(`  stats      agreement ${(res.agreement * 100).toFixed(1)}%  rival ${(res.runnerUp * 100).toFixed(1)}%  sigma ${res.sigma.toFixed(1)}  rms ${res.rmseMilliHz.toFixed(2)} mHz  clock ${res.clockPpm.toFixed(1)} ppm  usable ${res.usable}/${res.length} s${res.piecewise ? '  (piecewise)' : ''}`);
    else lines.push(`  usable     ${res.usable}/${res.length} s of locked hum (need 15)`);
    if (asserted) {
      if (cuts.length) for (const c of cuts) lines.push(`  CUT        at ${mmss(c.atSeconds)} into the file: ${Math.abs(c.jumpSeconds)} s ${c.jumpSeconds > 0 ? 'missing' : 'backwards'}`);
      else lines.push(res.timeline && res.timeline.length ? '  continuity no cut of 15 s or more found' : '  continuity not checked (needs 150 s of hum)');
    }
    lines.push(`  time       ${ms} ms${o.report ? `\n  report     ${out.report}` : ''}`);
    console.log(lines.join('\n'));
  }
  process.exitCode = asserted ? 0 : 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(e => { console.error('gridprint: ' + (e && e.message || e)); process.exitCode = 1; });
