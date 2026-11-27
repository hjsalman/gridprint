import fs from 'node:fs';
import * as E from '../engine/enf.js';
const ref = E.parseReference(fs.readFileSync(new URL('../data/gb-2026-10.bin', import.meta.url)));
const fsr = 8000, dur = 300, k = 1234567;
for (const [db, ppm] of [[30, 0], [-30, 0], [-35, 0], [-35, 20]]) {
  const x = E.synthesize(ref.hz, [{ k, dur }], fsr, { seed: 7, humDb: db, clockPpm: ppm });
  const ext = E.extractENF(x, fsr); const rs = E.smoothReference(ref.hz, ext.win);
  const row = [];
  for (const lag of [-6, -3, -1, 0, 1, 3, 6]) {
    let s = 0, s2 = 0, n = 0; for (let i = 0; i < ext.freq.length; i++) { const e = ext.freq[i] - rs[k + ext.t0 + i + lag]; s += e; s2 += e * e; n++; }
    const mean = s / n; row.push(`lag${lag}: mean ${(mean * 1000).toFixed(2)} sd ${(Math.sqrt(s2 / n - mean * mean) * 1000).toFixed(2)}`);
  }
  console.log(`db ${db} ppm ${ppm} win ${ext.win}\n  ` + row.join('\n  '));
}
