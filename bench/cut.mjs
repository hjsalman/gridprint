import fs from 'node:fs';
import * as E from '../engine/enf.js';
const ref = E.parseReference(fs.readFileSync(new URL('../data/gb-2026-10.bin', import.meta.url)));
const PC = {}; const PW = (w) => PC[w] ||= E.prepareMatcher(E.smoothReference(ref.hz, w));
const fsr = 8000, R = E.rng(99); let ok = 0, n = 0;
for (let t = 0; t < 8; t++) {
  const k = 3600 + Math.floor(R() * (ref.count - 9000)), cut = 120 + Math.floor(R() * 300), half = +(process.argv[2] || 300);
  const x = E.synthesize(ref.hz, [{ k, dur: half }, { k: k + half + cut, dur: half }], fsr, { seed: 500 + t, humDb: -27, clockPpm: (R() - 0.5) * 50, highpass: 90 });
  const ext = E.extractENF(x, fsr), res = E.analyzeAuto(PW(ext.win), ext), v = E.verdict(res);
  const segs = res.segments || [], found = segs.length > 1 ? segs[segs.length - 1].delta - segs[0].delta : null;
  const good = v.level !== 'weak' && Math.abs(res.startIndex - k) <= 10 && found !== null && Math.abs(found - cut) <= 10;
  n++; if (good) ok++;
  console.log(`cut ${cut}s: level ${v.level} startErr ${res.ok ? res.startIndex - k : '-'} foundGap ${found} piecewise ${!!res.piecewise} ${good ? 'OK' : 'MISS'}`);
}
console.log(`${ok}/${n}`);
fs.writeFileSync(new URL('./cuts.json', import.meta.url), JSON.stringify({ n, detected: ok }));
