// Cut a window out of a packed reference: node tools/slice.mjs in.bin out.bin startSec count
import fs from 'node:fs';
const [,, input, output, s0, c0] = process.argv;
if (!input || !output) { console.error('usage: slice.mjs in.bin out.bin startSec count'); process.exit(1); }
const b = fs.readFileSync(input);
const start = b.readDoubleLE(8), total = b.readUInt32LE(16), s = +s0, c = +c0, head = Buffer.from(b.subarray(0, 24));
if (!Number.isInteger(s) || !Number.isInteger(c) || s < 0 || c <= 0 || s + c > total) {
  console.error(`usage: slice.mjs in.bin out.bin startSec count  (integers, 0 <= startSec, count > 0, startSec + count <= ${total})`); process.exit(1);
}
head.writeDoubleLE(start + s, 8); head.writeUInt32LE(c, 16);
fs.writeFileSync(output, Buffer.concat([head, b.subarray(24 + s * 2, 24 + (s + c) * 2)]));
console.log('slice from', new Date((start + s) * 1000).toISOString(), c, 's');
