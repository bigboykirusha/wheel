# 03 — Functional Specification & Testable Acceptance Criteria

> **Single Source of Truth** for end-to-end functional behavior, responsive & accessibility requirements, and testable acceptance criteria across every platform module. *(Core invariants `INV-1.1`..`INV-10.3` and tests `AT-01`..`AT-15` live authoritatively in [`04-prize-integrity-business-rules-and-states.md`](./04-prize-integrity-business-rules-and-states.md).)*

---

## 1. Campaign Creation, Editing, Preview, Testing & Publishing

### Functional Requirements
- **`FR-CMP-01` Campaign Creation & Duplication:** `Administrator / Marketer` creates a campaign from a curated Re'Me preset (canonical URL slug `wheel.reme-clinic.ru/c/<slug>`, reserving `/admin` and system prefixes; `Guaranteed Prize = ON`; `MSK` timezone; clinic legal links) OR duplicates any campaign via 1-click Clone (copies appearance, sectors/weights/offer terms, form config, result screen, and legal URLs into a fresh `Draft` with `issued_count = 0` and blank schedule dates).
- **`FR-CMP-02` Simple Draft / Save / Publish Workflow:**
  - Edits persist on `Сохранить` (with unsaved-changes guard).
  - `Опубликовать` validates all invariants (`2–12` active sectors, all active weights `>= 1`, `INV-6.2` guaranteed fallback if guaranteed, mandatory `Телефон` enabled, valid MSK schedule dates, required legal links & disclaimer present). Failing checks display an actionable inline checklist.
  - Campaign lifecycle uses **4 states** (`Draft → Active ↔ Paused → Ended`) + orthogonal `is_archived` flag.
- **`FR-CMP-03` Live Preview & Zero-DB Test Spin:**
  - Synchronized live preview toggles across `Desktop`, `Mobile 390×844`, and `Mobile 360×640` with a soft-keyboard safe-area guide.
  - **`Тестовый спин`** spins live inside the preview showing the patient result screen with the reserved code `TEST-0000` **without** writing to production DB, consuming inventory, firing Metrica/VK pixels, sending live staff alerts, or blocking tester phones (`INV-10.1`–`INV-10.3`).
- **`FR-CMP-04` Safe Live Edits:** Active campaigns permit safe live edits (weights, `stock_cap >= issued_count`, adding/soft-archiving sectors, visual/copy tweaks, end-date extension) with confirmation that edits apply only to future participants while historical entitlements preserve their frozen `terms_snapshot` (`INV-8.1`, `INV-8.2`).

### Acceptance Criteria
- `AC-CMP-01`: A non-technical staff member creates a visually polished seasonal campaign from a Re'Me preset or clone in ≤5 minutes without touching HTML/CSS or Tilda.
- `AC-CMP-02`: Navigating away from `/admin/campaigns/:id/edit` with unsaved edits prompts confirmation.
- `AC-CMP-03`: Publishing blocks with clear Russian errors when `Guaranteed Prize = ON` lacks an unlimited `AUTO_GENERATED`/`STATIC` sector or when any active sector has `weight = 0`.
- `AC-CMP-04`: Live edits append before/after diff + `actor_id` to unified `AuditLog` without mutating any previously issued entitlement's `terms_snapshot`.

---

## 2. Flexible Wheel Constructor, Prizes, Probabilities & Inventory

### Functional Requirements
- **`FR-WHL-01` Flexible Yet Guardrailed Visual Constructor:** Operators start from **curated Re'Me presets** and freely customize:
  - **Individual sector colors**, Short Wedge Labels (≤20 chars recommended, auto-flipped 180° upright on left half), Full Offer Titles, and optional sanitized sector icons/images (`PNG/JPG/WebP ≤5 MB`, EXIF stripped, raw SVG rejected).
  - **Wheel appearance & decorative elements** (rim/border styling, pointer style, center hub/monogram).
  - **Preset background colors and custom sanitized background images**.
  - **Headlines, descriptions, CTA button labels**, logo display/upload, and **approved Cyrillic typography** from the design system (with contrast guardrails).
  - *Explicit exclusions:* zero arbitrary HTML/CSS injection, zero manual `-1000..1000px` freeform positioning, zero complicated drag-and-drop canvas editors.
- **`FR-WHL-02` 3 Core Prize Types, Per-Sector Result CTA & Weights:** Each sector configures:
  - One of **3 core prize types** (`FIXED_DISCOUNT` [`₽`], `PERCENT_DISCOUNT` [`%`], `FREE_SERVICE_OR_GIFT`), optional `min_check_rub` & `eligible_services_text`.
  - Relative weight (`1–9999`) with live normalized `%`.
  - Stock (`Unlimited` or finite integer `>= 1`).
  - Code mode: **`AUTO_GENERATED` (default)** using unambiguous alphabet (`0/O/1/I/l` excluded, custom non-`TEST-` prefix), or optional **`STATIC`** (only where legitimate; resolved by phone at reception, never compromising individual redemption integrity).
  - Optional per-sector result-screen copy, image, and **SQNS booking CTA URL override**.
- **`FR-WHL-03` Schedule, Countdown & Exhausted-Prize Handling:** Explicit `Europe/Moscow` `starts_at`/`ends_at`, single branded countdown toggle, inclusive validity (`FIXED_DATE` or `RELATIVE_DAYS` ending `23:59:59.999 MSK`), automatic server-side probability rebalancing on depletion, deduplicated low-stock Telegram alert (resetting on replenishment), and configurable exhausted-sector display (`Mark unavailable "Разобран"` OR `Hide sector` with `|E| == 1` safe fallback, `INV-2.3`).

### Acceptance Criteria
- `AC-WHL-01`: Adding a new sector defaults to `weight = 10`, `stock = Unlimited`, `code_mode = AUTO_GENERATED`; sector count enforces `2–12` with legibility warning `>8`.
- `AC-WHL-02`: Changing an individual sector's color, label, icon, background, or preset updates the live desktop & mobile preview immediately with zero clipping and zero upside-down text on `360×640` and `390×844`.
- `AC-WHL-03`: Uploading a raw `.svg` or disguised script file is rejected; valid raster uploads are re-encoded with EXIF metadata stripped.

---

## 3. Customer Participation, Forms, Validation & Consents

### Functional Requirements
- **`FR-FRM-01` Pre-Spin Configurable Form:** Contact capture runs strictly **before spinning**. **`Телефон` is always enabled, required, and non-removable.** Operators toggle curated fields (`Имя`, `Email`, up to 2 short-text fields e.g. `ваш @ник в MAX или Telegram`, 1 select dropdown ≤10 options), edit each field name (used as both its accessible label and its placeholder) and required flag, and reorder via accessible up/down buttons.
- **`FR-FRM-02` Paste-Safe Russian Phone Normalization:** Accepts typed, pasted, or iOS QuickType-autofilled `+7`, `8`, `7`, `9xx`, and formatted inputs, normalizing cleanly to canonical E.164 (`+7XXXXXXXXXX`) on client & server without truncating digits (plus clean international E.164 fallback).
- **`FR-FRM-03` Pre-Spin Transparency & Unbundled Consents:**
  - Displays certificate validity on the result certificate. The contact form displays the 38-FZ Art. 24(7) medical contraindications block and any configured additional terms or `Правила акции` link.
  - Renders **one unchecked-by-default checkbox**: the mandatory PDn Processing Consent as one quiet line «Даю согласие на обработку данных» linking Re'Me's `/personal-data-consent` (152-FZ); that separate consent document names the operator and links `/privacy-policy`. The optional Marketing/Advertising Consent (38-FZ Art. 18) is **not** on the form: it is asked on the issued certificate as the button «Напомнить о подарке» with the consent caption and the `/advertising-consent` link right under it. The winner proves identity with the HttpOnly recovery cookie; turning it off («Не напоминать») always works; the lead stores the consent text, moment and source.
  - Persists immutable `consent_snapshot` (verbatim labels, checkbox states, policy URLs, SHA-256 of the displayed labels and configured legal terms, MSK timestamp, IP, UA) atomically with spin commit — saving **zero** PDn on rejected submissions (`INV-8.3`).
- **`FR-FRM-04` Participation Integrity & Session Recovery:** Uses per-form `idempotency_key` for dropped-response replay (`INV-5.1`), a bounded, path-scoped `HttpOnly` cookie with a hashed opaque recovery token for same-browser win persistence (`INV-5.2`), canonical E.164 dedup + proportionate anti-abuse (evaluated in Phase 2, **never** misrepresenting an unverified phone as cryptographic identity proof), and privacy-safe duplicate-phone guidance (`INV-5.3`).

### Acceptance Criteria
- `AC-FRM-01`: Pasting `+79000000099`, `89000000099`, `8 (900) 000-00-99`, or `9000000099` formats without digit loss and normalizes to `+79000000099` (`AT-06`).
- `AC-FRM-02`: Submitting without checking PDn consent blocks submission and marks the checkbox with a red border and `aria-invalid`. Submitting with PDn checked succeeds with `marketing_consent = false`; it becomes `true` only after the winner presses «Напомнить о подарке» on a live (`ISSUED`) certificate.
- `AC-FRM-03`: Clicking Spin disables CTA immediately, lands inside `[12%, 88%]` interior of the server-chosen wedge, and replays the exact same prize on dropped-connection retry (`AT-02`, `AT-08`).

---

## 4. Prize Issuance, Result Screen, Verification & Lead Management

### Functional Requirements
- **`FR-RED-01` Customizable Result Screen & SQNS Booking Handoff:** Displays frozen full offer title, optional custom result image/copy, unambiguous code in **selectable text** + 1-tap Copy (`"Скопировано!"` w/ synchronous WebView fallback), inclusive MSK expiry, redemption rules (`Phone-bound`/`Transferable`, non-stacking, `18+`), optional QR encoding an **opaque entitlement lookup token** (never raw static text), and primary **SQNS Booking CTA** (per-sector override if set, else campaign default).
- **`FR-RED-02` Simple Internal Verification & Redemption Workflow *(preserved pending `UR-1`)*:**
  - Single autofocus search on `/admin/redeem` resolves normalized phone, unique code, or USB 2D scanner string in <1s.
  - **Multi-Entitlement Match List:** Phone lookup matching multiple campaigns renders active `ISSUED` vouchers sorted by nearest expiry at top and historical (`REDEEMED`/`EXPIRED`/`VOIDED`) collapsed below, each displaying Campaign Name + Eligible Services + Full Offer + Expiry + `18+` + per-card **`Погасить подарок`**.
  - **Static Code Guard:** Searching a shared `STATIC` code prompts **`"Статический промокод — введите телефон пациента для идентификации"`**.
  - Clicking **`Погасить подарок`** executes an atomic single-use lock (`ISSUED → REDEEMED`) recording `redeemed_by_staff_id`, `redeemed_at_msk`, and optional note — requiring zero CRM follow-up clicks (`INV-9.1`). Hard-rejects expired, already-redeemed, voided, and `TEST-*` codes.
- **`FR-RED-03` Audited Exceptions (`Administrator / Marketer` only):**
  - `EXTEND` expiry (explicitly permitted even on `ENDED` campaigns, updating `expires_at` to `YYYY-MM-DD 23:59:59.999 MSK` while preserving `original_expires_at_msk`), `VOID` (never returns stock or resets anti-repeat), and `UNREDEEM` (payment refund / checkout mistake) — all require a mandatory reason and append to unified `AuditLog`.
- **`FR-LD-01` Leads Directory, Detail, Consent Proof, Exports & 152-FZ Erasure:**
  - Cross-campaign filterable Leads table (`Campaign`, `Entitlement Status`, optional `Lead Follow-up Status`, `Prize`, `Date MSK`, `UTM`) + mobile-friendly Lead Detail (`/admin/leads/:opaqueId`, non-enumerable ID) with `tel:` quick call, optional follow-up status/note, Telegram delivery status + `Отправить ещё раз`, attribution badges, entitlement history, and **`Печать / PDF согласия`** (clean printable HTML proof from `consent_snapshot`).
  - Formula-sanitized **UTF-8 BOM CSV** & **XLSX** exports (escaping leading `=`, `+`, `-`, `@`, `\t`, `\r`, logged in `AuditLog`).
  - 152-FZ DSAR PII erasure auto-`VOID`s open `ISSUED` entitlements (with confirmation warning), clears `canonical_phone` & PII (unblocking third-party victims), and retains anonymized campaign/redemption counts.

### Acceptance Criteria
- `AC-RED-01`: Searching a returning patient's phone matching 2 campaigns shows the active voucher at the top and completes redemption in ≤2 clicks; searching a shared `STATIC` code prompts for patient phone (`AT-14`).
- `AC-RED-02`: Concurrent `Погасить` clicks allow exactly one success and display `"Уже использован [дата, сотрудник]"` to the second (`AT-14`).
- `AC-RED-03`: Exporting `Имя = "=CMD|' /C calc'!A0"` produces a safe literal cell and writes a unified `AuditLog` entry.

---

## 5. Standalone Publishing, Telegram Notifications & Simplified Analytics

### Functional Requirements
- **`FR-PUB-01` Standalone Subdomain Publishing & Consent-Gated Attribution:**
  - Active campaigns publish at `wheel.reme-clinic.ru/c/<slug>` with editable Meta/OG tags and downloadable SVG + PNG QR codes. Tilda can link directly to the campaign or use the supplied optional T123 popup and inline snippets for explicitly allowed origins.
  - The clinic site owns the consent notice. The wheel loads `mc.yandex.ru` (`94949330`) and `top-fwz1.mail.ru` (`3386239`) only when it can read `reme_analytics_consent=granted`. Participation, recovery and internal first-party UTM capture work independently of this cookie.
  - Pre-spin funnel events: `wheel_open` (page rendered) → `wheel_lead_submit` (atomic spin+lead commit) & `wheel_spin` (animation started post-commit) → `sqns_booking_click` (result CTA clicked).
- **`FR-NTF-01` Privacy-Configurable Telegram Notifications:**
  - Outbox dispatches alerts to configured clinic Telegram chat IDs with automatic retries on transient failures, **`Отправить тест`** in Settings, and per-lead delivery status + **`Отправить ещё раз`** on Lead Detail.
  - **Privacy-conscious default:** sends Campaign Name, Won Prize Summary, Timestamp, and **direct link to authenticated `/admin/leads/:opaqueId`** (**no personal data by default**).
  - **Configurable fields:** `Administrator / Marketer` may optionally enable additional fields (e.g., UTM source, or personal data fields **only where explicitly approved and appropriate** with an explicit privacy confirmation prompt). No complex template builder or extra channels.
- **`FR-ANL-01` Simplified Meaningful Analytics:** Displays MSK date-filtered campaign funnel (`Shown → Lead/Spin → Book Click → Redeemed` where used), widget readiness latency, per-prize distribution (`Выдано / Остаток / Погашено / %`), and UTM / Device attribution breakdown. *(No speculative financial liability `₽` or accounting math.)*

### Acceptance Criteria
- `AC-NTF-01`: `Отправить тест` confirms live Telegram bot connectivity; transient Telegram failures retry automatically and display clear `Failed` status + `Отправить ещё раз` on Lead Detail; default alert contains zero phone/email/name PII and a working link to `/admin/leads/:opaqueId`.
- `AC-PUB-01`: With cookie consent ungranted/declined, zero calls to `mc.yandex.ru` or `top-fwz1.mail.ru` fire while spinning, recovery, and internal UTM capture succeed; once granted, all funnel goals fire accurately.
- `AC-ANL-01`: Zero-DB Test Spins change analytics counters by `0` (`AT-15`); real spins and redemptions update funnel & prize-distribution metrics accurately.

---

## 6. Responsive Behavior & Accessibility Requirements

- **Viewports & Mobile WebView Ergonomics:** Pass QA at **`360×640`**, **`390×844`** (iOS Safari + Telegram/VK/Instagram/MAX in-app WebViews), `768×1024`, `1280×800`, and `1440×900` using dynamic viewport height (`100dvh`). Zero horizontal overflow; inputs `>=16px` font-size (no iOS auto-zoom); tap targets `>=44×44px`; virtual keyboard never traps CTA or consents; selectable promo code + synchronous copy fallback in restricted WebViews. Mobile-usable Admin Lead Detail & Redemption Desk at `390×844`.
- **Accessibility (`WCAG 2.1 Level AA`):** `>=4.5:1` contrast for normal text (`>=3:1` large `>=24px` / UI boundaries — blocking white text on `#CFB87C`/`#D6CCA6` and `#7B6F4B` body text on `#F5EFE7`); full keyboard navigation & focus rings; explicit `<label>` + `aria-invalid`/`aria-describedby`; `aria-live="polite"` result announcement; `prefers-reduced-motion: reduce` instant/fade reveal; status badges always pair color + icon + Russian label.
