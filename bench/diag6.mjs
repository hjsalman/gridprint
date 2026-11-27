import fs from 'node:fs';
import * as E from '../engine/enf.js';
const ref = E.parseReference(fs.readFileSync(new URL('../data/gb-2026-10.bin', import.meta.url)));
const fsr = 8000, out = [];
for (const seed of [1, 2, 3, 4, 5, 6]) for (const k of [345678, 1800000]) {
  const x = E.synthesize(ref.hz, [{ k, dur: 300 }], fsr, { seed, humDb: -35 });
  const ext = E.extractENF(x, fsr), rs = E.smoothReference(ref.hz, ext.win), { m, med } = E.lockMask(ext.freq);
  let be = -2, bd = 0; for (let d = -12; d <= 12; d++) { const c = E.shapeAt(rs, med, m, k + ext.t0 + d); if (c > be) { be = c; bd = d; } }
  out.push(bd);
}
console.log('best shift per trial:', out.join(' '));
