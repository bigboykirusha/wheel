---
name: db-integrity-and-security-audit
description: >-
  Use when designing or reviewing SQLite schema migrations, atomic spin transactions,
  Better Auth configuration, RBAC, recovery credentials, 152-FZ data erasure, uploads,
  exports, or pre-release security audits.
---

# Database Integrity & Security Audit Runbook

Multi-step verification checklist ensuring zero regressions across `INV-1.1`–`INV-10.3`, `A1`–`A16`, OWASP ASVS 5.0, and 152-FZ.

## Step 1 — SQLite Concurrency & Transaction Boundaries

- Verify connection initializes `WAL`, `synchronous = NORMAL`, `foreign_keys = ON`, `busy_timeout = 5000`.
- Verify spin commit runs inside synchronous `better-sqlite3` **`BEGIN IMMEDIATE`**:
  - Re-reads `idempotency_key_hash` FIRST (`A2`).
  - Re-validates campaign `ACTIVE` + MSK window (`INV-8.3`, zero PDn persisted on reject).
  - Checks both within-campaign AND cross-campaign phone cooldown atomically (`A1`).
  - Uses `crypto.randomInt` CSPRNG; increments `issued_count` under `CHECK`; retries ≥8-char unambiguous code on `UNIQUE` (`A11`).
  - Records `wheel_lead_submit` (`A16`), deduped `LOW_STOCK` / `EXHAUSTED` (`A9`) outbox rows, and PII-free `audit_logs`.
- Verify no untrusted string ever enters Drizzle `sql.identifier()`.

## Step 2 — Entitlement State Machine (`A8`) & Test-Spin Isolation (`INV-10`)

- Confirm `EXPIRED` is computed deterministically (`status === 'ISSUED' && now_ms > expires_at_ms`).
- Confirm `REDEEM` uses atomic conditional `UPDATE ... WHERE id=? AND status='ISSUED' AND expires_at_ms >= ?`.
- Confirm `EXTEND` and `VOID` are blocked on `REDEEMED`/`VOIDED`, and `UNREDEEM` clears `redeemed_*` while recording full reversal in `audit_logs`.
- Confirm `TEST-*` prefixes are rejected on save/publish and at `/admin/redeem`, and test spins write `0` DB/outbox/event rows.

## Step 3 — Auth, RBAC, Recovery & Anti-Abuse (`A3`, `A7`, `A13`, `A14`)

- Confirm Better Auth (`>= 1.7.16`) has `disableSignUp: true`, `session.cookieCache` off, and OAuth/magic-link/org plugins disabled.
- Confirm every `/api/admin/*` route enforces explicit role checks + optional TOTP when enabled on an account + idle & absolute session expiration + session revocation on credential/role/active/2FA change + surface-scoped Origin check.
- Confirm per-(account + IP) progressive backoff (no global admin lockout DoS).
- Confirm recovery uses `HttpOnly` bounded cookie (hashed in DB, TTL enforced, `410` on `VOIDED`/erasure), never query strings or eternal `localStorage` tokens.

## Step 4 — 152-FZ Privacy, Complete Erasure (`A4`, `A5`), Uploads & Exports

- Confirm DSAR erasure runs atomically and scrubs: `leads` PII + identifying attribution, `telegram_deliveries` (`CANCELLED` + scrubbed payloads/errors), `entitlements` (`VOIDED`, scrubbed notes/reasons, nulled `recovery_token_hash`), and `consent_snapshot` raw identifiers (never claiming phone hashes are anonymous).
- Confirm zero raw patient PII in `audit_logs`, Pino logs, or default Telegram alerts.
- Confirm media uploads reject SVG by magic bytes before `sharp` and strip EXIF; confirm CSV/XLSX exports neutralize leading `=`, `+`, `-`, `@`, `\t`, `\r`.
