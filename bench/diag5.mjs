import fs from 'node:fs';
import * as E from '../engine/enf.js';
const ref = E.parseReference(fs.readFileSync(new URL('../data/gb-2026-10.bin', import.meta.url)));
const fsr = 8000, k = 1234567;
for (const [dur, db, hp] of [[300, -35, 0], [600, -35, 100]]) {
  const x = E.synthesize(ref.hz, [{ k, dur }], fsr, { seed: 7, humDb: db, clockPpm: 20, highpass: hp });
  const ext = E.extractENF(x, fsr, { lambda: +(process.argv[2] ?? 0.5), maxStep: +(process.argv[3] ?? 6) }), rs = E.smoothReference(ref.hz, ext.win);
  const { m, med } = E.lockMask(ext.freq);
  const row = [];
  for (let d = -8; d <= 4; d++) { const kk = k + ext.t0 + d; row.push(`${d}: sh ${E.shapeAt(rs, med, m, kk).toFixed(3)} ag ${E.agreementAt(rs, med, kk).score.toFixed(2)} rm ${(E.rmseAt(rs, med, m, kk, 0.0025).rmse*1000).toFixed(1)}`); }
  console.log(dur, db, '\n ' + row.join('\n '));
}
