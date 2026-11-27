// Fingrid open data, dataset 339 "Frequency - historical data" (Nordic synchronous area, 10 Hz).
// Source: https://data.fingrid.fi/en/datasets/339  Licence: CC BY 4.0 (attribution: "Source: Fingrid, data.fingrid.fi").
// Monthly archives: https://data.fingrid.fi/files/339/{YYYY}/{YYYY}-{MM}.7z  (no account needed; extract with `tar -xf`).
// Each archive holds daily CSVs "Time,Value" e.g. "2026-09-01 00:00:00.100,50.02193".
// Timestamps are Finnish local time (UTC+2, UTC+3 in summer) per the dataset page; converted to UTC here.
// 10 Hz samples are averaged into 1-second bins centred on each whole second (round to nearest second),
// matching the instantaneous-at-the-second convention of the NESO 1 s data as closely as possible.
//
// Usage: node tools/ingest-fingrid.mjs <dir with Taajuusdata*.csv> <out.bin> [--from ISO] [--to ISO]
import fs from 'node:fs';
import path from 'node:path';
import { SecondBins, toGPRF, writeGPRF, lines, parseUTC, localToUTC, zoneOffset } from './ingest-lib.mjs';

const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const [dir, out] = args;
if (!dir || !out) { console.error('usage: ingest-fingrid.mjs <csv dir> <out.bin> [--from ISO] [--to ISO]'); process.exit(1); }
const NOMINAL = 50, ZONE = 'Europe/Helsinki';

const files = fs.readdirSync(dir, { recursive: true }).map(f => path.join(dir, String(f)))
  .filter(f => /\.csv$/i.test(f)).sort();
const bins = new SecondBins({ dupIsAverage: true });
// wall-clock hour -> offset seconds. Only hours whose offset is the same an hour either side are cached:
// the repeated fall-back hour (and its neighbours) must be resolved per row with prevUtc, or the second
// pass through it would reuse the first pass offset and land on the same UTC seconds.
const hourOffset = new Map();
let prevUtc = -Infinity, rowsPerFile = [];
for (const f of files) {
  let n = 0;
  for await (const l of lines(f)) {
    if (!l || l[0] === 'T') continue; // header
    const c = l.indexOf(',');
    const wall = parseUTC(l.slice(0, c));
    const hourKey = Math.floor(wall / 3600);
    let utc;
    const cached = hourOffset.get(hourKey);
    if (cached !== undefined) utc = wall - cached;
    else {
      utc = localToUTC(ZONE, wall, prevUtc);
      const off = wall - utc;
      if (zoneOffset(ZONE, utc - 3600) === off && zoneOffset(ZONE, utc + 3600) === off) hourOffset.set(hourKey, off); // stable hour
    }
    prevUtc = utc;
    bins.add(utc, (parseFloat(l.slice(c + 1)) - NOMINAL) * 1000);
    n++;
  }
  rowsPerFile.push([path.basename(f), n]);
}
const from = opt('--from') ? Date.parse(opt('--from')) / 1000 : -Infinity;
const to = opt('--to') ? Date.parse(opt('--to')) / 1000 : Infinity;
const { buf, report } = toGPRF(bins, NOMINAL, { from, to });
// samples-per-second check (should be 10)
let short = 0; for (const v of bins.n.values()) if (v < 10) short++;
writeGPRF(out, buf);
console.log(JSON.stringify({ source: 'fingrid-339', files: files.length, bytes: buf.length, secondsWithFewerThan10Samples: short, ...report,
  rowsPerFileMin: Math.min(...rowsPerFile.map(r => r[1])), rowsPerFileMax: Math.max(...rowsPerFile.map(r => r[1])) }, null, 1));
