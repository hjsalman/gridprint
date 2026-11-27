// AEMO NEM (Australia) Frequency Performance Payments data: table FPP.REGION_FREQ_MEASURE, 4-second
// regional frequency deviation (FREQ_DEVIATION_HZ, Hz from 50), published on NEMweb (public, no account):
//   current 5-min files: https://nemweb.com.au/Reports/CURRENT/FPPRUN/PUBLIC_FPP_RUN_<YYYYMMDDHHMM>_<id>.zip
//   daily archives:      https://nemweb.com.au/Reports/ARCHIVE/FPPRUN/PUBLIC_FPP_RUN_<YYYYMMDD>.zip (zip of zips)
// Table doc: https://nemweb.com.au/Reports/CURRENT/MMSDataModelReport/Electricity/Electricity%20Data%20Model%20Report.htm
// Terms: AEMO publications say material "may be used in accordance with the copyright permissions on AEMO's
// website"; exact terms not verified (not a CC licence) -- see docs/data-sources.md.
// Timestamps are NEM time = AEST, UTC+10 all year (no DST). Mainland regions NSW1/QLD1/VIC1/SA1 are one
// synchronous area; TAS1 is a separate (DC-linked) synchronous area.
//
// The 4 s samples are linearly interpolated to 1 s (only across gaps <= 8 s). This is an UPSAMPLED reference:
// it cannot represent sub-4 s ENF detail, so expect weaker matching than true 1 s data (see registry "resolution").
// Only rows with HZ_QUALITY_FLAG = 1 are used (inferred to mean "good"; verify against the MMS data model).
// Highest VERSIONNO wins when a measurement is republished.
//
// Usage: node tools/ingest-aemo.mjs <dir of extracted PUBLIC_FPP_RUN_*.CSV> <out.bin> [--region NSW1] [--from ISO] [--to ISO]
import fs from 'node:fs';
import path from 'node:path';
import { SecondBins, toGPRF, writeGPRF, lines } from './ingest-lib.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const [dir, out] = args;
if (!dir || !out) { console.error('usage: ingest-aemo.mjs <csv dir> <out.bin> [--region NSW1] [--from ISO] [--to ISO]'); process.exit(1); }
const region = opt('--region', 'NSW1');
const NEM_OFFSET = 10 * 3600;
const nemTime = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), +s.slice(11, 13), +s.slice(14, 16), +s.slice(17, 19)) / 1000 - NEM_OFFSET;

const files = fs.readdirSync(dir).filter(f => /^PUBLIC_FPP_RUN_.*\.csv$/i.test(f)).sort();
const samples = new Map(); // utc -> [version, devHz]
let rows = 0, badQuality = 0, cols = null;
for (const f of files) {
  for await (const l of lines(path.join(dir, f))) {
    if (l.startsWith('I,FPP,REGION_FREQ_MEASURE,')) { cols = l.split(','); continue; }
    if (!l.startsWith('D,FPP,REGION_FREQ_MEASURE,')) continue;
    const c = l.split(',').map(s => s.replace(/"/g, ''));
    if (c[cols.indexOf('REGIONID')] !== region) continue;
    rows++;
    if (c[cols.indexOf('HZ_QUALITY_FLAG')] !== '1') { badQuality++; continue; }
    const t = nemTime(c[cols.indexOf('MEASUREMENT_DATETIME')]);
    const ver = +c[cols.indexOf('VERSIONNO')], dev = parseFloat(c[cols.indexOf('FREQ_DEVIATION_HZ')]);
    const prev = samples.get(t);
    if (!prev || ver >= prev[0]) samples.set(t, [ver, dev]);
  }
}
const ts = [...samples.keys()].sort((a, b) => a - b);
const bins = new SecondBins();
let spacing = {};
for (let i = 0; i < ts.length; i++) {
  const t = ts[i], v = samples.get(t)[1] * 1000;
  bins.add(t, v);
  if (i + 1 < ts.length) {
    const dt = ts[i + 1] - t; spacing[dt] = (spacing[dt] || 0) + 1;
    if (dt > 1 && dt <= 8) { const v2 = samples.get(ts[i + 1])[1] * 1000; for (let s = 1; s < dt; s++) bins.add(t + s, v + (v2 - v) * s / dt); }
  }
}
const from = opt('--from') ? Date.parse(opt('--from')) / 1000 : -Infinity;
const to = opt('--to') ? Date.parse(opt('--to')) / 1000 : Infinity;
const { buf, report } = toGPRF(bins, 50, { from, to });
writeGPRF(out, buf);
const topSpacing = Object.entries(spacing).sort((a, b) => b[1] - a[1]).slice(0, 4);
console.log(JSON.stringify({ source: 'aemo-fpp-region-freq', region, files: files.length, regionRows: rows, badQuality, uniqueSamples: ts.length, sampleSpacingS: topSpacing, bytes: buf.length, ...report }, null, 1));
