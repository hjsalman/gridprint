# Dating video from light flicker (R&D)

*Status: research prototype. Every number on this page comes from **synthetic** videos (simulated row means). Nothing here has been checked on real camera footage yet. Section 6 lists what that check needs.*

Files: `engine/video.js` (method), `bench/video.mjs` (synthetic benchmark, writes `bench/video-results.json`), `site/flicker.js` (in-browser decoder).

## 1. Idea

Mains-powered lights flicker at twice the grid frequency. In GB that is 100 Hz plus 2·Δf(t), where Δf(t) is the grid's deviation from 50 Hz. A video filmed under such light carries the same ENF signature that Gridprint already matches in audio.

The obstacle is the sampling rate. 30 fps cannot sample a 100 Hz flicker directly. Most phone cameras, though, use a CMOS **rolling shutter**: the rows of a frame are read one after another over a read-out time T_r, typically 10–30 ms. Row r of frame n therefore samples the light at

  t = t_n + (r + ½)/R · T_r

so the row index is a fast time axis, at tens of kHz. Between frames there is an idle gap (T_frame − T_r) with no samples. This was shown and modelled by Su, Hajj-Ahmad, Garg & Wu ([ICIP 2014](https://www.mast.umd.edu/files/paper_ENF/conf_paper11_ICIP14.pdf), DOI 10.1109/ICIP.2014.7026086). Vatansever, Dirik & Memon analysed how the idle gap shifts and weakens the captured ENF ([IEEE TIFS 2019, arXiv:1903.09889](https://arxiv.org/abs/1903.09889)). Hajj-Ahmad, Berkovich & Wu estimated read-out time from ENF ([IEEE SPL 2016](https://par.nsf.gov/servlets/purl/10254058)). Gridprint's contribution is to connect this to a full-month blind search against real grid data, entirely in the browser.

## 2. Method (`engine/video.js`)

1. **Row means.** The input is the mean luminance of each row of each frame, plus each frame's timestamp. Column means are also accepted, for when the read-out axis is unknown.
2. **Scene removal.** Each row is smoothed over time with three cascaded box filters of L frames. L is chosen so the response, sinc³, is near zero at the frequency where the flicker lands in the frame-rate domain. For 100 Hz at 30 fps that is |100 − 3·30| = 10 Hz, which gives L = 6. The smooth part is subtracted, and the residual is scaled by the frame's mean level. Each frame's spatial mean is then removed. Motion, auto-exposure and the static row profile go into the smooth part. Extreme residuals from motion edges are clipped at 5 robust SDs.
3. **Uniform reconstruction.** Every residual row is placed at its read-out time and averaged into 600 Hz bins. Bins that fall in the idle gap stay at zero. The gap only creates copies of the line at 100 ± k·fps Hz, which sit ≥ 10 Hz away from the band we search.
4. **Read-out estimate (when T_r is unknown).** We take a 40 s excerpt and try T_r from 15 % to 100 % of the frame period in 2.5 % steps, in both read-out directions, with parabolic refinement. We keep the value whose reconstruction gives the sharpest 100 Hz line: peak power over the median of the surrounding ±1.5–12 Hz band. A wrong direction scrambles the in-frame phase. A magnitude error of a few ms costs little, because the phase error resets every frame.
5. **ENF track.** We run the existing `extractENF` at nominal 100 Hz. It uses harmonics 100 and 200 Hz, a ±0.6 Hz span on a 4 mHz grid (2 mHz in grid terms) and **16 s windows**, then divides the deviation by 2. The output has the same shape as audio extraction (`{t0, win, freq, conf, …}` plus `flicker` diagnostics), so `analyzeAuto` can consume it.
6. **Dating.** `analyzeVideo(P, ext)` calls `analyzeAuto` with a 2 mHz agreement tolerance; audio uses 3 mHz. `videoVerdict(res)` applies the engine's `verdict` plus a fit gate: a claimed match whose RMS error against the grid exceeds 2 mHz is downgraded to *weak*.

**How the settings were chosen.** We used a separate synthetic calibration set: 16 clips, different seeds from the benchmark, half of them impostors cut from September 2026 data that is not in the reference.
- With the audio defaults (48 s window for clips of 240 s or more, 3 mHz tolerance), clean 300 s video tracks came out *weak*. The smoothed track was too featureless, so a rival offset also scored ~100 % agreement.
- 16 s windows with a 2 mHz tolerance separated true matches from impostors.
- On that set, true matches fitted the grid at 0.13–0.56 mHz RMS. Impostors' best fits were 1.5–19.5 mHz RMS. That gap is where the 2 mHz gate comes from.

**Use:**

```js
import { videoENF, analyzeVideo, videoVerdict } from './video.js';
const ext = videoENF({ rows, cols, times });              // from site/flicker.js videoToRows()
const P = prepareMatcher(smoothReference(ref.hz, ext.win));
const res = analyzeVideo(P, ext), v = videoVerdict(res);  // v.level: match / likely / weak / none
```

## 3. Synthetic benchmark (`bench/video.mjs`)

**Simulation.** The flicker phase is driven by the **real** GB grid frequency (NESO 1-second data, October 2026, `site/data/gb-2026-10.bin`). Everything else is simulated:
- **Camera:** 30 or 29.97 fps, 720 or 1080 rows, read-out 35–90 % of the frame period, 30 % of clips read bottom-to-top.
- **Exposure:** log-uniform from 1/4000 to 1/150 s, with its sinc attenuation of the flicker.
- **Light:** flicker depth 0.5 / 1 / 3 %, with a 2nd harmonic.
- **Scene:** textured row profile, 1–3 moving objects, camera shake, auto-exposure gain steps.
- **Noise:** Gaussian row-mean noise of 0.2–0.6 DN (8-bit).
- **Timing:** clock error ±30 ppm, 0.1 ms frame-time jitter, 0.5 % dropped frames, nominal container timestamps.

The analyser sees only row means and timestamps. Read-out time and direction are estimated blind, and the whole month (2,678,400 s) is searched.

**Scoring.** A trial is correct if the verdict is *match* or *likely* and the start time is within ±10 s, which is the convention in `bench/bench.mjs`.

| Trial set (synthetic) | n | Correct dates | Claimed | Wrong claims |
|---|---|---|---|---|
| Dated, all | 27 | 24 | 24 | 0 |
| — 120 s clips | 9 | 6 | 6 | 0 |
| — 300 s clips | 9 | 9 | 9 | 0 |
| — 600 s clips | 9 | 9 | 9 | 0 |
| — depth 0.5 % / 1 % / 3 % | 9 / 9 / 9 | 9 / 7 / 8 | 9 / 7 / 8 | 0 |
| No flicker (must not be dated) | 6 | — | 0 | 0 |
| Exposure exactly 1/100 s (anti-banding), depth 3 % | 3 | 0 | 0 | 0 |
| Impostor: real flicker from Sept 2026 (not in reference) | 4 | — | 0 | 0 |
| Stress, 300 s, depth 0.5 %, noise 2 / 5 / 10 / 20 DN | 2 each | 2 / 2 / 2 / 1 | 2 / 2 / 2 / 1 | 0 |

Other measurements:
- Timing error of every correct date was **0 s** (median and max).
- Read-out estimate: median absolute error 1.65 ms, max 5.0 ms, read-out direction right in 27/27.
- False "edited" flags on uncut clips: 0.
- Runtime is about 4–19 s per clip in Node on a desktop.

Notes:
- All 3 dated misses are 120 s clips that found the right offset (0 s) but stayed *weak* (sigma 4.6–5.0). Short clips simply do not carry enough grid detail.
- **The fit gate mattered once.** One no-flicker 120 s clip reached sigma 11 at a wrong offset. The engine's verdict alone would have called it *match*. The 2 mHz RMS gate (its fit was 26.7 mHz) downgraded it. The gate also downgraded one correct stress clip (20 DN noise, 2.9 mHz RMS), so it errs toward caution. With only 6 no-flicker clips, the false-match rate on flicker-free video is **not** well measured. It needs hundreds of real flicker-free videos.
- The synthetic line contrast is very high (often > 1000). Real footage will be far harder (section 5), so treat these numbers as a check that the pipeline is correct, not as field accuracy.

Reproduce: `node bench/video.mjs` (about 7 min). `--quick` runs a 6-clip smoke test.

## 4. Browser decoding (`site/flicker.js`)

`videoToRows(file, onProgress, opts)` plays the file muted and inline in a hidden `<video>`. It uses `requestVideoFrameCallback` (Chrome/Edge, Safari and iOS Safari 15.4+, per [caniuse](https://caniuse.com/mdn-api_htmlvideoelement_requestvideoframecallback) and [web.dev](https://web.dev/articles/requestvideoframecallback-rvfc)) to grab each presented frame with its `mediaTime`. Each frame is drawn to a canvas of at most 360×360, and row and column means of luma are taken. It returns `{rows, cols, times, fps, method, missingFrames, …}`.

If `requestVideoFrameCallback` is missing, it seeks frame by frame to n/fps. That is slow, and the timestamps are correct only for constant-frame-rate files with a known fps.

**Tested so far:** only a smoke test in desktop Chromium. A 6 s MediaRecorder WebM was decoded via rVFC: 177 frames at ~30 fps with correct value ranges. **Not yet tested:** iPhone Safari, the seek fallback, and real phone footage.

## 5. Limits (known or expected)

- **Anti-banding exposure.** Phones in 50 Hz countries often pick exposures that are multiples of 1/100 s precisely to hide banding. The flicker is then integrated away; the benchmark confirms it is not recoverable. Bright outdoor or daylight scenes, and LED lamps with DC drivers, have no usable flicker at all.
- **Frame rates near a divisor of 100 Hz** (25 or 50 fps under 50 Hz grids; 30 or 60 fps under 60 Hz grids). The bands are nearly static from frame to frame and get removed with the scene. `videoENF` warns when the alias is under 1.5 Hz. A spatial-only method would be needed there.
- **Compression.** H.264/HEVC quantisation can flatten 0.5–2 % luminance ripples, especially in flat or dark areas. This is not modelled. The stress tier stands in for it with plain Gaussian noise only.
- **Electronic stabilisation, cropping, rotation.** EIS shifts and warps rows per frame, which breaks the row-to-time mapping. Portrait phone video may read out along the displayed x-axis, which is why column means are also tried. Editing apps that re-time, re-encode or resample frames destroy the timing.
- **Browser pipeline.** Frames are colour-managed 8-bit after tone mapping, including HDR. Canvas downscaling may not average every source pixel. Frames the player skips are lost; the engine tolerates this, but it costs SNR. Decoding runs at playback speed. Memory is ~50 MB for 10 min at default sizes.
- **Short clips.** Under ~2 min, dating often stays *weak* even with a perfect track.
- **Read-out model.** One constant T_r per video is assumed. Exposure-dependent or HDR multi-exposure sensors may break this.

## 6. Real-camera validation still needed

1. **Controlled captures.** Several phones (iPhone and Android, front and rear cameras) filmed under incandescent, fluorescent and several LED lamps. Use 30 fps, and 25/60 fps as controls. Lock exposure at 1/500, 1/1000 and 1/100 s. Clips 2–10 min, with a GPS/NTP-synced clock in frame. Compare against NESO data for the same minutes. This needs a reference month that covers the capture dates.
2. **Read-out time ground truth.** Film an LED strobed at a known frequency, then compare with the blind estimate (the published method reports ~1.5 % error).
3. **Uncontrolled footage.** Auto exposure, stabilisation on, handheld, then the same clips after WhatsApp or social-media re-encoding. Measure the detection rate and the false-match rate on flicker-free clips (daylight, DC LEDs). Hundreds of clips are needed before any accuracy claim.
4. **Public datasets.** Check whether public ENF video datasets cover a period for which a grid reference exists, and benchmark on them.
5. **iPhone Safari.** Memory limits, rVFC frame-drop rate at 1×, HDR/Dolby Vision files, portrait orientation, and the seek fallback on older iOS.

Until 1–3 are done, video dating must be presented as **experimental**, and no accuracy figure from this page should be quoted as real-world performance.

Contact: hsalman@email.sc.edu
