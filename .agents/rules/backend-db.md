---
trigger: glob
globs:
  - 'server/**/*'
  - 'shared/**/*'
  - 'drizzle.config.ts'
---

# Backend, Database & Security Rules (Nitro / SQLite / Drizzle / Better Auth)

## SQLite WAL & Transactional Integrity

- Open SQLite exclusively on local disk with mandatory pragmas: `journal_mode = WAL`, `synchronous = NORMAL`, `foreign_keys = ON`, `busy_timeout = 5000`, `temp_store = MEMORY`.
- Store timestamps as integer UTC epoch milliseconds (`*_ms`) and convert strictly via `Europe/Moscow` helpers in `shared/domain/msk.ts`.
- Execute atomic multi-step mutations (spin draw + cross-campaign cooldown + stock decrement + outbox enqueue, 152-FZ erasure) inside synchronous `better-sqlite3` **`BEGIN IMMEDIATE`** transactions (`db.transaction(...)` with `.immediate()`).
- Inside the spin transaction: re-read `idempotency_key_hash` FIRST (`A2`), check campaign status & MSK window (`INV-8.3`), check within-campaign & cross-campaign phone dedup (`A1`), use `crypto.randomInt` CSPRNG, retry ≥8-char unambiguous code generation cleanly on `SQLITE_CONSTRAINT_UNIQUE` (`A11`), and map any constraint collision cleanly (never HTTP 500).
- Never pass untrusted strings to Drizzle `sql.identifier()` (CVE-2026-39356 mitigation).
- Backups MUST use `VACUUM INTO` (never raw file copies of live WAL files).

## Better Auth, RBAC & Sessions

- Use `better-auth` (`>= 1.7.16`) with email+password + `twoFactor` ONLY; keep `disableSignUp: true`, `session.cookieCache` disabled, and all OAuth/magic-link/org/API-key plugins off.
- Every `/api/admin/*` route MUST explicitly call `requireStaff(event, { roles })` (default-deny).
- Enforce both idle TTL (`lastActivityAt`) and absolute TTL (`expiresAt`), revoking all sessions on password/role/active-flag/2FA-reset change (`A14`). Administrator 2FA is optional (never block sign-in with mandatory TOTP enrollment; verify TOTP on sign-in when enabled on an account).
- Use per-(account + IP) progressive backoff — never a global account lock that can DoS the sole administrator (`A13`).
- Verify strict `Origin` header on all mutating endpoints.

## Recovery, Erasure, Privacy & Hardening

- Never accept recovery credentials in URL query strings or store eternal bearer secrets in `localStorage`. Use `HttpOnly; Secure; SameSite=Lax` path-scoped cookies with SHA-256 DB hash, explicit TTL, and `410 Gone` on `VOIDED`/erasure (`A3`).
- 152-FZ DSAR erasure (`A4`, `A5`): void open entitlements, null lead PII & identifying attribution (`yclid`, `rb_clickid`, `ym_uid`, `entry_url` params), cancel `PENDING` & scrub all `telegram_deliveries` for that lead, scrub `redemption_note`/`void_reason`, null `recovery_token_hash`, and NEVER claim ordinary phone hashes are anonymization.
- Never write raw patient PII into `audit_logs`, Pino logs, or default Telegram alerts (`telegram_include_pii = false`). Protect `audit_logs` with `BEFORE UPDATE` and `BEFORE DELETE` SQLite `ABORT` triggers.
- Hard-reject SVG uploads by magic bytes BEFORE passing buffers to `sharp`; re-encode without metadata to strip EXIF/GPS.
- Neutralize formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`) in CSV/XLSX exports and prepend UTF-8 BOM to CSV.
- Prize issuance must never depend on Telegram reachability (`A6`); outbox uses at-least-once semantics (`A10`) with deduplicated `LOW_STOCK` and `EXHAUSTED` (`A9`) alerts.
