# 10 — Independent Phase 2A Engineering Foundation Review

> Reviewer stance: independent principal architect / security / lead engineer. Date: 2026-12-01. Scope: `docs/engineering/01–09`, `docs/product/*`, relevant research. Read-only review; nothing initialized or installed.
> Evidence labels: **VERIFIED** (primary source read during this review), **UNVERIFIED** (not confirmed against a primary source — do not rely on it), **JUDGMENT** (reviewer's engineering opinion).
> Method: three independent research tracks (infrastructure; security/DB/auth; frontend/skills/tooling). Critical claims were re-checked by the lead reviewer (Node 26 LTS schedule, Better Auth acquisition/licence, Nuxt release line).

---

## 1. Overall assessment

**The product invariants and domain model are strong. The infrastructure and several platform choices are wrong for this client.**

| Area | Verdict |
| :--- | :--- |
| Domain model, invariants (`INV-*`), spin transaction design, snapshots, audit, redemption states | **Good.** Keep. A handful of real races/gaps (§3). |
| Infrastructure (ADR-009, doc 06) | **Reject.** ~4,200 ₽/mo is ~4× the GameLead cost it replaces. Staging, managed PG, dual S3, paid monitoring, blue-green are enterprise patterns for a single-clinic tool. |
| Database (PostgreSQL) | **Revise → SQLite.** The workload is tiny and single-process; PG creates cost, ops, and (see A1) is not what removes the concurrency risks anyway. |
| Architecture (monorepo of 3 packages + injector) | **Revise.** A single app is enough. |
| Auth (custom 300 LOC) | **Revise.** The spec already has gaps in lockout/MFA/session design; use a maintained library. |
| Telegram as the only alert channel | **High risk** — Telegram is reported restricted/blocked in Russia in 2026 (§6.4). |
| Frontend foundation (Tailwind v4, tokens, custom SVG wheel) | **Mostly sound.** React/Base UI choice is not justified over the owner's Vue/Nuxt; a Safari SVG-animation pitfall must be designed around. |
| Skills/workflow | **Over-built.** 3 of 4 project skills duplicate scoped rules; one proposed external skill (`impeccable`) is a security risk. |
| Docs' dependency claims | Mostly accurate (versions check out); several specific claims are wrong/unverifiable (§9). |

**Verdict: CONDITIONAL GO** for Phase 2B (§11).

---

## 2. ADR dispositions

| ADR | Decision in doc | Disposition | Required change |
| :---: | :--- | :---: | :--- |
| 001 | Fastify 5 + React 19/Vite SPA, pnpm monorepo | **REVISE** | Single application (no `apps/*` + `packages/shared` split). Recommended: **Nuxt 4 (Vue 3) full-stack, one process** (§5). Fastify+React remains acceptable if the owner prefers React — but still as ONE app, not a monorepo. Owner decision. |
| 002 | PostgreSQL 16+ + Drizzle + Zod | **REVISE** | **SQLite (WAL) via `better-sqlite3`** + Drizzle (schema/migrations) + Zod. Spin transaction as hand-written SQL. |
| 003 | Custom sessions + Argon2id + TOTP | **REVISE** | **Better Auth ≥1.6.22**, email+password + `twoFactor` only; sign-up disabled; all OAuth/magic-link/org/api-key plugins off. Custom is an acceptable alternative only after fixing §3 items A13/A14 — your risk, not mine. |
| 004 | PG outbox + `SKIP LOCKED` + native fetch | **REVISE** | Keep the `telegram_deliveries` table (it is the delivery log). Drop `SKIP LOCKED`/lease complexity (single in-process poller). Add dedupe for EXHAUSTED. Add a non-Telegram fallback surface (§6.4). |
| 005 | Base UI + Tailwind v4 `@theme inline` | **REVISE** | Tailwind v4: **accept** with the Metrica Safari-<16.4 gate. Primitives follow the framework choice (Reka UI for Vue; Base UI for React). |
| 006 | Custom SVG wheel + WAAPI + rAF | **ACCEPT with amendment** | Rotate an HTML wrapper element (CSS `transform` on a `<div>` containing the SVG), not SVG elements, to dodge WebKit SVG transform-origin bugs. Confetti optional. |
| 007 | RHF, libphonenumber, Maskito, TanStack Table v9, sharp, qrcode, papaparse, write-excel-file | **REVISE** | Keep libphonenumber-js (min metadata), Maskito, sharp, qrcode, papaparse. **XLSX and TanStack Table are optional** (CSV opens in Excel; a plain server-paginated table suffices at clinic scale). Fix the `@hookform/resolvers` and TanStack v9 notes (§9). |
| 008 | 4-layer anti-abuse | **REVISE** | Keep: honeypot + one generous per-IP limit + self-hosted ALTCHA PoW (nonce in memory). Drop: client-timing check, Clinic-CIDR relaxed bucket, SmartCaptcha adapter, `security_nonces` table. |
| 009 | Timeweb VPS + managed PG + staging + S3 + paid monitors | **REJECT** | See §6. |
| 010 | Vitest + Playwright + axe + device checklist | **REVISE** | Lean gates (§8.4). Remove duplicate tier mappings. |

---

## 3. Critical defects and required corrections

Severity: **C** critical, **H** high, **M** medium. Every item is a documentation/design defect to correct **before Phase 4**, not before Phase 2B.

### Mandatory (business invariants)

| ID | Sev | Defect | Failure scenario | Correction |
| :-: | :-: | :--- | :--- | :--- |
| A1 | **C** | Cross-campaign cooldown races (`02` §3.2 steps 3–4, `INV-4.3`): campaign row is `FOR SHARE`-locked, but the phone check spans campaigns; `uq_leads_campaign_phone` only protects within one campaign. | Same phone submits in campaign A and B simultaneously → both commit → two prizes under a clinic-wide cooldown. | With SQLite, run the whole spin in `BEGIN IMMEDIATE` (global write lock; check + insert are atomic). On PG this would need advisory locks — one more reason for SQLite. |
| A2 | **H** | Double-tap with the *same* idempotency key can 500 (`02` §3.2 steps 2–4): idempotency/dedup reads happen before locks. | Second request waits, then inserts → unique violation `uq_leads_campaign_phone`/`(campaign_id, idempotency_key)` → error instead of replay (`INV-5.1`, `AT-07` fail). | Inside the write transaction, re-read idempotency key first; map any constraint error to replay (same key) or `409 ALREADY_PARTICIPATED`. Add an explicit concurrency test. |
| A3 | **H** | Recovery token (`02` §3.2 step 9, `03` §3.1) is an eternal bearer secret, sent in query/header; Pino redaction (`04` §5) doesn't cover query strings; unspecified behaviour after VOID/erasure. | Token in a log/XSS → permanent access to a winner's code. | Delete the HMAC token. Recovery = replay of the client's own `idempotencyKey` (a 122-bit random UUID kept in `localStorage`), sent in a POST body/header. Define: VOIDED/erased entitlement → `410`. |
| A4 | **H** | Erasure incomplete (`04` §4): does not cover `telegram_deliveries.payload_text/chat_id/last_error`, `entitlements.redemption_note/void_reason`, `leads.attribution`, `audit_logs.reason/diff_json`. | Lead erased; a PENDING outbox row (PII toggle on) later sends name+phone. | Erasure transaction must also cancel/scrub pending deliveries and scrub the listed columns; forbid PII in `audit_logs` diffs for leads (store ids only). |
| A5 | **H** | `consent_snapshot` "immutable" (`INV-8.1`) vs. erasure scrubbing it vs. append-only audit. | Legal proof and erasure demand contradictory behaviour. | Store consent proof as texts + policy hashes + timestamp + **hash** of identifiers (not raw phone/IP/UA) so erasure never has to mutate proof. Confirm with the lawyer brief (`UR-2`). |
| A6 | **H** | `04` §4 says zero foreign webhooks; the design pushes alerts to `api.telegram.org`. | Internal requirement contradicts itself. | State explicitly: Telegram payloads never contain PD (`telegram_include_pii=false` default is correct; enabling it is an owner/legal decision). |
| A7 | **H** | Rate limits `5 spins/hour/IP` (`04` §2) break CGNAT mobile carriers and shared Wi-Fi. | Several real patients behind one carrier IP get `429` during a QR-poster burst. | Single generous limit (e.g. 30–60/h/IP) + PoW; rely on phone uniqueness for fairness. |
| A10 | M | Outbox `SKIP LOCKED`/no lease; crash after send, before `SENT` → duplicate. | Rare duplicate message. | Accept at-least-once; document it. No lease table needed with one process. |
| A9 | M | `EXHAUSTED` alert enqueued on *every* failed spin (`02` §3.2 step 6). | 50 spins → 50 alerts. | Dedupe like low-stock (flag on campaign). |
| A11 | M | Code-collision retry inside a PG transaction aborts the tx (needs SAVEPOINT); code length unspecified. | 500 on collision. | SQLite: just `INSERT` and loop on `UNIQUE` failure inside the tx; specify length (≥8 chars of the 32-char alphabet). |
| A13 | M | Lockout: 10 failures → 30-min **account** lock (`04` §1): any attacker can lock the sole `admin_marketer`; per-IP backoff has no storage; pending-MFA token has no storage or counter. | Admin denied access by trivial script. | Backoff (not lock) per account+IP, in memory; pending-MFA state in the session row with its own attempt counter. (Better Auth ships a shared 2FA failure counter.) |
| A14 | M | `staff_sessions` has one `expires_at`, while policy needs idle *and* absolute TTL (`04` §1). | Policy not implementable as modelled. | Two columns (or library-managed). |
| A8 | M | Entitlement state contradictions: `EXPIRED` computed (`03` §2.3) vs. modelled as a state/transition (`product/04`, `03` §3.3); `EXTEND` allowed on VOIDED/REDEEMED; `UNREDEEM` effect on `redeemed_*` unspecified. | Inconsistent reception behaviour/shift log. | Publish one transition table; `EXTEND` only on `ISSUED`/expired-unredeemed; `UNREDEEM` clears `redeemed_*` but writes audit. |
| A12 | M | Static (shared) codes + unverified phone: anyone with code and a phone number can redeem. | Code leaks → redemption by a non-winner. | Accept as business risk (`INV-4.4` already says phone is friction, not identity); keep `requirePhoneForStaticCode`; document. |
| A16 | M | `campaign_events` lacks `wheel_lead_submit` (`product/03`); honeypot/timing values are client-supplied. | Funnel analytics incomplete; timing check trivially bypassed. | Add the event; drop the timing check (see ADR-008). |

**Not a defect (checked):** landing ratio `[0.15, 0.85]` is *inside* `INV-1.3`'s `[12%, 88%]`. Fine.
**Declined suggestion:** a PG role without `UPDATE/DELETE` on `audit_logs` (A15). For a one-clinic threat model (accident/honest-error, not a hostile DBA), a trigger is sufficient; server-level access is out of scope. Document the assumption.

---

## 4. Concrete simplifications

| Remove / replace | Why safe |
| :--- | :--- |
| PostgreSQL → SQLite file | One process, tens of writes/min. Removes DB container, managed PG, `SKIP LOCKED`, advisory locks. |
| Monorepo `apps/api` + `apps/web` + `packages/shared` | One framework app; shared Zod/domain code in a `shared/` dir. |
| Blue-green deploy + registry + CI image pipeline | 15-second downtime on restart is invisible; Caddy maintenance page already covers it. Rollback = previous build directory. |
| Staging server and staging DB | Local dev + restore drill on the developer machine. |
| Managed PG, dual RF S3, paid uptime monitors | See §6. |
| SmartCaptcha adapter, `security_nonces` table, CIDR bucket, timing check | Added surface without proportional risk reduction (§2 ADR-008). |
| `media_assets` table | Hash-named files on disk; icon path stored on the sector/campaign JSON. |
| Recovery HMAC token + secret | Replaced by idempotency-key replay (A3). |
| 8 recovery codes hashed with Argon2id each | Use the auth library, or SHA-256 of high-entropy codes. |
| XLSX export (`write-excel-file`) | CSV with BOM is enough — **owner decision**: removing XLSX narrows approved scope slightly. |
| `expand-contract` migration discipline | Forward-only migrations + automatic pre-migration backup are enough for one DB, one process. |
| 11 tables → ~9 own tables | Drop `media_assets`, `security_nonces`; `staff_sessions` becomes library-owned. |

**Kept on purpose (non-negotiable):** server CSPRNG draw; row/transaction-atomic stock; partial unique index on phone; `UNIQUE(campaign_id, idempotency_key)`; atomic conditional `UPDATE` on redeem; frozen terms/consent snapshots; append-only audit; Argon2id + TOTP for the admin; Origin check + `SameSite`; upload magic-byte check + re-encode; formula-safe CSV; `TEST-` code isolation; split CSP.

---

## 5. Final recommended technology stack

| Layer | Recommendation | Meaningful alternative | Notes |
| :--- | :--- | :--- | :--- |
| Runtime | **Node 24 LTS** (26 is LTS since Oct 2026 — **VERIFIED** [nodejs.org releases](https://nodejs.org/about/releases/)); local Node 22.14 acceptable | Node 26 | Choose after confirming `better-sqlite3` prebuilds for the chosen Node on Windows+Linux (**UNVERIFIED**, check in 2B). Node 20 is EOL. |
| App framework | **Nuxt 4 (Vue 3), one process, Nitro `node-server`** — Nuxt 4.6.x is current, security release 2026-11-02 (**VERIFIED** [Nuxt changelog](https://nuxt.com/changelog)) | Fastify 5 + React 19 + Vite as ONE app (the doc's choice, minus monorepo) | Why Nuxt: owner knows it (maintainability is the main long-term risk for a one-owner internal product); SSR gives `/c/:slug` OG tags, first paint and nonce-able inline state with no hand-written injector; one dev server, one build; shared types without a package. Costs: h3 has fewer security middlewares than Fastify (rate limit/CSRF are ~50 LOC each); Nitro-v3 migration with Nuxt 5 later (**JUDGMENT**, medium confidence). **This is not a "better technology" claim — Fastify+React would also work; the decision is owner familiarity + fewer moving parts.** |
| Next.js | Not recommended | — | Needs a second worker for the poller on `standalone`; caching pitfalls on transactional routes; no gain. |
| DB | **SQLite WAL + `better-sqlite3`** (sync API, `BEGIN IMMEDIATE`) | PostgreSQL in Docker on the same host | SQLite: single writer (**VERIFIED** [sqlite.org/wal](https://sqlite.org/wal.html)); `VACUUM INTO` gives a consistent snapshot (**VERIFIED** [sqlite.org/lang_vacuum](https://sqlite.org/lang_vacuum.html)); `node:sqlite` is still "release candidate", so prefer `better-sqlite3` (**VERIFIED** [node docs](https://nodejs.org/api/sqlite.html)). Needs: WAL pragma, `busy_timeout`, DB on a local disk (not a network FS). |
| ORM / migrations | **Drizzle** for schema + SQL migrations; raw SQL in the spin transaction | Kysely; raw SQL | Drizzle/`better-sqlite3` version numbers in doc 01 are **UNVERIFIED** here; pin at 2B. |
| Validation | **Zod 4** (latest 4.6.7, **VERIFIED** npm) | Valibot | |
| Auth | **Better Auth ≥1.6.22**, email+password + `twoFactor` (TOTP + backup codes), Drizzle-SQLite adapter, sign-up off, admin seeded by CLI | Custom (doc's) | Facts: MIT; acquired by Vercel Jul 2026, stays MIT (**VERIFIED** [Vercel](https://vercel.com/blog/vercel-acquires-better-auth)). 2026 CVEs (account takeover via OAuth auto-link <1.6.11; pre-account hijack via magic-link/email-OTP fixed 1.6.22; rate-limiter IPv6 bypass) are all in plugins/paths we disable — **VERIFIED by security track via GitHub advisories**. "Mandatory MFA for `admin_marketer`" and 2 roles still need ~30 LOC of your own guard. Backup-code hashing and session-revocation behaviour **UNVERIFIED** — check in 2B. |
| Alerts | Telegram Bot via native `fetch` + in-app "recent winners" feed + optional daily e-mail digest | MAX bot (**UNVERIFIED**) | §6.4 |
| Anti-abuse | Honeypot + per-IP limit + `altcha-lib` PoW | Yandex SmartCaptcha (paid risk) | |
| Styling | **Tailwind v4.3** — floor: Chrome 111, Safari 16.4, **Firefox 128** (**VERIFIED** [Tailwind compat](https://tailwindcss.com/docs/compatibility)); v3.4.19 LTS fallback exists (**VERIFIED** npm) | Tailwind v3.4 | Gate: Yandex Metrica share of iOS <16.4. |
| UI primitives (Vue) | **Reka UI** (headless) with copy-owned components; **Nuxt UI** (Reka+Tailwind v4) only for admin scaffolding if useful | — | Versions: Reka 2.12, Nuxt UI 4.13 from npm/search (**UNVERIFIED** details). |
| UI primitives (if React kept) | `@base-ui/react` 1.9.0 (MIT, **VERIFIED**), shadcn/ui Base-UI target (default since Jul 2026, **VERIFIED**) | Radix | |
| Build | Vite 8 (via Nuxt 4.5+; default target Safari 16.4 — snippet, **UNVERIFIED**) | | |
| Image/QR/CSV | `sharp` + `file-type`; `qrcode`; `papaparse` | | Keep SVG-upload hard-reject. |
| Tests | Vitest 5.1 + `@playwright/test` 1.65 + `@axe-core/playwright` 4.14 (**VERIFIED** npm) | | |

---

## 6. Zero-cost deployment strategy

### 6.1 Honest answer
**A genuinely free, RF-resident, reliable production host for PD does not exist in verified sources.** 152-FZ Art. 18(5) forbids recording/storing PD of Russian citizens collected via the internet in databases outside the Russian Federation (**VERIFIED** [text](https://zakonrf.info/zakon-o-personalnyh-dannyh/18/)). The patient phone number is PD. That removes Oracle/AWS/Google/Fly/Render/Vercel/Cloudflare D1 as primary storage.

### 6.2 Candidates, ranked

| # | Option | Cost | Status |
| :-: | :--- | :-: | :--- |
| 1 | **Any always-on Linux host the clinic/owner/ООО «РАЗВИТИЕ» already pays for** (existing hosting plan with SSH/Node, a VPS used for other projects) | 0 incremental | **Needs owner input (UR-3).** The repo docs mention no existing server (**VERIFIED** by grep; only Tilda, SQNS, Metrica). Ask first. |
| 2 | **Yandex Cloud free tier** (RF-resident) | 0? | Compute is listed in the free tier and resets monthly (**VERIFIED** [Yandex docs](https://yandex.cloud/ru/docs/billing/concepts/serverless-free-tier)); VM vCPU/RAM/disk quota **NOT FOUND**; a start grant is time-limited and must not be treated as permanent. Verify in the console before relying on it. |
| 3 | **Clinic-owned always-on mini-PC** (not the shared reception PCs, which run SQNS/VoIP) | hardware only | Needs a public/static IP (not CGNAT), UPS, auto-start, clinic internet reliability. Posters + QR make downtime visible → weaker than a VPS. |
| ✗ | Cloudflare Tunnel / Workers | 0 | Edge decrypts traffic; whether this counts as cross-border processing is **UNVERIFIED** (Cloudflare's Russia region covers Regional Services only, **VERIFIED**); Cloudflare reportedly in RKN's register since Feb 2025 (**UNVERIFIED**). Do not use for PD. |
| ✗ | Oracle Always Free | 0 | Not RF-resident; idle-reclaim rule (**VERIFIED** [Oracle docs](https://docs.oracle.com/en-us/iaas/Content/FreeTier/resourceref.htm)). |

### 6.3 Lowest-cost fallback (requires explicit owner approval — recurring cost)
**One** small RF VPS, no managed DB, no staging, no S3.
- **Beget (SPb):** 1 vCPU/1 GB 11 ₽/day, 1/2 GB 17 ₽/day, 2/2/30 27 ₽/day (**VERIFIED** [beget.com/ru/vps](https://beget.com/ru/vps)) → roughly **330–510 ₽/mo** (reviewer's arithmetic). Moscow location not listed.
- **Timeweb:** page shows Cloud-15 at 1,380 ₽/mo (SPb filter) while other sources show ~540–900 ₽ for Moscow — **price UNVERIFIED**, check the configurator.
- Resulting recurring cost ≈ **400–900 ₽/mo, below the 1,000 ₽ GameLead subscription** (doc 06's Tier 2 is ~4× that). 1 GB RAM is enough for Nuxt + SQLite; 2 GB is comfortable.

### 6.4 Everything else at zero cost

| Concern | Approach | Limits |
| :--- | :--- | :--- |
| Domain/TLS | `A` record `wheel.reme-clinic.ru` at the existing DNS; Caddy + Let's Encrypt | Tilda DNS subdomain support **UNVERIFIED** (test early); Let's Encrypt operability from RU **UNVERIFIED**; Caddy can switch to another ACME CA. |
| Process mgmt | `systemd` unit (or one Compose file) + Caddy; rollback = previous build dir | |
| Backups | Nightly `VACUUM INTO` → `age` encrypt → keep 14 local + upload to **Yandex Disk** (5 GB free, RF — **VERIFIED** [Yandex 360](https://360.yandex.ru/disk/); API quota **UNVERIFIED**) + monthly manual copy to the owner's PC. DB is a few MB; media is small. | Backup of PD stays encrypted and inside RF. Private `age` key kept offline by the owner. |
| Restore drill | Quarterly, locally on the dev machine (no staging server) | |
| Monitoring | Healthchecks.io free (20 checks, **VERIFIED** [pricing](https://healthchecks.io/pricing/)) as dead-man switch for backup + `/healthz`; UptimeRobot free (50 monitors, 5-min, **VERIFIED**) | Both run outside RF; payload contains no PD. |
| Errors | Pino JSON (PII-redacted) + `journald` rotation; alert text to Telegram/in-app | No Sentry/GlitchTip server. |
| **Telegram reachability (High)** | Restrictions confirmed by RKN 2026-02-10; reports of near-total messenger blocking in April 2026 (OONI via press); Bot API availability from RF hosting without proxy **UNVERIFIED** (secondary sources only). | **Prize integrity must not depend on Telegram** (it does not: outbox is async). Add: in-app "new winners / low stock" panel on the admin home, a clear `FAILED` state, and optional e-mail digest. Evaluate MAX bot as a second channel (**UNVERIFIED**). **Do not** buy a proxy without approval. |

**Prerequisites from the owner:** (1) is any server/hosting already paid for? (2) who owns DNS for `reme-clinic.ru`; (3) is ~400–900 ₽/mo acceptable if no free host exists; (4) lawyer brief `UR-2` on Telegram/PD.

---

## 7. Recommended frontend engineering foundation

1. **Two surfaces, one token system.** `[data-surface="campaign"]` (quiet medical luxury) and `[data-surface="admin"]` (operational clarity) share Tailwind v4 `@theme` tokens (colour, type scale, spacing, radius, motion durations); campaign overrides are validated CSS custom properties — never injected `<style>`.
2. **Components:** copy-owned primitives on a headless base (Reka UI for Vue / Base UI for React); build each state (default, hover, focus-visible, disabled, loading, empty, error) once in a small in-repo gallery page rather than a Storybook dependency (**JUDGMENT**; Storybook is optional if the owner wants it).
3. **Public page is nearly framework-light:** SSR HTML + inline JSON, wheel, form, consent bar, result. No admin code, no table/editor libraries, no motion library.
4. **Wheel:** custom `<svg>` geometry from a pure shared function (also used by the constructor preview). **Animate an HTML wrapper with CSS/WAAPI `transform: rotate()`**, not SVG elements: WebKit has a history of SVG transform-origin and `rotate`-property bugs (e.g. WebKit bugs 180392, 201854, 250387 — **sources VERIFIED to exist, current status UNVERIFIED**; MDN confirms `transform-box` defaults to `view-box`). Real-device iOS/Telegram check stays mandatory. Honor `prefers-reduced-motion` with a non-animated reveal. Canvas libraries (spin-wheel etc.) are not needed; none have a verified licence/maintenance profile suitable for reuse here.
5. **Forms/phone:** Zod schema shared client/server; `libphonenumber-js` min metadata + `@maskito/phone` with a paste/QuickType `8…`/`9…`→`+7` preprocessor; ≥16px inputs; `100dvh`.
6. **Admin:** plain server-paginated tables and a simple 2-pane constructor with live preview. TanStack Table v9 is stable (**VERIFIED** [blog 2026-08-04](https://tanstack.com/blog/announcing-tanstack-table-v9)) but its API differs from v8 (needs explicit features) — adopt only if sorting/filter complexity justifies it.
7. **Browser floor:** Chrome 111 / Safari 16.4 / Firefox 128. iOS 13–16.3 users can still open Telegram, so verify the Metrica share before committing; fallback is Tailwind 3.4.
8. **Reuse:** do not hunt for a ready-made wheel UI; the licence/maintenance review of candidate libraries was inconclusive and the wheel is brand-critical.

---

## 8. Skills, instructions, agents, quality workflow

### 8.1 Skills — inspected
| Source | Finding | Decision |
| :--- | :--- | :---: |
| `vercel-labs/agent-skills` → `web-design-guidelines` | ~105 rules, ~1.4k words, no network at review time (pinned guidelines bundled). **Repo-level licence not found** (API null, LICENSE 404) — doc 07's "MIT" is **UNVERIFIED**; bundled `web-interface-guidelines` repo is MIT. Conflicts with quiet luxury on some points (heading case, prominent hover). | **Vendor a trimmed copy** of the MIT guidelines as a checklist, not the repo skill. |
| `anthropics/skills` → `frontend-design` | ~70 lines, no scripts/network, Apache-2.0 file. Pushes "bold/distinctive" — conflicts with doc 06. | Optional single-read reference; do not install. |
| `pbakaus/impeccable` | Apache-2.0 but **24** commands (not 23); fetches remote content, downloads a binary into `~/.impeccable/bin`, daily update check, **telemetry on by default**, can run a package script/CLI. | **Do not install.** |
| `emilkowalski/skills` | MIT, 19 skills, includes UI-library-picking (contradicts our stack decisions) and a file-writing taste skill; the course is paid. | At most copy ideas from the animation-review skill after reading it; **do not install the pack.** |
| `trailofbits/skills` | CC BY-SA 4.0 | Correctly rejected. |
| Antigravity mechanisms | Rules: `AGENTS.md`/`.agents/rules/*.md`, 24,000-byte per-file cap, 20k-token aggregate for always-on rules; triggers `model_decision/always_on/glob/manual` (unknown values silently dropped); skills in `.agents/skills/<name>/SKILL.md`; workflows deprecated in favour of skills (**VERIFIED** [antigravity.google/docs/rules.md](https://antigravity.google/docs/rules.md)). Doc 07's `define_subagent`/`invoke_subagent` and hook event names: **UNVERIFIED**. | Don't write project instructions that depend on unverified hooks/subagent APIs. |

### 8.2 Project instructions
- **One `AGENTS.md` (~3–4 KB):** pointers to docs, stack, the 10 invariants as one-line rules, "no PD in logs/alerts", design-system rule ("use tokens and existing components; add a primitive only if used ≥2 times"), "fix debt you touch", the gate command.
- **Scoped rules (glob):** `frontend.md`, `backend-db.md` (merge `security-privacy.md` into it — same files touched).
- **Project skills:** keep **one** — `browser-visual-qa` (a genuine multi-step runbook). `reme-frontend-craft`, `wheel-db-and-invariants`, `security-and-152fz-review` duplicate the rules; drop them.

### 8.3 Agents
Main agent does the work. Use a subagent only for (a) one independent adversarial review at the end of Phase 4 (spin/auth/erasure) and again pre-launch, (b) optional real-browser visual QA. Five named roles for a single-owner repo, against doc 07's own "2–3 subagents" cap, is noise.

### 8.4 Quality gates (lean)
1. **Per change:** typecheck + lint + Vitest on affected scope. Spin transaction gets real-SQLite concurrency tests (`AT-04`, `AT-07`, cross-campaign cooldown, double-tap).
2. **Per UI milestone:** Playwright at 360×640 and 390×844 with axe + one screenshot each, reviewed by eye in the browser pane.
3. **Pre-launch:** manual real-device list (iOS Safari, Telegram, VK, MAX WebViews), one security review, one backup-restore drill.
Drop: per-milestone browser subagent, duplicate bundle-budget checks (keep one in CI), the double mapping of `AT-02/AT-06` across tiers, and the viewport matrix that differs between doc 08 §1/§4.

---

## 9. Dependency/claim verification summary

**Confirmed current (npm dist-tags, 2026-12-01):** React 19.3.1, Vite 8.4.0, Tailwind 4.3.5, `@base-ui/react` 1.9.0, `@tanstack/react-table` 9.3.1, Zod 4.6.7, `@maskito/phone` 5.6.1, Vitest 5.1.2, Playwright 1.65.2, `@axe-core/playwright` 4.14.1, Vue 3.5.46, Nuxt 4.6.x.

**Wrong / unsupported in the proposal:**
- "Node 20 EOL Apr 2026; Node 26 Active LTS" — correct (**VERIFIED**).
- `@hookform/resolvers` "v5+": the current line is 7.x (**VERIFIED** npm); Zod-4 compatibility **UNVERIFIED** — check at install, or skip RHF.
- TanStack Table v9 is stable but its API/feature registration differs from the doc's sketch.
- `canvas-confetti` last push Oct 2025 — low maintenance; fine as a ~4 KB optional lazy import or replace with CSS.
- `vercel-labs/agent-skills` "MIT" — repo licence not found.
- `impeccable` "23 commands" — 24, plus network/telemetry.
- Doc 06 prices: Tier 2 cost lines (Timeweb 1,080/2,100/500–700 ₽, S3 79 ₽, Statuser 290 ₽) are **UNVERIFIED** and not required once §6 applies. Timeweb's own page shows different numbers.
- Doc 04 says Telegram is acceptable RF-compliant outbound — availability from RF is contested (§6.4).
- Drizzle 0.45.x, `@node-rs/argon2` 2.2.x, `otpauth` 9.6.x, `sharp` 0.35.x, `qrcode` 1.5.4, `write-excel-file` 4.1.1: **not re-verified** in this review.

---

## 10. Remaining owner decisions and unresolved risks

**Decisions needed**
1. **Framework:** Nuxt 4 single app (recommended) vs Fastify+React single app.
2. **Hosting:** does the clinic/owner/ООО already have an RF server or hosting plan? If not, approve a ≈400–900 ₽/mo VPS (or choose clinic hardware / Yandex Cloud free tier after quota check).
3. **Auth:** Better Auth (recommended) vs custom.
4. **XLSX export:** drop (CSV only) or keep.
5. **Telegram fallback:** is in-app feed + optional e-mail digest enough; any interest in MAX?
6. Existing `UR-1..UR-4` remain (reception workflow, lawyer brief, brand/font licence).

**Unresolved risks**
- No verified free RF-resident hosting; Yandex free-tier VM quota unknown.
- Telegram Bot API reachability from RF (High).
- Let's Encrypt and Tilda-DNS-subdomain behaviour from RU unverified.
- Safari <16.4 audience share unknown (Metrica check).
- Erasure ↔ consent-proof ↔ audit interplay needs the lawyer's answer.
- `better-sqlite3`/Node prebuild compatibility on Windows dev and chosen server Node unverified.
- The research did not inspect real device WebViews (VK, MAX).

---

## 11. Verdict for Phase 2B initialization

### **CONDITIONAL GO**

Phase 2B is cheap and reversible, but its content (repo layout, framework, DB driver) depends on decisions that this review changes. Proceed when:

**Mandatory before 2B starts**
1. Owner confirms framework (§10.1) — repo is a **single app**, no monorepo.
2. Owner confirms DB = SQLite and that §6 supersedes ADR-009 (no staging, no managed PG, no S3, no paid monitors). Hosting answer (§10.2) can arrive in parallel; it does not block local init.
3. `AGENTS.md` is written to the lean blueprint in §8.2; no third-party skills are installed.

**Mandatory before Phase 4 (backend)**
4. Apply corrections A1–A14 to docs 02/03/04 (or the corrected invariants appendix).
5. Auth decision recorded; Better Auth advisories/version pinned.

**Optional improvements**
- XLSX removal, TanStack Table, Storybook, MAX/e-mail alert channel, Nuxt UI for admin scaffolding.
