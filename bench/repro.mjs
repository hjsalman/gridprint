import fs from 'node:fs';
import * as E from '../engine/enf.js';
const ref = E.parseReference(fs.readFileSync(new URL('../data/gb-2026-10.bin', import.meta.url)));
const fsr = 8000, R = E.rng(2026); const rand = (a, b) => a + Math.floor(R() * (b - a)); let seed = 100;
for (const dur of [120, 300, 600]) for (const db of [-25, -30, -35]) for (let t = 0; t < 6; t++) {
  const k = rand(10, ref.count - dur - 10), hp = t % 2 ? 100 : 0, ppm = (R() - 0.5) * 60, s = seed++;
  if (k !== 601441) continue;
  const x = E.synthesize(ref.hz, [{ k, dur }], fsr, { seed: s, humDb: db, clockPpm: ppm, highpass: hp });
  const ext = E.extractENF(x, fsr), P = E.prepareMatcher(E.smoothReference(ref.hz, ext.win)), res = E.analyzeAuto(P, ext);
  console.log(JSON.stringify(res.segments), res.timeline.map(c => `${c.s}:${c.delta}/${c.agreement.toFixed(2)}-${c.second.toFixed(2)}`).join(' '));
}
