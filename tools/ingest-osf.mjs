// "Power grid frequency data base" (Jumar, Maass, Schaefer, Rydin Gorjao, Hagenmeyer, KIT), OSF project by5hu.
// Source: https://osf.io/by5hu/  Data descriptor: https://arxiv.org/abs/2006.01771  Licence: CC BY 4.0 (OSF node licence).
// Index of files: https://power-grid-frequency.org/database/ ; direct downloads https://osf.io/download/<id>/ (no account).
// CSV format (semicolon separated, UTC timestamps, 1 s):
//   Time;f60_US_TX01;QI_US_TX01            -> value = deviation from nominal in mHz
//   2019-05-15 04:35:36;3.83139;0          QI: 0 = OK, 1 = invalid (zero-filled), 2 = linearly interpolated
// Multi-station files (sync01/SYNC01.csv) carry several f50_<ST>;QI_<ST> column pairs: choose one with --col.
//
// Usage: node tools/ingest-osf.mjs <out.bin> <in.csv> [more.csv ...] [--col f50_DE_KA] [--from ISO] [--to ISO]
//        [--keep-interpolated]   (default: QI=2 seconds are written as missing, because interpolated
//                                 values carry no ENF information and would bias matching)
import { SecondBins, toGPRF, writeGPRF, lines, parseUTC } from './ingest-lib.mjs';
import fs from 'node:fs';

const args = process.argv.slice(2);
const flags = new Set(['--col', '--from', '--to']);
const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const pos = args.filter((a, i) => !a.startsWith('--') && !flags.has(args[i - 1]));
const [out, ...inputs] = pos;
if (!out || !inputs.length) { console.error('usage: ingest-osf.mjs <out.bin> <in.csv>... [--col NAME] [--from ISO] [--to ISO] [--keep-interpolated]'); process.exit(1); }
const keepInterp = args.includes('--keep-interpolated');

const bins = new SecondBins();
let nominal = null, qi = { 0: 0, 1: 0, 2: 0, other: 0 };
for (const f of inputs) {
  let vi = -1, qii = -1, first = true;
  for await (const l of lines(f)) {
    if (!l) continue;
    const c = l.split(';');
    if (first) {
      first = false;
      const want = opt('--col');
      vi = want ? c.indexOf(want) : c.findIndex(h => /^f(50|60)/.test(h));
      if (vi < 0) throw new Error(`${f}: column ${want} not found in ${c.join(',')}`);
      qii = c.findIndex((h, i) => i > vi && /^QI/.test(h));
      const nom = +c[vi].slice(1, 3);
      if (nominal !== null && nominal !== nom) throw new Error('mixed nominal frequencies');
      nominal = nom;
      continue;
    }
    const q = qii >= 0 ? +c[qii] : 0;
    qi[q in qi ? q : 'other']++;
    if (q === 1 || (q === 2 && !keepInterp) || (q !== 0 && q !== 2)) continue;
    bins.add(parseUTC(c[0]), parseFloat(c[vi]));
  }
}
const from = opt('--from') ? Date.parse(opt('--from')) / 1000 : -Infinity;
const to = opt('--to') ? Date.parse(opt('--to')) / 1000 : Infinity;
const { buf, report } = toGPRF(bins, nominal, { from, to });
writeGPRF(out, buf);
console.log(JSON.stringify({ source: 'osf-by5hu', inputs: inputs.map(f => f.split(/[\\/]/).pop()), col: opt('--col'), bytes: buf.length, qualityIndicator: qi, ...report }, null, 1));
