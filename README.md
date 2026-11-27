# Gridprint

Gridprint dates audio recordings that carry electricity-grid hum, typically to within a few seconds, and finds hidden cuts. Video dating from light flicker is a synthetic-only research preview.

## How it works

The grid's frequency drifts slightly every second, and the drift is the same across a whole synchronous grid. Recordings made near mains power pick up that hum. Gridprint takes four steps:

1. **Isolate the hum.** It mixes each harmonic (50/100/150/200 Hz) down to baseband and filters it with a 3rd-order CIC decimator.
2. **Read its pitch every second.** It uses an adaptive 24–48 s window, a harmonic-weighted score surface and a Viterbi track.
3. **Search the whole month.** An FFT-based least-squares search over 4-second blocks shortlists 300 candidates. Each candidate is then re-scored by robust agreement (the share of seconds within 3 mHz of the grid), and the best is fine-aligned by curve shape.
4. **Check continuity.** It realigns the file minute by minute. When the whole file fits no single moment, it dates the two halves separately. A gap between the halves is reported as a cut, and the exact cut point is located.

Everything runs client-side in a Web Worker (`site/`). The engine is dependency-free JavaScript (`engine/enf.js`) and is shared with the Node benchmark.

## Layout

| Path | What |
|---|---|
| `engine/enf.js` | Extraction, matching, cut detection, test-signal synthesis |
| `tools/pack.mjs` | Packs NESO 1-second frequency CSVs into the binary reference (`GPRF` format) |
| `tools/slice.mjs` | Cuts a window out of a reference file |
| `bench/bench.mjs` | Blind benchmark: dating, out-of-database refusals, cuts |
| `bench/cut.mjs` | Cut-detection benchmark using the shipped piecewise analysis |
| `site/` | The public website and app (static, no build step) |

## Running

```
python -m http.server 8765 --directory site
node bench/bench.mjs path/to/gb-2026-09.bin   # a month that is NOT in the reference
node bench/cut.mjs 300
```

## Data

GB system frequency, 1-second resolution, from the National Energy System Operator (NESO) Data Portal, under the NESO Open Data Licence.

## Honest limits

- The live reference covers the Great Britain grid for October 2026 only.
- Benchmark recordings are synthetic. They are built from real grid data with speech-like interference, phone-style high-pass filtering and clock error. Field recordings vary, and some contain no hum.
- Timing precision is about ±10 s when the hum is weak, and better when it is strong. Cuts shorter than about 15 s are not reported.

Contact: hsalman@email.sc.edu
