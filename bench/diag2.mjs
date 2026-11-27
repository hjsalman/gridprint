import fs from 'node:fs';
import * as E from '../engine/enf.js';
const ref = E.parseReference(fs.readFileSync(new URL('../data/gb-2026-10.bin', import.meta.url)));
const fsr = 8000, dur = 300;
const cfgs = [[24,2,0.5],[32,2,0.5],[40,2,0.5],[48,2,0.5],[64,2,0.5]];
const res = {};
for (const [k, db, hp] of [[1234567,-30,0],[456789,-30,100],[2000000,-33,100]]) {
  const x = E.synthesize(ref.hz, [{ k, dur }], fsr, { seed: k, humDb: db, highpass: hp });
  for (const [win, maxStep, lambda] of cfgs) {
    const rs = E.smoothReference(ref.hz, win);
    const ext = E.extractENF(x, fsr, { win, lambda, maxStep });
    const errs = []; for (let i = 0; i < ext.freq.length; i++) errs.push(Math.abs(ext.freq[i] - rs[k + ext.t0 + i]) * 1000);
    errs.sort((a, b) => a - b);
    const key = `${win}/${maxStep}/${lambda}`;
    (res[key] ||= []).push(`${errs[errs.length >> 1].toFixed(1)}|${(errs.filter(e => e < 5).length / errs.length * 100).toFixed(0)}%`);
  }
}
for (const [k, v] of Object.entries(res)) console.log(k.padEnd(10), v.join('   '));
