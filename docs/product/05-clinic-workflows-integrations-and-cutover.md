# 05 — Clinic Workflows, Ecosystem Integrations & Security Baselines

> **Single Source of Truth** for Re'Me Clinic ecosystem boundaries (independent Tilda site, SQNS booking handoff vs. optional API, Telegram privacy-configurable alerts, Yandex Metrica & VK Ads + standalone cookie consent), Redemption Workflow evaluation (preserved cleanly pending reception confirmation), and Privacy/Security/Operational baselines. *(Historical GameLead migration is explicitly excluded: launch starts cleanly with a new campaign.)*

---

## 1. Confirmed Ecosystem Integration Boundaries

We integrate **only** where concrete clinic value exists — refusing speculative connectors and abstractions for deferred channels:

| Ecosystem Service | Final Phase 1 Classification | Confirmed Scope & Rationale |
| :--- | :--- | :--- |
| **Clinic Subdomain (`wheel.reme-clinic.ru/c/<slug>`)** | **`Essential`** | Primary distribution channel for website links, Telegram/MAX/VK posts, and printed QR posters. Keeps `.reme-clinic.ru` first-party trust & attribution with a standard link from Tilda. Optional T123 snippets provide popup and inline iframe placement. |
| **Telegram Notifications** | **`Essential`** | Primary staff alert channel, strictly decoupled from prize issuance. Supports **configurable content with privacy-conscious defaults** (PII-free summary + direct link to authenticated `/admin/leads/:opaqueId`; optional PII fields enabled only when explicitly approved), `Отправить тест`, automatic & manual retries, per-lead delivery status, and **in-app recent winners & failed-delivery visibility** so operations stay resilient if Telegram is degraded/restricted in RF (verify Bot API reachability from confirmed production host in `UR-3`). No secondary channels, paid proxies, automation engines, or template builders. |
| **Yandex Metrica (`94949330`) & VK Ads (`3386239`)** | **`Essential`** (consent-gated JS goals + first-party UTM) · **`Deferred`** (Offline/S2S) | Consent-gated funnel JS goals (`wheel_open`, `wheel_lead_submit`, `wheel_spin`, `sqns_booking_click`) paired with a compact standalone first-visit Cookie Consent bar + internal first-party UTM/Click-ID capture (immune to Metrica's 21-day offline drop-off). |
| **SQNS Online Booking Handoff (`app3.sqns.ru?orgid=15452`)** | **`Valuable improvement`** *(zero API coupling)* | Verified live on `app3.sqns.ru`: supports direct procedure/specialist pre-selection via `#/combo/s{id}/e{id}` & «Экспресс-запись» (`#/combo/c{slug}`), AND auto-writes `UTM:` into reception's `visit.comment` **when `utm_source` is placed after `#`**. Campaign default + per-sector result CTA override with zero medical-record exposure. |
| **SQNS REST API v2 (`crm2`/`crm3`)** | **`Optional / Deferred`** | Verified OpenAPI v2.1.0 exposes **zero** certificate, discount, bonus, or promo endpoints ([`../research/04`](../research/04-integrations-privacy-and-clinic-workflows.md) §1.2). Advanced SQNS integration remains optional unless a concrete need (e.g., automated new-patient check) emerges later. |
| **Telegram Mini App, MAX Mini App, Webhooks & Unused Connectors** | **`Deferred / Excluded`** | Zero speculative abstractions built for these channels in v1; MAX remains a simple optional `@ник` contact field on the form if enabled. |

---

## 2. Reception Redemption & SQNS Checkout Evaluation (`UR-1` — Unconfirmed Clinic Workflow)

Because Re'Me Clinic's internal reception workflow is **not yet confirmed**, we avoid premature implementation commitments or forcing duplicate data entry while preserving a clean, low-friction internal verification option:

| Option | Operational Mechanics | Trade-Offs | Phase 1 Stance |
| :--- | :--- | :--- | :--- |
| **Option A: Simple Internal Verification & Redemption Desk** (`/admin/redeem`) | Patient gives phone or unique code (or USB 2D scan) → staff checks frozen offer terms & clicks **`Погасить подарок`** (atomic 1-click lock) → applies discount in SQNS as usual. | Clean 323-FZ EHR isolation; stops double-use; zero SQNS API cost; supports multi-campaign lookup & audited exceptions. Risk: dual entry if reception forgets to click `Погасить`. | **Preserved as clean v1 capability** (decoupled from lead follow-up so it adds ≤2 clicks if used, and zero friction if unused). |
| **Option B: SQNS-Native Certificate Pool** | Pre-create SQNS certificates and import numbers into wheel pool. | Empirically blocked by SQNS design (no bulk import, 1-by-1 paid fiscal advances, no per-service rules, no API write endpoints). | **Not viable.** |
| **Option C: Simpler Operational Process (Booking Handoff + Leads Table Only)** | Reception relies purely on SQNS visit comments (`UTM: wheel_...`) + occasional phone check in Leads Directory without mandatory desk clicks. | Zero extra clicks at checkout, but cannot enforce single-use redemption locks centrally or measure verified redemptions. | **Supported naturally** (since redemption marking is decoupled from patient spinning & booking). |
| **Option D: Advanced SQNS API Integration** | Read-only client lookup (`GET /api/v2/client/phone/{phone}`) or visit webhook. | Still cannot write/redeem discounts in SQNS; adds API tariff, maintenance & 323-FZ boundary scope. | **Optional / Deferred** until justified. |

> **Action before implementation freeze (`UR-1`):** Observe/confirm reception's real 30-second SQNS checkout flow to decide whether `/admin/redeem` is used actively on every checkout (Option A) or kept lightweight/optional (Option C).

---

## 3. Standalone Distribution & Cookie-Consent Behavior

- **Independent Tilda Website:** `reme-clinic.ru` links via standard URL to `wheel.reme-clinic.ru/c/<slug>` (plus social bios, Telegram/MAX/VK posts, and printed SVG/PNG QR codes). The clinic can add attribution forwarding, a popup, or an inline iframe using the supplied T123 snippets. See the [Tilda runbook](../operations/deployment-and-tilda-runbook.md).
- **Standalone First-Visit Cookie Consent Bar:** Direct visitors from Telegram/MAX/VK/QR have never seen `reme-clinic.ru`'s cookie banner. `S-PUB-01` checks for any shared `.reme-clinic.ru` consent cookie and, if absent, displays a compact non-obstructive Cookie Consent bar. Declining/ignoring cookies suppresses only `mc.yandex.ru` (`94949330`) and `top-fwz1.mail.ru` (`3386239`) — never blocking spinning, `recovery_token`, or internal first-party UTM capture.

---

## 4. Privacy, Security & Operational Reliability Baselines

### 4.1 Marketing-vs-Medical Perimeter & Privacy
- **Strict Medical Records Isolation:** Store strictly promotional lead & entitlement records. Never store diagnoses, medical history, clinical visit notes, or EHR IDs.
- **RF Data Residency & Processors:** Host primary database, backups, logs, and observability inside the **Russian Federation** (23-FZ / Art. 18(5) 152-FZ); document written processor instructions (Art. 6(3) 152-FZ) and explicit retention periods (`UR-2`, `UR-3`).
- **Unbundled 152-FZ / 38-FZ Consents & Erasure:** Two separate unchecked checkboxes (156-FZ); immutable `consent_snapshot` + on-demand printable HTML proof; `Administrator / Marketer` DSAR PII erasure auto-voiding open `ISSUED` vouchers and clearing `canonical_phone` while preserving anonymized counts.
- **Telegram Privacy Discipline:** Default to **PII-free** notifications linking straight to authenticated `/admin/leads/:opaqueId`; personal data fields in Telegram are disabled by default and enabled only when explicitly approved and legally appropriate.

### 4.2 Security & Operational Resilience (Detailed Design in Phase 2)
- **Authentication & Access Control:** 2 primary roles (`Administrator / Marketer` and `Reception`), non-enumerable opaque lead IDs, unified append-only `AuditLog`. Simplification MUST NOT compromise administrator security — Phase 2 evaluates strong password hashing, brute-force lockout, secure session management, and recommended MFA/2FA for admin accounts.
- **Proportionate Anti-Abuse:** Never represent an unverified phone number as proof of identity; Phase 2 designs proportionate rate limiting, honeypots, RF-safe bot defenses, and clinic-IP allowlisting without premature SMS OTP.
- **Input, Media & Export Hardening:** TLS everywhere; atomic DB transactions; canonical E.164 phone validation; CSV/XLSX formula-injection escaping (`=`, `+`, `-`, `@`, `\t`, `\r`); EXIF-stripped raster uploads (raw SVG banned); PII-redacted application logs.
- **Availability, Backups & Maintenance Fallback:** Automated encrypted backups, health monitoring, isolated backend/Telegram E2E testability (no standalone sandbox platform), and a **branded static Maintenance Fallback page** (clinic phone `+7 499 372 27 97` + SQNS booking link) so live QR posters and links stay graceful during maintenance.
