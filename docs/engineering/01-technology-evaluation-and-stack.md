# 01 — Technology Evaluation & Approved Stack

> Reconciled final technology stack following the independent Phase 2A review (`10-independent-review.md`) and owner approval. All versions, licenses, and advisories below were verified directly against the npm registry and security feeds on 2026-12-01.

---

## 1. Runtime, Language & Application Framework

- **Runtime:** **Node.js 24 LTS** (target production runtime; `engines.node: ">=22.14.0"` for compatibility with existing local Node `22.14.0`, noting `nuxt@4.7.1` recommends `^22.22.3 || ^24.15.0 || >=26.0.0` so Node 24 LTS is the standard target). **Node 20 is EOL (Apr 2026).**
- **Package Manager & Language:** **`pnpm`** (`11.x`) + strict **TypeScript 5.x** in a **single repository without monorepo workspace overhead**.
- **Full-Stack Framework:** **Nuxt 4 (`nuxt@4.7.1`, `vue@3.5.46`, Nitro `node-server`, MIT)** — one full-stack application, one deployable process.
  - *Why selected over Fastify + React monorepo and Next.js:* Eliminates workspace/package splitting and hand-written OG HTML injection; gives native SSR Meta/OG tags + first-paint hydration on `/c/:slug`, shared `shared/` types/schemas across client and server, single dev server & single build, and aligns with owner maintainability.
  - *Trade-off accepted:* Nitro/h3 has fewer turnkey security plugins than Fastify, so rate limiting and CSRF/Origin guards are implemented cleanly as concise server middleware (~50 LOC each) alongside Better Auth's built-in CSRF & rate-limiting protections.

---

## 2. Database, Driver, ORM & Validation

| Layer | Approved Package | Verified Version & License | Rationale & Trade-Offs |
| :--- | :--- | :---: | :--- |
| **Database** | **SQLite (WAL mode)** on local persistent disk | Built into `better-sqlite3` | Single-process, single-clinic workload (tens of writes/min, short promo bursts). Eliminates DB containers, managed PG costs, `SKIP LOCKED`, and advisory locks. Global write lock (`BEGIN IMMEDIATE`) atomically solves cross-campaign cooldown races (`A1`) and stock contention (`INV-3.1`/`3.3`). **Hard constraints:** local disk only (never NFS/network FS), `journal_mode = WAL`, `foreign_keys = ON`, `busy_timeout = 5000`. |
| **Native Driver** | **`better-sqlite3`** | `13.2.0` (MIT) | Synchronous API matches SQLite's in-process locking cleanly (`BEGIN IMMEDIATE` transactions cannot interleave awaits). v13 uses **N-API (`node-addon-api@^8.0.0`)** (ABI-independent across Node 22/24/26) — validated on Windows in Phase 2B and verified against Linux Node 24 before deployment. Prefer over `node:sqlite` (still release-candidate status). |
| **ORM & Migrations** | **`drizzle-orm`** + **`drizzle-kit`** | `0.45.4` (Apache-2.0) · `0.31.11` (MIT) | Typed schema definitions & plain reviewable SQL migrations; critical transactional paths (atomic spin draw, conditional redeem) may use `better-sqlite3` synchronous transactions (`db.transaction(...)` / raw SQL) for strict `BEGIN IMMEDIATE` semantics. Note: never pass untrusted strings to `sql.identifier()` (CVE-2026-39356 mitigation). |
| **Validation** | **`zod`** | `4.6.7` (MIT) | Single shared schema contract across `shared/schemas/`, Nitro API routes, and Vue forms. |

---

## 3. Authentication & Security Primitives

- **Approved Choice:** **`better-auth@1.7.29` (MIT)** with Drizzle SQLite adapter, email+password auth, and `twoFactor` plugin ONLY.
- **Verified Security Posture (Dec 2026):**
  - Core remains MIT and 100% self-hostable after Vercel's July 2026 acquisition.
  - Version **`1.7.29`** includes the coordinated November 2026 `1.7.16` security fixes and earlier `1.6.22` / `CVE-2026-67337` 2FA cookie-cache fixes.
  - All unused plugins (OAuth, magic link, email OTP, passkeys, organizations, API keys) remain **disabled**; `disableSignUp: true` blocks public registration; `session.cookieCache` stays **disabled** so revocations and 2FA states are always authoritative in SQLite.
  - Custom project guards (~40 LOC) enforce: (a) 2-role RBAC (`admin_marketer` vs `reception`), (b) mandatory TOTP enrollment & verification before `admin_marketer` accesses protected admin routes, (c) explicit idle + absolute session bounds and immediate revocation on password/role/active status change.
- **Logging:** **`pino@10.4.0` (MIT)** with strict PII redaction allowlist.

---

## 4. UI Primitives, Styling, Wheel & Motion

| Category | Approved Package | Verified Version & License | Rationale & Constraints |
| :--- | :--- | :---: | :--- |
| **Headless Primitives** | **`reka-ui`** | `2.12.0` (MIT) | Accessible WAI-ARIA Vue 3 primitives (Dialog, Drawer, Select, Popover, Tabs, Toast) with copy-owned component wrappers styled via project tokens. |
| **Selective Admin UI** | **`@nuxt/ui`** *(selective use)* | `4.13.1` (MIT) | Built on Reka UI + Tailwind v4. Use selectively for operational admin scaffolding where it accelerates clean UI — **never** adopt default visual styling blindly, and **never** load admin UI bloat onto public `/c/:slug` pages. |
| **Styling & Tokens** | **`tailwindcss`** + **`@tailwindcss/vite`** | `4.3.5` (MIT) | Unified CSS custom properties (`@theme inline`) isolating `[data-surface="campaign"]` from `[data-surface="admin"]` without runtime CSS-in-JS or `<style>` injection. **Browser floor:** Chrome 111 / Safari 16.4 / Firefox 128 — check Re'Me's Yandex.Metrica mobile OS share before Phase 3 freeze (fallback: Tailwind `v3.4` with identical CSS variable contract). |
| **Wheel & Motion** | **Custom `<svg>` inside animated HTML `<div>` wrapper + WAAPI** | Web Standards (0 deps) | Crisp Retina scaling, multiline Cyrillic `<tspan>` wrapping, dynamic 180° left-half upright flip, ARIA accessibility, zero webfont FOUT race. Rotating an **HTML wrapper `<div>`** via CSS/WAAPI `transform: rotate()` avoids WebKit SVG `transform-origin` bugs. Optional subtle celebration (CSS or lazy `canvas-confetti` ~4 KB gz, strictly honoring `prefers-reduced-motion`). |

---

## 5. Domain, Media, QR, Exports, Anti-Abuse & Testing Utilities

*(Phase 2B installs strictly foundation dependencies; domain packages below are installed in Phases 4–6 as their modules are built.)*

| Capability | Approved Package | License | Phase & Notes |
| :--- | :--- | :---: | :--- |
| **RU Phone Parsing & Mask** | `libphonenumber-js` (`/min` metadata) + `@maskito/phone` | MIT / Apache-2.0 | Phase 4–5 · Custom paste/QuickType preprocessor (`8`/`7`/`9xx` → `+7`); preserve international E.164 & Kazakhstan `+7 7xx` handling. |
| **Media Upload Sanitization** | `sharp` + `file-type` | Apache-2.0 / MIT | Phase 4 · Hard-reject SVG by magic bytes BEFORE `sharp` (`libvips` includes `librsvg`); `.rotate()` + re-encode WebP/PNG without `.withMetadata()` to strip EXIF/GPS. |
| **QR Codes** | `qrcode` | MIT | Phase 4–5 · Native SVG & PNG Buffer output in Node for campaign print QRs and opaque voucher QRs. |
| **CSV & XLSX Exports** | `papaparse` (`>=5.7.1`) + `write-excel-file` (`>=4.1.1`) | MIT | Phase 6 · UTF-8 BOM CSV + formula-injection neutralization (`=`, `+`, `-`, `@`, `\t`, `\r`). XLSX retained for staff convenience via lightweight active `write-excel-file` (never unmaintained `exceljs` or vulnerable `xlsx@0.18.5`). |
| **Admin Tables** | Plain server-paginated HTML table + mobile cards *(optional `@tanstack/vue-table` only if needed)* | Native / MIT | Phase 6 · Avoid premature table-library complexity unless multi-column sorting/visibility genuinely warrants it. |
| **Anti-Abuse (Zero-Cost)** | Honeypot + generous per-IP limit + optional `altcha-lib` PoW | Native / MIT | Phase 4–5 · Evaluate ALTCHA CPU cost on low-end mobile devices before making mandatory. Zero paid CAPTCHA/SMS. |
| **Testing, Lint & A11y** | `vitest@5.1.2`, `@playwright/test@1.65.2`, `@axe-core/playwright@4.14.1`, `@nuxt/eslint@1.17.0`, `eslint@10.16.0`, `prettier@3.10.1`, `vue-tsc@3.3.14` | MIT / Apache-2.0 / MPL-2.0 (devDep) | Phase 2B · Verified active and installed in foundation. |
