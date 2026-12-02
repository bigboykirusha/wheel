# 06 — Infrastructure, Zero-Cost Deployment & Operations

> **Hard Business Constraint:** **Zero additional recurring costs.** No paid managed databases, no dedicated staging server, no paid S3/monitoring/APIs/proxies/subscriptions, and **no paid fallback is approved**. Production hosting remains explicitly **unresolved (`UR-3`)** until available clinic/owner resources are confirmed — without blocking local development.
> **Complete Operational & Tilda Runbook:** See [`../operations/deployment-and-tilda-runbook.md`](../operations/deployment-and-tilda-runbook.md) for dual-subdomain (`wheel.reme-clinic.ru` + `admin-wheel.reme-clinic.ru`) Caddy setup, `systemd` units, `pnpm db:provision-admin`, backup/restore verification, and Tilda integration snippets.

---

## 1. Hosting Reality & Unresolved Status (`UR-3`)

1. **Regulatory Boundary (152-FZ Art. 18(5) / 23-FZ):** Primary storage of RF citizen personal data (patient phone numbers) MUST reside inside the Russian Federation. Foreign free tiers (Oracle Always Free, Fly, Render, Vercel, Cloudflare D1/Workers proxying PD) are **ineligible** as primary hosts.
2. **Do Not Assume Existing Hosting:** Repository documentation records only Tilda (`reme-clinic.ru`), SQNS, Yandex Metrica, and VK Ads — no existing Linux server is confirmed yet.
3. **Zero-Cost Hosting Candidates to Evaluate When Confirming `UR-3`:**
   - **Candidate 1 (Preferred if available):** An always-on RF Linux server / hosting account with Node.js + local persistent disk already paid for by Re'Me Clinic / ООО «РАЗВИТИЕ» / project owner (`0 ₽` incremental).
   - **Candidate 2:** Verified genuinely free RF-resident compute tier (e.g., Yandex Cloud serverless/compute free-tier quota — *must verify permanent non-expiring VM/disk quota in console before relying on it; do not treat temporary start grants as permanent*).
   - **Candidate 3:** Dedicated clinic-owned always-on Linux mini-PC (separate from shared reception PCs running SQNS/VoIP) with static/public IP, UPS, and auto-restart — *viable only if clinic internet uptime meets QR-poster expectations*.
4. **No Paid Fallback Approved:** Do not provision any paid VPS, DBaaS, S3, or monitoring subscription without explicit future owner sign-off.

---

## 2. Portable Single-Process Deployment Strategy

Because the application is **one Nuxt 4 Nitro `node-server` process + one local SQLite WAL file + local sanitized media directory**, deployment is completely portable across any RF Linux host (bare-metal `systemd` or single Docker container):

```text
[Internet :443]
    ↓
[Caddy Reverse Proxy]  ──► Static /uploads/* (nosniff, immutable cache)
    │                  ──► On 502/503 or /srv/maintenance/ENABLED:
    │                      Branded static Re'Me Maintenance Fallback HTML
    ▼
[Nuxt 4 Nitro Process (Node 24 LTS, 127.0.0.1:3000)]
    ├── /var/lib/reme-wheel/wheel.db (+ -wal, -shm)   [local disk ONLY, never NFS]
    └── /var/lib/reme-wheel/uploads/                  [hash-named sanitized WebP/PNG]
```

### Key Operational Pieces (All Zero Recurring Cost)
- **Domain & TLS:** Two `A` records, `wheel.reme-clinic.ru` and `admin-wheel.reme-clinic.ru` at existing DNS (existing Tilda `reme-clinic.ru` untouched; verify Tilda/registrar subdomain record support early in `UR-3`). **Caddy** handles automatic ACME TLS and allows switching ACME CA or loading a manual certificate without code changes if Let's Encrypt behavior from RF changes.
- **Process Management & Simple Rollback:**
  - Build release artifact (`pnpm build` → `.output/`), place into versioned directory `/opt/reme-wheel/releases/<timestamp-sha>/`, symlink `/opt/reme-wheel/current`, run forward-only Drizzle migrations after taking a pre-migration `VACUUM INTO` snapshot, and restart the `systemd` service (`reme-wheel.service`).
  - **15-second restart window** is seamlessly covered by Caddy's branded static Maintenance Fallback page (`+7 499 372 27 97` + SQNS booking link).
  - **Rollback (<15s):** Switch `current` symlink back to the previous release directory (and restore pre-migration SQLite snapshot if a migration ran) and restart `systemd`.
- **Environment Variables & Secrets:** Root-owned `0600` `.env` file loaded by `systemd` (`EnvironmentFile=`) and validated fail-fast at boot via Zod (`server/utils/env.ts`). Never committed to Git.

---

## 3. Encrypted Backups & Verified Restoration (Privacy-Safe)

1. **Nightly Atomic Snapshot (Zero-Lock, Zero-Cost):**
   - Run SQLite **`VACUUM INTO '/var/backups/reme-wheel/wheel-YYYYMMDD.db'`** (produces a clean, transactionally consistent standalone snapshot even under active WAL writes — never `cp` a live WAL file!).
   - Bundle `wheel-YYYYMMDD.db` + `/var/lib/reme-wheel/uploads/` and encrypt asymmetrically with **`age -r <PUBLIC_KEY>`** (private key stored strictly offline by the owner — never on the server).
   - Retain 14 daily encrypted archives locally + sync encrypted archives to a **zero-cost RF-resident location** (e.g., Yandex Disk 5 GB free tier inside RF, verifying API quota, plus periodic manual offline copy to owner hardware).
2. **Restore Verification Policy (Strict PD Protection):**
   - **Never restore real patient personal data onto an unapproved developer laptop or foreign environment.**
   - Routine quarterly restore drills outside the approved production RF environment MUST run against **synthetic or properly anonymized test backups** (`pnpm db:seed:synthetic` → backup → `age` encrypt → decrypt → restore → integrity & row-count check).
   - Production encrypted backup decryption/integrity checks (`age -d` + `PRAGMA integrity_check`) execute strictly inside the approved RF production environment or an approved clinic-controlled RF machine.

---

## 4. Health Checks, Logging & Telegram Reachability

- **Health Endpoint (`GET /api/healthz`):** Runs `SELECT 1` on SQLite and checks outbox poller heartbeat; returns `200 { ok: true }` (zero PD, zero internal versions).
- **Zero-Cost Uptime & Backup Dead-Man's Switch:** Free-tier HTTP healthcheck + backup heartbeat ping (e.g., Healthchecks.io free tier / UptimeRobot free tier — sends **zero personal data**, strictly an HTTP 200 status ping on `/api/healthz` and a bare heartbeat URL after nightly backup succeeds).
- **Logs & Errors:** Pino structured JSON (strict PII redaction) written to stdout → managed by `systemd`/`journald` size-capped rotation (zero Sentry/GlitchTip/Grafana server overhead). Unhandled 5xx bursts log locally and trigger a PII-free alert to Admin dashboard + Ops Telegram chat (if reachable).
- **Pre-Launch Telegram Verification:** Because Telegram Bot API reachability from Russian networks is contested in 2026, **explicitly test outbound HTTPS to `api.telegram.org` from the confirmed production host** during provisioning. Prize issuance never depends on Telegram, and `/admin` provides an in-app **Recent Winners & Failed Deliveries** feed. No paid proxy, MAX bot, or email automation is added unless a concrete operational need is confirmed.
