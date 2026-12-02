# Re'Me Clinic Wheel of Fortune — Implementation Roadmap & Status

> Single authoritative tracker for Phase 4 production implementation, verified milestones, genuine blockers, and unresolved business inputs (`UR-1`–`UR-4`).

## Completed & Verified Phase 4 Milestones

| Milestone | Scope | Status | Verification |
| :--- | :--- | :---: | :--- |
| **M1 — Shared Domain & Schemas** | ADR-007/008 deps (`libphonenumber-js`, `qrcode`, `sharp`, `file-type`, `write-excel-file`, `altcha-lib`), E.164 RU phone normalizer, MSK date/expiry engine, publish/live-edit validator, CSV/XLSX formula guard, SQNS UTM builder, Zod v4 schemas | **Complete** | `tests/unit/*` (19 tests) + `pnpm typecheck` |
| **M2 — DB Migrations, Security & Auth** | Drizzle migration `0001` (`pending_draft_json`, extended `clinic_settings`), split CSP & fail-closed Origin CSRF middleware, loopback-only rightmost proxy IP extraction, per-(account+IP) backoff, Better Auth RBAC/2FA/absolute+idle session guards + `isActive` session hook, CLI seed (`pnpm db:seed`) | **Complete** | `tests/integration/better-auth.test.ts` + E2E RBAC/2FA |
| **M3 — Spin Engine, Recovery, Media & Outbox** | Synchronous `BEGIN IMMEDIATE` spin (`A1`, `A2`, `A9`, `A11`, `A16`), bounded 15m idempotency replay window, `HttpOnly` bounded recovery cookie (`A3`, `410 Gone` on VOID/erasure), `sharp` SVG-ban EXIF-strip WebP sanitizer, PII-free Telegram outbox & poller (`A6`, `A10`) | **Complete** | `tests/integration/spin-and-invariants.test.ts`, `security-media-exports.test.ts` |
| **M4 — Clinic Portal Admin APIs** | 25+ Nitro routes: Campaigns CRUD/lifecycle/draft-publish/QR SVG+PNG, Redemption Desk lookup (SQL phone disambiguation for `STATIC` codes + `TEST-*` reject) & atomic `REDEEM`, audited `EXTEND`/`VOID`/`UNREDEEM`, Leads/Detail/Consent Proof, CSV/XLSX formula-safe export, atomic 152-FZ erasure (`A4`/`A5`), Analytics, Settings, Staff CRUD, Audit Log | **Complete** | Integration tests + E2E + independent security audit |
| **M5 — Invariant & Security Proof Suite** | Real-SQLite automated proof of `AT-01`–`AT-15`, `A1`–`A16`, 500-code uniqueness, concurrency, SVG/EXIF upload hardening, formula neutralization, audit PII redaction | **Complete** | `pnpm test` (7 files, 30/30 passing) |
| **M6 — Production Public Campaign (`/c/:slug`, `/`)** | SSR Meta/OG + zero-leak `PublicCampaignDTO`, real scannable QR (`qrcode`), strict cookie-consent pixel gating (`mc.yandex.ru` / `top-fwz1.mail.ru`), HTML-wrapped WAAPI wheel, paste-safe phone form, honeypot + optional ALTCHA, 156-FZ/38-FZ legal blocks, cookie recovery, lifecycle states | **Complete** | Playwright + `@axe-core/playwright` (`360×640`, `390×844` WebKit, `1440×900`) |
| **M7 — Production Admin Portal & Constructor** | Better Auth login + mandatory admin 2FA QR enrollment, role-tailored `AdminShell`, Campaigns + operational resilience feed, 2-Pane Flexible Constructor (draft/published separation + Zero-DB Test Spin + real media upload), Redemption Desk, Leads + Detail + Consent Proof + DSAR erasure, Analytics, Settings/Staff/Audit/152-FZ; obsolete prototype routes removed | **Complete** | Playwright E2E + Browser visual QA across all 9 screens |
| **M8 — Final QA, Security Audit & Prod Build** | Independent security & DB integrity audit (all 6 findings remediated & tested), visual polish fixes, full `pnpm check`, `pnpm build` (`node-server`), and full Playwright + axe-core E2E pass | **Complete** | `pnpm check`, `pnpm build`, `pnpm test:e2e` |

## Phase 5 — Product Simplification, Integration & Functional Stabilization

- **Public & Admin Surface Separation:** `wheel.reme-clinic.ru` serves public campaigns and certificates only (`/admin*` and `/api/auth*` return `404`; `/` redirects to the active campaign without admin links); `admin-wheel.reme-clinic.ru` serves the authenticated staff workspace with host-only cookies and surface-scoped CSRF/CSP.
- **Simplified Authentication:** Mandatory administrator TOTP enrollment removed; staff sign in directly with email + password (`>= 12` chars), with optional self-service 2FA and seamless compatibility for previously enrolled accounts.
- **Tilda Integration & Ops:** Ready-to-copy Tilda links, UTM pass-through, QR exports, optional `?embed=1` popup/inline `T123` snippets, local `/admin/tilda-playground`, production-safe `pnpm db:provision-admin`, dual-host Caddyfile, `systemd` units, and [`operations/deployment-and-tilda-runbook.md`](./operations/deployment-and-tilda-runbook.md).
- **Local verification:** [Phase 5 coverage matrix](./operations/phase-5-verification.md).
- **Previous visual craft evidence:** [`design/phase-5/README.md`](./design/phase-5/README.md).

## Unresolved Business & External Inputs (Non-Blocking for Local Production Build)

- **`UR-1`** — Confirm clinic reception's real SQNS checkout flow (active `/admin/redeem` usage vs lightweight mode, optional single-record Telegram callback access for reception).
- **`UR-2`** — Clinic lawyer sign-off on 5-point legal/privacy/tax brief (`>4 000 ₽` framing, `Правила акции`, 38-FZ disclaimer placement, 156-FZ consent wording, 152-FZ erasure vs non-identifying metadata retention, Telegram PII default).
- **`UR-3`** — Confirm existing RF hosting infrastructure & `wheel.reme-clinic.ru` DNS access under the **zero additional recurring cost** constraint.
- **`UR-4`** — Final commercial webfont license decision for `Alethia Next` (CSS `--font-brand-override` hook ready; OFL `Geologica Variable` active by default) and `reme-clinic.ru` Yandex.Metrica Safari `<16.4` telemetry check.

## External dependencies for production launch

- Production RF server provisioning, Caddy TLS cutover on both Wheel subdomains, encrypted off-box SQLite backup target, and live `api.telegram.org` reachability verification from the production RF host.
- Real clinic staff credential provisioning (`TELEGRAM_BOT_TOKEN`, `BETTER_AUTH_SECRET`, `APP_ORIGIN=https://wheel.reme-clinic.ru`) — never deploy dev seed credentials.
- Physical iOS Safari + Telegram / VK / MAX in-app WebView manual verification checklist prior to opening public patient traffic.
