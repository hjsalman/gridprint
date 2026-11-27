// Cut a window out of a packed reference: node tools/slice.mjs in.bin out.bin startSec count
import fs from 'node:fs';
const [,, input, output, s0, c0] = process.argv; const b = fs.readFileSync(input);
const start = b.readDoubleLE(8), s = +s0, c = +c0, head = Buffer.from(b.subarray(0, 24));
head.writeDoubleLE(start + s, 8); head.writeUInt32LE(c, 16);
fs.writeFileSync(output, Buffer.concat([head, b.subarray(24 + s * 2, 24 + (s + c) * 2)]));
console.log('slice from', new Date((start + s) * 1000).toISOString(), c, 's');
