# 03 — Database Schema & API Contracts

> Single source of truth for the SQLite (WAL) schema (Better Auth managed tables + 8 domain tables) and Zod v4 validated Nitro API contracts. Reconciled with `A1`–`A16`.

---

## 1. SQLite Configuration & Pragmas (Mandatory on Connection Open)

```sql
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
PRAGMA temp_store = MEMORY;
```

- All timestamps stored as **integer UTC epoch milliseconds (`*_ms` / `INTEGER`)** for exact, timezone-safe SQLite comparison, converted strictly via `Europe/Moscow` helpers in `shared/domain/msk.ts`.
- All IDs use `TEXT` (UUIDv7 / opaque random tokens for non-enumerable routes), except append-only event/audit logs (`INTEGER PRIMARY KEY AUTOINCREMENT`).

---

## 2. Database Schema

### 2.1 Better Auth Managed Tables (`better-auth@1.7.29`, Drizzle SQLite Adapter)
- **`user`**: Standard Better Auth user fields + additional fields `role` (`'admin_marketer' | 'reception'`, default `'reception'`), `isActive` (`INTEGER DEFAULT 1`), `twoFactorEnabled` (`INTEGER DEFAULT 0`).
- **`session`**: Standard Better Auth session fields + `expiresAt`, `lastActivityAt` *(for idle + absolute TTL enforcement, `A14`)*, `ipAddress`, `userAgent`.
- **`account`**: Credential password hash (`email` + `password` only; OAuth providers disabled).
- **`verification`**: Better Auth internal verification records (magic-link/OTP plugins off).
- **`two_factor`**: Encrypted TOTP secret + hashed one-time backup codes (managed by `twoFactor()` plugin).

### 2.2 Domain Tables (8 Lean Tables — No `media_assets` or `security_nonces` Bloat)

- **`clinic_settings`** *(singleton `id = 1 CHECK (id = 1)`)*: `telegram_chat_ids_json`, `telegram_include_pii` (`INTEGER DEFAULT 0`), `telegram_include_utm` (`INTEGER DEFAULT 0`), `yandex_metrica_id` (`DEFAULT '94949330'`), `vk_pixel_id` (`DEFAULT '3386239'`), `default_sqns_booking_url`, `data_retention_days` (`DEFAULT 365`), `updated_at_ms`. *(Secret `TELEGRAM_BOT_TOKEN` stays in env only.)*
- **`campaigns`**: `id` (`TEXT PK`), `slug` (`TEXT UNIQUE`), `name`, `status` (`CHECK (status IN ('DRAFT','ACTIVE','PAUSED','ENDED'))`), `is_archived` (`INTEGER DEFAULT 0`), `is_guaranteed_prize` (`INTEGER DEFAULT 1`), `starts_at_ms`, `ends_at_ms`, `show_countdown` (`INTEGER DEFAULT 1`), `exhausted_sector_mode` (`CHECK (... IN ('MARK_DEPLETED','AUTO_HIDE'))`), `exhausted_alerted` (`INTEGER DEFAULT 0` — `A9` dedupe), `cooldown_mode` (`CHECK (... IN ('INDEPENDENT','CLINIC_COOLDOWN_DAYS'))`), `cooldown_days`, `validity_mode` (`CHECK (... IN ('FIXED_DATE','RELATIVE_DAYS'))`), `validity_fixed_date` (`YYYY-MM-DD`), `validity_relative_days`, `redemption_hard_cutoff_date`, `theme_preset`, `appearance_config_json`, `form_config_json`, `legal_config_json`, `result_config_json`, `telegram_override_json`, `published_at_ms`, `created_by_user_id` (`FK → user.id`), `created_at_ms`, `updated_at_ms`.
  - Check: `CHECK (starts_at_ms IS NULL OR ends_at_ms IS NULL OR ends_at_ms > starts_at_ms)`.
- **`campaign_sectors`**: `id` (`TEXT PK`), `campaign_id` (`FK → campaigns.id ON DELETE CASCADE`), `display_order` (`INTEGER`), `status` (`CHECK (status IN ('ACTIVE','ARCHIVED'))`), `short_label`, `full_title`, `color_hex`, `icon_path` *(hash-named sanitized file path on disk)*, `prize_type` (`CHECK (... IN ('FIXED_DISCOUNT','PERCENT_DISCOUNT','FREE_SERVICE_OR_GIFT'))`), `prize_payload_json`, `offer_rules_json`, `weight` (`INTEGER CHECK (weight BETWEEN 1 AND 9999)`), `stock_cap` (`INTEGER CHECK (stock_cap IS NULL OR stock_cap >= 1)`), `issued_count` (`INTEGER DEFAULT 0 CHECK (issued_count >= 0 AND (stock_cap IS NULL OR issued_count <= stock_cap))`), `code_mode` (`CHECK (... IN ('AUTO_GENERATED','STATIC'))`), `code_prefix` (`DEFAULT 'REME-' CHECK (UPPER(code_prefix) NOT LIKE 'TEST%')`), `static_code` (`CHECK (static_code IS NULL OR UPPER(static_code) NOT LIKE 'TEST%')`), `low_stock_threshold` (`DEFAULT 5`), `low_stock_alerted` (`DEFAULT 0`), `depleted_alerted` (`DEFAULT 0`), `result_override_json`, `created_at_ms`, `updated_at_ms`.
  - Index: `(campaign_id, status, display_order)`.
- **`leads`**: `id` (`TEXT PK`), `opaque_id` (`TEXT UNIQUE` — ≥128-bit random URL-safe token), `campaign_id` (`FK → campaigns.id`), `canonical_phone` (`TEXT` nullable — nulled on erasure), `display_name`, `email`, `custom_fields_json`, `follow_up_status` (`CHECK (... IN ('NEW','CONTACTED','BOOKED','WON','LOST')) DEFAULT 'NEW'`), `follow_up_note`, `attribution_json`, `consent_snapshot_json`, `marketing_consent` (`INTEGER NOT NULL`), `erased_at_ms`, `erased_by_user_id` (`FK → user.id`), `created_at_ms`.
  - **Partial Unique Index (`INV-4.2`, `INV-4.5`):** `CREATE UNIQUE INDEX uq_leads_campaign_phone ON leads(campaign_id, canonical_phone) WHERE canonical_phone IS NOT NULL;`
  - Indexes: `(canonical_phone, created_at_ms DESC) WHERE canonical_phone IS NOT NULL`, `(campaign_id, created_at_ms DESC)`.
- **`entitlements`**: `id` (`TEXT PK`), `lead_id` (`TEXT UNIQUE FK → leads.id`), `campaign_id` (`FK → campaigns.id`), `sector_id` (`FK → campaign_sectors.id`), `idempotency_key_hash` (`TEXT NOT NULL`), `idempotency_expires_at_ms` (`INTEGER NOT NULL`), `recovery_token_hash` (`TEXT` nullable — nulled on `VOIDED`/erasure, `A3`), `recovery_expires_at_ms` (`INTEGER`), `opaque_lookup_token` (`TEXT UNIQUE` — encoded in voucher QR), `code` (`TEXT NOT NULL`), `code_mode` (`CHECK (... IN ('AUTO_GENERATED','STATIC'))`), `status` (`CHECK (status IN ('ISSUED','REDEEMED','VOIDED')) DEFAULT 'ISSUED'`), `expires_at_ms` (`INTEGER NOT NULL`), `terms_snapshot_json` (`TEXT NOT NULL`), `redeemed_at_ms`, `redeemed_by_user_id` (`FK → user.id`), `redemption_note`, `voided_at_ms`, `voided_by_user_id` (`FK → user.id`), `void_reason`, `created_at_ms`.
  - **Unique Indexes:**
    - `UNIQUE (campaign_id, idempotency_key_hash)` (`INV-5.1`, `A2`).
    - `CREATE UNIQUE INDEX uq_entitlements_auto_code ON entitlements(UPPER(code)) WHERE code_mode = 'AUTO_GENERATED';` (`INV-3.2`, `A11`).
    - `CREATE UNIQUE INDEX uq_entitlements_recovery ON entitlements(campaign_id, recovery_token_hash) WHERE recovery_token_hash IS NOT NULL;` (`A3`).
    - Indexes: `(UPPER(code))`, `(redeemed_by_user_id, redeemed_at_ms DESC) WHERE redeemed_by_user_id IS NOT NULL`.
- **`telegram_deliveries`**: `id` (`TEXT PK`), `event_type` (`CHECK (... IN ('LEAD_WON','LOW_STOCK','EXHAUSTED','TEST','OPS_ALERT'))`), `lead_id` (`FK → leads.id`), `campaign_id` (`FK → campaigns.id`), `chat_id`, `payload_text`, `status` (`CHECK (... IN ('PENDING','SENT','FAILED','CANCELLED')) DEFAULT 'PENDING'` — `CANCELLED` used by 152-FZ erasure `A4`), `attempt_count` (`DEFAULT 0`), `max_attempts` (`DEFAULT 5`), `next_attempt_at_ms`, `sent_at_ms`, `last_http_status`, `last_error`, `created_at_ms`, `updated_at_ms`.
  - Index: `CREATE INDEX idx_tg_outbox_pending ON telegram_deliveries(next_attempt_at_ms) WHERE status = 'PENDING';`, `(lead_id)`.
- **`campaign_events`** *(Complete 4-event funnel — `A16`)*: `id` (`INTEGER PRIMARY KEY AUTOINCREMENT`), `campaign_id` (`FK → campaigns.id`), `event_type` (`CHECK (... IN ('wheel_open','wheel_lead_submit','wheel_spin','sqns_booking_click'))`), `session_hash`, `device_type` (`CHECK (... IN ('mobile','tablet','desktop'))`), `utm_source`, `utm_campaign`, `ready_ms`, `created_at_ms`.
  - Index: `(campaign_id, event_type, created_at_ms)`.
- **`audit_logs`** *(Unified Append-Only Audit Trail — `INV-9.5`, `A15`)*: `id` (`INTEGER PRIMARY KEY AUTOINCREMENT`), `category` (`CHECK (... IN ('CONFIG','ENTITLEMENT','ACCESS','AUTH'))`), `action`, `actor_user_id` (`FK → user.id`), `actor_role`, `entity_type`, `entity_id`, `reason`, `diff_json` *(IDs & state diffs only — raw patient PII forbidden per `A4`)*, `ip_address`, `created_at_ms`.
  - **Append-Only Triggers (`A15`):** `BEFORE UPDATE ON audit_logs` and `BEFORE DELETE ON audit_logs` executing `SELECT RAISE(ABORT, 'audit_logs is append-only');`.

---

## 3. Authoritative Entitlement State Transition Table (`A8`)

- **Stored DB status:** `ISSUED` | `REDEEMED` | `VOIDED`.
- **Computed effective status:** `effectiveStatus = (status === 'ISSUED' && now_ms > expires_at_ms) ? 'EXPIRED' : status` (deterministic everywhere — zero batch expiry job required, `INV-7.3`, `AT-11`).

| Action | Allowed From (Effective) | Resulting Stored Status | Side Effects & Rules |
| :--- | :--- | :---: | :--- |
| **`ISSUE`** (Spin commit) | — | `ISSUED` | Sets `expires_at_ms` (`23:59:59.999+03:00`), frozen `terms_snapshot`, `audit_logs(ENTITLEMENT/ISSUED)`. |
| **`REDEEM`** (Reception / Admin) | `ISSUED` (`now_ms <= expires_at_ms`) | `REDEEMED` | Atomic conditional `UPDATE ... WHERE id=? AND status='ISSUED' AND expires_at_ms >= ?`; sets `redeemed_at_ms`, `redeemed_by_user_id`, optional `redemption_note`; logs `ENTITLEMENT/REDEEMED`. |
| **`EXTEND`** (Admin only, mandatory reason) | `ISSUED` **or** `EXPIRED` *(unredeemed)* — allowed even on `ENDED` campaign | `ISSUED` | **Hard-blocked** on `REDEEMED` and `VOIDED`. Updates `expires_at_ms` to new `YYYY-MM-DD 23:59:59.999+03:00`; preserves `terms_snapshot.originalExpiresAtMsk`; logs `ENTITLEMENT/EXTENDED`. |
| **`VOID`** (Admin only, mandatory reason) | `ISSUED` **or** `EXPIRED` *(unredeemed)* | `VOIDED` | **Hard-blocked** on `REDEEMED`. Sets `voided_at_ms`, `voided_by_user_id`, `void_reason`; nulls `recovery_token_hash` (`410`); **zero stock return**, keeps anti-repeat; logs `ENTITLEMENT/VOIDED`. |
| **`UNREDEEM`** (Admin only, mandatory reason) | `REDEEMED` | `ISSUED` *(evaluates immediately to `ISSUED` or `EXPIRED`)* | **Clears** `redeemed_at_ms = NULL`, `redeemed_by_user_id = NULL`, `redemption_note = NULL`; logs prior redemption details + reason in `audit_logs(ENTITLEMENT/UNREDEEMED)`. |

---

## 4. Nitro HTTP API Contracts

All JSON payloads validate through shared **Zod v4** schemas in `shared/schemas/`. Uniform error shape: `{ error: { code, message, details?, requestId } }`.

### 4.1 Public Endpoints (`/api/public/*`)
- `GET /c/:slug` — Nuxt SSR standalone campaign page (`PublicCampaignDTO` + Meta/OG).
- `GET /api/public/campaigns/:slug` — Refresh non-PII `PublicCampaignDTO` (zero weights/stock/codes).
- `GET /api/public/altcha/challenge` — Issue optional PoW challenge (when enabled).
- `POST /api/public/campaigns/:slug/spin` — Atomic `BEGIN IMMEDIATE` spin + lead commit; accepts `idempotencyKey` in body, sets `HttpOnly` bounded recovery cookie, returns `winningSectorId`, `landingOffsetRatio`, `entitlement`.
- `POST /api/public/campaigns/:slug/recovery` — Reads `HttpOnly` recovery cookie (never query string!), returns `200 EntitlementViewDTO`, `204` (no usable cookie in this browser), `404` (expired + clears cookie), or `410` (`VOIDED`/erased or unknown token + clears cookie).
- `POST /api/public/campaigns/:slug/events` — Records `wheel_open`, `wheel_spin`, or `sqns_booking_click` (`wheel_lead_submit` is recorded server-side on spin commit, `A16`). Returns `204`.

### 4.2 Auth Endpoints (`/api/auth/*` — Better Auth)
- Handled by `server/api/auth/[...all].ts` (sign-in, sign-out, session, `two-factor/enable`, `two-factor/verify-totp`, `two-factor/verify-backup-code`). Public `sign-up` endpoints disabled (`disableSignUp: true`).

### 4.3 Clinic Portal Endpoints (`/api/admin/*` — Authenticated + CSRF/Origin + RBAC + Admin MFA)
- **Redemption (`reception` & `admin_marketer`):**
  - `GET /api/admin/redeem/lookup?q=` — E.164 phone, unique code, or USB 2D `opaque_lookup_token`; hard-rejects `TEST-*`; flags shared `STATIC` codes (`requirePhoneForStaticCode: true`); sorts active `ISSUED` nearest-expiry first.
  - `GET /api/admin/redeem/my-shift` — Current user's recent redemptions (16h window).
  - `POST /api/admin/entitlements/:id/redeem` — Atomic conditional `REDEEM` (`409 ALREADY_REDEEMED` with prior timestamp + staff name on race).
- **Exceptions, Campaigns, Media, Leads, Analytics & Settings (`admin_marketer` only):**
  - `POST /api/admin/entitlements/:id/{extend,void,unredeem}` — Enforces §3 transition table + mandatory reason + `audit_logs`.
  - `GET/POST /api/admin/campaigns`, `GET/PATCH /api/admin/campaigns/:id`, `POST /api/admin/campaigns/:id/{clone,publish,pause,resume,end,archive}`, `GET /api/admin/campaigns/:id/qr.{svg,png}`.
  - `POST /api/admin/media` — Multipart ≤5 MB, magic-byte whitelist (`jpg`/`png`/`webp`, raw SVG banned), `sharp` re-encode + EXIF strip → hash-named local file.
  - `GET /api/admin/leads`, `GET /api/admin/leads/:opaqueId`, `PATCH /api/admin/leads/:opaqueId/followup`, `POST /api/admin/leads/:opaqueId/telegram-retry`, `POST /api/admin/leads/:opaqueId/erase` (complete 152-FZ erasure across all tables, `A4`/`A5`), `GET /api/admin/leads/export.{csv,xlsx}` (formula-safe + `ACCESS` audit log).
  - `GET /api/admin/dashboard/recent` — In-app recent winners, low-stock flags, and failed Telegram deliveries (`A6` operational resilience).
  - `GET /api/admin/analytics/overview?campaignId=&from=&to=` — MSK funnel (`wheel_open → wheel_lead_submit → wheel_spin → sqns_booking_click → redeemed`), median `ready_ms` from campaign setup to its first ready client render, prize distribution and UTM/device breakdown.
  - `GET/PATCH /api/admin/settings`, `POST /api/admin/settings/telegram-test`, `GET/POST/PATCH /api/admin/staff`, `GET /api/admin/audit-logs`.
