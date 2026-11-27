import fs from 'node:fs';
import * as E from '../engine/enf.js';
const ref = E.parseReference(fs.readFileSync(new URL('../data/gb-2026-10.bin', import.meta.url)));
const fsr = 8000, dur = 300, k = 1234567;
const x = E.synthesize(ref.hz, [{ k, dur }], fsr, { seed: 7, humDb: 30 });
for (const win of [16, 48]) {
  const ext = E.extractENF(x, fsr, { win }); const rs = E.smoothReference(ref.hz, win);
  const line = []; for (let i = 0; i < ext.freq.length; i += 6) line.push(((ext.freq[i] - rs[k + ext.t0 + i]) * 1000).toFixed(0));
  console.log('win', win, line.join(' '));
  const raw = []; for (let i = 0; i < ext.freq.length; i += 12) raw.push((ext.freq[i]*1000).toFixed(0) + '/' + (rs[k + ext.t0 + i]*1000).toFixed(0));
  console.log(' est/ref', raw.join(' '));
}
