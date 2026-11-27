import fs from 'node:fs';
import * as E from '../engine/enf.js';
const ref = E.parseReference(fs.readFileSync(new URL('../data/gb-2026-10.bin', import.meta.url)));
let t = Date.now();
const rs = E.smoothReference(ref.hz, E.windowFor(+(process.argv[2] || 300))); const P = E.prepareMatcher(rs);
console.log('prepare ms', Date.now() - t, 'N', P.N);
const fsr = 8000, k = 1234567, dur = +(process.argv[2] || 300), db = +(process.argv[3] || -30);
t = Date.now();
const x = E.synthesize(ref.hz, [{ k, dur }], fsr, { seed: 7, humDb: db, clockPpm: 20, highpass: +(process.argv[4] || 0) });
console.log('synth ms', Date.now() - t);
t = Date.now(); const ext = E.extractENF(x, fsr); console.log('extract ms', Date.now() - t, 'secs', ext.freq.length);
let ce = 0, err = 0; for (let i = 0; i < ext.freq.length; i++) { const e = ext.freq[i] - rs[k + ext.t0 + i]; err += e * e; ce += ext.conf[i]; }
console.log('rms err mHz (with bias)', (Math.sqrt(err / ext.freq.length) * 1000).toFixed(2), 'mean conf', (ce / ext.freq.length).toFixed(3), 'harm', ext.harmPower.map(v => v.toFixed(2)));
t = Date.now(); const res = E.analyze(P, ext); console.log('match ms', Date.now() - t);
console.log({ truth: k, found: res.startIndex, agree: res.agreement?.toFixed(3), runner: res.runnerUp?.toFixed(3), sigma: res.sigma?.toFixed(1), ppm: res.clockPpm?.toFixed(1), used: res.usable, verdict: E.verdict(res), segs: res.segments });
