# Gridprint: Methodology for Electric Network Frequency (ENF) Examination

*Technical appendix, engine version 0.2.0 (`engine/enf.js`). This document describes what the software measures, how it decides, how it has been validated, and where it can fail. It describes the method. It is not an expert opinion on any particular exhibit.*

Contact: hsalman@email.sc.edu

---

## 1. Purpose and scope

Gridprint estimates **when** an audio recording was made, and whether it is **continuous**. It does this by comparing the mains-hum component of the recording with a logged record of the grid frequency.

It answers two questions:

1. **Dating.** Is there one moment in the reference period, and only one, at which the recording's hum matches the grid? If so, when did the recording start?
2. **Continuity.** Does the whole recording follow the grid without a jump? A jump means that material was removed, inserted or reordered.

The current reference covers the Great Britain (GB) synchronous area for 1–31 October 2026. It holds 2,678,400 one-second samples from the National Energy System Operator (NESO) Data Portal ([NESO system frequency data](https://www.neso.energy/data-portal/system-frequency-data)). The reference is packed losslessly to 1 mHz resolution in the GPRF format (`tools/pack.mjs`).

ENF analysis is an established forensic technique. Grigoras first described it for audio authentication ([Grigoras 2005](https://doi.org/10.1558/sll.2005.12.1.63); [Grigoras 2007](https://doi.org/10.1016/j.forsciint.2006.06.033)), and it was applied in casework soon after ([Kajstura et al. 2005](https://doi.org/10.1016/j.forsciint.2004.11.015)). Gridprint is a new implementation of that principle. Its own error rates are reported in section 6 and are **not** inherited from the literature.

## 2. Signal model

The instantaneous frequency of an AC grid is f(t) = f₀ + Δf(t). Here f₀ is the nominal frequency, 50 Hz in GB. Δf(t) is the deviation produced by the balance between generation and load, typically within ±200 mHz. The whole synchronous area runs at one frequency, so Δf(t) is common to every location on the grid at a given instant, apart from sub-second electromechanical transients.

A recording made near mains-powered equipment (the recorder's own supply, wiring, transformers, lighting) can contain a hum

  x_hum(t) = Σₕ aₕ cos(h · φ(t) + θₕ),  φ(t) = 2π ∫ f(τ)(1 + ε) dτ,

at harmonics h = 1…4 (50, 100, 150, 200 Hz). Each harmonic has an unknown amplitude aₕ and phase θₕ. The term ε is the recorder's sample-clock error, typically within tens of parts per million (ppm). The recording is x(t) = x_hum(t) + s(t) + n(t), where s(t) is the program material (speech, music) and n(t) is noise. In practice the hum is often 20–40 dB below the program material.

A clock error ε shows up as a constant offset of f₀·ε in the measured hum frequency, for example 0.5 mHz per 10 ppm at 50 Hz. Gridprint models it as a constant bias and fits it, limited to ±2.5 mHz (±50 ppm).

## 3. Extraction (`extractENF`)

1. **Harmonic demodulation.** For each harmonic h whose frequency h·f₀ lies below Nyquist minus 10 Hz, the signal is multiplied by exp(−j2π h f₀ t). The result is then decimated by summing blocks of fs/(2f₀) samples, followed by a 10-tap 3rd-order comb (CIC-type) filter with a further decimation of 4. This filter has nulls at every multiple of f₀/2, so neighbouring harmonics and DC cancel. Its sidelobes are about −39 dB. The baseband rate is about 25 Hz.
2. **Windowed frequency scan.** Each harmonic is scored once per second. A Hann window is applied and the normalized periodogram is computed on a 2 mHz grid spanning ±300 mHz. The window length depends on the clip: 24 s for clips under 150 s, 32 s for clips under 240 s, and 48 s otherwise (`windowFor`). Longer windows average out more interference, at the cost of smoothing fast grid changes.
3. **Harmonic weighting.** Each harmonic's score surface is weighted by its average tonality (peak minus mean), so harmonics that carry hum dominate and noise-dominated harmonics are suppressed. This is a simple data-driven form of the multi-harmonic combination studied by [Bykhovsky & Cohen 2013](https://doi.org/10.1109/TIFS.2013.2253462) and [Hua et al. 2021](https://doi.org/10.1109/TIFS.2020.3009579).
4. **Viterbi tracking.** The combined surface is standardized second by second. The most likely path is then found by dynamic programming ([Viterbi 1967](https://doi.org/10.1109/TIT.1967.1054010)), with transitions limited to ±12 mHz/s and a penalty of 0.5 per 2 mHz step. This encodes the physical fact that grid frequency changes slowly. Frequency-tracking approaches of this kind are discussed by [Ojowu et al. 2012](https://doi.org/10.1109/TIFS.2012.2197391).
5. **Sub-bin refinement.** A parabolic fit around the chosen bin refines each estimate.
6. **Lock mask.** A second counts as *locked* if its estimate lies within 3 mHz of the track's own 7-second running median. The median-filtered track is the one used for matching. Analysis is refused (verdict `none`) if the track is shorter than 30 s or has fewer than 15 locked seconds.

The reference is smoothed with a matching raised-cosine kernel (`smoothReference`), so that the hum and the grid are compared at the same effective bandwidth.

## 4. Matching statistics (`analyze`, `analyzeAuto`)

1. **Exhaustive coarse search.** Both the track and the reference are block-averaged over 4 s. For every possible start offset in the reference, the RMS difference between track and reference is computed over locked seconds, after removing the bias that best fits each offset (clamped to ±2.5 mHz). All offsets are evaluated with FFT cross-correlation. Nothing is sampled or skipped.
2. **Candidate re-scoring.** The 300 lowest-error offsets, at least 30 s apart, are re-scored at 1 s resolution by **agreement**. Agreement is the fraction of seconds whose hum lies within ±3 mHz of the grid after median-bias removal. It is robust: a minority of corrupted seconds lowers it but cannot dominate it, unlike RMS.
3. **Fine alignment.** Within ±10 s of the winning candidate, the alignment with the highest Pearson correlation is chosen. Correlation is insensitive to the bias.
4. **Reported statistics.**
   - *agreement*: the agreement score of the winner.
   - *runner-up*: the best agreement at any candidate more than 30 s from the winner.
   - *margin*: agreement minus runner-up.
   - *σ (separation)*: (agreement − μ) / s, where μ and s are the mean and standard deviation of agreement over the 50 strongest rival candidates.
   - *RMS deviation*: the RMS of the residual at the match, in mHz.
   - *clock offset*: the fitted bias, in ppm.
   - *usable seconds*: the number of locked seconds.

   σ is an **empirical separation score** measured against the strongest alternatives in this reference. It is not a calibrated p-value or likelihood ratio, and it should not be presented as one.
5. **Piecewise dating.** If the whole file is not a confident match and its hum track is at least 300 s long, the two halves are dated independently. If both are confident and their dates differ by 15 s or more, the file is reported as dated by its first half, with a discontinuity, and the continuity analysis below locates it.

## 5. Decision thresholds (`verdict`)

| Verdict | Rule | Meaning in the report |
|---|---|---|
| **Match** | σ ≥ 8 and margin ≥ 0.15 | Recording time established |
| **Likely** | σ ≥ 5 and margin ≥ 0.08 | Recording time probable; corroborate |
| **Weak** | otherwise, with a hum track | No time asserted. A best candidate is shown for reference only |
| **None** | < 15 locked seconds | No determination possible |

The thresholds were set on the synthetic benchmark (`bench/bench.mjs`) to give zero confident wrong dates and zero false matches against out-of-period recordings. They were then checked, without retuning, on the real ENF-WHU recordings (section 6.2). They are deliberately conservative. The system declines more often than it errs.

**Continuity (`timeline`, `segments`, `finishSegments`).** For files with at least 150 s of track, 60 s chunks are taken every 20 s. Each chunk is aligned independently within ±30 min of the global match. A chunk is *reliable* if its agreement is at least 0.45 and exceeds its best rival (more than 20 s away) by at least 0.2. Consecutive reliable chunks whose offsets differ by less than 15 s form one segment. Two or more segments mean an edit. The cut point is located to the second that minimizes the capped residual when switching from one alignment to the other. A positive jump means that real time is missing from the file. A negative jump means that earlier material appears later. A cut is reported only when the dating verdict is Match or Likely.

## 6. Validation evidence

All results below are reproducible from the repository. Synthetic tests are labelled as such.

### 6.1 Synthetic blind benchmark: `bench/bench.mjs` → `bench/results.json` (SYNTHETIC)

Each test recording is synthesized (`synthesize`). The hum follows **real** GB grid frequency at a random second of October 2026, with four harmonics and clock errors of ±30 ppm. Speech-like voiced syllables and pink noise are added, the hum is set 25–35 dB below the program material, and half of the recordings get a 100 Hz first-order high-pass filter (about 7 dB down at 50 Hz) to imitate a phone. Real phone filters are usually steeper, so this is optimistic. Impostors are built the same way from September 2026 grid data, which is *not* in the reference. Summary as of the results file at the time of writing:

- Dating: 33 of 54 recordings were dated, all within ±10 s. There were **0 confident wrong dates** and 21 declined. Median timing error was 0 s, the 90th percentile 2 s, and the maximum 5 s. By length: 600 s clips 18/18 at every hum level; 300 s clips 14/18; 120 s clips 1/18. The engine is not reliable on 2-minute clips and declines them rather than guessing.
- Out-of-period impostors: 24 of 24 were reported as weak. There were 0 false Match and 0 false Likely results.
- Cuts (two 300 s pieces with 60–660 s removed): 11 of 12 were detected with the correct start (±10 s) and gap (±15 s). On clean files, 0 of 54 were falsely flagged as edited.
- `bench/cut.mjs` → `bench/cuts.json`: 8 of 8 cuts detected (120–420 s removed, phone-style high-pass).

### 6.2 Real-world recordings: `bench/whu.mjs` → `bench/whu-results.json`

The ENF-WHU dataset ([Hua et al. 2021](https://doi.org/10.1109/TIFS.2020.3009579); [dataset repository](https://github.com/ghua-ac/ENF-WHU-Dataset)) contains real recordings made around Wuhan University on a **50 Hz Chinese grid**, with simultaneous mains references. Gridprint searched each H1 recording (with ENF) blind across three whole days of reference concatenated (257,452 s). The dataset's own protocol uses one day, so this is a harder test. Ground truth is the alignment of each recording's own noise-free mains reference within the day reference.

- H1 (50 real recordings, 268–696 s): **45 dated, all within ±10 s, 0 confident wrong dates, 5 declined.** Of the 45, 43 were Match and 2 Likely. For all 5 declined recordings the best (unasserted) candidate was also within ±4 s. Absolute timing error: median 2 s, 90th percentile 4 s, maximum 7 s. 10 of 45 were exact to the second and 35 of 45 were within 3 s. Errors lean slightly negative (mean −1.5 s). The cause is not yet established; candidates include the ground-truth construction and the asymmetric smoothing at window edges.
- Edit flags on these unedited recordings: 0 false flags.
- H0 (20 real recordings without ENF, 480 s and longer): 0 were wrongly dated. All 20 were reported as Weak, not None. The tracker follows noise smoothly enough to pass the lock test, so the separation statistics, not the lock count, are what prevent a false date. The report therefore does not treat "usable seconds" as proof that hum is present.

This dataset is from a different grid and different equipment. It shows that the method transfers to real recordings, but it is **not** a measurement of error rates on GB casework.

### 6.3 Not yet validated

- Real recordings made in GB against the NESO reference. This is the most important gap.
- Real recordings with real (not simulated) edits.
- Compressed formats (MP3/AAC/Opus) and messaging-app transcodes. The CLI currently reads PCM WAV only.
- Video, and light flicker in video. These are covered separately in `bench/video.mjs`, which is synthetic.

## 7. Error sources

| Source | Effect | Mitigation |
|---|---|---|
| Weak hum relative to speech or music | Noisy track; fewer locked seconds | Multi-harmonic weighting, Viterbi tracking, lock mask; declines below threshold |
| Recorder clock error | Constant frequency bias | Bias fitted (±50 ppm); correlation-based fine alignment |
| Phone/codec high-pass filtering | Fundamental removed | Higher harmonics (100–200 Hz) carry the estimate |
| Short clips | Too little grid variation to be unique | Verdict declines; dating < 150 s is unreliable (section 6.1) |
| Similar grid behaviour at other times | Rival candidates | Margin and σ thresholds against the 50 strongest rivals |
| Window smoothing | Timing resolution of a few seconds; cut position uncertain to about the window length | Reported tolerance ±10 s; cut position stated as approximate |
| Reference gaps | Missing seconds are held at the last value (`parseReference`) | Reference hash recorded; gaps visible in the source data |
| Non-grid tonal interference near 50/100/150/200 Hz (fans, motors) | Spurious track | Tonality weighting; Viterbi; verdict declines when there is no match |
| Variable speed (tape, resampling errors) | Frequency scaling beyond the bias model | Not modelled beyond ±50 ppm |

## 8. Known limitations

1. **Only the reference period and grid can be tested.** A recording from outside 1–31 October 2026, or from another synchronous area, should and does give "no reliable match". This is a limitation of the data, not evidence about the recording.
2. **When, not where.** All of GB shares one frequency. A match places the recording on the GB grid at a time. It does not place it at a location.
3. **Forgery.** ENF can be removed, or added synthetically from published grid data, by a capable adversary. A re-recorded playback carries the hum of the *re-recording*. A match shows that the hum in the file is consistent with the grid at that time. It does not show the provenance of the speech. Detecting deliberately forged ENF is outside the scope of this method (see [Garg et al. 2013](https://doi.org/10.1109/TIFS.2013.2272217) for related work on ENF in other sensing modalities).
4. **Small or hum-preserving edits.** Cuts under about 15 s are not reported. Splices of material recorded seconds apart look continuous. Edits inside sections without hum cannot be seen. Phase-discontinuity methods ([Rodríguez et al. 2010](https://doi.org/10.1109/TIFS.2010.2051270)) can detect much shorter edits but are not implemented here. **The absence of a detected cut is not proof of integrity.**
5. **Short recordings.** Recordings under about 5 minutes are often declined. Under 2 minutes they are rarely dated (section 6.1; compare [Huijbregtse & Geradts 2009](https://doi.org/10.1007/978-3-642-03521-0_11) on the difficulty of short recordings).
6. **σ is not a probability.** No likelihood ratio is computed. Courts applying [FRE 702](https://www.law.cornell.edu/rules/fre/rule_702) / Daubert-type tests will ask for known error rates. Section 6 gives the measured rates and their conditions, and they should be quoted with those conditions.
7. **Automation.** The report is automated output. Examiners should follow their laboratory's procedures for audio authenticity, for example the ENFSI Forensic Speech and Audio Analysis Working Group best-practice manuals ([ENFSI best practice manuals](https://enfsi.eu/documents/best-practice-manuals/)), including critical listening, metadata and structural analysis, which Gridprint does not perform.

## 9. Reproducibility

- **Determinism.** The engine is pure JavaScript with no randomness at analysis time, so identical inputs give identical outputs in Node and in browsers.
- **Hashes.** Every report records the SHA-256 of the exhibit bytes and of the GPRF reference file, plus the engine version and all parameters (window, harmonics, tolerances, decimation, harmonic weights).
- **Command line.** `node tools/gridprint-cli.mjs <exhibit.wav> --ref data/gb-2026-10.bin --json` reproduces the analysis. `--report out.html` writes the printable report (`site/report.js`). The exit code is 0 for Match/Likely, 2 for Weak/None, and 1 for errors.
- **Benchmarks.** `node bench/bench.mjs <out-of-period.bin>`, `node bench/cut.mjs 300` and `node bench/whu.mjs <ENF-WHU-dir>` regenerate section 6.

## References

1. Grigoras, C. (2005). Digital audio recording analysis: the Electric Network Frequency (ENF) Criterion. *Int. J. Speech, Language and the Law* 12(1), 63–76. https://doi.org/10.1558/sll.2005.12.1.63
2. Grigoras, C. (2007). Applications of ENF criterion in forensic audio, video, computer and telecommunication analysis. *Forensic Science International* 167(2–3), 136–145. https://doi.org/10.1016/j.forsciint.2006.06.033
3. Kajstura, M., Trawinska, A., Hebenstreit, J. (2005). Application of the Electrical Network Frequency (ENF) Criterion: a case of a digital recording. *Forensic Science International* 155(2–3), 165–171. https://doi.org/10.1016/j.forsciint.2004.11.015
4. Huijbregtse, M., Geradts, Z. (2009). Using the ENF criterion for determining the time of recording of short digital audio recordings. *IWCF 2009, LNCS* 5718, 116–124. https://doi.org/10.1007/978-3-642-03521-0_11
5. Rodríguez, D. P. N., Apolinário, J. A., Biscainho, L. W. P. (2010). Audio authenticity: detecting ENF discontinuity with high precision phase analysis. *IEEE Trans. Information Forensics and Security* 5(3), 534–543. https://doi.org/10.1109/TIFS.2010.2051270
6. Ojowu, O., Karlsson, J., Li, J., Liu, Y. (2012). ENF extraction from digital recordings using adaptive techniques and frequency tracking. *IEEE TIFS* 7(4), 1330–1338. https://doi.org/10.1109/TIFS.2012.2197391
7. Bykhovsky, D., Cohen, A. (2013). Electrical network frequency (ENF) maximum-likelihood estimation via a multitone harmonic model. *IEEE TIFS* 8(5), 744–753. https://doi.org/10.1109/TIFS.2013.2253462
8. Garg, R., Varna, A. L., Hajj-Ahmad, A., Wu, M. (2013). "Seeing" ENF: power-signature-based timestamp for digital multimedia via optical sensing and signal processing. *IEEE TIFS* 8(9), 1417–1432. https://doi.org/10.1109/TIFS.2013.2272217
9. Hua, G., Liao, H., Wang, Q., Zhang, H., Ye, D. (2021). Detection of electric network frequency in audio recordings: from theory to practical detectors. *IEEE TIFS* 16, 236–248. https://doi.org/10.1109/TIFS.2020.3009579. Dataset: https://github.com/ghua-ac/ENF-WHU-Dataset
10. Viterbi, A. J. (1967). Error bounds for convolutional codes and an asymptotically optimum decoding algorithm. *IEEE Trans. Information Theory* 13(2), 260–269. https://doi.org/10.1109/TIT.1967.1054010
11. National Energy System Operator. System frequency data (1-second). https://www.neso.energy/data-portal/system-frequency-data
12. Federal Rules of Evidence, Rule 702. https://www.law.cornell.edu/rules/fre/rule_702
13. ENFSI best practice manuals (Forensic Speech and Audio Analysis). https://enfsi.eu/documents/best-practice-manuals/
