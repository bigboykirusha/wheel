# 05 — Superior Competitive UX Patterns & Permissively Licensed OSS Building Blocks

> **Single Source of Truth** for proven UX/workflow patterns to adopt directly from best-in-class products AND verified permissively licensed (MIT / Apache-2.0 / BSD-3 / ISC) open-source building blocks. **No tech stack commitment is made here; all items are stack-agnostic candidates for Phase 1 evaluation.**

---

## 1. Superior Competitor UX & Functional Patterns to Adopt

Focused strictly on proven mechanics that solve verified GameLead & clinic friction (no generic company profiles):

| Focus Area | Proven Pattern to Adopt | Benchmark Source(s) | Problem Solved for Re'Me Clinic |
| :--- | :--- | :--- | :--- |
| **Wheel & Visual Polish** | **Brand Kit / Guardrailed Presets** + **Separate short wedge label vs. full win-screen title** + **180° left-half text flip** + **per-slice SVG/image icons** + **soft haptics & `prefers-reduced-motion`**. | OptiMonk, Easypromos, Wheelio | Eliminates GameLead's cobalt-blue brand drift, baked PNG skins, upside-down labels (`1.000р/4.000р/5.000р`), and cramped 6–8 slice copy. |
| **Editor Workflow** | **Zero-Pollution Sandbox "Test Mode"** (runs full spin → reveal → alert preview without touching live stock, IP locks, or analytics) + **Undo/Redo & Version Rollback** + **Live mobile viewport preview with soft-keyboard simulation**. | Easypromos, Sleeknote, OptiMonk | Fixes GameLead's manual-save-only editor, live-stock-burning preview spins, and desktop/mobile drift. |
| **Prizes & Inventory** | **Relative weights with live `%` + Mandatory unlimited fallback slice invariant** + **Low-coupon-pool alerts & auto-exclusion** + **Optional scheduled "Winning Moments"** (prevents hero 6,000 ₽ tier draining on Day 1). | PlayLead, Mindbox, Easypromos, SmartWidgets | Eliminates silent zero-stock deadlocks, manual sum-to-100 math, and Day-1 budget burnout. |
| **Forms & Anti-Abuse** | **Pre-spin vs. Post-spin toggle** (post-spin leverages endowment effect) + **Authoritative backend RNG** + **Canonical E.164 phone dedup** + **Shadowbanning / configurable bot friction** (avoiding harsh CAPTCHAs on mobile). | Sleeknote, Gleam, Wheelio, Marquiz | Stops Incognito/fake-phone 6,000 ₽ farming while maximizing cold luxury-traffic conversion. |
| **Mobile & Win Recovery** | **Teaser-first SEO-safe mobile trigger** (thumb-zone tab, re-openable after dismiss) + **Session-persisted post-win bar** with **1-tap Copy confirmation ("Скопировано!")** + **SQNS Booking CTA** + **Standalone QR page**. | Sleeknote, Wisepops, Wheelio, PlayLead | Fixes GameLead's clipped mobile pointer, missing copy feedback, and lost codes when Safari closes. |
| **Reception & Delivery** | **Phone / Short-Code / Optional QR Redemption Portal** (atomic single-use lock + staff ID/timestamp) + **Resilient Webhooks/Alerts** (exponential retry, idempotency IDs, delivery audit logs, failure alerts). | Easypromos, PlayLead, Wisepops | Bridges online lead capture to clinic checkout while preventing double-redemption and silent alert loss. |
| **Analytics & ROI** | **Micro-step funnel** (`Shown → Spin → Submit → Copy/Book Click → Redeemed`) + **Optional Holdout Control Group** & **Statistical A/B guardrails** (optional later phase). | Wisepops, OptiMonk, Marquiz, Mindbox | Replaces vanity spin counts with real clinic redemption & booking attribution. |

---

## 2. Permissively Licensed OSS Building Blocks (Verified Licensing, Health & Traps)

> All candidates below use permissive licenses (**MIT / Apache-2.0 / BSD-3 / ISC**). Zero GPL/AGPL dependencies are recommended. Challenger-verified traps are called out explicitly.

### 2.1 Wheel Rendering, Physics & Celebration
| Library / Option | License & Health | Suitability & Key Strengths | Verified Gotchas / Traps | URL |
| :--- | :--- | :--- | :--- | :--- |
| **Custom `<svg>` + WAAPI / Spring Physics** *(~200 LOC)* | **N/A** (0 deps) | Crisp Retina vector scaling, effortless multiline Cyrillic `<tspan>` wrapping, dynamic 180° left-half flip, custom brand colors/icons, DOM a11y, zero font-race bugs. | Must own arc geometry, deterministic target-angle easing, pointer tick timing, and `prefers-reduced-motion`. | Web Standard |
| **`CrazyTim/spin-wheel`** | **MIT** (~350★; **last release ~2 yrs ago, v5.0.2**) | Vanilla Canvas wheel with native `spinToItem(idx, duration, ...)` server-directed landing, HiDPI, per-sector colors & images. | No multiline `\n` text wrap; no independent left-half auto-flip; Canvas lacks a11y; Cyrillic webfont FOUT race unless gated on `document.fonts.ready`. | [github.com/CrazyTim/spin-wheel](https://github.com/CrazyTim/spin-wheel) |
| **`buuing/lucky-canvas`** | **Apache-2.0** (~8.8k★, active) | TS Canvas core (`play()` + `stop(index)`), multiline labels, per-sector images/gradients. | Chinese-primary docs/issues; bus-factor-1 risk; multi-game arcade bloat. | [github.com/buuing/lucky-canvas](https://github.com/buuing/lucky-canvas) |
| **`catdad/canvas-confetti`** | **ISC** (~12.9k★, active) | ~6 KB zero-dep celebration; custom muted champagne/gold palettes; `disableForReducedMotion: true`. | Keep subtle/tasteful for luxury medical tone; `useWorker: true` locks canvas ownership. | [github.com/catdad/canvas-confetti](https://github.com/catdad/canvas-confetti) |

### 2.2 Paste-Safe Russian Phone Masking & Validation
| Library | License & Health | Suitability & Key Strengths | Verified Gotchas / Traps | URL |
| :--- | :--- | :--- | :--- | :--- |
| **`libphonenumber-js`** | **MIT** (~3.0k★, active) | Authoritative E.164 normalization (`+7900...`, `8900...`, `900...` → `+7900...`) on client & server — eliminates GameLead's `+7 (790)`/`+7 (890)` bug. | No DOM cursor/masking; use `/min` metadata (~80 KB) on client. | [github.com/catamphetamine/libphonenumber-js](https://github.com/catamphetamine/libphonenumber-js) |
| **`@maskito/phone`** | **Apache-2.0** (~1.7k★, active) | Framework-agnostic core + adapters backed by `libphonenumber-js`; `strict: false` + `countryIsoCode: 'RU'` handles pasted `+7`/`8` & iOS `autocomplete="tel"`. | Must run dedicated QA matrix on iOS Safari QuickType + `8`→`+7` paste + Kazakhstan `+7 7xx`. | [github.com/taiga-family/maskito](https://github.com/taiga-family/maskito) |
| **`imask`** | **MIT** (~5.2k★, active) | Tiny vanilla mask (`+{7} (000) 000-00-00`). | Requires explicit `prepare` + paste normalization hooks for `8`/`+7` & iOS Safari autofill. | [github.com/uNmAnNeR/imaskjs](https://github.com/uNmAnNeR/imaskjs) |

### 2.3 QR Generation & Optional Browser Camera Scanner
| Library | License & Health | Suitability & Key Strengths | Verified Gotchas / Traps | URL |
| :--- | :--- | :--- | :--- | :--- |
| **`qrcode` (`node-qrcode`)** / **`unjs/uqr`** | **MIT** (~8.2k★ / ~800★, active) | Headless isomorphic SVG & PNG (`qrcode`) / ultra-tiny ESM SVG (`uqr`) — works identically on server & browser for vouchers/print. | Plain square matrix (high scan contrast for clinic lighting). | [node-qrcode](https://github.com/soldair/node-qrcode) / [uqr](https://github.com/unjs/uqr) |
| **`nimiq/qr-scanner`** | **MIT** (~2.9k★, active) | Lightweight browser QR scanner (uses native `BarcodeDetector` + Web Worker fallback). | Bundler worker-path config; iOS Safari requires HTTPS + user gesture + `playsinline`. Secondary to desktop phone/code lookup. | [github.com/nimiq/qr-scanner](https://github.com/nimiq/qr-scanner) |
| **`Sec-ant/barcode-detector`** (`zxing-wasm`) | **MIT** (~230★, active) | High-accuracy `BarcodeDetector` ponyfill for iOS Safari / Firefox. | **Trap caught by Challenger:** defaults to fetching `.wasm` from **`cdn.jsdelivr.net`** — MUST self-host via `locateFile` override to avoid foreign requests/CSP blocks! | [github.com/Sec-ant/barcode-detector](https://github.com/Sec-ant/barcode-detector) |

### 2.4 Messenger SDKs & Admin / Export / Consent PDF Building Blocks
| Category & Library | License & Health | Suitability | Verified Gotchas / Traps |
| :--- | :--- | :--- | :--- |
| **Telegram:** `@tma.js/sdk` + `@tma.js/init-data-node` · `grammY` (TS) · `aiogram` (Py) | **MIT** (all active) | Typed Mini App SDK + HMAC `initData` validation + modern webhook Bot frameworks. | `@telegram-apps/*` renamed to `@tma.js/*`; frequent major updates tracking TG client changes. |
| **MAX (Optional):** `@maxhub/max-bot-api` (TS) · `max-botapi-python` (Py) | **MIT** (official, early-stage) | Official SDKs for `platform-api2.max.ru`. | Young API surface — isolate behind internal `MessengerAdapter`; **requires НУЦ Минцифры Root CA** in backend OS trust store. |
| **Tables & Headless UI:** `@tanstack/table-core` · `Ark UI` / `Radix UI` / `Base UI` | **MIT** (all very active) | Column visibility, multi-facet filters, sorting, WAI-ARIA dialogs/popovers. | Use server-side pagination; defer React vs cross-framework choice to Phase 1. |
| **Exports:** `papaparse` + `write-excel-file` | **MIT** (active) | Clean UTF-8 BOM (`\uFEFF`) CSV for Russian Excel + lightweight `.xlsx`. | **Trap caught by Challenger:** MUST escape leading `=`, `+`, `-`, `@`, `\t`, `\r` against **CSV/XLSX Formula Injection**! |
| **Drag-and-Drop:** `pragmatic-drag-and-drop` / `dnd-kit` | **Apache-2.0** / **MIT** (active) | Fixes GameLead's fixed form-field order with accessible reordering. | Provide up/down button fallback for keyboard & touch ergonomics. |
| **Consent PDF:** `Typst` (Apache-2.0) / `@cantoo/pdf-lib` + `@cantoo/fontkit` (MIT) / `pdfmake` (MIT) | **Apache-2.0 / MIT** (active) | Deterministic Russian 152-FZ Consent PDFs with SHA-256 verification. | Pure-JS libs lack default Cyrillic & require embedded licensed Cyrillic TTF/OTF (`@cantoo/pdf-lib` also lacks rich text wrapping; `Typst` handles Cyrillic layout natively in a single binary). |

---

## 3. Explicitly Excluded Libraries & Missing Technical Categories for Phase 1

### Excluded Traps (Do NOT Adopt)
- **`javascript-winwheel` (MIT)** — unmaintained since Jan 2019 (used by GameLead); **`react-custom-roulette`** — stalled.
- **`npm install xlsx` (SheetJS `0.18.5`)** — abandoned npm build carrying unpatched CVEs (`CVE-2023-30533`, `CVE-2024-22363`).
- **`Hopding/pdf-lib`**, **`html5-qrcode`**, **`zxing-js/browser`**, **`kozakdenys/qr-code-styling`** — stalled/maintenance-mode (or browser-only DOM dependency).
- **`WeasyPrint` (BSD-3)** — drags heavy native LGPL/MPL C stack (Cairo/Pango/HarfBuzz/GLib) with worker memory bloat.
- **`Alethia Next` Font Trap (NOT OSS!):** Commercial typeface by Pepper Type (Oleh Lishchuk); online copies are personal-use only; server-side PDF embedding requires a separate commercial embedding license (must verify Re'Me's existing license scope before Phase 1!).

### Missing Categories to Evaluate in Phase 1 Architecture (Flagged by Challenger)
1. **RF-Safe Bot Protection & Rate Limiting:** Evaluate Yandex SmartCaptcha or self-hosted PoW + token-bucket rate limiting (avoiding Google reCAPTCHA / Cloudflare Turnstile 152-FZ & RF throttling risks).
2. **Idempotent Delivery Outbox / Retry Queue:** Reliable background queue with exponential backoff, DLQ, and audit logs for Telegram alerts, webhooks, and optional Metrica/SQNS calls.
3. **Upload Sanitization & Re-Encoding:** Strip EXIF metadata and reject/rasterize SVG/polyglot uploads to prevent Stored XSS on `reme-clinic.ru`.
4. **PII-Safe RF Observability & Retention Jobs:** Structured log PII redaction (no foreign cloud error trackers receiving patient phones!) and automated 152-FZ erasure/tombstoning.
5. **Optional Transactional Verification (if needed):** RF-compliant SMS / Flash-call OTP or transactional email if business decides to gate high-value (6,000 ₽) codes against fake-phone farming.
