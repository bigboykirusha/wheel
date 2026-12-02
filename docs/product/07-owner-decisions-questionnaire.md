# 07 — Consolidated Decision Register (Phase 1 Final)

> **Single Source of Truth** recording all **Confirmed Owner Decisions**, **Recommended Provisional Defaults**, **Remaining Unresolved Business/Legal Inputs** (non-blocking for Phase 2 start), and **Explicitly Deferred / Excluded Functionality**. Replaces the earlier draft questionnaire while preserving full traceability to Phase 0 `PD-1`–`PD-11`.

---

## 1. Confirmed Owner Decisions (Locked Phase 1 Baseline)

| ID | Orig. Ref | Decision | Confirmed Direction |
| :---: | :---: | :--- | :--- |
| **`DEC-01`** | `PD-1` | **Product Type & Audience** | Reusable single-clinic platform for Re'Me Clinic (not commercial multi-tenant SaaS); supports campaigns targeting both **new and existing customers** (configurable per campaign). Unknown volumes, staff headcount, and launch date remain uninvented. |
| **`DEC-02`** | `PD-11` | **GameLead Launch & Migration** | Launch cleanly with a **new campaign**. **No mandatory historical migration** of GameLead campaigns, leads, or issued certificates. |
| **`DEC-03`** | `PD-2` | **Core Prize Types** | Streamlined to **3 core prize types**: Fixed monetary discount (`₽`), Percentage discount (`%`), and Free service / gift. |
| **`DEC-04`** | `PD-4` | **Prize Rules & Transferability** | Configurable eligibility, inclusive MSK expiration, participation limits, non-stacking rules, and transferability — **`Phone-bound` by default** (honestly treated as matching friction, **never** as cryptographic identity proof). |
| **`DEC-05`** | `PD-5` | **Capture Timing & Verification** | **Contact capture before spinning (`Pre-spin` only)**; **no mandatory SMS verification initially**; server-authoritative CSPRNG draws, atomic stock, duplicate protection, interrupted-session recovery, and proportionate anti-abuse evaluated in Phase 2. |
| **`DEC-06`** | `PD-6` | **Exhausted-Prize Display** | Configurable honest behavior per campaign: **hide exhausted sector** (`AUTO_HIDE` w/ safe `|E| == 1` fallback) OR **explicitly mark unavailable** (`MARK_DEPLETED` `"Разобран"`). |
| **`DEC-07`** | `PD-7` | **Publishing & Tilda Independence** | **Standalone branded campaign pages** on clinic subdomain (`wheel.reme-clinic.ru/c/<slug>`), direct links, SVG+PNG QR, social Meta/OG, consent-gated attribution. The Tilda site links to the campaign and may use the Phase 5 optional T123 popup or inline iframe. Complex displays and TG/MAX Mini Apps are deferred. |
| **`DEC-08`** | `PD-8` | **Telegram Notifications** | **Essential**, with **configurable content and privacy-conscious defaults** (PII-free + direct link to authenticated lead detail; PII fields enabled only when explicitly approved), delivery reliability, retries, delivery log, and test notifications. No extra channels, automation engines, or template builders. |
| **`DEC-09`** | `ED-01`–`05` | **Flexible Wheel Constructor** | **Genuinely flexible yet streamlined** constructor (NOT a single rigid template): sectors, prizes, weights, inventory, individual sector colors/labels/images, wheel & decorative styling, background colors/images, copy, configurable form fields, customizable result screen, logo & approved typography, curated Re'Me presets, live desktop/mobile preview, clone & draft/publish via progressive disclosure. No arbitrary HTML/CSS, freeform pixel canvas, or complex DnD builders. |
| **`DEC-10`** | `AUTH-01/02` | **Roles, Auth & Audit Simplification** | **2 primary roles** (`Administrator / Marketer` and `Reception`) + **1 unified append-only `AuditLog`**. Admin auth security evaluated independently in Phase 2 (simplification never compromises admin security). |
| **`DEC-11`** | `PRZ-04` | **Prize Code Modes** | Prioritize **automatically generated unique codes** (`AUTO_GENERATED`); **defer TXT/CSV coupon pool imports**; support optional `STATIC` codes strictly without compromising individual redemption integrity (phone lookup + opaque-token QR). |
| **`DEC-12`** | `ANL-01`, `ED-01` | **Analytics & Test-Spin Simplification** | Meaningful analytics only (campaign funnel, prize distribution, attribution, redemption where available — **no speculative financial liability `₽` / accounting**). Simple **zero-DB preview & test-spin mode** (`TEST-0000`, zero stock/lead/pixel impact) + isolated backend/Telegram E2E testing (no standalone sandbox platform). |
| **`DEC-13`** | `PD-3` | **SQNS & Medical Isolation** | Convenient **SQNS online booking handoff** where useful; **strict isolation from medical records (EHR)**; advanced SQNS API optional/deferred; preserve simple internal verification/redemption option without premature duplicate-work commitments while reception workflow remains unconfirmed. |
| **`DEC-14`** | `PD-10` | **Design Direction** | Preserve Brandbook, `reme-clinic.ru`, and competitive inputs; premium brand expression for patients vs. clarity/usability for staff; resolve brand inconsistencies during the dedicated Design step (do not finalize design system yet). |

---

## 2. Recommended Provisional Defaults (Safe Engineering Assumptions — Changeable via Config)

| ID | Provisional Default in Specification | Easily Adjustable? |
| :---: | :--- | :---: |
| **`DEF-01`** | Telegram alerts default to **PII-free** (`Campaign + Prize + MSK Time + direct link to /admin/leads/:opaqueId`), with explicit admin toggle if PII inclusion is ever legally approved. | Yes (single setting) |
| **`DEF-02`** | Default exhausted-sector setting = `MARK_DEPLETED` (`"Разобран"`), with `AUTO_HIDE` toggle available per campaign. | Yes (per campaign) |
| **`DEF-03`** | Canonical standalone URL pattern = `wheel.reme-clinic.ru/c/<slug>` (reserving `/admin` and system paths). | Yes (Phase 2 routing) |
| **`DEF-04`** | Default legal consent proof = immutable `consent_snapshot` + on-demand browser-printable HTML proof view (avoiding heavy server PDF engines unless lawyer mandates signed PDFs). | Yes (export layer) |
| **`DEF-05`** | Default SQNS booking handoff = `app3.sqns.ru/booking/booking?orgid=15452#/combo/...?utm_source=wheel_<slug>` (campaign default + per-sector override). | Yes (URL field) |

---

## 3. Unresolved Business, Legal & Operational Inputs (Non-Blocking for Phase 2 Start)

None of the items below block starting **Phase 2 — Engineering Foundation**, though they should be confirmed before production launch (or before freezing the visual design system for `UR-4`):

| ID | Unresolved Input | Why It Matters | Target Resolution Window |
| :---: | :--- | :--- | :--- |
| **`UR-1`** | **Actual Clinic Reception & Redemption Workflow** *(incl. SQNS discount/bonus stacking & staff callback owner)* | Confirms whether `/admin/redeem` is actively clicked at every checkout or kept optional/lightweight, and whether `Reception` needs single-record callback view from Telegram links. *(Do not invent reception workflow before observing it.)* | During Phase 2 / Pre-Launch |
| **`UR-2`** | **Short 5-Point Legal & Privacy Brief (Clinic Lawyer)** | Confirms: (1) >4,000 ₽ discount vs. prize tax/PII scope (`НК РФ 217(28)/224(2)/226(5)`), (2) `Правила акции` minimum wording (`38-FZ Art. 5/9`), (3) ≥5% medical contraindications applicability on own subdomain (`38-FZ Art. 24(7)`), (4) verbatim unbundled consent checkbox texts (`156-FZ`) & printable-proof acceptability, (5) ООО «РАЗВИТИЕ» RKN registry / retention period / processor instruction & Telegram alert privacy stance. | Parallel during Phase 2 / Before Launch |
| **`UR-3`** | **Zero-Cost RF Hosting Availability, DNS & Backup Expectations** | **Hard constraint: zero additional recurring costs (no paid fallback approved).** Confirms whether Re'Me Clinic / owner already has an RF Linux server/hosting account, who owns `wheel.reme-clinic.ru` DNS, and verifies Telegram Bot API reachability from that host. *(Remains unresolved until confirmed; does not block local development.)* | Before Production Provisioning |
| **`UR-4`** | **Digital Brand Governance & `Alethia Next` License** | Resolves 3-source visual inconsistencies (2023 Brandbook vs. `reme-clinic.ru` vs. seasonal artwork) and verifies whether Re'Me's commercial `Alethia Next` webfont license covers `wheel.reme-clinic.ru`. | Dedicated Design Step |

---

## 4. Explicitly Deferred & Excluded Functionality *(NOT a Mandatory Backlog)*

Items below are **excluded or deferred** unless a concrete clinic requirement emerges — **zero speculative abstractions** will be built for them in Phase 2:

- **Excluded:** Multi-tenancy, subscriptions, billing, tariffs, unpaid PII masking · Historical GameLead campaign/lead/certificate migration · Complex RBAC builders & enterprise SSO · Arbitrary HTML/CSS, freeform pixel canvas, complex DnD builders, 55 SMB templates, 59 baked wheel PNGs · No-form giveaway mode, repeating attempt button, blind mystery wheel · Unused CRM/ESP connectors (Google Sheets, 1C:Fitness, Unisender, Dashamail, Roistat, VK Mini App/DM, Push, amoCRM, Bitrix24, native mobile bridges) · Speculative financial liability `₽` / accounting reporting · 7×6 heatmaps & 7-day site paths · Casino audio · Unauthenticated phone-lookup code recovery · Wheel-embedded `ERID` · Zero-weight fake jackpots & near-misses.
- **Deferred (only if concrete demand emerges):** Advanced Tilda display triggers · Telegram Mini App & MAX Mini App · TXT/CSV coupon pool imports · Post-spin capture & SMS/Flash-call OTP · Advanced SQNS API integration · External webhooks · Secondary notification channels, winner emails, automated expiry reminders & template builders · A/B testing & holdout groups · Advanced version history & full undo/redo · Scheduled Winning Moments / daily caps · Metrica Offline / VK S2S uploads · Camera QR scanner & lobby kiosk auto-reset · Non-guaranteed `NO_WIN`/`RE_SPIN` sectors.
