# Gridprint: market analysis

*Last researched: 26 November 2026. Every number below is either cited, with a URL, or labelled **[Assumption]** with the reasoning shown. Third-party market-research figures vary widely in scope and are mostly paywalled, so treat them as context, not as our addressable market.*

## 1. The core claim we are selling, and where it physically works

Gridprint answers two questions about a recording:

1. *When was it made?*
2. *Is it continuous, or was something cut out?*

It answers them by matching the mains hum against official grid-frequency records. The method is well established (see §4).

Market fit depends on physics, so we state the limits up front:

- **Good fit.** Recordings made indoors near mains power or mains-powered equipment, and video under mains lighting (flicker; roadmap). Examples: covert recordings, interviews, meetings, CCTV, voicemail captured on a mains-powered recorder, and leaked audio from rooms.
- **Poor fit.**
  - Narrowband telephony and many VoIP codecs, which filter out frequencies below about 300 Hz.
  - Battery devices used outdoors.
  - Heavily denoised or re-encoded social-media audio.
  - Recordings from grids for which we hold no reference.
- **Coverage today.** One grid (Great Britain) and one month (October 2026). NESO publishes GB 1-second frequency data openly from January 2020 ([NESO data portal](https://www.neso.energy/data-portal/system-frequency-data)), so extending GB backwards is a data-engineering task. Other grids are not.

This means "audio authenticity" market-size numbers grossly overstate what ENF can address. The sizing below is deliberately bottom-up.

## 2. Segments

### 2.1 Newsroom verification and OSINT

- **Who:** Verification desks (e.g. BBC Verify, Reuters, AFP), fact-checking organisations, and investigative OSINT groups.
- **Count:** The Duke Reporters' Lab counted **437 active fact-checking projects** worldwide as of June 2026 ([Duke Reporters' Lab 2026 census](https://reporterslab.org/latest-news/); [Editor & Publisher](https://www.editorandpublisher.com/stories/2026-census-fact-checking-losses-continue-amid-funding-pressure-but-most-projects-persist,262121)). The census also reports funding pressure: more projects closed than opened in 2025.
- **Buyer titles:** Head of Verification, OSINT Editor, Investigations Editor, Standards Editor, Head of Newsgathering Technology.
- **Need:** Fast, explainable dating of leaked audio and video. They also need a "show your working" chart they can publish.
- **Willingness to pay:** Low and budget-constrained. The segment matters more for credibility and case studies than for revenue.
- **Open-source competition:** Free tools exist ([competitors.md §2.5](competitors.md)).

### 2.2 Legal and forensic services

- **Who:** Independent forensic audio and video experts, litigation-support firms, and law firms (criminal defence, family, employment, civil fraud).
- **Prices today:** Published authentication fees include **$3,500 flat per recording** ([Creative Forensic Services](https://www.creativeforensic.com/agreement.html)) and audio-expert rates of **$175–$450 per hour** ([Expert Institute](https://expertinstitute.com/expert-witness/audio-forensics)).
- **Buyer titles:**
  - Forensic Audio/Video Examiner
  - Principal, Digital Forensics
  - Litigation Support Manager
  - eDiscovery Director
  - for law firms, the instructing partner, though usually via an expert
- **Need:** Reference data for the claimed date and grid, a reproducible method, and an exportable report the expert can review and adopt.
- **Willingness to pay:** Medium per case. The expert is the channel, not the end user.

### 2.3 Insurance claims fraud

- **Who:** Special Investigation Units (SIUs) and counter-fraud teams at P&C and life insurers, plus claims-investigation outsourcers.
- **Context:**
  - The Coalition Against Insurance Fraud estimates US insurance fraud at **$308.6B a year** ([CAIF 2022 report](https://insurancefraud.org/wp-content/uploads/The-Impact-of-Insurance-Fraud-on-the-U.S.-Economy-Report-2022-8.26.2022.pdf)). That estimate is disputed on methodology ([Rutgers CRR critique](https://crr.rutgers.edu/wp-content/uploads/sites/22/Misinformation-About-Insurance-Fraud-11-2024.pdf)).
  - Allianz UK reported a **300% rise** in doctored images, video and documents in claims between 2021–22 and 2022–23 ([Express & Star / PA, May 2024](https://www.expressandstar.com/news/uk-news/2024/05/02/insurers-warn-about-fake-and-manipulated-images-being-used-in-claims/)).
  - Zurich UK's head of claims fraud says manipulated media is most prevalent in motor claims ([Zurich UK](https://www.zurich.co.uk/news-and-insight/insurance-must-prepare-for-a-rise-in-deepfake-ai-fraud)).
  - Pindrop reports a 475% rise in synthetic voice attacks at insurers in 2024. That figure is vendor-reported ([Pindrop 2025 report](https://www.pindrop.com/wp-content/uploads/2025/07/Voice-Intelligence-and-Security-Report-Report-June-2025.pdf); [BenefitsPRO](https://www.benefitspro.com/2025/06/23/insurance-companies-experienced-an-increase-in-ai-driven-fraud-attacks-in-2024)).
- **Buyer titles:** Head of Claims Fraud, Counter Fraud Manager, SIU Director, Head of Financial Crime, Claims Innovation Lead.
- **Fit caveat:** Most claims fraud involves photos and documents, which ENF cannot help with. The ENF-relevant slice is narrower:
  - recorded statements
  - dashcam and CCTV video under mains light (video roadmap)
  - audio and video submitted as proof of time ("the leak started at 3 a.m.")
- **Willingness to pay:** Medium-high per case. Insurers buy through enterprise procurement and vendor-risk review.

### 2.4 Law enforcement

- **Who:** Digital and multimedia forensic units in police forces and national agencies.
- **Count:**
  - **US:** 17,541 state and local law enforcement agencies as of June 2018 ([BJS CSLLEA 2018](https://bjs.ojp.gov/library/publications/census-state-and-local-law-enforcement-agencies-2018-statistical-tables)). Most are small and send multimedia work to state labs or contractors.
  - **UK:** the Met has run ENF in-house since about 2005 ([BBC 2012](https://gwern.net/doc/www/www.bbc.co.uk/b6836196ca269a542d2f4077be2e82aa4ac0cb26.html)).
- **Buyer titles:** Head of Digital Forensics, Digital Forensic Unit Manager, Forensic Audio/Video Analyst, Quality Manager (accreditation), Procurement / Commercial lead.
- **Need:**
  - Reference data for grids and dates they do not log.
  - Throughput.
  - Validation documentation that fits their accreditation. In England and Wales, the Forensic Science Regulator's Code is statutory from 2 October 2023, and most listed activities require ISO/IEC 17025 accreditation ([FSR Code](https://www.gov.uk/government/publications/statutory-code-of-practice-for-forensic-science-activities); [CPS guidance](https://www.cps.gov.uk/node/22324)).
- **Willingness to pay:** Real but slow, with sales cycles of 12–24 months **[Assumption, typical of public-sector procurement]**. They want offline/on-prem deployment, and the free browser app's local-only processing helps here.

### 2.5 Trust and safety, and deepfake detection platforms

- **Who:** Platform integrity teams, and deepfake-detection vendors that could license ENF as an extra signal.
- **Context:**
  - The broad "deepfake AI" market is estimated at about **$0.85B in 2025** by two research firms ([MarketsandMarkets](https://www.marketsandmarkets.com/market-reports/deepfake-ai-market-256823035.html); [GMI](https://www.gminsights.com/industry-analysis/deepfake-ai-market)).
  - Technavio projects detector tools to grow by **$2.73B, 2024–2029** ([Technavio](https://www.technavio.com/report/ai-deepfake-detector-tool-market-industry-analysis)).
  - EU AI Act Article 50 deepfake-labelling duties have applied since **2 August 2026** ([Orrick](https://www.orrick.com/en/Insights/2026/08/EU-AI-Act-Transparency-Obligations-for-AI-Generated-Content-Article-50); [artificialintelligenceact.eu](https://artificialintelligenceact.eu/transparency-rules-article-50/)). That raises demand for provenance and authenticity tooling in Europe.
- **Buyer titles:** Trust & Safety Lead, Head of Integrity, Content Provenance Lead, and at vendors, VP Product or Head of Research Partnerships.
- **Fit caveat:** ENF does not detect synthetic voices. Its value is corroborating *genuine* recordings (a "positive authenticity" signal) and exposing edits. Platform-scale media is mostly compressed social video, where the hum is often destroyed. We would sell this as an API to detection vendors (B2B2B), not to platforms directly at first.

### 2.6 Enterprise compliance call recording

- **Who:** Regulated firms that must record communications. MiFID II, MAR and Dodd-Frank require recording of transaction-related communications ([Verint](https://www.verint.com/financial-compliance/enable-communication-compliance); [NICE](https://nice.com/blog/compliance-call-me-how-new-communication-modalities-complicate-compliance-2614)).
- **Market estimates:** Call-recording compliance software is estimated at **$1.6B (2026)** to **$3.2B (2025)** depending on scope ([Coherent Market Insights](https://www.coherentmarketinsights.com/blog/call-compliance-software-market-contact-governance-operation-4365); [Market Intelo](https://marketintelo.com/report/call-recording-compliance-software-market)).
- **Buyer titles:** Head of Communications Surveillance, Chief Compliance Officer, Head of Trade Surveillance, Recording Platform Owner.
- **Fit caveat: poor today.** Phone and VoIP audio usually lacks the mains hum. A possible future product is an on-prem "ENF witness" appliance, a mains-locked frequency logger that timestamps the recording system itself. That would depend on our embedded/sensor competence. **Deprioritised for the first 12 months.**

## 3. Sizing (bottom-up, serviceable within 3 years)

The figures here are **planning hypotheses, not forecasts**. We will replace each assumption with design-partner data.

| Segment | Units (source) | Penetration by year 3 **[Assumption]** | ACV **[Assumption]** | Serviceable revenue |
|---|---|---|---|---|
| Fact-checkers and OSINT | 437 projects ([Duke 2026](https://reporterslab.org/latest-news/)), plus about 50 large newsroom verification desks **[Assumption]** | 10% | $2,000 (Pro seats + credits) | ≈ $0.1M |
| Forensic experts and litigation support (US + UK) | About 1,000 practising audio/video authentication experts and small labs **[Assumption; to be validated via AAFS/AES directories]** | 10% | $3,000 (about 15 reports at $200) | ≈ $0.3M |
| Law enforcement DME units (US, UK, EU) | About 500 units that do multimedia authentication in-house **[Assumption; a small fraction of [17,541 US agencies](https://bjs.ojp.gov/library/publications/census-state-and-local-law-enforcement-agencies-2018-statistical-tables) plus national labs]** | 5% | $25,000 (on-prem + reference data) | ≈ $0.6M |
| Insurers' SIUs (US, UK, EU) | About 200 carriers with dedicated SIUs large enough to buy tools **[Assumption]** | 5% | $40,000 (API + case reports) | ≈ $0.4M |
| Detection-platform API licensing | About 15 funded vendors (e.g. [Pindrop](https://techcrunch.com/2024/07/17/deepfake-detecting-firm-pindrop-lands-100m-loan-to-grow-its-offerings), [Reality Defender](https://www.helpnetsecurity.com/2024/10/23/reality-defender-fundraising-33-million/), [GetReal](https://www.securityweek.com/getreal-security-raises-17-5-million-to-tackle-gen-ai-threats/)) **[Assumption]** | 2 deals | $75,000 | ≈ $0.15M |
| **Total, year-3 serviceable** | | | | **≈ $1.5M ARR** |

**What this tells us:**

- As a standalone ENF tool, the near-term market is **small**: low single-digit millions in ARR.
- A venture-scale outcome requires one or more of:
  1. **Multi-grid reference data** that becomes the default ENF data source licensed by labs, vendors and platforms, a data-infrastructure business.
  2. **Video flicker** with a commercially useful success rate in insurance and CCTV, which would greatly expand the addressable slice of claims media.
  3. **Bundling as a signal** inside the much larger authenticity and deepfake-detection market, through partnership or acquisition.
- A realistic alternative is a profitable niche business: a specialist forensic-data company. We should decide which path we are on at the Q4 decision gate, months 10–12 (see business-plan.md §5).

## 4. Evidence admissibility

Gridprint's output is meant to support expert evidence, not replace it. A court admits the testimony of a qualified expert who used the tool, not the tool itself. Legal analysis below is general background, not legal advice. Counsel should review it before any claims are made to customers.

### 4.1 United States

- **Federal and most states (Daubert / FRE 702).** Under *Daubert v. Merrell Dow* (1993), judges act as gatekeepers. They consider whether the technique can be and has been tested, peer review and publication, the known or potential error rate, standards controlling its operation, and general acceptance ([509 U.S. 579, Cornell LII](https://www.law.cornell.edu/supremecourt/text/509/579)).
  - FRE 702 was amended on 1 December 2023 to make clear that the proponent must show reliability by a preponderance of the evidence ([Duke Judicature, Capra](https://judicature.duke.edu/articles/the-2023-amendment-to-federal-rule-of-evidence-702-the-inside-story/); [DLA Piper](https://www.dlapiper.com/insights/publications/2023/11/federal-rule-of-evidence-702-amendments-take-effect)).
- **Frye states.** A minority of states still apply the *Frye* "general acceptance" test, or hybrids of it ([Frye standard overview](https://en.wikipedia.org/wiki/Frye_standard); [Expert Institute comparison](https://www.expertinstitute.com/resources/insights/daubert-vs-frye-navigating-the-standards-of-admissibility-for-expert-testimony/)). The state-by-state list must be checked with counsel because it changes.
  - Under Frye, the question is whether *ENF analysis* is generally accepted in the relevant community. The SWGDE best practices and the ENFSI framework support that ([SWGDE 15-A-001](https://www.swgde.org/wp-content/uploads/2023/11/2018-09-20-SWGDE-Best-Practices-for-Digital-Aud.pdf); [SWGDE ENF paper](https://www.swgde.org/wp-content/uploads/2023/11/2014-02-06-SWGDE-Electric-Network-Frequency-Discussion-Paper-v1-2.pdf)). Whether *Gridprint's specific implementation* is accepted is a separate, harder question.
- **Machine-generated evidence (proposed FRE 707).** A proposed new rule would apply Rule 702-type reliability scrutiny to machine-generated evidence offered without an expert. It was published for comment from August 2025 to February 2026, was being revised in 2026, and has not been adopted ([Proskauer](https://www.proskauer.com/blog/machine-generated-evidence-challenges-the-federal-rules-inside-the-contested-proposed-federal-rule-of-evidence-707); [MJLST](https://journals.law.umn.edu/mjlst/2026/01/26/proposed-rule-of-evidence-707-machine-experts)). This could raise the bar for any automated output. We should plan to meet 702-level documentation either way.
- **What Daubert means for the product:**
  1. Publish the method and an error-rate study on real recordings. Synthetic benchmarks are not enough.
  2. Version-lock the engine and the reference data, and hash both into every report.
  3. Provide confidence statements without absolute language. SWGDE explicitly advises avoiding wording that implies 100% certainty.
  4. Support independent re-analysis: an exportable ENF trace plus the reference slice.
  5. Seek peer-reviewed publication, ideally with an academic partner such as NCMF.

### 4.2 England and Wales

- **History.** The Met's forensic audio lab has logged mains frequency since about 2005 and used ENF to authenticate covert recordings in cases, including one reported by the BBC in 2012 ([BBC 2012, archived](https://gwern.net/doc/www/www.bbc.co.uk/b6836196ca269a542d2f4077be2e82aa4ac0cb26.html); [The Register](https://www.theregister.co.uk/2012/12/14/power_grid_audio_forensics/); [Popular Science](https://www.popsci.com/technology/article/2012-12/uk-police-record-7-years-background-noise-pinpoint-audio-crimes/)). The UK is the strongest precedent market for ENF evidence. We found no named appellate ruling on ENF admissibility specifically, and we do not claim one.
- **Reliability test.** The common-law requirement is that expert evidence be "sufficiently reliable to be admitted" (*R v Dlugosz* [2013] EWCA Crim 2) ([National Archives](https://caselaw.nationalarchives.gov.uk/ewca/crim/2013/2)). The Criminal Practice Directions list reliability factors, formerly CrimPD 19A and now in the Criminal Practice Directions 2023 §7 ([CPS expert evidence guidance](https://cps.gov.uk/legal-guidance/expert-evidence)).
- **Regulation.** The Forensic Science Regulator's statutory Code has applied since 2 October 2023. Most listed forensic activities require accreditation to standards such as ISO/IEC 17025, and accreditation alone is not sufficient for compliance ([FSR Code](https://www.gov.uk/government/publications/statutory-code-of-practice-for-forensic-science-activities); [CPS](https://www.cps.gov.uk/node/22324)).
- **What this means for the product:**
  - UK prosecution-side use will normally go through accredited providers.
  - Gridprint's route in is as a validated tool and data source *inside* accredited labs' scopes. We would supply validation packs (method description, validation data and results, limitations) that their quality managers can adopt.
  - Seeking our own ISO/IEC 17025 accreditation makes sense only if we decide to run a casework service.

### 4.3 Other

- **EU.** ENFSI working groups set best practice for member institutes. Their guidance is the reference for European labs. A Netherlands or Germany entry would go through those institutes.
- **Global.** The same pattern applies everywhere: courts admit experts, and experts need validated methods and reference data they can explain.

## 5. Key market risks

- **Hum availability.** If most real-world casework audio lacks a usable hum, the market shrinks further. The ENF-WHU validation measures accuracy *given* a hum: 45 of 50 real recordings were dated confidently, none was confidently wrong, and none of 20 no-hum recordings was dated (bench/whu-results.json, internal test). It does not measure how often casework audio *has* a hum. Design-partner case triage will. Industry hit rates are not published anywhere we found.
- **Reference-data access.** Outside GB, open 1-second data is patchy. Open ENF notes there is no public North American data ([Open ENF](https://www.npmjs.org/package/openenf)); apart from short academic campaigns ([KIT OSF](https://osf.io/by5hu/), a few days to weeks per site), there is no open, continuous per-second archive. US coverage likely needs FNET/GridEye partnership ([FNET](https://fnetgrideye.utk.edu/)) or our own logger network.
- **Budget pressure in newsrooms.** Fact-checker numbers are declining ([Duke 2026](https://reporterslab.org/latest-news/)).
- **Long public-sector cycles.** Law enforcement and accredited labs will be slow to adopt.
