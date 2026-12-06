# 02 — Application Architecture & Repository Structure

> Single-application, single-process Nuxt 4 architecture resolving all Phase 1 invariants (`INV-1.1`–`INV-10.3`) and every accepted independent review correction (`A1`–`A16`). Zero monorepo, zero Redis, zero paid infrastructure.

---

## 1. High-Level System Architecture

```mermaid
flowchart LR
    subgraph Clients["Clients"]
        PUB["Patient Browser / Mobile WebView\n(wheel.reme-clinic.ru/c/:slug)"]
        STF["Clinic Staff Browser (Desktop + 390×844)\n(/admin/redeem, /admin/campaigns, /admin/leads)"]
    end

    subgraph Host["Single RF Linux Host (Host Unresolved — UR-3)"]
        CAD["Caddy Reverse Proxy\n(Auto TLS · Static Uploads · Maintenance 503 Fallback)"]
        APP["Single Nuxt 4 / Nitro Process (Node 24 LTS)\n• SSR /c/:slug (Meta/OG + Non-PII Initial Payload)\n• Vue 3 SPA/Hybrid Admin Portal (/admin/*)\n• Nitro API Routes (/api/public/*, /api/admin/*)\n• Better Auth (/api/auth/*)\n• In-Process SQLite Outbox Poller (at-least-once)\n• Media Sanitizer (sharp)"]
        DB[("Local Disk: SQLite (WAL)\n(wheel.db + wheel.db-wal)")]
        MED[("Local Disk: Sanitized Media\n(hash-named WebP/PNG)")]
    end

    subgraph External["External Endpoints & Backups"]
        TG["Telegram Bot API (Outbound Only)\n(Reachability verified on prod host;\nindependent of prize issuance)"]
        SQNS["SQNS Booking Deep-Link\n(Client Redirect Only — Zero EHR API)"]
        PIX["Yandex Metrica / VK Ads\n(Client-Side, Strictly Consent-Gated)"]
        BAK[("Encrypted Backups\n(VACUUM INTO → age)\nLocal + Zero-Cost RF Copy")]
    end

    PUB --> CAD
    STF --> CAD
    CAD --> APP
    APP --> DB
    APP --> MED
    APP -.->|"Async native fetch + retries"| TG
    DB -.->|"Nightly VACUUM INTO + age"| BAK
    PUB -.->|"Result CTA click"| SQNS
    PUB -.->|"Only if Cookie Consent = Granted"| PIX
```

---

## 2. Repository Structure (Single Nuxt 4 App — No Monorepo)

```text
wheel/
├── AGENTS.md                       # Lean persistent agent rules (<6 KB)
├── .agents/
│   ├── rules/                      # Glob-scoped rules (frontend.md, backend-db.md)
│   └── skills/                     # Curated text-only skills (multi-step workflows)
├── docs/                           # Phase 0 (research), Phase 1 (product), Phase 2 (engineering)
├── app/                            # Nuxt 4 client/SSR source directory
│   ├── app.vue                     # Root shell + overlay surface sync
│   ├── error.vue                   # Branded Russian error / 404 screen
│   ├── assets/css/                 # main.css, fonts.css, tokens.css (@theme inline)
│   ├── components/
│   │   ├── admin/                  # AdminShell, CampaignShareDialog
│   │   ├── brand/                  # Inline RemeMark wordmark & monogram vectors
│   │   ├── campaign/               # CampaignPage, CertificateCard, PreviewStageFrame
│   │   ├── ui/                     # Copy-owned Reka UI primitives + shared controls
│   │   └── wheel/                  # Shared <WheelStage /> + <WheelSvg /> + <MiniWheelIcon />
│   ├── composables/                # Consent-gated pixels, staff auth, WAAPI spin, toast
│   ├── middleware/                 # Auth and role route guards
│   └── pages/
│       ├── index.vue               # Redirect / branded fallback
│       ├── c/[slug].vue            # Public standalone campaign page (SSR Meta/OG, minimal JS)
│       └── admin/                  # login, redeem, campaigns, campaigns/[id]/edit, leads, leads/[opaqueId], analytics, settings
├── server/                         # Nitro backend (runs in same Node process)
│   ├── api/
│   │   ├── healthz.get.ts          # Deep SQLite health check
│   │   ├── auth/[...all].ts        # Better Auth handler
│   │   ├── public/                 # spin, recovery, altcha, events, campaign refresh
│   │   └── admin/                  # redeem, entitlements, campaigns, media, leads, analytics, settings
│   ├── db/                         # SQLite WAL singleton, Drizzle schema, pragmas, migration runner
│   ├── middleware/                 # Security headers, split CSP, rate limits, Origin/CSRF check
│   ├── plugins/                    # Graceful startup/shutdown for in-process Telegram outbox poller
│   └── utils/                      # Auth/RBAC guards, atomic spin engine, outbox, logger (Pino), audit
├── shared/                         # Auto-shared TS code (client + server, zero DOM/Node-only imports)
│   ├── constants/                  # Enums, unambiguous 32-char code alphabet, reserved slugs, error codes
│   ├── domain/                     # Pure functions: wheel geometry, WCAG luminance, MSK expiry, phone E.164, CSV escape
│   └── schemas/                    # Shared Zod v4 schemas
├── drizzle/                        # Committed plain SQL migrations (drizzle-kit)
├── infra/                          # Portable Caddyfile, static maintenance page, backup/restore scripts, systemd/Dockerfile
├── tests/
│   ├── unit/                       # Pure domain & schema tests (Vitest)
│   ├── integration/                # Real SQLite WAL concurrency, spin, Better Auth & erasure tests (Vitest)
│   └── e2e/                        # Playwright + @axe-core/playwright mobile/desktop specs
├── nuxt.config.ts
├── drizzle.config.ts
├── vitest.config.ts
├── playwright.config.ts
├── eslint.config.mjs
└── package.json
```

---

## 3. Core Flows & Reconciled Invariant Resolution (`A1`–`A16`)

### 3.1 Public Page SSR (`/c/:slug`)
- Nuxt SSR renders `/c/:slug` with dynamic `<title>` and `<meta property="og:*">` via `useSeoMeta()` and hydrates strictly a **non-PII `PublicCampaignDTO`** (`INV-1.2`: never emits `weight`, `stock_cap`, `remaining_stock`, or unissued codes; maps depleted sectors per `exhausted_sector_mode` with `|E| == 1` fallback to `MARK_DEPLETED` per `INV-2.3`).
- Route-level code splitting keeps all `/admin/*` components, constructor state, and export utilities completely out of the `/c/:slug` JS bundle.

### 3.2 Atomic Server-Authoritative Spin Transaction (`BEGIN IMMEDIATE` — Fixes `A1`, `A2`, `A9`, `A11`, `A16`)
Executing the entire draw inside a **synchronous `better-sqlite3` `BEGIN IMMEDIATE` transaction** acquires SQLite's single writer lock up front — guaranteeing zero cross-campaign cooldown races (`A1`), zero stock oversell (`INV-3.1`/`3.3`), and zero mid-transaction async interleaving:
1. **Pre-transaction validation:** Verify honeypot empty, per-IP rate limit (generous CGNAT-safe window, `A7`), optional ALTCHA PoW (when enabled), and Zod v4 payload (canonical E.164 phone, `pdnConsent === true`).
2. **Inside `BEGIN IMMEDIATE` — Idempotency check FIRST (`A2`, `INV-5.1`):** Compute `idempotencyKeyHash = sha256(idempotencyKey)` and query `entitlements` by `(campaign_id, idempotency_key_hash)`. If found (and within the 15-min active retry window, not `VOIDED`/erased), return `200 OK` with the exact committed result + refresh the `HttpOnly` recovery cookie without re-running RNG, stock decrement, or outbox enqueue.
3. **Campaign status & MSK window check (`INV-8.3`):** Re-read `campaigns` row; verify `status === 'ACTIVE'` and `starts_at_ms <= now_ms <= ends_at_ms`. If paused/ended mid-form, abort immediately with **zero lead, zero entitlement, zero PDn persisted**.
4. **Within-campaign & cross-campaign phone dedup (`A1`, `INV-4.2`, `INV-4.3`):** Check `leads` for `(campaign_id, canonical_phone)` AND, if `cooldown_mode === 'CLINIC_COOLDOWN_DAYS'`, check across all clinic campaigns within the rolling `cooldown_days` window. Because `BEGIN IMMEDIATE` serializes writers globally, two simultaneous requests across Campaign A and Campaign B cannot both pass (`A1` resolved!). If duplicate, abort with `409 ALREADY_PARTICIPATED` containing **zero prize/code disclosure** (`INV-5.3`).
5. **Eligible sector set $E$ & CSPRNG draw (`INV-1.1`, `INV-2.3`, `INV-2.4`, `A9`):** Read `ACTIVE` sectors where `weight >= 1` and (`stock_cap IS NULL` or `issued_count < stock_cap`).
   - If $E = \emptyset$: if `campaigns.exhausted_alerted === 0`, flip `exhausted_alerted = 1` and enqueue **one** deduplicated `EXHAUSTED` row in `telegram_deliveries` (`A9`), commit that flag, and return `409 CAMPAIGN_EXHAUSTED`.
   - Otherwise draw `r = crypto.randomInt(0, totalWeight)` using OS CSPRNG.
6. **Atomic stock increment & code generation (`A11`, `INV-3.2`, `INV-3.5`):** Increment `issued_count = issued_count + 1` (enforced by `CHECK`). For `AUTO_GENERATED`, generate **≥8 random chars** from the 32-char unambiguous alphabet (`23456789ABCDEFGHJKLMNPQRSTUVWXYZ`, rejecting `TEST-*`), retrying cleanly inside the SQLite transaction if `SQLITE_CONSTRAINT_UNIQUE` ever fires (`A11`). Check low-stock/zero-stock crossing (`low_stock_alerted` / `depleted_alerted`) and enqueue at most one alert per threshold crossing.
7. **Persist lead, entitlement, snapshots, funnel event & outbox (`INV-7.2`–`8.1`, `A16`):**
   - Compute inclusive MSK `expires_at_ms` (`YYYY-MM-DD 23:59:59.999+03:00`).
   - Generate a 256-bit random `recoverySecret` (stored strictly as `recovery_token_hash = sha256(recoverySecret)` with `recovery_expires_at_ms = min(expires_at_ms, now_ms + 30d)`).
   - Insert `leads` (`opaque_id`, `consent_snapshot`, `attribution`), `entitlements` (`opaque_lookup_token`, `terms_snapshot`, `expires_at_ms`, `recovery_token_hash`, `recovery_expires_at_ms`), `campaign_events` (`wheel_lead_submit`, `A16`), `telegram_deliveries` (`PENDING`, PII-free by default), and `audit_logs` (`ENTITLEMENT / ISSUED`, IDs only — no raw PII).
8. **Response & Bounded Recovery Cookie (`A3`, `INV-1.3`, `INV-5.2`):**
   - Set `HttpOnly; Secure; SameSite=Lax; Path=/api/public/campaigns/<slug>` cookie carrying `recoverySecret` (invisible to JS/XSS, never placed in query strings or Pino logs, revocable immediately on `VOIDED`/erasure).
   - Return `winningSectorId`, `landingOffsetRatio ∈ [0.15, 0.85]` (inside `[12%, 88%]`), and the non-PII `EntitlementViewDTO`.
   - Any unexpected `SQLITE_CONSTRAINT_UNIQUE` race maps cleanly to replay (same key) or `409 ALREADY_PARTICIPATED` (never 500, `A2`).

### 3.3 Interrupted-Session Recovery (`A3`, `INV-5.2`)
- `POST /api/public/campaigns/:slug/recovery` reads the `HttpOnly` recovery cookie (never query strings!), hashes it (`sha256`), and looks up `entitlements.recovery_token_hash` scoped to `campaign_id`:
  - No usable cookie in this browser (every first visit): `204` with no body, so a fresh visitor's console stays clean (client renders fresh campaign).
  - Expired (`now_ms > recovery_expires_at_ms`): `404` + clears cookie.
  - Unknown token, `VOIDED`, or parent lead erased (`leads.erased_at IS NOT NULL`): **`410 Gone`** + clears cookie (never leaks revoked voucher!).
  - `ISSUED` (or expired-unredeemed) / `REDEEMED`: returns safe `EntitlementViewDTO` (code, expiry, rules, SQNS CTA, status — zero raw patient phone/email/IP).
- Client also keeps `idempotencyKey` strictly in **`sessionStorage`** (tab-scoped, NOT `localStorage`) for the 15-minute dropped-connection retry window on `POST /spin` (`INV-5.1`).

### 3.4 Telegram Outbox & Operational Independence (`A6`, `A9`, `A10`)
- Single Nitro background poller queries `telegram_deliveries WHERE status = 'PENDING' AND next_attempt_at_ms <= now_ms ORDER BY id LIMIT 10` every 2–5s, sends via native `fetch` (`AbortSignal.timeout(8000)`), respects `429 retry_after`, retries with exponential backoff (`30s → 2m → 10m → 30m → 2h`), and transitions to `SENT` or `FAILED`.
- **Delivery guarantee (`A10`):** Explicitly **at-least-once** (a rare duplicate is possible only if the Node process crashes between Telegram returning `200 OK` and the local SQLite `UPDATE` committing).
- **Telegram independence (`A6`):** Prize issuance never waits on Telegram. The Admin home page surfaces a **Recent Winners & Failed Deliveries** widget so clinic staff remain fully operational even if Telegram is degraded or blocked.

---

## 4. Invariant Traceability Matrix

| Invariant Pillar | Enforced Primarily At | Verified By |
| :--- | :--- | :--- |
| **P1: Server CSPRNG & Zero Exposure** (`INV-1.1`–`1.3`) | `server/utils/spin.ts`, SSR `PublicCampaignDTO`, `shared/domain/wheel.ts` | `AT-01`, `AT-02` |
| **P2: Weights & Honest Depletion** (`INV-2.1`–`2.4`) | SQLite `CHECK`, `validateCampaignPublishable`, `exhausted_alerted` (`A9`) | `AT-03`, `AT-10` |
| **P3: Atomic Stock & Static Guard** (`INV-3.1`–`3.5`) | SQLite `BEGIN IMMEDIATE`, `CHECK`, ≥8-char code retry (`A11`) | `AT-04`, `AT-05`, `AT-14` |
| **P4: E.164 Phone & Anti-Abuse** (`INV-4.1`–`4.5`) | `BEGIN IMMEDIATE` cross-campaign cooldown (`A1`), partial unique index, CGNAT-safe limit (`A7`) | `AT-06`, `AT-08`, `A1` test |
| **P5: Idempotency & Recovery** (`INV-5.1`–`5.4`) | In-tx `idempotency_key_hash` check (`A2`), `HttpOnly` bounded recovery cookie (`A3`) | `AT-07`, `AT-08`, `A2`/`A3` tests |
| **P6: Guaranteed-Prize Lock** (`INV-6.1`–`6.4`) | `validateCampaignPublishable` + active-edit guard | `AT-09` |
| **P7: 3 Prize Types & MSK Expiry** (`INV-7.1`–`7.3`) | Zod v4 discriminated union + `shared/domain/msk.ts` + deterministic expiry | `AT-11` |
| **P8: Immutable Snapshots & Cutoff** (`INV-8.1`–`8.3`) | Frozen JSON snapshots + in-tx campaign status/window check | `AT-12`, `AT-13` |
| **P9: Orthogonal States & AuditLog** (`INV-9.1`–`9.5`) | Transition table (`A8`), SQLite `BEFORE UPDATE/DELETE` triggers (`A15`), full erasure (`A4`/`A5`) | `AT-12`, `AT-14`, `AT-15` |
| **P10: Zero-DB Test Spin** (`INV-10.1`–`10.3`) | Zero-write preview mode + `CHECK` banning `TEST-*` prefix + redeem rejection | `AT-15` |
