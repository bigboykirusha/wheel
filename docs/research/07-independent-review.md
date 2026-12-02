# 07 — Independent Principal Review of Phase 0 Research

> **Reviewer role:** Independent Principal Product Architect / critical reviewer.
> **Scope:** Docs `README`, `01`–`06`, `feature-parity-matrix.md`, and the evidence screenshots under `evidence/`.
> **Method:** I read every document. I checked the key claims against the screenshots (live campaign desktop and mobile, the Re'Me promo card, the form/consent editor, sectors/stock, and Lead Detail). I recomputed the WCAG contrast math. I spot-checked the legal and integration claims that drive decisions against public sources (НК РФ Art. 217(28), 152-FZ Art. 9 as amended by 156-FZ, 38-FZ Art. 9, the Metrica offline-conversion window, FAS guidance on ad marking, and SQNS product features). I did not use subagents: the critical findings were narrow enough to verify directly, which was cheaper than sending them out.
> **Guardrail:** No stack, architecture or visual design is chosen here.

---

## 1. Research Readiness Assessment

### 1.1 What is solid (keep it, do not redo it)

| Area | Assessment |
| :--- | :--- |
| GameLead functional reverse-engineering | **Strong.** Editor limits, weights/stock/pool behavior, server-predetermined outcome, anti-repeat, expiry, the Telegram payload, the webhook spec and Lead Detail are all evidenced. The screenshots I checked match the claims (e.g. [lead detail](./evidence/gamelead-leads-analytics/02-lead-detail-telegram-delivered.png), [sectors/stock](./evidence/gamelead-editor/04-sectors-stock-and-timer.png), [bundled consent](./evidence/gamelead-editor/06-form-fields-and-consents.png)). |
| Live Re'Me campaign defects | **Confirmed.** Cobalt-blue wheel, GameLead watermark, three upside-down labels, truncated bundled consent and the right-edge pointer clip are all visible in [desktop](./evidence/reme-clinic/05-live-campaign-desktop.png) and [mobile](./evidence/reme-clinic/06-live-campaign-mobile-clipped.png). |
| Brand palette and contrast math | **Correct.** Every ratio in `01` §2.3 recomputes exactly (e.g. `#CFB87C`/white 1.94, `#7B6F4B`/white 4.98, `#D6CCA6`/`#CFB87C` 1.21). |
| Regulatory anchors | **Correct in direction.** The rule that PDn consent must be separate from other documents has applied since 01.09.2025 (156-FZ). The Metrica offline-conversion window really is 21 days. RF localization of primary PDn storage is correctly stated. |
| SaaS bloat triage | **Sound.** Excluding billing, multi-tenancy, templates, the 5×10 rule engine and unused connectors is correct. |

### 1.2 Where the self-assessment is overstated

| Domain | README claim | Independent assessment | Reason |
| :--- | :---: | :---: | :--- |
| GameLead mechanics | 98% / High | **~95% / High** | Fair. The remaining gaps really are server internals. |
| Re'Me website, brand and campaign | 100% / High | **Visual: High · Operational: Low** | Re'Me's *own GameLead admin* was never inspected. All authenticated tests ran on a researcher `Демо` account (#15406). Re'Me's real weights, stock, code mode, anti-repeat settings, integrations, lead volume and outstanding codes are unknown. |
| Clinic workflows (`01` §4, `04` §4) | Implicitly verified | **Unverified hypotheses** | There is no stakeholder interview and no evidence tag. Statements such as "reception works on shared Windows PCs with SQNS + VoIP", "books 14–45 days later" and the 6-state voucher lifecycle are inference, written up as fact. |
| Legal/tax conclusions | High | **Medium** | Several conclusions are overstated or misapplied (see §2.3). |
| SQNS | High | **Medium–Low** | Only the API was assessed. SQNS's *native checkout features* (certificates, bonuses, discounts), which are where reception actually works, were missed (see §2.2). |

**Bottom line:** the research is **sufficient to specify *what GameLead does and where it fails***. It is **not yet sufficient to specify *how Re'Me will operate the replacement***. The weak points are the redemption system of record, the prize vehicle, business goals and volumes, and staff workflow. These are the inputs that shape the core domain model.

---

## 2. Critical Gaps and Recommended Corrections

Severity: **S1** = blocks a correct domain model or carries legal exposure · **S2** = materially changes scope or UX · **S3** = correctness fix to the docs.

### 2.1 Business baseline and goals — S1

- **No product objective or KPI is defined.** It is unclear whether the wheel exists to acquire *new* patients or to reactivate existing ones. The site claims 92% returning patients (`01` §1). That choice decides eligibility rules (new-only?), the value of an SQNS client lookup, prize sizing and success metrics.
- **No volume baseline** (spins, leads or redemptions per month; mobile share; channel split). Without it, the anti-abuse strength (OTP or not), the alerting design and the reliability targets have nothing to be tuned against.
- **No prize economics.** "Подарок гарантирован каждому" ([promo card](./evidence/reme-clinic/02-reme-promo-wheel-card.png)) means every spin is a liability. There is no model of expected discount cost per spin, redemption rate, or outstanding-voucher liability, and no request to report on it.
- **Correction:** add a one-page *Business Baseline* from the owner/marketer: the objective, 2–3 KPIs, current volumes, prize budget per campaign, and target launch date.

### 2.2 Redemption system of record is undecided and its framing is incomplete — S1

- The research builds a full redemption ledger inside the Wheel Admin because the SQNS *API* has no certificate endpoints (`04` §1.2). It never checks how a discount is actually **applied at SQNS checkout**. SQNS has a native gift-certificate module (nominal, expiry, statuses "Используется/Использован/Просрочен", write-off at payment) and a loyalty bonus account. Re'Me already advertises "1 бонус = 1 рубль" (`01` §1).
- **Risk:** reception applies the discount in SQNS *and* must separately mark it redeemed in the Wheel Admin. Dual entry means forgotten marks, double use and reconciliation drift. This is the most likely real-world failure of the proposed design, and it is unaddressed.
- **Missed zero-integration option:** pre-create SQNS certificates or promo identifiers and load their numbers into the wheel's code pool (the GameLead pool pattern). Redemption then happens natively in SQNS. Whether this works depends on SQNS bulk-creation and numbering support, which needs checking.
- **Correction:** add an "SQNS checkout reality check" to the open questions. Ask how reception applies a promo discount today, whether certificates/bonuses can be created in bulk or with custom numbers, and what reception will realistically click per patient. Then decide the system of record (§3, PD-3).

### 2.3 Legal and tax conclusions are overstated or misapplied — S1 (decision-shaping)

| Research claim | Issue | Correction |
| :--- | :--- | :--- |
| ">4,000 ₽ certificate → **35% НДФЛ**" (`06` §3.1, `04` §2.3) | NDFL at 35% applies **only to the amount above 4,000 ₽ per person per calendar year** (Art. 217(28) + 224(2)). For a 6,000 ₽ prize that is 35% of 2,000 ₽. The real burden is the **tax-agent duty**: the clinic must track cumulative prize value per person and report it. That could force collecting identifying data (full name, DOB/INN) far beyond the marketing perimeter. | Restate the risk accurately. Treat it as a *data-scope* question, not just a cost question. |
| "Discount promo voucher = **0% НДФЛ**" | Not settled. Characterizing a won discount as income or not is interpretive and depends on the terms. | Mark as a `[LAWYER]` question. The product must support configurable offer types **without encoding a legal conclusion**. |
| "Gift certificate → **ЗОЗПП cash-out / no-expiry**" | Cash-refund and expiry disputes mostly concern *purchased* certificates. A free promotional prize is a different case. | Downgrade to a lawyer question. Do not let this alone drive the framing. |
| "38-FZ **Art. 9** requires rules/prize counts" | Art. 9 governs stimulating events **conditional on a purchase**. A free spin may fall outside it. However, misstating prize counts or terms *if published* is still misleading advertising under Art. 5. | Ask the lawyer to classify the mechanic (рекламная игра vs стимулирующая лотерея / 138-FZ) before defining the required rules content. |
| "ERID if BELLARTI co-funded" | ERID lives on the **ad creative** (posts, banners), not on the landing wheel. FAS treats content on own resources as generally exempt unless it artificially singles out a product or is promoted. | Remove ERID from the wheel's offer-terms model (`PRZ-05`). Note it as a marketing-ops concern for distribution posts. |
| 38-FZ Art. 24 "≥5% contraindications warning" | Correctly identified. It is the hardest mobile layout constraint. | Keep. Confirm with the lawyer how it applies to a game screen versus the ad that leads to it. |

**Correction:** convert `D-02` and `D-06` into a **single consolidated lawyer brief** that lists questions rather than conclusions.

### 2.4 Prize integrity gaps — S1

1. **Post-spin capture conflicts with integrity.** The matrix recommends a pre/post-spin toggle as a conversion upgrade (`FRM-01`). If the outcome is revealed before identity is captured, a user can reload until a 6,000 ₽ result appears and only then submit. Post-spin is only safe if the outcome is bound to a server session or device *before* reveal, is non-repeatable, and holds stock under a reservation TTL. This interaction is not documented anywhere.
2. **Weighted odds vs equal-sized wedges.** The research calls a `stock = 0` wedge "deceptive" but ignores the general case. A 6,000 ₽ wedge drawn at 1/6 of the wheel with 1% probability is the same issue at lower intensity. The policy on odds/prize-count disclosure and visual honesty must be decided as one rule, not as a depleted-stock special case.
3. **"No-win / re-spin" sector vs "guaranteed gift".** Offering a no-win sector (`PRZ-01`) contradicts the clinic's published promise. The guarantee must be an enforced campaign-level invariant whenever it is advertised.
4. **Config changes on a live campaign.** There is no rule for editing weights, stock or terms while a campaign is active. Each issued voucher needs a **terms snapshot** (offer, eligibility, expiry, rules version) so disputes are judged against what the patient saw. Weight and stock edits must be audited, because an insider "rigging" a tier must be detectable.
5. **Insider abuse.** Staff spinning with friends' or family numbers, and staff redeeming their own entries, are not covered. At minimum: audit config changes, separate the issuing and redeeming identities where feasible, and track redemptions by staff.
6. **Sandbox leakage.** Test Mode vouchers (`ED-01`) must be impossible to redeem and must be excluded from analytics. This is not stated.
7. **Animation honesty.** The server-directed landing should not simulate deliberate near-misses. This is a one-line rule, but it should be explicit for a medical brand.

### 2.5 Voucher lifecycle model conflates concerns — S2

- `Contacted` and `Booked` are **lead follow-up / CRM states**, not states of the entitlement. Mixing them into one state machine (`04` §4) makes reception update statuses that have no bearing on whether the discount is valid.
- `Redeemed → Booked` "rollback for contraindication" is semantically wrong. Contraindications are found at consultation, *before* the discount is consumed. A real rollback means a payment reversal or refund.
- **Correction:** model two orthogonal concepts. (a) **Entitlement**: Issued → Redeemed | Expired | Voided, plus audited un-redeem and extension. (b) **Optional lead follow-up status** for the marketer. Which states staff must touch depends on PD-3. Validate the minimum number of clicks with reception before specifying more.

### 2.6 Critical runtime edge cases not captured — S2

| Edge case | Why it matters |
| :--- | :--- |
| **Lost response after the server commits a win** (network drop, double tap, refresh) | The user retries and gets "Вы уже крутили колесо" *without ever seeing the prize*. Spins must be idempotent and replay the original result to the same participant. `06` only notes the GameLead tab-close case as unverified. |
| **Expiry boundary semantics** | "Valid through 14 Dec" must mean an explicit inclusive 23:59:59 MSK, consistent across the wheel, rules, reception lookup and voucher. This is a frequent source of disputes. |
| **Campaign ends or pauses mid-form** | Define the outcome for in-flight submissions. |
| **Self-service code recovery** (`FRM-04`) | Recovery by phone without verification discloses codes and whether a person participated to anyone who types a number. Either drop it (if phone lookup at reception makes the code secondary) or gate it via a verified channel. |
| **Cross-campaign and eligibility rules** | One prize per person per campaign versus across campaigns; new-vs-existing patients; minimum age for participation and procedures. Only phone dedup within a campaign is covered. |
| **Prize types** | The research assumes fixed-₽ nominals. The site already runs `%` discounts (Morpheus8 10%) and free services ("45 минут массажа за 0 рублей") ([promo card](./evidence/reme-clinic/02-reme-promo-wheel-card.png)). Loyalty bonuses and gift products (Tilda Store) are plausible too. The prize model needs a type taxonomy and non-stacking rules, including against loyalty bonuses. |
| **Third-party phone entry** | Entering someone else's number creates PDn and a "consent" from a non-subject. This is a stronger argument for verification or reception-side identity matching than fake-phone farming. Note: phone-bound redemption checked against the patient's SQNS card at the visit is a cheap control that makes OTP optional. |

### 2.7 Data protection and operations — S2

- **Cookie consent propagation (evidenced, missed).** `reme-clinic.ru` shows a banner stating that analytics and ad services load *only with consent* ([promo card](./evidence/reme-clinic/02-reme-promo-wheel-card.png)). A wheel on a subdomain or iframe that fires Metrica/VK goals (`INT-03`) must honor the same consent state. This directly affects the choice of distribution mode (`D-01`).
- **Processors and roles.** Hosting providers and developers who operate the system are PDn processors. That requires a written processing instruction (Art. 6(3) 152-FZ) and a defined retention period and withdrawal/DSAR procedure. Only RKN registry status is mentioned.
- **Operational ownership is undefined.** Nothing says who hosts in RF, who patches, monitors and restores, or what the RPO/RTO is for the voucher ledger, which is a financial liability record. There is no fallback when the wheel is down while printed QR codes and Tilda CTAs point at it. GameLead costs about 2.8–6k ₽/month all-in. The research should state the operating model the replacement assumes, without debating build-vs-buy.
- **Single alert channel.** PII-free Telegram alerts are the right privacy call, but there is no fallback channel (email or the admin inbox) if Telegram delivery degrades. Telegram reliability in RF is a live risk. The research also ignores the usability cost: an admin who currently calls leads straight from the alert would now need a mobile-usable portal login. The admin portal must therefore work on mobile.

### 2.8 Legacy cutover is missing — S2

- Codes already issued by the live GameLead campaign (valid through 14 Dec, possibly later for future campaigns) must still be honored after switchover. GameLead lead export is tier-locked (`LD-01`), and unpaid plans mask contacts. There is no plan for exporting outstanding codes, a parallel-run period, or how reception validates legacy codes.
- **Correction:** add a cutover section (export feasibility on Re'Me's actual tier, coexistence period, legacy code lookup).

### 2.9 Brand adaptation contradictions not resolved — S2

- **Three sources disagree.** The 2023 brandbook (sharp 1px hairlines, no blue) conflicts with the live site (rounded 20–25px cards and pills, cream `#F5EFE7`/`#EFE8D8`, espresso `#43392E`, none of which are in the brandbook) and with the clinic's own wheel artwork (gold with **lilac/violet** wedges). The research documents these but never states *which source governs digital surfaces*. Design will stall or diverge without this ruling.
- `#7B6F4B` on site cream `#F5EFE7` is **4.36:1**: it fails AA for body text on the site's own card colour. The audit only checked against white.
- **Font.** The site already serves `Al-Nxt` webfont files. Confirm the licence covers an additional subdomain or app, and whether PDF embedding is needed at all (see the MVP note on Consent PDF below).

### 2.10 SaaS creep inside "Clinic Upgrade" — S2

Several upgrades reintroduce the complexity the triage set out to remove, without evidence of need for one clinic. Recommend deferring them unless discovery shows demand:

- Undo/redo **and** version rollback **and** draft/publish **and** a 6-state campaign lifecycle. A terms snapshot plus draft/active/ended likely covers it.
- A drag-and-drop form builder. Re'Me uses 3 fields.
- Generated Consent PDF via Typst. The legal need is an **immutable consent record** (text, version hash, timestamp, IP, UA). A PDF can be rendered on demand later.
- A generic HMAC webhook (no consumer identified), a MAX adapter, kiosk mode, a browser QR scanner, and A/B or holdout testing.

### 2.11 Documentation corrections — S3

1. `README` treats `D-01`–`D-07` as gating design, while `06` §4 calls the same items "non-blocking". **They are blocking for the domain model** (D-02, D-03, D-05 and D-07 especially).
2. RBAC is classed "Essential Core" in `04` §3 but "Clinic Upgrade" in `AUTH-02`. Sector range is "2–8+" in `04` but "2–12" in `PRZ-01`. Align them.
3. The test campaign "#15406 retained active for future verification" sits on a `Демо` plan paid until **08.12.2026** (visible in screenshots), so it will lapse. Also, a public synthetic campaign and a bound Telegram chat ID should be deactivated once no longer needed.
4. The Telegram client receipt is user-attested, with no screenshot of the Telegram client. That is acceptable, but tag it as such.
5. GameLead's `Купил` status plus `Сумма сделки` is a crude redemption proxy. "Zero redemption tracking" is slightly overstated, though the conclusion (no lock, no audit) stands.

---

## 3. Product Decisions That Must Be Resolved

These consolidate and re-scope `D-01`–`D-07`. **PD-1 to PD-5 block the domain model**; the rest block design or architecture details.

| ID | Decision | Options and notes | Owner |
| :---: | :--- | :--- | :--- |
| **PD-1** | Business objective, audience and KPIs | New-patient acquisition vs reactivation; target volumes; prize budget/liability ceiling; launch date. | Owner |
| **PD-2** | Prize vehicle and legal framing | Discount voucher / promotional certificate / SQNS-native certificate / loyalty bonuses. Supported prize types (₽, %, free service, product). Whether the tax-agent duty applies and what PII it forces. | Owner + lawyer |
| **PD-3** | Redemption system of record | (a) Wheel ledger plus manual discount in SQNS, (b) SQNS-native certificates fed into the wheel's pool, (c) hybrid. Decide the minimum reception clicks per patient. | Owner + reception lead |
| **PD-4** | Binding, transfer and eligibility | Phone-bound vs transferable; new-only vs all patients; one per campaign vs per period; minimum age; non-stacking with promos and loyalty bonuses. | Owner + marketer |
| **PD-5** | Capture timing and integrity model | Pre-spin only, or post-spin with server-bound outcome and stock reservation. Verification: none / reception-side SQNS match / OTP for high tiers. | Marketer + architect |
| **PD-6** | Odds disclosure and visual honesty | Publish prize counts/odds in rules? Policy for depleted or low-weight wedges; enforced guaranteed-win invariant. | Lawyer + marketer |
| **PD-7** | Distribution mode and consent propagation | Subdomain / site modal / hybrid (`D-01`), *together with* how cookie-consent state reaches the wheel. | Marketer + architect |
| **PD-8** | Lead follow-up ownership and alerting | Who calls winners and how fast; PII-free alert content; fallback channel; mobile admin access. | Owner + admin staff |
| **PD-9** | Operating model | RF hosting, maintainer, support hours, RPO/RTO for the voucher ledger, budget relative to the GameLead baseline. | Owner |
| **PD-10** | Digital brand governance | Which source wins for digital (brandbook vs live site vs campaign artwork); font licence scope. | Owner + designer |
| **PD-11** | Legacy cutover | Export of outstanding GameLead codes, parallel run, legacy validation at reception. | Marketer |

---

## 4. Recommended Priorities for Phase 1

**Track A — Close blocking inputs (short, time-boxed; do first)**
1. **Stakeholder discovery:** one session each with the owner, the marketer, and the reception lead/administrator. Output: Business Baseline (PD-1), observed reception checkout flow, lead follow-up practice (PD-8).
2. **Access audit:** read-only review of Re'Me's **actual** GameLead admin (config, volumes, integrations, outstanding codes, export feasibility). Output: baseline metrics plus a cutover input (PD-11).
3. **SQNS checkout check:** how discounts, certificates and bonuses are applied today; bulk-creation options; API tariff. Output: PD-3.
4. **Consolidated lawyer brief:** framing/tax and resulting PII scope, mechanic classification, odds/prize-count disclosure, contraindication placement, consent texts, processor arrangements. Output: PD-2, PD-6, consent copy.

**Track B — Product specification (can start in parallel on the stable parts)**
5. **Core domain spec:** campaign → prize (typed) → spin → entitlement (with terms snapshot) → redemption, with explicit invariants: atomic allocation, idempotent spin replay, enforced guarantee/fallback, audited config changes, sandbox isolation.
6. **Staff workflows** validated with reception: lookup → validate → redeem / un-redeem / extend, keeping the minimum-click path primary.
7. **Non-functional requirements:** RF residency, retention and erasure, consent record, RBAC scopes, availability and RPO, alert fallback, cookie-consent compliance.
8. **MVP scope cut:** parity core plus the redemption flow plus compliance. Explicitly defer the items in §2.10.
9. **Acceptance test matrix:** phone paste/autofill, last-item concurrency, lost-response replay, expiry boundary (MSK), campaign end mid-form, depleted tier, sandbox voucher redemption attempt, mobile 360×640 with keyboard and legal surface.

**Track C — Design inputs (after PD-10)**
10. Digital brand governance ruling plus a mobile legal-surface budget prototype (wheel + form + two consents + contraindication warning at 360×640).

---

## 5. Verdict

### **CONDITIONAL GO**

- **GO** to start Phase 1 *product specification*. The GameLead parity understanding, defect catalogue, compliance anchors and bloat triage are reliable and well evidenced. Repeating that research would be wasted effort.
- **NO-GO** on freezing the domain model, the integration approach or the architecture until these gates close:

| Gate | Closes when |
| :---: | :--- |
| **G1** | Business Baseline (PD-1) is documented from owner input. |
| **G2** | Redemption system of record (PD-3) is decided after the SQNS checkout check. |
| **G3** | Lawyer has answered the framing/tax/PII-scope and mechanic-classification questions (PD-2, PD-6). |
| **G4** | Integrity model (PD-5) and eligibility/binding rules (PD-4) are decided. |
| **G5** | Re'Me's actual GameLead account has been audited for baseline and cutover (PD-11). |

These gates are small, mostly a few hours of stakeholder and lawyer time. Without them the specification would be built on inferred clinic operations, and the model would most likely fail at the reception desk rather than in the wheel.
