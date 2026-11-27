// Benchmark: dating accuracy, false alarms on out-of-database recordings, and cut detection.
import fs from 'node:fs';
import * as E from '../engine/enf.js';
const ref = E.parseReference(fs.readFileSync(new URL('../data/gb-2026-10.bin', import.meta.url)));
const other = E.parseReference(fs.readFileSync(process.argv[2]));   // a month NOT in the reference
const PC = {}; const PW = (w) => PC[w] ||= E.prepareMatcher(E.smoothReference(ref.hz, w));
const fsr = 8000, R = E.rng(2026), out = { dating: [], impostor: [], cuts: [] };
const rand = (a, b) => a + Math.floor(R() * (b - a));
const run = (x) => { const ext = E.extractENF(x, fsr); return E.analyzeAuto(PW(ext.win), ext); };
let seed = 100;
for (const dur of [120, 300, 600]) for (const db of [-25, -30, -35]) for (let t = 0; t < 6; t++) {
  const k = rand(10, ref.count - dur - 10), hp = t % 2 ? 100 : 0, ppm = (R() - 0.5) * 60;
  const res = run(E.synthesize(ref.hz, [{ k, dur }], fsr, { seed: seed++, humDb: db, clockPpm: ppm, highpass: hp }));
  const v = E.verdict(res), off = res.ok ? res.startIndex - k : null;
  out.dating.push({ dur, db, hp, k, off, level: v.level, edited: v.level !== 'weak' && v.edited, agree: res.agreement, sigma: res.sigma });
  console.log('date', dur, db, hp, 'off', off, v.level, res.sigma?.toFixed(1));
}
for (let t = 0; t < 24; t++) {
  const dur = [120, 300, 600][t % 3], k = rand(10, other.count - dur - 10);
  const res = run(E.synthesize(other.hz, [{ k, dur }], fsr, { seed: seed++, humDb: -25, clockPpm: (R() - 0.5) * 60 }));
  const v = E.verdict(res); out.impostor.push({ dur, level: v.level, sigma: res.sigma, agree: res.agreement });
  console.log('impostor', dur, v.level, res.sigma?.toFixed(1), res.agreement?.toFixed(3));
}
for (let t = 0; t < 12; t++) {
  const k = rand(3600, ref.count - 9000), cut = 60 + Math.floor(R() * 600), half = 300;
  const res = run(E.synthesize(ref.hz, [{ k, dur: half }, { k: k + half + cut, dur: half }], fsr, { seed: seed++, humDb: -27, clockPpm: (R() - 0.5) * 50, highpass: t % 2 ? 90 : 0 }));
  const v = E.verdict(res), segs = res.segments || [];
  const gap = segs.length > 1 ? segs[segs.length - 1].delta - segs[0].delta : null;
  const where = segs.length > 1 && segs[1].cutAt !== undefined ? segs[1].cutAt + 0 : null;
  const detected = v.level !== 'weak' && res.startIndex !== undefined && Math.abs(res.startIndex - k) <= 10 && gap !== null && Math.abs(gap - cut) <= 15;
  out.cuts.push({ cut, gap, startErr: res.ok ? res.startIndex - k : null, level: v.level, detected });
  console.log('cut', cut, 'gap', gap, 'startErr', res.ok ? res.startIndex - k : null, v.level, detected ? 'OK' : 'MISS');
}
// clean (uncut) recordings must not be flagged as edited
let falseEdits = 0;
for (const r of out.dating) if (r.edited) falseEdits++;
const acc = (rows) => { const ok = rows.filter(r => r.off !== null && Math.abs(r.off) <= 10 && r.level !== 'weak').length, claimed = rows.filter(r => r.level !== 'weak').length, wrong = rows.filter(r => r.level !== 'weak' && !(r.off !== null && Math.abs(r.off) <= 10)).length; return { n: rows.length, correct: ok, claimed, wrongClaims: wrong }; };
const summary = { engineVersion: E.VERSION, dating: {}, impostor: { n: out.impostor.length, falseMatches: out.impostor.filter(r => r.level === 'match').length, falseLikely: out.impostor.filter(r => r.level === 'likely').length }, cuts: { n: out.cuts.length, detected: out.cuts.filter(c => c.detected).length, falseEditsOnCleanFiles: falseEdits } };
for (const dur of [120, 300, 600]) for (const db of [-25, -30, -35]) summary.dating[`${dur}s ${db}dB`] = acc(out.dating.filter(r => r.dur === dur && r.db === db));
summary.datingTotal = acc(out.dating);
const offs = out.dating.filter(r => r.level !== 'weak').map(r => Math.abs(r.off)).sort((a, b) => a - b);
summary.timingErrorSeconds = { median: offs[offs.length >> 1], p90: offs[Math.floor(offs.length * 0.9)], max: offs[offs.length - 1] };
fs.writeFileSync(new URL('./results.json', import.meta.url), JSON.stringify({ summary, ...out }, null, 1));
console.log(JSON.stringify(summary, null, 1));
