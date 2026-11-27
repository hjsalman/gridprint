// Validates every packed reference listed in data/registry.json:
//  1. parses with the engine's parseReference (format check) and recounts gaps;
//  2. optional --pair a.bin b.bin: Pearson correlation of the overlap of two references of the SAME grid
//     (independent stations of one synchronous area should agree to within a few mHz);
//  3. SYNTHETIC self-match: synthesize hum from random 10-minute windows of each reference (engine.synthesize,
//     -30 dB hum, 20 ppm clock error), then date it against that same reference. This only checks that the
//     file is usable by the matcher at the right nominal frequency; it is not a real-world accuracy figure.
// Usage: node tools/ingest-validate.mjs [--trials 3] [--pair a.bin b.bin]
import fs from 'node:fs';
import * as E from '../engine/enf.js';

const root = new URL('../', import.meta.url);
const args = process.argv.slice(2);
const trials = +(args[args.indexOf('--trials') + 1] || 3) || 3;
const pi = args.indexOf('--pair');
const load = p => E.parseReference(fs.readFileSync(p));
const raw = p => { const b = fs.readFileSync(p); return { start: b.readDoubleLE(8), dev: new Int16Array(b.buffer.slice(b.byteOffset + 24, b.byteOffset + 24 + b.readUInt32LE(16) * 2)) }; };

if (pi >= 0) {
  const a = raw(args[pi + 1]), b = raw(args[pi + 2]);
  const off = b.start - a.start; let n = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, sd = 0;
  for (let i = 0; i < a.dev.length; i++) {
    const j = i - off; if (j < 0 || j >= b.dev.length) continue;
    const x = a.dev[i], y = b.dev[j]; if (x === -32768 || y === -32768) continue;
    n++; sa += x; sb += y; saa += x * x; sbb += y * y; sab += x * y; sd += (x - y) ** 2;
  }
  const r = (n * sab - sa * sb) / Math.sqrt((n * saa - sa * sa) * (n * sbb - sb * sb));
  console.log(JSON.stringify({ pair: [args[pi + 1], args[pi + 2]].map(s => s.split(/[\\/]/).pop()), overlapS: n, pearson: +r.toFixed(4), rmsDiffmHz: +Math.sqrt(sd / n).toFixed(2) }));
  process.exit(0);
}

const reg = JSON.parse(fs.readFileSync(new URL('data/registry.json', root)));
const out = [];
for (const g of reg.grids) {
  if (!g.file) continue;
  if (args.includes('--only') && g.id !== args[args.indexOf('--only') + 1]) continue;
  const path = new URL(g.file, root);
  if (!fs.existsSync(path)) { out.push({ id: g.id, error: 'file not found' }); continue; }
  const ref = load(path), { dev } = raw(path);
  let missing = 0; for (const v of dev) if (v === -32768) missing++;
  if (ref.nominal !== g.nominalHz) throw new Error(`${g.id}: nominal ${ref.nominal} != registry ${g.nominalHz}`);
  // synthetic self-match on windows with no missing seconds
  const dur = 600, rs = E.smoothReference(ref.hz, E.windowFor(dur)), P = E.prepareMatcher(rs);
  const R = E.rng(42); let ok = 0, tried = 0, errs = [];
  for (let t = 0; t < 200 && tried < trials; t++) {
    const k = Math.floor(R() * (ref.count - dur - 2));
    let clean = true; for (let i = k; i < k + dur + 2; i++) if (dev[i] === -32768) { clean = false; break; }
    if (!clean) continue;
    tried++;
    const x = E.synthesize(ref.hz, [{ k, dur }], 8000, { seed: 7 + t, humDb: -30, clockPpm: 20, nominal: ref.nominal });
    const ext = E.extractENF(x, 8000, { nominal: ref.nominal });
    const res = E.analyze(P, ext);
    const e = Math.abs(res.startIndex - k); errs.push(e); if (e <= 2) ok++;
  }
  out.push({ id: g.id, nominal: ref.nominal, start: new Date(ref.start * 1000).toISOString(), days: +(ref.count / 86400).toFixed(2), missingPct: +(100 * missing / ref.count).toFixed(2), synthSelfMatch: `${ok}/${tried} within 2 s`, errS: errs });
}
console.log(JSON.stringify(out, null, 1));
