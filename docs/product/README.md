# Phase 1 — Final Product Definition & Functional Specification: Re'Me Clinic Wheel of Fortune

> **Status:** Phase 1 Consolidated & Ready for Approval Before **Phase 2 — Engineering Foundation**
> **Guardrail:** No technology stack, final architecture, visual design system, or application code is initialized here. Reconciled Phase 0 research lives under [`../research/README.md`](../research/README.md).

---

## 1. Product Direction & Confirmed Boundaries

Build a **polished, reusable, production-ready Wheel of Fortune platform tailored to Re'Me Clinic** — delivering full wheel-related functional parity with GameLead while elevating visual quality, mobile ergonomics, prize integrity, and clinic usability, without multi-tenant SaaS bloat or single-campaign rigidity.

| Confirmed Decision Area | Final Phase 1 Baseline |
| :--- | :--- |
| **Business Scope** | Single-clinic reusable platform for Re'Me Clinic supporting both **new and existing customers**; launches cleanly with a **new campaign** (no mandatory historical GameLead migration). Unknown clinic metrics (volumes, staff headcount, launch date) are explicitly left uninvented. |
| **Wheel Constructor** | **Genuinely flexible yet streamlined** campaign editor: configurable sectors/prizes/weights/stock, individual sector colors/labels/images, wheel & decorative styling, background colors/images, copy, configurable form fields, customizable result screen, logo & approved typography, curated Re'Me presets, live desktop/mobile preview, and 1-click clone + draft/publish. No arbitrary HTML/CSS, freeform pixel canvas, or complex DnD builders. |
| **Prizes & Integrity** | **3 core prize types** (`Fixed ₽ discount`, `% discount`, `Free service / gift`), configurable eligibility/expiry/transferability (`Phone-bound` default)/limits/non-stacking, honest exhausted-sector display (`Hide` or `Mark unavailable`), **pre-spin** contact capture, **no mandatory SMS initially**, server-authoritative CSPRNG draws, atomic stock, auto-generated unique codes first (static optional w/ phone lookup; CSV pools deferred), idempotent replay, and zero-DB test-spin preview. |
| **Distribution** | **Standalone branded campaign pages** on clinic subdomain (`wheel.reme-clinic.ru/c/<slug>`), direct links, SVG+PNG QR codes, social Meta/OG, and proper campaign attribution. The existing Tilda site can link to the campaign or opt in to the supplied popup and inline iframe snippets. Complex display triggers and Telegram/MAX Mini Apps are deferred. |
| **Notifications** | **Telegram notifications essential** — configurable content with **privacy-conscious defaults** (PII-free + direct link to authenticated lead detail; PII fields enabled only when explicitly approved), test notification, retries, and delivery log. No secondary channels, automation engines, or template builders. |
| **Redemption & SQNS** | Clinic reception workflow remains **unconfirmed** — preserve a clean, low-friction internal verification/redemption workflow without premature dual-entry commitments; convenient **SQNS online booking handoff** where useful; **medical records strictly out of scope**; advanced SQNS API optional/deferred. |
| **Roles, Audit & Analytics** | **2 primary roles** (`Administrator / Marketer` and `Reception`), **1 unified append-only audit log**, strong admin auth security evaluated in Phase 2, simplified analytics (funnel, prize distribution, attribution, redemption where available — no speculative financial liability/accounting). |

---

## 2. General Platform Capabilities vs. Re'Me Clinic Defaults

| Dimension | **General Platform Capability** (Configurable per Campaign) | **Re'Me Clinic Default Seed** |
| :--- | :--- | :--- |
| **Visuals & Brand** | Curated presets, per-sector colors/labels/icons, wheel/pointer/hub styling, bg color/image, logo slot, approved Cyrillic typography options. | Curated Re'Me warm-editorial preset (`RE'ME` wordmark, zero blue/casino visuals, zero third-party watermark). |
| **Prizes & Codes** | `2–12` sectors (`6–8` recommended), 3 prize types (`₽`, `%`, `Free service / gift`), relative weights (`1–9999`), finite or unlimited stock, `AUTO_GENERATED` unambiguous codes (optional `STATIC`), custom prefix. | `Guaranteed Prize = ON`, `6` sectors, prefix `REME-`, `single_use = true`, `stackable_with_other_promos = false`, `min_age = 18`, `Phone-bound`. |
| **Schedule & Expiry** | `starts_at` / `ends_at`, `FIXED_DATE` (`23:59:59.999`) or `RELATIVE_DAYS`, optional countdown. | Timezone locked to **`Europe/Moscow (UTC+3)`**, inclusive `23:59:59.999 МСК`. |
| **Forms & Consents** | Mandatory paste-safe E.164 phone, configurable curated fields, mandatory PDn checkbox and optional marketing consent on the issued certificate, pre-spin terms and contraindications warning. Analytics uses shared clinic-site consent. | `Телефон` (req, RU `+7`), `Имя` (req), optional `ваш @ник в MAX или Telegram`; `reme-clinic.ru` policy links; 38-FZ Art. 24(7) medical contraindications text (`ООО «РАЗВИТИЕ»`, ИНН `7728309333`, License `Л041-01137-77/00654513`). |
| **Channels & Handoff** | Canonical subdomain URL (`/c/:slug`) + SVG/PNG QR, Meta/OG, default + per-sector result CTA URL, consent-gated analytics IDs, configurable Telegram alerts. | Result CTA pre-filled for SQNS booking (`app3.sqns.ru/booking/booking?orgid=15452#/combo/...?utm_source=wheel_<slug>`); Yandex Metrica `94949330` & VK Ads `3386239`; PII-free Telegram alerts by default. |

---

## 3. Product Specification Index (Single Source of Truth)

| Document | Owned Scope |
| :--- | :--- |
| [`01-scope-and-feature-priorities.md`](./01-scope-and-feature-priorities.md) | Locked 6-bucket Scope Matrix (`Essential` / `Valuable improvement` / `Simplify` / `Optional or deferred` / `Exclude` / `Requires owner decision`), complexity reductions, Progressive Disclosure editor map, and stack-agnostic OSS reuse candidates. |
| [`02-information-architecture-and-screens.md`](./02-information-architecture-and-screens.md) | Information Architecture (Public Subdomain + Mobile-Usable Clinic Portal), 2-Role Permissions Matrix (`Administrator / Marketer` vs. `Reception`), complete Screen Inventory (`S-PUB-01`–`03`, `S-ADM-01`–`08`), and UI State Matrix. |
| [`03-functional-spec-and-acceptance-criteria.md`](./03-functional-spec-and-acceptance-criteria.md) | Functional requirements and testable acceptance criteria across campaigns, flexible wheel constructor, prizes, pre-spin forms/consents, issuance/redemption, leads, Telegram alerts, simplified analytics, responsiveness (`360×640`+), and WCAG 2.1 AA accessibility. |
| [`04-prize-integrity-business-rules-and-states.md`](./04-prize-integrity-business-rules-and-states.md) | Core Prize Integrity & Reliability invariants (`INV-1.1`..`INV-10.3`), 4-state Campaign + orthogonal Entitlement vs. optional Follow-up state diagrams, 3-type Prize Taxonomy, inclusive MSK expiry, unified audit trail, zero-DB preview/test-spin isolation, and 15 Acceptance Tests (`AT-01`..`AT-15`). |
| [`05-clinic-workflows-integrations-and-cutover.md`](./05-clinic-workflows-integrations-and-cutover.md) | Re'Me ecosystem boundaries (independent Tilda site, SQNS booking handoff vs. optional API, Telegram privacy-configurable alerts, Yandex Metrica & VK Ads + shared clinic-site consent), Redemption workflow evaluation (keeping options open until reception is observed), and Privacy/Security/Operational baselines. |
| [`06-design-and-brand-requirements.md`](./06-design-and-brand-requirements.md) | Brand inputs synthesis, 3-source brand conflict handoff, Customer-Facing vs. Admin UI separation, WCAG contrast guardrails, `Alethia Next` commercial licensing note, `360×640` mobile legal+cookie budget, and motion principles *(design system deferred to dedicated design phase)*. |
| [`07-owner-decisions-questionnaire.md`](./07-owner-decisions-questionnaire.md) | **Consolidated Decision Register** cleanly distinguishing Confirmed Owner Decisions, Recommended Provisional Defaults, Remaining Unresolved Business/Legal Inputs, and Explicitly Deferred/Excluded Features. |

---

## 4. Phase 2 Readiness Assessment (Engineering Foundation)

**Verdict: READY FOR PHASE 2 — ENGINEERING FOUNDATION** (no technical blocker prevents beginning Phase 2 once you approve this consolidated Phase 1 baseline).

| Category | Status | Details |
| :--- | :---: | :--- |
| **Core Product Scope & Domain Invariants** | **Locked** | Flexible wheel constructor, 3 prize types, pre-spin capture, standalone subdomain distribution, 2 roles, unified audit log, PII-conscious Telegram alerts, auto-generated unique codes, and zero-DB test spin are finalized. |
| **Genuine Architectural Blockers Before Phase 2** | **None** | All core data-model and system-boundary choices are resolved cleanly. |
| **Non-Blocking Inputs to Resolve During Phase 2 / Pre-Launch** | **4 Open Items** | 1. **Reception Redemption Confirmation (`UR-1`):** Confirm how reception applies discounts in SQNS today and whether simple internal redemption desk fits smoothly without duplicate work (preserve clean toggleable redemption module until verified).<br>2. **Short Lawyer Brief (`UR-2`):** Confirm >4,000 ₽ tax/PII framing, approved unbundled consent wording, 38-FZ contraindications placement on own subdomain, and whether PII in Telegram is ever needed.<br>3. **RF Hosting & Operating Owner (`UR-3`):** Confirm who owns the Russian hosting account & domain DNS (`wheel.reme-clinic.ru`).<br>4. **Digital Brand Governance & `Alethia Next` License (`UR-4`):** Resolve 3-source brand direction & commercial webfont license during the dedicated Design step. |

> **Next Phase Scope (`Phase 2 — Engineering Foundation`, not yet started):** Technology & library selection · Application architecture & repo structure · Database, API, security (incl. admin auth & proportionate anti-abuse) & integration design · RF hosting, deployment, backups & observability · Dev environment & tooling · Project-specific skills, subagents & persistent agent instructions · Coding conventions, quality gates, testing strategy (incl. isolated backend/Telegram E2E testing) & self-review practices · Implementation roadmap.
