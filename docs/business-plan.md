# Gridprint: business plan

*Draft, 26 November 2026. Contact: hsalman@email.sc.edu*

*Status: pre-revenue, with no customers and no design partners signed. Every prospective figure below is a hypothesis to test. Supporting research is in [market.md](market.md) and [competitors.md](competitors.md).*

---

## 1. One-page summary

**What it is.** Gridprint tells you when a recording was made, to the second, and whether something was cut out of it. It reads the electricity-grid hum that leaks into recordings made near mains power. The grid's frequency drifts every second, identically across a synchronous grid, and grid operators publish that drift. Matching the hum to the published record timestamps the recording. A break in the match reveals an edit.

**Why now.**
- Generative AI has made "is this recording real?" a daily question for newsrooms, courts, insurers and platforms. Well-funded detectors answer "is this voice synthetic?" ([competitors.md §2.6](competitors.md)). Few products answer "when was this real recording made, and is it intact?"
- Regulation is pushing authenticity tooling. EU AI Act Article 50 deepfake transparency duties have applied since 2 August 2026 ([Orrick](https://www.orrick.com/en/Insights/2026/08/EU-AI-Act-Transparency-Obligations-for-AI-Generated-Content-Article-50)).
- The UK's statutory forensic Code has applied since October 2023 ([FSR](https://www.gov.uk/government/publications/statutory-code-of-practice-for-forensic-science-activities)).
- Open grid data now exists for some grids, for example GB 1-second frequency since 2020 ([NESO](https://www.neso.energy/data-portal/system-frequency-data)).

**What's proven, and what isn't.**
- The science is established. It has 20 years of literature ([Grigoras 2005](https://api.equinoxpub.com/articles/525)), working-group guidance ([SWGDE](https://www.swgde.org/wp-content/uploads/2023/11/2018-09-20-SWGDE-Best-Practices-for-Digital-Aud.pdf)) and UK police casework ([BBC 2012](https://gwern.net/doc/www/www.bbc.co.uk/b6836196ca269a542d2f4077be2e82aa4ac0cb26.html)).
- Our engine has a **synthetic** blind benchmark (bench/results.json): recordings built from real GB grid data with simulated interference.
- A **real-world** validation has been run on the public ENF-WHU dataset ([Hua et al.](https://arxiv.org/pdf/2011.03414); real recordings from Wuhan, China, 50 Hz grid). Results are in bench/whu-results.json.
  - Each recording was searched blind across about 257,000 s, roughly 3 days, of reference.
  - **Recordings with hum (50 recordings):**
    - 45 were dated correctly with a confident verdict. 5 were declined as "weak", although the best guess was right in all 50.
    - **0 were confidently wrong.**
    - 10 were placed to the exact second, and 35 within ±3 s.
    - **0 false edit flags.**
  - **No-hum recordings (20):** none was given a date.
  - **Caveats:**
    - This is our own internal test, not independent validation.
    - The search space is days, not months.
    - The recordings are mostly about 10 minutes long.
    - No real-world *cut* dataset has been tested yet. Cut results are synthetic only.
- Live coverage is one grid (GB) and one month (October 2026).

**Business.** The business is a free browser app for trust and reach, paid court-ready reports, an API for platforms and detection vendors, on-prem deployments for labs and police, and, long term, a multi-grid reference-data network built on our own low-cost logging stations.

**Ask.** We are raising a pre-seed round or non-dilutive grant funding to reach validated multi-grid coverage, 10 design partners and a first peer-reviewed validation study (§9).

---

## 2. Product line

| # | Product | Who | What | Status |
|---|---|---|---|---|
| 1 | **Gridprint Web (free)** | OSINT, journalists, curious public | In-browser analysis. Files never leave the device. Covers the grids and months we host, with a shareable result chart. | Live for GB, October 2026 |
| 2 | **Gridprint Pro (report credits)** | Forensic experts, litigation support, newsroom desks | A signed PDF/JSON report covering the method, engine and reference version hashes, confidence statement, limitations, ENF trace export for independent re-analysis, and chain-of-custody fields. Includes the full GB archive back to 2020. | To build (Q1) |
| 3 | **Gridprint API** | Deepfake-detection vendors, platforms, insurer claims systems | Submit an extracted ENF trace, not raw audio, for privacy. Returns dating and continuity results. Batch and webhook support. | To build (Q2) |
| 4 | **Gridprint Enterprise / On-prem** | Police DME units, accredited labs, insurers | Offline install, air-gapped reference updates, validation pack for ISO/IEC 17025 scopes, audit logs. | To build (Q3) |
| 5 | **Gridprint Station Network** | Internal; later sold as data | Low-cost, GNSS-timed mains-frequency loggers hosted by partners, to create reference data where none is public (US interconnections first). This uses the founder's embedded and sensor background. | Prototype (Q2–Q3) |

---

## 3. Pricing hypotheses (to be tested with design partners)

| Offer | Hypothesis | Anchor / rationale |
|---|---|---|
| Web | Free. Limited to recent months per grid and a watermark on shared charts. | Must beat free open-source tools ([competitors.md §2.5](competitors.md)) |
| Pro report | **$150–$400 per report**, or packs (10 for $1,500). Newsroom and non-profit discount of 50%. | Published human authentication fees run to [$3,500 per recording](https://www.creativeforensic.com/agreement.html) and [$175–$450/hr](https://expertinstitute.com/expert-witness/audio-forensics). A report that saves 1–2 expert hours is worth this. |
| Pro seat | $99–$199 per month, including N credits | Typical prosumer forensic SaaS **[Assumption]** |
| API | **$0.50–$2.00 per analysed minute**, with volume tiers and a minimum annual commitment for partners | Resemble lists synthetic-audio detection at about $0.015–$0.035 per second, or $0.90–$2.10 per minute ([Resemble pricing](https://www.resemble.ai/pricing/)). ENF is a complementary signal, so we price at or below that. |
| Enterprise / on-prem | **$15k–$60k per year** per site, plus reference-data subscription per grid | Forensic suites are quote-only ([Amped](https://www.g2.com/products/amped-authenticate/pricing)). To be validated. |
| Reference data licence | $5k–$25k per grid per year for labs and vendors | No public benchmark found. To be validated. |

**Pricing experiments.** Run a Van Westendorp survey with each design partner, test willingness to pay on a real case report, and track conversion from free to Pro credit.

---

## 4. Go-to-market: the first 10 design partners

**Goal by month 6:** 10 design partners under NDA, each running at least 3 real cases through Gridprint, with written feedback on accuracy, report usefulness and willingness to pay.

| Slots | Segment | Target profiles (titles) | Offer | What we learn |
|---|---|---|---|---|
| 3 | Newsroom verification / OSINT | Head of Verification, OSINT Editor (e.g. BBC Verify, AFP, Bellingcat-community researchers) | Free Pro for 6 months. Co-authored methodology note. | Hum hit-rate on real leaked media. Explainability needs. |
| 3 | Independent forensic audio/video experts and small labs (US and UK) | Forensic Audio Examiner, Lab Director | Free reports for 6 months in exchange for blind re-analysis of closed cases | Error rate on casework. Report format the expert will sign. |
| 2 | Insurer SIU / counter-fraud | Head of Claims Fraud, SIU Director | Paid pilot at a nominal fee, or free retro-study on closed claims | Fraction of claims media with usable ENF. Procurement path. |
| 1 | Academic validation partner | Media-forensics faculty (e.g. [NCMF, CU Denver](https://artsandmedia.ucdenver.edu/cam-areas-of-study/national-center-for-media-forensics/about-the-national-center-for-media-forensics)) | Data, code access, co-authorship | Independent validation and a publication path |
| 1 | Detection-platform vendor | VP Product or Research Lead at a deepfake-detection company | API sandbox | Whether ENF adds lift as a signal. Integration requirements. |

**Channels:**
- **Founder-led outreach.** See outreach.md: personalised, no attachments, ask for 15 minutes.
- **Conferences.** AAFS, AES Audio Forensics, Global Fact, and OSINT community events. Present the method and the benchmark, never inflated claims.
- **Content.** A public, reproducible benchmark page, and a "how ENF works" explainer.
- **Credibility first.** Publish error rates and limitations prominently. This is our wedge against vendor claims that are not independently validated.

**Rules:**
- Never ask anyone to upload evidence to us. The free app is client-side.
- No partner names in public materials without written consent.
- Track every case outcome, including failures.

---

## 5. 12-month roadmap (December 2026 – November 2027)

| Quarter | Milestones | Exit criteria |
|---|---|---|
| **Q1 (Dec–Feb)** | Publish the completed ENF-WHU real-world validation (45/50 dated, 0 confidently wrong, 0/20 no-hum recordings dated). Repeat it with a month-scale search space, and on a real edited-recording set. GB archive 2020 to present. Pro report v1 with hashes, limitations and trace export. Sign the first 3 design partners. | Public validation page with confusion matrix. 3 signed partners. |
| **Q2 (Mar–May)** | Continental Europe reference, via open data ([KIT database](https://arxiv.org/pdf/2006.01771)) and/or a partnership (e.g. gridradar, competitor or partner). US: approach FNET/GridEye ([UTK](https://fnetgrideye.utk.edu/)). Station-network prototype (5 loggers). API beta. | 2 or more grids live. 6 partners. First paid pilot. |
| **Q3 (Jun–Aug)** | US Eastern Interconnection reference from stations and/or partnership. **Video flicker:** take the existing synthetic research prototype (`engine/video.js`, `bench/video.mjs`) onto real camera footage, building on published rolling-shutter work ([UMD, Su et al. 2014](https://www.mast.umd.edu/files/paper_ENF/conf_paper11_ICIP14.pdf)), with a freedom-to-operate review. On-prem build. Submit the validation paper with the academic partner. | 10 partners. Paper submitted. Video success rate measured on a real dataset. |
| **Q4 (Sep–Nov)** | Validation pack designed for adoption into labs' ISO/IEC 17025 scopes. Decide whether to pursue our own accreditation, which only makes sense if we run casework. Cut-detection floor below 15 s. First enterprise contract. **Decision gate:** data-infrastructure path versus niche forensic-tool path (see market.md §3). | 1 or more enterprise contracts. Gate decision documented. |

**Accreditation note.** ISO/IEC 17025 accreditation applies to *laboratories*, not software. Our realistic route is:

1. Make Gridprint easy for accredited labs to validate within their own scope.
2. Accredit our own casework service only if demand justifies it.

In England and Wales, FSR Code compliance requires more than accreditation alone ([CPS](https://www.cps.gov.uk/node/22324)).

---

## 6. Team and hiring

**Today:** the founder, whose background is embedded systems, sensors and computer vision. These map directly to the station network, signal extraction and video flicker. The engine and app are built.

**Hires (sequenced to funding):**

| When | Role | Why |
|---|---|---|
| First hire | **Forensic audio scientist / validation lead.** Ideally an experienced examiner with expert-witness experience. | Credibility, validation design and report language courts accept. The biggest gap today. |
| Months 3–6 | Full-stack / data engineer | Reference-data ingestion, API, on-prem packaging |
| Months 6–9 | Founding GTM (forensics or insurance background) | Partner management, enterprise sales |
| Advisors | A media-forensics academic, a UK practitioner familiar with the FSR Code, a US litigator experienced with Daubert, and a power-systems / PMU expert | Admissibility, validation and data access |

---

## 7. Risks and mitigations

| Risk | Why it matters | Mitigation |
|---|---|---|
| **Reference-data access** | No open 1-second data for many grids. North America has no open, continuous per-second archive ([Open ENF](https://www.npmjs.org/package/openenf)), apart from short academic campaigns ([KIT OSF](https://osf.io/by5hu/)). Licence terms may forbid resale. | Partnerships (FNET/GridEye, TSOs, academic archives). Our own GNSS-timed station network. Check each licence (e.g. NESO Open Data Licence) before commercial use. |
| **Accuracy in the wild** | Synthetic benchmarks overstate real performance. Many recordings carry no usable hum. | Publish real-world validation (ENF-WHU, then partner casework). Report hum-present rates honestly. Refuse rather than guess: the engine already returns "weak" verdicts and out-of-database refusals. |
| **False positives (wrong date or spurious cut)** | A false match could harm someone in court. This is the most serious risk. | Calibrated confidence. Conservative thresholds. Mandatory limitations section. Exportable trace so an independent expert can re-analyse. Never market a result as certain (per [SWGDE](https://www.swgde.org/wp-content/uploads/2023/11/2018-09-20-SWGDE-Best-Practices-for-Digital-Aud.pdf)). Indemnity and professional liability insurance. |
| **Misuse of "no ENF" as proof of a fake** | Absence of hum is common in genuine recordings. | Product copy and reports state this explicitly. No "fake detector" marketing. |
| **Adversarial spoofing** | A sophisticated forger could inject a plausible hum. | Research multi-harmonic consistency and intra-grid location checks. Disclose this as a known limitation. |
| **Legal and admissibility** | Daubert/Frye/CrimPD challenges, and proposed FRE 707 for machine output ([Proskauer](https://www.proskauer.com/blog/machine-generated-evidence-challenges-the-federal-rules-inside-the-contested-proposed-federal-rule-of-evidence-707)). | Peer-reviewed publication, version-locked engine and data, validation packs, expert-in-the-loop positioning. |
| **Privacy and evidence handling** | Clients cannot share evidence with a startup. | Client-side processing by default. The API accepts ENF traces, not audio. On-prem option. |
| **Competition** | gridradar in Europe. Detection vendors could add ENF. | Win on data breadth, transparent validation and price. Partner where possible. |
| **Small market** | Standalone ENF may be a niche ([market.md §3](market.md)) | The Q4 (months 10–12) decision gate. Keep burn low. Non-dilutive funding first. |
| **Founder conflicts** | Founder's other commitments | Keep company work off any employer's time, equipment and data, and confirm IP ownership early. |

---

## 8. Metrics we will report (and nothing else)

- Real-world validation: correct-date rate, wrong-date rate, refusal rate, and cut detection precision and recall. Each comes with its dataset and an independent-or-internal label.
- Grids and years covered.
- Design partners signed and cases run.
- Paid conversions and revenue, with zero reported as zero.

---

## 9. Funding ask (framing)

- **Stage:** pre-seed. We have no revenue and no traction to claim. We are raising on the technical work, the published benchmark and the plan above.
- **Use of funds (about 18 months):**
  - forensic scientist hire and engineer hire, about 60%
  - reference data (station hardware, data licences), about 15%
  - validation study and publication, conferences, legal (admissibility and IP review, entity setup), about 15%
  - contingency, about 10%
- **Amount:** sized to the hires above. We will set a figure after the first 3 design-partner conversations rather than invent one now. A rough working range is $0.75M–$1.5M **[Assumption, to be refined]**.
- **Non-dilutive first:** forensic-science and small-business research programmes (e.g. US NIJ research grants, NSF SBIR/STTR, Innovate UK). Eligibility and amounts are to be confirmed per programme.
- **Milestones this money buys:**
  1. published real-world validation
  2. 3 or more grids live
  3. 10 design partners
  4. first enterprise contract
  5. the data-infrastructure versus niche decision, made with evidence

---

## Sources

All sources are cited inline in this document, [market.md](market.md) and [competitors.md](competitors.md).
