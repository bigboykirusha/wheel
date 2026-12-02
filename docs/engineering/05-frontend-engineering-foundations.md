# 05 — Frontend Engineering & Design Foundations

> Technical foundation for Re'Me Clinic's dual-surface Vue 3 / Nuxt 4 interface. **Visual design finalization, brand governance (`UR-4`), and final presets belong to Phase 3.**

---

## 1. Dual-Surface Component Architecture

One coherent Vue 3 component system with strict separation between customer-facing luxury campaigns and the operational clinic portal:

| Surface | Layout & Scope | Technical Discipline |
| :--- | :--- | :--- |
| **Customer-Facing Campaign** (`[data-surface="campaign"]`) | `app/layouts/campaign.vue` · `/c/:slug` | **Route-split, minimal JS payload.** Native semantic HTML (`<form>`, `<input>`, `<label>`, `<button>`) + minimal Reka UI primitives (e.g., `Dialog` for `Правила акции`) only when needed. Zero admin/constructor/export/table code bundled. |
| **Clinic Admin & Reception Portal** (`[data-surface="admin"]`) | `app/layouts/admin.vue` · `/admin/*` | Desktop + `390×844` mobile-usable workspace (for Telegram `/admin/leads/:opaqueId` links & `/admin/redeem`). Copy-owned Reka UI primitives + **selective Nuxt UI** where beneficial (never adopting default Nuxt UI appearance blindly). Tabular numerals (`tabular-nums`) for phones, codes, weights, and metrics. |
| **Shared Wheel Core** (`app/components/wheel/`) | Both `/c/:slug` and `/admin/campaigns/:id/edit` | Exact same `<WheelSvg />` + `<CampaignExperience />` renders live for patients and inside the Constructor's preview pane — guaranteeing 1:1 fidelity. |

### Reuse & Anti-Bloat Rules
- Build each reusable primitive once in `app/components/ui/` with explicit interaction states (`default`, `hover`, `focus-visible`, `disabled`, `loading`, `empty`, `error`) — only extract a new shared primitive when reused ≥2 times.
- Validate component states in a lightweight dev-only in-repo gallery route (no heavy Storybook dependency required).
- Keep all domain formatting/validation (`phone`, `msk`, `wheel`, `wcag`, `csv`) in `shared/domain/` — never duplicate logic across components or between client and server.

---

## 2. Unified Design-Token & CSS Architecture

- **Tailwind CSS v4 (`@theme inline`) + Scoped CSS Custom Properties (`app/assets/css/tokens.css`):**
  1. **Primitive tokens** (`--palette-*`, `--space-*`, `--radius-*`, `--ease-*`, `--duration-*`) — populated with final Re'Me values in Phase 3.
  2. **Semantic surface tokens** (`--color-canvas`, `--color-surface`, `--color-surface-elevated`, `--color-ink`, `--color-ink-muted`, `--color-accent`, `--color-accent-ink`, `--color-border`, `--color-status-success/warning/danger`, `--font-display`, `--font-ui`, `--radius-card`, `--radius-control`) mapped through `@theme inline` so Tailwind utilities resolve live CSS custom properties at runtime.
  3. **Guardrailed campaign overrides** (`--cmp-bg`, `--cmp-surface`, `--cmp-ink`, `--cmp-accent`, `--cmp-rim`, `--cmp-hub`, `--cmp-font-display`) applied strictly via validated Vue `:style` custom properties on `[data-surface="campaign"]` — **zero raw `<style>` injection, zero arbitrary CSS**.
- **Browser Compatibility Gate (Tailwind v4):** Verified floor is **Chrome 111 / Safari 16.4 / Firefox 128**. Before Phase 3 visual freeze, verify `reme-clinic.ru` Yandex.Metrica mobile OS telemetry; if iOS `<16.4` exceeds ~2%, fall back cleanly to Tailwind `v3.4` preserving the exact same CSS custom property contract.
- **Self-Hosted Webfonts (`UR-4`):** Once `Alethia Next` licensing or an approved Cyrillic alternative is confirmed in Phase 3, self-host subsetted WOFF2 (`cyrillic` + `latin`) with `font-display: swap` and metric overrides (`size-adjust`) for zero CLS. Never load fonts from Google Fonts CDN.

---

## 3. Wheel Rendering, Motion & Live Preview Architecture

### 3.1 HTML-Wrapped `<svg>` Wheel + WAAPI (Safari / WebKit Safe)
- **Pure Geometry (`shared/domain/wheel.ts`):** Computes `2–12` sector paths (`viewBox="0 0 500 500"`), handles `MARK_DEPLETED` vs `AUTO_HIDE` (with `|E| == 1` fallback to `MARK_DEPLETED`), wraps 1–2 line Cyrillic `<tspan>` short labels, and **flips labels 180° upright** on the left hemisphere (`AC-WHL-02`).
- **Critical WebKit Transform Rule (Review §7.4):** **Animate an HTML wrapper `<div>` containing the `<svg>`** via WAAPI `element.animate([{ transform: 'rotate(Xdeg)' }, { transform: 'rotate(Ydeg)' }], { duration: 4000, easing: 'cubic-bezier(0.12, 0.84, 0.18, 1)', fill: 'forwards' })` — **never** animate `transform-origin` / `rotate` directly on SVG `<g>` elements, avoiding Safari/WebKit SVG transform-origin bugs.
- **Landing & Pointer Choreography:** Server `landingOffsetRatio ∈ [0.15, 0.85]` maps deterministically inside `[12%, 88%]` of the winning wedge (zero near-misses, `INV-1.3`). Active-spin `requestAnimationFrame` listener triggers subtle stationary pointer deflection on wedge crossings (optional `navigator.vibrate?.(8)`; zero arcade audio).
- **Accessibility & `prefers-reduced-motion`:** Decorative `<svg>` carries `aria-hidden="true"`; companion `sr-only` prize list + `aria-live="polite"` status region announce spin start and exact won offer. Under `prefers-reduced-motion: reduce`, skip spin rotation and cross-fade calmly (`250ms`) to the Result Screen.
- **Motion Craft Rules:** Never use `transition: all`; animate compositor-only properties (`transform`, `opacity`); keep micro-interactions crisp (`150–250ms` ease-out); prevent sticky mobile `:hover` flashes (`@media (hover: hover)`).

### 3.2 Live Constructor Preview (`/admin/campaigns/:id/edit`)
- Two-pane layout: sticky left preview wrapping `<CampaignExperience mode="preview" />` inside a CSS container-query frame (`container-type: size`) toggling `Desktop`, `Mobile 390×844`, and `Mobile 360×640` (with optional soft-keyboard & cookie-bar safe-area guide); right pane holds the 5 progressive-disclosure sections (`Basic` visible, `Дополнительно` collapsed).
- **`Тестовый спин`** executes purely in preview memory with `TEST-0000` + persistent `"ТЕСТОВЫЙ РЕЖИМ"` banner (zero DB writes, zero pixels, zero Telegram).
- Live WCAG 2.1 luminance helper (`shared/domain/wcag.ts`) flags unreadable color pairings (`<4.5:1` text, `<1.5:1` adjacent slices without high-contrast dividers) directly inside the Constructor.

---

## 4. Forms, Phone Input, Tables, Exports & Mobile Ergonomics

- **Forms & Validation:** Shared **Zod v4** schemas drive both client validation and Nitro API validation. Never block clipboard paste (`onPaste` + `preventDefault` forbidden); submit buttons lock with spinner on click preserving `idempotencyKey`; checkboxes share a single full-label hit target; errors bind via `aria-invalid` + `aria-describedby`.
- **Paste-Safe RU Phone Input (`AC-FRM-01`):** `libphonenumber-js` (`/min`) + `@maskito/phone` (`strict: false`, `countryIsoCode: 'RU'`) + custom paste/QuickType preprocessor handling `+7`, `8`, `7`, bare 10-digit `9xx`, and formatted numbers without digit truncation, with clean international E.164 fallback. Mandatory `type="tel"`, `inputmode="tel"`, `autocomplete="tel"`, `font-size >= 16px`, `min-height: 44px`.
- **Admin Tables & Exports:** Default to a clean **server-paginated semantic `<table>`** (switching to stacked cards `<768px` for mobile Admin/Reception). Adopt `@tanstack/vue-table` **only** if column visibility or multi-facet client table state later justifies it. Support both formula-safe UTF-8 BOM **CSV** (`papaparse`) and **XLSX** (`write-excel-file`).
- **Mobile Viewport & WebView Standards:** `min-h-dvh` (`100dvh`), zero horizontal overflow at `360×640` and `390×844`, `min-w-0` on flex truncation containers, `>=44×44px` tap targets, and synchronous `textarea` + `execCommand('copy')` fallback alongside `navigator.clipboard.writeText` for Telegram/VK/Instagram/MAX WebViews.

---

## 5. Public Page Performance Targets (`/c/:slug`)

- **Initial JS payload:** `≤ 95 KB` gzipped (route-split; excludes admin/constructor/export code and consent-gated pixels).
- **Initial CSS payload:** `≤ 18 KB` gzipped.
- **LCP:** `≤ 1.8 s` on throttled 4G mobile (Nuxt SSR first paint, zero client waterfall).
- **CLS:** `≤ 0.05` (fixed wheel aspect-ratio container + matched font metrics).
- **Third-party requests prior to cookie consent:** **`0`**.
