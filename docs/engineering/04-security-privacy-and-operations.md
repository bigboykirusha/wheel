# 04 — Security, Privacy & Operational Requirements

> Reconciled with `10-independent-review.md` (`A3`–`A7`, `A12`–`A15`) and the zero-additional-recurring-cost constraint. Aligns auth, anti-abuse, CSP, upload/export safety, and 152-FZ data protection to OWASP ASVS 5.0 and NIST SP 800-63B-4.

---

## 1. Authentication, Sessions & RBAC (`Better Auth` — `A13`, `A14`)

| Control | Verified Configuration & Project Guard |
| :--- | :--- |
| **Library & Version** | **`better-auth@1.7.29` (MIT)** — past the Nov 2026 `1.7.16` security batch & `1.6.22` / `CVE-2026-67337` 2FA fixes. Staff authenticate with **email and password**. Disabled: public sign-up (`disableSignUp: true`), OAuth, magic link, email OTP, passkeys, organizations, API keys, and `session.cookieCache` (so session revocations are authoritative in SQLite). |
| **Password Hashing & Policy** | Better Auth's built-in `scrypt` (N=16384, r=16, p=1, salted, timing-safe — verified compatible on Node 22/24 without extra native bindings). Policy: all staff roles ≥12 chars, max 128 chars; paste allowed; no forced rotation. |
| **Staff Provisioning** | Public registration disabled (`403`). Initial `admin_marketer` provisioned via `pnpm db:provision-admin` (zero synthetic fixtures); subsequent staff created/disabled by `admin_marketer` via `/api/admin/staff` (logged to `audit_logs`). |
| **Staff account recovery** | A clinic administrator resets a staff password in settings. Previously enrolled accounts also sign in with their existing email and password. |
| **Session Lifetime & Revocation (`A14`)** | Cookie `__Host-better-auth.session_token` (prod HTTPS; `HttpOnly`, `Secure`, `SameSite=Lax`). Enforce **both** idle TTL (`admin_marketer` 60m, `reception` 4h via `session.lastActivityAt`) and absolute TTL (`12h` via `session.expiresAt`). Changing password, changing role, or setting `isActive = false` immediately deletes all `session` rows for that user in SQLite. |
| **Brute-Force Protection (`A13`)** | Per-(account + IP) **progressive backoff** (never a 30-min global account lock that lets an attacker DoS the sole clinic admin!). Better Auth built-in rate limiter enabled on `/api/auth/sign-in/*`, backed by in-memory IP+email backoff + `AUTH` audit events. |
| **CSRF & Origin Guard** | Better Auth validates `Origin` / `Referer` + `SameSite=Lax`; custom Nitro middleware (`server/middleware/csrf.ts`) enforces strict `Origin` matching against `APP_ORIGIN` on all mutating `/api/admin/*` and `/api/public/*` requests. |
| **RBAC & IDOR** | Every `/api/admin/*` handler explicitly invokes `requireStaff(event, ['admin_marketer'])` or `requireStaff(event, ['admin_marketer', 'reception'])` (default-deny). Lead URLs (`/admin/leads/:opaqueId`) and voucher QRs (`opaque_lookup_token`) use ≥128-bit random tokens. Reception reaches leads only through redeem lookup and the reminder queue (`GET /api/admin/followups/expiring`, `POST /api/admin/followups/:opaqueId`): live certificates burning by the end of the 7th Moscow calendar day. A reminder call is advertising (38-FZ Art. 18), so the list shows only leads whose stored advertising consent text is the current one (it names phone calls). That consent is given on the certificate after the win (`POST /api/public/campaigns/:slug/reminders`, authenticated only by the HttpOnly recovery cookie and the public Origin check; audit `MARKETING_CONSENT_GIVEN` / `_WITHDRAWN` without PII); others are a bare count, with no name, phone or code. Promo codes are never listed. An outcome is accepted only for a lead that is in that callable queue at that moment (`409 LEAD_NOT_IN_QUEUE` otherwise), so reception cannot change any other lead's stage. One `ACCESS/FOLLOWUP_QUEUE_VIEW` audit row per opened list and `ACCESS/LEAD_FOLLOWUP_OUTCOME` per recorded call, without personal data. |

---

## 2. Proportionate Zero-Cost Anti-Abuse (`A7`, `A12`, `A16`)

Per `INV-4.4`, unverified phones are operational matching friction, not cryptographic identity proof. No paid CAPTCHA (no Yandex SmartCaptcha) and no paid SMS OTP:

1. **Honeypot Field:** Hidden CSS input (`company_website`) silently rejects naive form bots. *(Client-side elapsed-time checks are dropped per `A16` as trivially spoofed.)*
2. **CGNAT-Safe Per-IP Rate Limit (`A7`):** Single generous in-memory sliding-window limit (e.g., **45 spins / hour / IP**, configurable via env) so Moscow mobile CGNAT carriers and clinic guest Wi-Fi never falsely block legitimate QR-poster bursts. Trust `X-Forwarded-For` strictly from local Caddy loopback (`127.0.0.1` / `::1`).
   Anonymous funnel events (`POST /api/public/campaigns/:slug/events`) share the same in-memory sliding window with their own budget (**240 events / hour / IP**, `PUBLIC_EVENTS_PER_HOUR_PER_IP`); over the limit an event is dropped with `204`, so analytics cannot be inflated by a script and the visitor never sees an error. Trade-off: visitors behind one shared address (CGNAT, clinic Wi-Fi) share that budget, so in a heavy hour their funnel events are undercounted; certificates and spins are unaffected. Each limiter map is swept for stale keys at most once a minute and hard-capped at 50 000 keys (oldest evicted first), so a flood of unique IPs or sign-in emails costs neither CPU nor memory.
3. **Canonical E.164 Uniqueness (`A1`, `INV-4.2`–`4.3`):** Atomic SQLite `BEGIN IMMEDIATE` check + `uq_leads_campaign_phone` enforces fair per-phone limits within and across campaigns.
4. **Optional Self-Hosted ALTCHA PoW (`altcha-lib`, MIT):** Implemented behind an env toggle (`ALTCHA_ENABLED=false|true`, in-memory single-use nonce tracking). **Benchmark CPU solve time on low-end Android/iOS mobile devices in Phase 5 before enabling globally** so promo UX is never degraded.
5. **Static Code Risk (`A12`):** Optional `STATIC` code mode carries inherent risk if a shared code leaks (an unverified caller could claim it with any phone); accepted as documented operational trade-off (`INV-4.4`) mitigated by `requirePhoneForStaticCode` and preferring `AUTO_GENERATED` codes by default.

---

## 3. Recovery Credential Security, Split CSP, Uploads & Exports

- **Bounded Recovery Credential (`A3`):**
  - Never store eternal bearer tokens in `localStorage` or pass recovery tokens in query strings.
  - `POST /spin` sets an `HttpOnly; Secure; SameSite=Lax; Path=/api/public/campaigns/<slug>` cookie (256-bit random token stored as `SHA-256` hash in `entitlements.recovery_token_hash`, expiring at `min(expires_at, created_at + 30d)`).
  - `VOID` and 152-FZ erasure immediately null `recovery_token_hash` so recovery returns **`410 Gone`** and clears the cookie.
  - Client tab keeps `idempotencyKey` in **`sessionStorage`** only for the 15-minute dropped-connection retry window on `POST /spin` (scrubbed from Pino logs).
- **Promo code in the SQNS booking link:** an `ISSUED` certificate's booking URL carries its promo code as `utm_content`, so the SQNS UTM report shows which certificate a booking came from. The code is not a recovery credential (it opens nothing on this platform, and `/admin/redeem` still checks status, expiry and `TEST-*`). It does reach SQNS and browser history, and 152-FZ erasure cannot pull it back from SQNS; erasure still severs it from the lead here. Redeemed, expired and voided certificates book with the plain link; a `utm_content` the clinic set in the link itself is kept.
- **Split CSP Headers:**
  - `/admin/*`: Zero third-party scripts (`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'`).
  - `/c/*`: Strict base CSP + consent-gated `mc.yandex.ru` and `top-fwz1.mail.ru` (verified via `CSP-Report-Only` before launch; script tags never injected until cookie consent is granted).
  - Global headers: `HSTS`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`.
- **Sanitized Media Uploads (`AC-WHL-03`):** Max 5 MB at Caddy & Nitro → `file-type` magic-byte check strictly allowing `jpeg`/`png`/`webp` (**hard-ban SVG before `sharp`**) → `sharp(..., { limitInputPixels: 25_000_000, failOn: 'error' }).rotate().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })` → re-encode WebP/PNG without `.withMetadata()` (strips EXIF/GPS/polyglots) → hash-named local file served with `nosniff`.
- **Formula-Safe CSV & XLSX Exports (`AC-RED-03`):** Escape leading `=`, `+`, `-`, `@`, `\t`, `\r` (testing RU `+7...` phone rendering in Russian MS Excel & LibreOffice); prepend UTF-8 BOM for CSV; use explicit `String` cell types in `write-excel-file` for XLSX; log every export to `audit_logs(ACCESS/EXPORT_*)`.

---

## 4. 152-FZ / 23-FZ Privacy, Complete Erasure (`A4`, `A5`) & Telegram Clarity (`A6`)

- **RF Data Residency (23-FZ / 152-FZ Art. 18(5)):** Primary SQLite database, encrypted backups, and application logs with operational context MUST reside inside the Russian Federation. Zero foreign error trackers receiving payloads/PII. (Zero-cost external uptime pings carry zero PD — strictly HTTP status checks on `/healthz`.)
- **Telegram Outbound Clarity (`A6`):** Telegram Bot API (`api.telegram.org`) is the single outbound alert channel. **By default (`telegram_include_pii = false`), zero personal data is ever transmitted to Telegram** (alerts contain only Campaign Name, Prize Summary, MSK time, and opaque link `/admin/leads/:opaqueId`). Enabling PII fields requires explicit owner & legal sign-off (`UR-2`). Because Telegram availability in RF is contested, prize issuance is 100% decoupled from Telegram, and `/admin` surfaces an in-app **Recent Winners & Delivery Failures** feed.
- **Complete 152-FZ DSAR Erasure (`A4`):** Single atomic SQLite `BEGIN IMMEDIATE` transaction:
  1. Auto-`VOID` any open `ISSUED` entitlement (`void_reason = '[ERASED]'`, `recovery_token_hash = NULL`).
  2. Null `leads.canonical_phone`, `display_name`, `email`, `custom_fields_json`, `follow_up_note`; strip identifying attribution parameters (`yclid`, `rb_clickid`, `ym_uid`, `entry_url` query params) keeping only non-identifying aggregate `utm_source`/`utm_campaign`/`device_type`; stamp `erased_at_ms` and `erased_by_user_id`.
  3. Set `status = 'CANCELLED'` on all `PENDING` `telegram_deliveries` for that lead, and scrub `payload_text = '[ERASED]'` & `last_error = NULL` across **all** `telegram_deliveries` rows for that lead.
  4. Scrub `entitlements.redemption_note = NULL` and `void_reason = '[ERASED]'`.
  5. Record `audit_logs(ACCESS/DSAR_ERASE)` referencing `lead_id` only — **never** write patient PII (phone, name, email) into `audit_logs.reason` or `diff_json` for any action!
- **Consent Evidence vs. Erasure Honesty (`A5`):**
  - **Ordinary hashes of phone numbers (e.g., SHA-256 of `+79XXXXXXXXX`) are NOT anonymization** (a 10-digit RU phone space is trivially reversible) and are NOT used as "anonymous proof".
  - While active, `consent_snapshot_json` is immutable against campaign edits (`INV-8.1`). On DSAR erasure, raw identifiers (`client_ip`, `user_agent`, submitted contact identifiers) are removed from `consent_snapshot_json`, leaving strictly non-identifying legal metadata (`policy_urls`, `policy_sha256`, checkbox booleans, `submitted_at_ms`, `erased_at_ms`). Lawyer brief `UR-2` confirms whether full row deletion vs non-identifying metadata retention is required under 152-FZ Art. 21(4).
  - Erasure clears all free-text attribution in the lead, including UTM values, entry URL and click IDs. The lead keeps the device category and erasure timestamp.
- **AuditLog Threat Model (`A15`):** SQLite `BEFORE UPDATE` / `BEFORE DELETE` triggers protect `audit_logs` against application bugs and staff misuse; root OS shell compromise on the host is outside the single-clinic application threat model.
- **Pino Log Redaction:** Redact `req.headers.cookie`, `req.headers.authorization`, `*.phone`, `*.canonicalPhone`, `*.email`, `*.displayName`, `*.password`, `*.totpCode`, `*.idempotencyKey`, `*.recoverySecret`, `*.backupCode`.
