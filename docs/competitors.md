# Gridprint: competitive landscape

*Last researched: 26 November 2026. Prices are listed only where a vendor or a reputable third party publishes them. "Not public" means we could not find a figure. We do not guess.*

## 1. Summary

ENF (electric network frequency) analysis is a technique forensic scientists have known for about 20 years. It is not a new product category. The method was described in the peer-reviewed literature by 2005 ([Grigoras 2005, IJSLL 12(1), DOI 10.1558/sll.2005.12.1.63](https://api.equinoxpub.com/articles/525)). The UK Metropolitan Police lab has logged mains hum since about 2005 and has used it in casework ([BBC 2012, archived](https://gwern.net/doc/www/www.bbc.co.uk/b6836196ca269a542d2f4077be2e82aa4ac0cb26.html)). US and European working groups publish guidance on it ([SWGDE ENF discussion paper](https://www.swgde.org/documents/published-complete-listing/09-a-001-swgde-electric-network-frequency-discussion-paper/); [SWGDE 15-A-001 audio authentication, §4.4.8](https://www.swgde.org/wp-content/uploads/2023/11/2018-09-20-SWGDE-Best-Practices-for-Digital-Aud.pdf)).

The gap is not the science. It is access and packaging:

- **Reference data is siloed.** It sits inside police labs, university projects and a few vendors. Open ENF notes that public reference data for North America, China and Russia is unavailable ([Open ENF on npm](https://www.npmjs.org/package/openenf)).
- **Commercial ENF software is niche.** It is desktop and dongle-based, and prices are not public.
- **Well-funded "audio authenticity" startups solve a different problem.** They answer "is this voice synthetic?", not "when was this recorded, and was it edited?"

Gridprint's position is to be the accessible, browser-first, published-error-rate ENF dating and cut-detection service, and a reference-data network. It complements both forensic labs and deepfake detectors rather than replacing either.

## 2. Landscape by category

### 2.1 Government and police forensic labs (in-house ENF)

| Organisation | What they do | Commercial availability |
|---|---|---|
| **Metropolitan Police, Forensic Audio lab (London)** | Has logged GB mains frequency since about 2005 and used ENF to authenticate covert recordings in casework. Dr Alan Cooper described the result as "very, very strong evidence" ([BBC 2012](https://gwern.net/doc/www/www.bbc.co.uk/b6836196ca269a542d2f4077be2e82aa4ac0cb26.html); [The Register 2012](https://www.theregister.co.uk/2012/12/14/power_grid_audio_forensics/)). Reported as the first to automate ENF analysis. | In-house only. Not sold. |
| **Other national institutes (ENFSI members)** | ENFSI has published a framework for consistent ENF methodology ([cited in SWGDE ENF paper](https://www.swgde.org/wp-content/uploads/2023/11/2014-02-06-SWGDE-Electric-Network-Frequency-Discussion-Paper-v1-2.pdf)). Individual institutes keep their own databases. | Mostly in-house. We could not confirm details of any specific national institute's database. |

**Where Gridprint differs:** these labs are potential *customers and partners*, not competitors in the market sense. They need reference data for grids they don't log, second-opinion tooling, and throughput. Gridprint should never claim to replace an accredited examiner (see market.md, admissibility).

### 2.2 Academic groups

| Group | Focus | Notes |
|---|---|---|
| **National Center for Media Forensics (NCMF), CU Denver.** Director: Catalin Grigoras ([faculty page](https://artsandmedia.ucdenver.edu/cam-areas-of-study/national-center-for-media-forensics/faculty-staff/faculty-details)) | ENF databases for Denver and Las Vegas, with inter- and intra-grid variability tests ([AAFS 2013 B25](https://www.aafs.org/sites/default/files/media/documents/AAFS-2013-B25.pdf); [AAFS 2010 B16](https://www.aafs.org/sites/default/files/media/documents/AAFS-2010-B16.pdf)). Runs a master's programme in media forensics. | The leading US training source. A natural validation and accreditation partner. |
| **University of Maryland, Min Wu's group** | ENF from video via light flicker and rolling-shutter cameras. Won UMD Invention of the Year 2015 ([UMD ECE](https://ece.umd.edu/news/story/ece-professor-and-students-win-invention-of-the-year-award); [ICIP 2014 paper](https://www.mast.umd.edu/files/paper_ENF/conf_paper11_ICIP14.pdf)). Also intra-grid location work ([Maryland Today](https://today.umd.edu/fingerprints-power-b77da61f-8fee-4efe-9594-c5d82fe02567)). | Prior art for our video-flicker roadmap item. Patent landscape to be checked before shipping (e.g. [US 9,363,467](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/9363467)). |
| **University of Tennessee / ORNL, FNET/GridEye** | GPS-synchronised frequency disturbance recorders that plug into 120 V outlets across the US grid ([FNET/GridEye](https://fnetgrideye.utk.edu/); [ORNL](https://ornl.gov/content/grid-wide-performance-monitoring)). | Not a forensic product, but the most important potential US reference-data partner. Access is via an industry consortium. |
| **Wuhan University (ENF-WHU dataset)** | Public real-world recordings with mains references ([arXiv 2011.03414](https://arxiv.org/pdf/2011.03414); [GitHub](https://github.com/ghuawhu/ENF-WHU-Dataset)). | The benchmark we use for real-world validation. |
| **KIT and others (open European frequency data)** | An open database of synchronised grid-frequency measurements across European synchronous areas, 2017–2020 ([arXiv 2006.01771](https://arxiv.org/pdf/2006.01771)). | A possible historical reference for Continental Europe, with gaps. |

### 2.3 Commercial ENF tools and data

| Vendor | Product | Pricing (public?) | Notes |
|---|---|---|---|
| **OT-CONTACT** (Moscow address) | **ENF-EXPERT** extracts the ENF from audio or video and matches it against a database built with its own ENF-TRACKER hardware and ENF-SERVER ([product page](https://ot-contact.com/en/product/enf-expert/)). | Not public. Lifetime licence, USB dongle. | Desktop-only. Customers must build their own reference by deploying the vendor's hardware. A Russian supplier may be a procurement blocker for Western public-sector buyers. That is our inference, not a vendor statement. |
| **gridradar (Germany)** | Automated ENF analysis against its GNSS-synchronised measurement network in the Continental European (UCTE) area. It claims rough regional location estimates ([blog](https://gridradar.net/en/blog/post/electric-network-frequency-analysis-20)). | Not public. API login exists. | **The closest functional competitor for Continental Europe**, and also a possible data partner. It names no customers publicly. |
| **General forensic suites (e.g. Amped Software)** | Amped Authenticate is the reference tool for image and video authentication. It is sold on subscription, perpetual or floating licences ([Amped licensing](https://blog.ampedsoftware.com/2023/09/14/introducing-floating-licenses); [bundles](https://ampedsoftware.com/bundles)). | Not public ([G2](https://www.g2.com/products/amped-authenticate/pricing)). | We did not find ENF in Amped's public product material. Incumbent suites own the examiner's desktop, so integration or export into their workflow is more realistic than displacing them. |

### 2.4 Forensic audio service providers (human experts)

| Provider type | Published pricing found | Notes |
|---|---|---|
| Independent audio forensic experts (US) | One firm charges **$3,500 flat per recording** for audio authentication ([Creative Forensic Services](https://www.creativeforensic.com/agreement.html)). Directories put audio experts at **$175–$450 per hour**, and multimedia experts up to $750 per hour ([Expert Institute](https://expertinstitute.com/expert-witness/audio-forensics); [Expert Institute, Nevada listing](https://www.expertinstitute.com/expert-witness/audio-forensics/nevada/)). | These are individual published rates, not a market survey. |
| Established labs (e.g. Primeau Forensics, Michigan) | Not public ([service page](https://www.primeauforensics.com/forensic-audio-authentication/)). | We could not confirm that Primeau offers ENF specifically. |

**Where Gridprint differs:** experts sell judgement and testimony, and Gridprint sells a measurement. The expert is the channel. A $3,500 engagement can absorb a $100–$400 Gridprint report that saves several hours, but only if the report is reproducible and documented well enough for the expert to stand behind it.

### 2.5 Open-source ENF projects

| Project | Notes |
|---|---|
| [Open ENF](https://www.npmjs.org/package/openenf) | JS CLI, GPLv3. It describes itself as beta software and says it does not always return a result. |
| [libhum](https://www.github.com/RaphaelJ/libhum) | Python, LGPL-3.0, GPU-accelerated extraction and matching. |
| [hum_catcher](https://pypi.org/project/hum-catcher/) | Python CLI that matches against historical grid databases. |
| [borisnezlobin/enf](https://github.com/borisnezlobin/enf) | A personal project collecting European grid data. The author reports collaborating with Bellingcat's open-source team. |
| ENFormant | Listed as a Bellingcat-community ENF tool ([ecosyste.ms](https://awesome.ecosyste.ms/projects/github.com%2FCargoCultScientist%2FENFormant)). Maturity is unclear. |

**Where Gridprint differs:** these projects show OSINT demand exists. None of them, as far as we found, combines a curated multi-grid reference archive, published blind error rates, and court-oriented reporting. Open source is also our "free tier" competitor for technically skilled OSINT users, so the free web app must be at least as good as running these tools.

### 2.6 Deepfake and synthetic-audio detection startups (adjacent, well funded)

| Company | Funding (sourced) | What they detect | Pricing |
|---|---|---|---|
| **Pindrop** | $100M debt (Hercules Capital) in July 2024, plus about $218–235M equity, depending on source ([TechCrunch](https://techcrunch.com/2024/07/17/deepfake-detecting-firm-pindrop-lands-100m-loan-to-grow-its-offerings); [SecurityWeek](https://www.securityweek.com/pindrop-security-raises-100-million-to-expand-deepfake-detection-technology/)) | Call-centre voice fraud and synthetic voice | Enterprise, not public |
| **Reality Defender** | $33M Series A, expanded October 2024 ([Help Net Security](https://www.helpnetsecurity.com/2024/10/23/reality-defender-fundraising-33-million/)) | Multi-modal deepfakes, including real-time voice | Not public |
| **GetReal Security** (co-founder Hany Farid) | $17.5M Series A, March 2025 ([SecurityWeek](https://www.securityweek.com/getreal-security-raises-17-5-million-to-tackle-gen-ai-threats/)) | Forensic authentication of images, video and audio | Not public |
| **Resemble AI (Detect)** | Not researched | Synthetic speech | Public pricing page lists Detect audio rates around $0.015–$0.035 per second, with unlabelled tiers ([Resemble pricing](https://www.resemble.ai/pricing/)). A free non-commercial tier covers up to 2 minutes. |
| **Sensity** | Not researched | Deepfakes; markets "court-ready" reports | On request ([G2](https://www.g2.com/products/sensity-forensic-deepfake-detection/pricing)) |
| **Hiya** | Not researched | Real-time AI voice detection | Not captured. Its own Bellingcat-listed tool warns that false positives and negatives are likely ([Bellingcat toolkit](https://bellingcat.gitbook.io/toolkit/more/all-tools/hiya-deepfake-voice-detector)). |

**Where Gridprint differs:**

1. **A different question.** Detectors classify content as synthetic or real, usually with an ML model. Gridprint gives a time and continuity measurement against a physical reference, with an error rate that can be computed. That is closer to a Daubert-friendly measurement than an opaque classifier (see market.md).
2. **A complementary signal, not a deepfake detector.** A genuine indoor recording carries the hum and a fully synthetic one usually does not. But many genuine recordings carry no hum either: battery devices outdoors, or narrowband telephony that filters below 300 Hz. **"No ENF" is weak evidence and we must never market it as proof of a fake.** A planted hum could also in principle be faked by a skilled adversary, and our anti-spoofing story is not yet developed.
3. **A partnership angle.** Detection platforms want more independent signals. An ENF API is a plausible feature for them to license, which makes them potential channel partners and potential acquirers. It also means they could build ENF themselves if the reference data were easy to obtain. **Our moat has to be the data network and the validation record, not the algorithm.**

### 2.7 Content provenance (C2PA, Content Credentials)

- **What it is:** an open standard for cryptographically signed provenance manifests attached to media. Its scope includes audio ([C2PA spec](https://c2pa.org/specifications/specifications/2.0/specs/C2PA_Specification.html)). The Content Authenticity Initiative reported 5,000 members in 2025 ([CAI](https://contentauthenticity.org/blog/5000-members-building-momentum-for-a-more-trustworthy-digital-world)). TikTok joined the C2PA steering committee in 2026 ([C2PA](https://c2pa.org/c2pa-welcomes-tiktok-to-steering-committee/)).
- **Limits:** provenance only works when the capture device or tool signs at creation and the chain is preserved. Secondary sources say little real-world content carries C2PA data ([Wikipedia](https://en.wikipedia.org/wiki/Content_Authenticity_Initiative), a secondary source contested by the CAI's own account).
- **Where Gridprint differs:** C2PA is opt-in and forward-looking. ENF is passive and retroactive: it works on recordings made before anyone thought to sign them, including covert recordings, leaked audio and archive material. The two are complementary. A Gridprint report could be emitted as a C2PA assertion, and we should design for that.

## 3. Positioning matrix

| | Dates recording to the second | Detects edits and cuts | Needs nothing at capture time | Works on synthetic voice question | Public error rates | Self-serve price |
|---|---|---|---|---|---|---|
| Police lab ENF (in-house) | Yes | Yes | Yes | No | Rarely published | n/a |
| ENF-EXPERT / gridradar | Yes | Yes (ENF-EXPERT claims continuity) | Yes | No | Not found | No |
| Open-source ENF | Partially | Partially | Yes | No | No | Free |
| Deepfake detectors | No | Some | Yes | **Yes** | Vendor-reported | Some (Resemble) |
| C2PA | Yes, if signed | Yes, if signed | **No** | Partially | n/a | Free standard |
| **Gridprint (target)** | Yes (GB live, more grids planned) | Yes (cuts of 15 s or more today) | Yes | No | **Yes, published benchmark** | **Yes** |

## 4. Honest assessment of our current position

- **Strengths:**
  - Client-side processing, so evidence never leaves the user's machine.
  - A synthetic blind benchmark.
  - An internal real-world validation on ENF-WHU: 45 of 50 real recordings dated confidently, 0 confidently wrong, 0 of 20 no-hum recordings dated (bench/whu-results.json).
  - Fast whole-month search.
- **Weaknesses:**
  - One grid (GB) and one month of live reference.
  - No accreditation and no peer-reviewed publication.
  - No independent validation.
  - No customers.
  - Cut detection is limited to cuts of about 15 s or longer.
- **Biggest competitive threats:**
  - gridradar or a deepfake platform packages ENF for Europe first.
  - National labs decline to rely on a startup's reference data.
- **Opportunities:**
  - Being the first to publish transparent, reproducible error rates.
  - Building the cross-grid reference network that nobody sells openly, especially for the US, where open data is lacking.
