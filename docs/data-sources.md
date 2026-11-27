# Grid reference data: sources, licences, gaps

Gridprint can only date a recording if we hold the grid frequency for that grid at that moment. This page
lists every openly available per-second (or better) source we found, what we have packed, and where nothing
open exists. Machine-readable version: `data/registry.json`. Survey date: 2026-11-27.

All packed files use GPRF v1 (`tools/ingest-lib.mjs`): one signed 16-bit mHz deviation per UTC second,
`-32768` = missing. Each file is one month or less and at most 6 MB.

## 1. What is packed

| File | Grid | Nominal | Window (UTC) | Native resolution | Missing | Licence | Status |
|---|---|---|---|---|---|---|---|
| `gb-2026-10.bin` | Great Britain (NESO) | 50 Hz | 2026-10-01 to 10-31 | 1 s | 0 % | NESO Open Data Licence | ready |
| `nordic-fi-2026-09.bin` | Nordic (FI/SE/NO/DK-E), Fingrid | 50 Hz | 2026-08-31 21:00 to 09-30 21:00 | 10 Hz, averaged to 1 s | 0.09 % | CC BY 4.0 | ready |
| `ce-ec-2026-10.bin` | Continental Europe, Energy-Charts | 50 Hz | 2026-10-01 to 10-31 | 1 s | 0.01 % | CC BY 4.0 | ready |
| `ce-de-ka-2019-07.bin` | Continental Europe, KIT Karlsruhe | 50 Hz | 2019-07-09 to 08-07 | 1 s, GPS-timed | 0 % | CC BY 4.0 | historical sample |
| `us-east-fl-2023-06.bin` | US Eastern Interconnection, KIT Florida | 60 Hz | 2023-06-18 to 07-06 | 1 s | 11.9 % | CC BY 4.0 | historical sample |
| `us-west-ut-2019-05.bin` | US Western Interconnection, KIT Salt Lake City | 60 Hz | 2019-05-19 to 05-25 | 1 s | 0.4 % | CC BY 4.0 | historical sample |
| `us-ercot-tx-2019-05.bin` | ERCOT, KIT College Station | 60 Hz | 2019-05-15 to 05-23 | 1 s | 43.5 % | CC BY 4.0 | historical sample |
| `in-ne-2022-09.bin` | India, NERLDC PMU (Meghalaya) | 50 Hz | 2022-09 (IST assumed) | 1 s | 0.02 % | CC BY 4.0 | provisional |
| `au-nem-2026-10.bin` | Australia NEM mainland (AEMO, NSW1) | 50 Hz | 2026-10-01 to 10-31 | 4 s, interpolated to 1 s | 0.07 % | AEMO terms (not verified, not CC) | provisional |

### Validation we actually ran
- **Gaps and duplicates**: each ingester reports rows, duplicate seconds, rejected values, gap count, longest gap
  and longest flat run (a stuck sensor shows up as a long flat run). No packed file has duplicate seconds. Fingrid
  writes `0` for missing samples; we drop those (2,044 rows in Sep 2026).
- **Independent instruments on the same grid** (`node tools/ingest-validate.mjs --pair a.bin b.bin`). KIT
  campaign, July to Aug 2019: Karlsruhe vs Lisbon gave Pearson 0.994 with an RMS difference of 1.9 mHz; Karlsruhe
  vs Istanbul gave 0.984 and 3.3 mHz; Lisbon vs Istanbul gave 0.978 and 3.8 mHz. So two stations 2,700 km apart
  agree to a few mHz, which is the property a reference archive depends on.
- **AEMO timing caveat**: the NSW1 and VIC1 regional series are one synchronous grid, but they line up best
  with a lag of about 6 s. The RMS difference is 7.5 mHz at 0 s lag and 3.0 mHz at 6 s. AEMO timestamps
  therefore carry several seconds of uncertainty. Tasmania (TAS1) is a separate grid; it correlates only 0.54
  with NSW1.
- **Synthetic self-match** (SYNTHETIC; not real-world accuracy): `tools/ingest-validate.mjs` synthesises hum
  from random clean 10-minute windows of each file, using `engine.synthesize` at the file's nominal frequency
  (-30 dB hum, 20 ppm clock error). It then dates the hum against the same file. This only shows that a file
  parses and that the matcher can use it at 50 Hz or 60 Hz. Result on 2026-11-27: all 9 files were 5/5 within
  2 s, including the 60 Hz US files and the upsampled AEMO file. Because the hum is generated from the very
  file it is matched against, this says nothing about real recordings, and it does not detect timestamp-zone
  errors.

### Known caveats
- **Fingrid** timestamps are Finnish local time according to the dataset page. We convert them with the IANA
  zone `Europe/Helsinki`, which handles DST and the repeated hour. We did not verify this independently.
- **India**: the dataset does not state its time zone. We assumed IST (UTC+5:30) because each file starts at
  00:00:00 on the 1st of the month. If that is wrong, every timestamp is off by 5.5 h. Confirm with the authors
  or with a co-located recording before using this for evidence.
- **AEMO**: 4 s SCADA interpolated to 1 s cannot carry sub-4 s ENF detail. There is also the multi-second
  regional timing offset above. We use only `HZ_QUALITY_FLAG = 1` ("Good Quality") rows.
- **KIT US samples** come from a single academic instrument on short campaigns. They prove that the engine
  works on 60 Hz grids, but they cover only those days.

## 2. Full source survey

| Grid | Source | Resolution | Coverage | Licence | No account? | Ingester |
|---|---|---|---|---|---|---|
| GB | [NESO System Frequency](https://www.neso.energy/data-portal/system-frequency-data) | 1 s | Jan 2020 onward, monthly CSV | NESO Open Data Licence | yes | `tools/pack.mjs` |
| Nordic | [Fingrid dataset 339](https://data.fingrid.fi/en/datasets/339) | 0.1 s | monthly .7z (2026-01 to 2026-09 listed; older years on the same site) | [CC BY 4.0](https://data.fingrid.fi/en/about) | yes (the REST API needs a key; file downloads do not) | `ingest-fingrid.mjs` |
| Nordic | [Svenska kraftnät](https://www.svk.se/en/stakeholders-portal/electricity-market/provision-of-ancillary-services/questions-and-answers-about-reserves/market-data/where-can-i-find-historical-frequency-data-for-recent-years/) | - | refers users to Fingrid | - | - | - |
| Continental Europe | [Energy-Charts API `/v2/frequency`](https://api.energy-charts.info/llms.txt) (Fraunhofer ISE) | 1 s | recent years (`available_from` in each response) | CC BY 4.0, "energy-charts.info" | yes, about 2 req/min | `ingest-energycharts.mjs` |
| Continental Europe | [KIT power grid frequency database](https://power-grid-frequency.org/database/), [OSF by5hu](https://osf.io/by5hu/) | 1 s (sync campaign 2019); 0.1 s (Baltic 2025) | campaigns of days to weeks | CC BY 4.0 (OSF node licence) | yes | `ingest-osf.mjs` |
| Continental Europe | TransnetBW via [Zenodo 5105820](https://zenodo.org/record/5105820) | 1 s | 2011-07 to 2020-03 | no explicit TSO licence; the Zenodo copy was published with permission | yes | `ingest-csv.mjs` (not run) |
| Continental Europe | [Swissgrid](https://www.swissgrid.ch/en/home/operation/grid-data/current-data.html) | live chart | - | - | - | - |
| Continental Europe | [Gridradar](https://gridradar.net/en) | API | historical | commercial; free for research per the site | no (token) | - |
| Continental Europe | [mainsfrequency.com](https://mainsfrequency.com/services.htm) | - | free one-week 2012 sample, otherwise commercial | commercial | - | - |
| US Eastern | KIT OSF `US_FL01` | 1 s | 2023-06-18 to 07-06 | CC BY 4.0 | yes | `ingest-osf.mjs` |
| US Eastern | [FNET/GridEye](https://en.wikipedia.org/wiki/FNET) (UTK / ORNL) | per-second-class FDR data | continuous | not open | **no public archive found** | - |
| US Western | KIT OSF `US_UT01` (2019), `US_CO01` (1.1 GB, not downloaded) | 1 s | days | CC BY 4.0 | yes | `ingest-osf.mjs` |
| US Texas (ERCOT) | KIT OSF `US_TX01/02` | 1 s | 2019-05, 5 days | CC BY 4.0 | yes | `ingest-osf.mjs` |
| US Texas (ERCOT) | [ERCOT real-time conditions](https://www.ercot.com/content/cdr/html/real_time_system_conditions.html) | live value | - | - | - | - |
| Ireland | [EirGrid Smart Grid Dashboard](https://www.smartgriddashboard.com/) | live frequency view | no per-second history confirmed | - | - | - |
| Australia NEM | [AEMO NEMweb FPPRUN](https://nemweb.com.au/Reports/ARCHIVE/FPPRUN/), table [FPP_REGION_FREQ_MEASURE](https://mmsdocs.global-roam.com/MMS/FPP/FPP_REGION_FREQ_MEASURE/) | 4 s per region | daily archives from 2025-11-16; 5-min files current | "copyright permissions on AEMO's website" ([as cited in AEMO docs](https://www.aemo.com.au/-/media/files/electricity/nem/it-systems-and-change/2020/data-interchange-framework-and-glossary.pdf?la=en)); exact terms not verified | yes | `ingest-aemo.mjs` |
| India | [Mendeley Data bvwh9d6227 v4](https://data.mendeley.com/datasets/bvwh9d6227/4) (IIT Guwahati, NERLDC PMU) | 1 s | Dec 2020 to mid-2024, about 7.4 GB | CC BY 4.0 | yes | `ingest-csv.mjs` |
| Japan East (50 Hz) | [DTU Tokyo 2020](https://data.dtu.dk/articles/dataset/Grid_Frequency_Measurements_of_the_50_Hz_Japanese_Power_System_during_2020/14038910), [DTU Tokyo 2017](https://data.dtu.dk/articles/dataset/Grid_Frequency_Measurements_of_the_Japanese_Tokyo_area_Power_System_during_2017/13142858) | 0.5 s / 0.33 s | 317 days (2020), 42 days (2017) | **CC BY-NC-ND 4.0**, so not usable commercially | yes | - |
| Japan West (60 Hz) | [OCCTO quality reports](https://www.occto.or.jp/en/information_disclosure/report_on_the_quality/files/2022_qualityofelectricity_240131.pdf) | annual statistics only | - | - | - | - |
| Others | KIT OSF: Iceland, Faroe, Gran Canaria, Mallorca, Croatia, Italy, Poland, Portugal, Russia, Baltic, South Africa, South Korea, Malaysia | 1 s | days to weeks | CC BY 4.0 | yes | `ingest-osf.mjs` |

Cite the KIT data as: R. Jumar, H. Maass, B. Schäfer, L. Rydin Gorjão, V. Hagenmeyer, *Power grid frequency
data base*, [arXiv:2006.01771](https://arxiv.org/abs/2006.01771). Per the descriptor, timestamps are UTC, values
are mHz deviations, and QI flags mean 0 = OK, 1 = invalid, 2 = interpolated. We write interpolated seconds as
missing.

## 3. The gaps, stated plainly

- **United States: no open, continuous, per-second archive exists for any of the three interconnections** (Eastern,
  Western, ERCOT), as far as this survey found. ISOs and RTOs show live values at most. FNET/GridEye holds the
  data but does not publish it in bulk. The only open US per-second data are a few days of KIT academic
  campaigns (2019 and 2023). For Gridprint's largest likely market, we would have to build the reference
  ourselves.
- **Japan**: the 50 Hz East data that exists is non-commercial (NC-ND). We found nothing open for the 60 Hz West.
- **Ireland**: we found no per-second history.
- **Continental Europe before Energy-Charts' window, 2011 to 2020**: only TransnetBW via Zenodo, whose
  licence is unclear.
- **India**: one PMU dataset, which ends in 2024 and has an unconfirmed time zone. **China, Latin America, Africa
  (except South Africa samples), Middle East**: no open per-second archive found.
- **Australia**: only 4 s data, with second-level timing uncertainty between regions.

## 4. Plan: a Gridprint listening-station network

Recordings can only be dated against frequency logged while they were made, so this is the long-run asset
(the moat): a network we run ourselves that logs every grid continuously, starting with the US.

**Hardware tiers.** Prices are typical retail estimates, not quotes.

| Tier | Build | Approx. cost | Timing | Expected quality |
|---|---|---|---|---|
| 0: phone or laptop | Gridprint app or page records the room hum (mic near a transformer, charger or fluorescent fixture), runs `extractENF` locally, uploads per-second Hz with an NTP time | $0 (volunteer device) | NTP, about 10-50 ms | noisy and intermittent; good for coverage maps and spot checks, not as a sole reference |
| 1: wall transformer + USB sound card | 9-12 V AC plug-in transformer (isolated; never touch mains directly) -> resistor divider to < 1 V -> USB sound card line-in on a Raspberry Pi or old laptop; same `extractENF`, or zero-crossing timing at 8-48 kHz | about $15-20 plus a host computer | NTP (chrony), about 1-10 ms | clean waveform; mHz-level per-second frequency, like the KIT EDR |
| 2: microcontroller + GPS | the same AC transformer -> ESP32 or RP2040 ADC (or a comparator for zero crossings) + GPS module with a PPS output (u-blox NEO-6M class) disciplining the sample clock; per-second frequency computed on the device; uploads over Wi-Fi | about $20-30 | GPS PPS, under 1 us | reference grade; the open-hardware KIT EDR design (OSF by5hu, `Supplementary/Hardware`) is the template |

**Data path.** Each station posts `timestamp_utc,frequency_hz` per second. `tools/ingest-csv.mjs --nominal 60`
already packs that format. The server merges stations per grid by taking the median of the stations at each
second. Outliers are flagged when a station differs from the median by more than 10 mHz RMS over 10 minutes;
the KIT stations above agree to 2-4 mHz. Each month is packed into GPRF, and so is each day for fresh audio.

**Rollout, in order of value:**
1. US Eastern (2 stations), US Western (2), ERCOT (2): Tier 2, hosted by the founder, friends and universities.
   That is 6 x about $30, under $200 of hardware for the first open US per-second archive.
2. Japan East and West, and Ireland: Tier 1 or 2 with volunteer hosts.
3. Redundant sites on grids that already have TSO data (GB, Nordic, CE, AU). These cross-check publisher
   timestamps, which matters given the AEMO offset, and cover publisher outages.
4. Tier 0 crowd app everywhere, to widen coverage and to find the grid of an unknown recording.

**Rules.** Two independent stations per grid before we call a window "ready". Log host location only at grid
or region level. Publish the archive under CC BY 4.0 after a delay, so researchers can use it while the
real-time feed and the tooling stay the product.

## 5. Reproduce

```
node tools/pack.mjs neso.csv data/gb-YYYY-MM.bin
tar -xf 2026-09.7z -C x && node tools/ingest-fingrid.mjs x data/nordic-fi-2026-09.bin --to 2026-09-30T21:00:00Z
node tools/ingest-energycharts.mjs cache data/ce-ec-2026-10.bin --from 2026-10-01 --to 2026-11-01
node tools/ingest-osf.mjs data/us-west-ut-2019-05.bin US_UT01.csv
node tools/ingest-osf.mjs data/ce-de-ka-2019-07.bin SYNC01.csv --col f50_DE_KA --to 2019-08-08T00:00:00Z
node tools/ingest-csv.mjs data/in-ne-2022-09.bin part.csv --nominal 50 --tz Asia/Kolkata --from 2022-08-31T18:30:00Z --to 2022-09-30T18:30:00Z
node tools/ingest-aemo.mjs csvdir data/au-nem-2026-10.bin --region NSW1 --from 2026-10-01T00:00:00Z --to 2026-11-01T00:00:00Z
node tools/ingest-validate.mjs            # synthetic self-match over every registry file
```
Downloaded archives are treated as data only: they are extracted with `tar` into their own directories and
never executed.
