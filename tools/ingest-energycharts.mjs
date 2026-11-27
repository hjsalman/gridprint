// Energy-Charts (Fraunhofer ISE) grid frequency API, RG Continental Europe, 1 s, UTC timestamps.
// Endpoint: https://api.energy-charts.info/v2/frequency?start=<ISO>&end=<ISO>   (no account)
// Licence: CC BY 4.0, attribution "energy-charts.info" (stated in every response's `license` field).
// Rate limit: ~2 requests/minute -> this tool fetches one day per request, waits 35 s between requests,
// caches each day as JSON in <cacheDir> (re-runs skip cached days), then packs to GPRF.
// Values are the publisher's frequency series; measurement location/method is not documented by the API.
//
// Usage: node tools/ingest-energycharts.mjs <cacheDir> <out.bin> --from 2026-10-01 --to 2026-11-01 [--no-fetch]
import fs from 'node:fs';
import path from 'node:path';
import { SecondBins, toGPRF, writeGPRF } from './ingest-lib.mjs';

const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const [cache, out] = args;
const from = Date.parse(opt('--from') + 'T00:00:00Z'), to = Date.parse(opt('--to') + 'T00:00:00Z');
if (!cache || !out || !Number.isFinite(from) || !Number.isFinite(to)) { console.error('usage: ingest-energycharts.mjs <cacheDir> <out.bin> --from YYYY-MM-DD --to YYYY-MM-DD'); process.exit(1); }
fs.mkdirSync(cache, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

const licences = new Set();
const bins = new SecondBins();
let first = true;
for (let t = from; t < to; t += 86400e3) {
  const day = new Date(t).toISOString().slice(0, 10), f = path.join(cache, `ec-${day}.json`);
  if (!fs.existsSync(f) && !args.includes('--no-fetch')) {
    if (!first) await sleep(35e3);
    first = false;
    const url = `https://api.energy-charts.info/v2/frequency?start=${day}T00:00:00Z&end=${new Date(t + 86400e3 - 1000).toISOString().slice(0, 19)}Z`;
    for (let attempt = 0; attempt < 5; attempt++) {
      const r = await fetch(url, { headers: { 'user-agent': 'gridprint-ingest/0.1' } });
      if (r.status === 429) { const w = (+r.headers.get('retry-after') || 60) * 1000; console.error(`429, waiting ${w / 1000}s`); await sleep(w); continue; }
      if (!r.ok) { console.error(day, 'HTTP', r.status); break; }
      fs.writeFileSync(f, await r.text()); console.error(day, 'ok'); break;
    }
  }
  if (!fs.existsSync(f)) { console.error(day, 'missing'); continue; }
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (j.license) licences.add(j.license);
  for (const row of j.data || []) {
    const v = row.values && row.values.frequency;
    if (v == null) continue;
    bins.add(Date.parse(row.timestamp) / 1000, (v - 50) * 1000);
  }
}
const { buf, report } = toGPRF(bins, 50, { from: from / 1000, to: to / 1000 });
writeGPRF(out, buf);
console.log(JSON.stringify({ source: 'energy-charts-v2-frequency', licences: [...licences], bytes: buf.length, ...report }, null, 1));
