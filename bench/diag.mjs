import fs from 'node:fs';
import * as E from '../engine/enf.js';
const ref = E.parseReference(fs.readFileSync(new URL('../data/gb-2026-10.bin', import.meta.url)));
const fsr = 8000, k = 1234567, dur = 300;
for (const db of [-20, -25, -30]) for (const win of [8, 16]) {
  const rs = E.smoothReference(ref.hz, win);
  const x = E.synthesize(ref.hz, [{ k, dur }], fsr, { seed: 7, humDb: db, clockPpm: 0 });
  for (const lambda of [0.35, 0.1, 0]) {
    const ext = E.extractENF(x, fsr, { win, lambda, maxStep: lambda === 0 ? 300 : 6 });
    const errs = []; const confOk = [], confBad = [];
    for (let i = 0; i < ext.freq.length; i++) { const e = Math.abs(ext.freq[i] - rs[k + ext.t0 + i]) * 1000; errs.push(e); (e < 5 ? confOk : confBad).push(ext.conf[i]); }
    errs.sort((a, b) => a - b);
    const within = errs.filter(e => e < 5).length / errs.length;
    const avg = a => a.length ? (a.reduce((p, c) => p + c, 0) / a.length).toFixed(2) : '-';
    console.log(`db ${db} win ${win} lambda ${lambda}: median err ${errs[errs.length >> 1].toFixed(1)} mHz, within5 ${(within * 100).toFixed(0)}%, conf ok ${avg(confOk)} bad ${avg(confBad)}`);
  }
}
