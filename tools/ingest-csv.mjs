// Generic "timestamp,frequency" CSV -> GPRF, for sources without a dedicated ingester
// (e.g. the India NERLDC PMU dataset on Mendeley Data, or a Gridprint listening-station log).
//
// Usage: node tools/ingest-csv.mjs <out.bin> <in.csv>... --nominal 50|60 [--tz UTC|IANA zone] [--sep ,]
//        [--time-col 0] [--value-col 1] [--units hz|mhz-dev] [--from ISO] [--to ISO]
//   --units hz       values are absolute Hz (default)       --units mhz-dev  values are deviation in mHz
//   --tz             zone the timestamps are written in (default UTC). Sub-second rows are averaged per second.
// The last row of a file is dropped if it is truncated (partial downloads via HTTP Range are allowed).
import { SecondBins, toGPRF, writeGPRF, lines, parseUTC, localToUTC } from './ingest-lib.mjs';

const args = process.argv.slice(2);
const valued = new Set(['--nominal', '--tz', '--sep', '--time-col', '--value-col', '--units', '--from', '--to']);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const pos = args.filter((a, i) => !a.startsWith('--') && !valued.has(args[i - 1]));
const [out, ...inputs] = pos;
const nominal = +opt('--nominal', 0);
if (!out || !inputs.length || (nominal !== 50 && nominal !== 60)) {
  console.error('usage: ingest-csv.mjs <out.bin> <in.csv>... --nominal 50|60 [--tz ZONE] [--units hz|mhz-dev] ...'); process.exit(1);
}
const tz = opt('--tz', 'UTC'), sep = opt('--sep', ','), tc = +opt('--time-col', 0), vc = +opt('--value-col', 1);
const absHz = opt('--units', 'hz') === 'hz';
const bins = new SecondBins({ dupIsAverage: true });
let header = 0, bad = 0, prevUtc = -Infinity;
for (const f of inputs) {
  for await (const l of lines(f)) {
    if (!l) continue;
    const c = l.split(sep);
    if (!/^\d{4}-\d\d-\d\d/.test(c[tc] || '')) { header++; continue; }
    if (c.length <= vc || c[tc].length < 19) { bad++; continue; }
    const wall = parseUTC(c[tc].replace('T', ' '));
    const utc = tz === 'UTC' ? wall : localToUTC(tz, wall, prevUtc);
    prevUtc = utc;
    const v = parseFloat(c[vc]);
    if (!Number.isFinite(v)) { bad++; continue; }
    bins.add(utc, absHz ? (v - nominal) * 1000 : v);
  }
}
const from = opt('--from') ? Date.parse(opt('--from')) / 1000 : -Infinity;
const to = opt('--to') ? Date.parse(opt('--to')) / 1000 : Infinity;
const { buf, report } = toGPRF(bins, nominal, { from, to });
writeGPRF(out, buf);
console.log(JSON.stringify({ source: 'csv', tz, inputs: inputs.map(f => f.split(/[\\/]/).pop()), headerRows: header, badRows: bad,
  secondsWithMultipleRows: [...bins.n.values()].filter(v => v > 1).length, bytes: buf.length, ...report }, null, 1));
