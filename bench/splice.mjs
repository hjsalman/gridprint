import fs from 'node:fs';
import * as E from '../engine/enf.js';
const ref = E.parseReference(fs.readFileSync(new URL('../data/gb-2026-10.bin', import.meta.url)));
const P = E.prepareMatcher(E.smoothReference(ref.hz, 48));
for (const [k, gap] of [[400000, 200], [400000, 3 * 86400], [200000, 12 * 86400]]) {
  const x = E.synthesize(ref.hz, [{ k, dur: 600 }, { k: k + 600 + gap, dur: 600 }], 8000, { seed: 3, humDb: -27, highpass: 90 });
  const t = Date.now(), ext = E.extractENF(x, 8000), res = E.analyzeAuto(P, ext), v = E.verdict(res);
  console.log(`gap ${gap}s: ${v.level} startErr ${res.startIndex - k} cuts ${JSON.stringify(res.segments?.map(s => s.delta))} rms ${res.rmseMilliHz?.toFixed(2)} mHz  ${Date.now() - t} ms`);
}
