# Phase 0 — Product Reverse Engineering: GameLead Wheel of Fortune for Re'Me Clinic

> **Status:** Phase 0 Research Accepted & Reconciled in Phase 1 · **Guardrail:** Strictly research-only — no technology stack, final visual design, or final system architecture is committed here. Active product specification lives under [`../product/README.md`](../product/README.md).

---

## 1. Documentation Index (Single Source of Truth)

| Document | Owned Scope |
| :--- | :--- |
| [**`feature-parity-matrix.md`**](./feature-parity-matrix.md) | **Authoritative Feature Parity Matrix** updated to the 6-bucket Phase 1 scope taxonomy (`Essential` / `Valuable improvement` / `Simplify` / `Optional or deferred` / `Exclude` / `Requires owner decision`), separating verified GameLead behavior, limitations, proposed direction, and unresolved decisions. |
| [`01-reme-clinic-context-and-brand.md`](./01-reme-clinic-context-and-brand.md) | Re'Me Clinic website (`reme-clinic.ru`) passive audit, 2023 Brandbook extraction + WCAG contrast math (incl. `#7B6F4B` on `#F5EFE7` = `4.36:1` fail), live campaign `1cb47dd5...` teardown, provisional clinic workflow hypotheses, and Design Phase handoff constraints. |
| [`02-gamelead-editor-prizes-and-forms.md`](./02-gamelead-editor-prizes-and-forms.md) | GameLead dashboard IA, account model, Wheel Editor (`Виджет`), desktop/mobile preview, sectors/probabilities/stock/promo pools/timer, forms/consents/phone-mask bugs, and win screen. |
| [`03-gamelead-publishing-leads-analytics-and-runtime.md`](./03-gamelead-publishing-leads-analytics-and-runtime.md) | GameLead domain-gated publishing (`Установка`, `Тип виджета`, load conditions), all 15 integrations + Wave 3 live Telegram flow (`404983208`), webhook spec, leads/Consent PDF, analytics, server-authoritative runtime protocol, and compact tariff context. |
| [`04-integrations-privacy-and-clinic-workflows.md`](./04-integrations-privacy-and-clinic-workflows.md) | Reconciled integration research (Tilda, verified SQNS native checkout & booking hash deep-links, Telegram, MAX, Yandex Metrica `94949330`, VK Ads `3386239`), corrected privacy/legal/tax baselines (framed as lawyer questions where unsettled), orthogonal Entitlement vs. Lead Follow-up state models, and SaaS complexity triage. |
| [`05-competitive-patterns-and-oss-reuse.md`](./05-competitive-patterns-and-oss-reuse.md) | High-signal superior competitor UX/workflow patterns (Global + RU/CIS) and stack-agnostic permissively licensed OSS building blocks (licensing, health, traps, excluded libraries). |
| [`06-challenger-review-and-gaps.md`](./06-challenger-review-and-gaps.md) | Independent Phase 0 Challenger review, Wave 4 & Phase 1 reconciliation log, remaining non-blocking GameLead internals, and open clinic unknowns. |
| [`07-independent-review.md`](./07-independent-review.md) | Independent Principal Review of Phase 0 research (preserved verbatim for traceability; all confirmed S1/S2/S3 corrections reconciled across `README`, `04`, `06`, `feature-parity-matrix.md`, and `docs/product/`). |
| [`evidence/`](./evidence/) | **30 curated visual references** across `reme-clinic/`, `gamelead-editor/`, `gamelead-publishing-integrations/`, `gamelead-leads-analytics/`, and `gamelead-runtime/` (top-right dashboard account email redacted across all authenticated captures). |

---

## 2. Research Methodology & Evidence Standard

- **Zero-Impact Protocol:** Existing production campaign (`1cb47dd5d0c875f0887b8181e43cd78c`) and `reme-clinic.ru` were audited strictly read-only. All authenticated configuration, runtime, anti-repeat, expiry, and Telegram tests ran inside isolated test campaign **`[RESEARCH-TEST] Wheel Parity Audit` (`#15406`, researcher `Демо` account paid until `08.12.2026` — Re'Me's own production GameLead admin has not yet been inspected)**.
- **Evidence Tags:**
  - `[VERIFIED-UI]` — Observed directly in live browser UI + saved screenshot.
  - `[VERIFIED-RUNTIME]` — Observed directly in live HTTP/JSON payloads, DOM/JS bundles, or generated PDFs.
  - `[USER-ATTESTED]` — Confirmed directly by user paste/report (e.g., verbatim Telegram client message text in chat `404983208`).
  - `[VERIFIED-DOC]` — Verified from official vendor documentation or primary Russian legislation.
  - `[INFERRED / PROVISIONAL]` — Reasonable operational hypothesis not yet validated with clinic stakeholders.
  - `[NEEDS-ACCESS]` — Tier-locked, server-internal, or clinic-account data not yet inspected.
  - `[NEEDS-BUSINESS-DECISION]` / `[LAWYER]` — Requires owner or legal counsel sign-off before freezing disputed domain/compliance rules.

---

## 3. Reconciled Research Completeness Assessment

*(Updated after `07-independent-review.md` audit and Phase 1 SQNS/legal fact-checking.)*

| Research Domain | Coverage | Confidence | Reconciled Assessment |
| :--- | :---: | :---: | :--- |
| **GameLead Core Mechanics, Publishing, Runtime & Live Telegram** | ~95% | **High** | Editor limits (`2–8` sectors, `0–9999` weights, 5 pre-spin fields), runtime defects (`+7`/`8` mask truncation, mobile pointer clip), domain-gated triggers, `/faq/webhook`, Consent PDF, and end-to-end Telegram delivery (`404983208`: server `[VERIFIED-RUNTIME]`, client `[USER-ATTESTED]`) are solidly evidenced. Remaining gaps are server internals (`В резерве` TTL, concurrency) and paid-only analytics tiers (`[NEEDS-ACCESS]`). |
| **Re'Me Website, Brandbook & Live Production Campaign Visuals** | 100% Visual / Low Ops | **Visual: High · Ops: Low** | All 33 Brandbook pages, WCAG contrast ratios (including `#7B6F4B` on `#F5EFE7` = `4.36:1` fail), `reme-clinic.ru` passive audit, and live wheel defects are verified. **Gap:** Re'Me's *own* GameLead admin (real weights, volumes, active codes, export tier) is `[NEEDS-ACCESS]` (`PD-11`). |
| **Clinic Operations & Staff Workflows** | Provisional | **Low (Hypotheses)** | No stakeholder interview yet with Re'Me owner, marketer, or reception lead. Workflow descriptions in `01`/`04` are `[INFERRED / PROVISIONAL]` until validated via `PD-1`, `PD-3`, `PD-8`. |
| **SQNS Checkout, Online Booking & API** | ~85% | **Medium–High** | Official SQNS docs & live `app3.sqns.ru` (`orgid=15452`) bundle verified: **no bulk certificate import / no general promo-code pool / no API certificate endpoints**; hash-route service pre-selection (`#/combo/s{id}/e{id}`) & post-hash `utm_source` visit-comment rule verified. Live Re'Me checkout discount & bonus-stacking behavior remains `[NEEDS-ACCESS]` (`PD-3`). |
| **Privacy, Tax & Regulatory Anchors** | Verified Baselines | **High (Baselines) · Legal Sign-Off Pending** | Primary statutes verified (`156-FZ` separate PDn consent since `01.09.2025`, `НК РФ 217(28)/224(2)/226(5)` excess-only 35% & Feb 25 tax-agent notice, `38-FZ Art. 5/9/18.1/24(7)`, `FAS 821/23`). Interpretive choices (discount vs prize tax status, mechanic classification, ≥5% warning on own wheel) are framed cleanly as `[LAWYER]` questions, not hardcoded conclusions. |
| **Competitive UX & Permissively Licensed OSS Reuse** | ~95% | **High** | Superior patterns and permissive OSS options/traps (`Winwheel.js`, npm `xlsx`, `Alethia Next` commercial licensing, `zxing-wasm` CDN leak, CSV formula injection) verified without tech-stack lock-in. |

---

## 4. Consolidated Product Decisions Pointer

Phase 1 owner decisions have been finalized and recorded in one authoritative place: **[`docs/product/07-owner-decisions-questionnaire.md`](../product/07-owner-decisions-questionnaire.md)** (`DEC-01`–`DEC-14` confirmed baseline; `DEF-01`–`DEF-05` provisional defaults; `UR-1`–`UR-4` non-blocking clinic/legal/hosting/brand inputs to confirm during Phase 2 / Design / Pre-Launch).
