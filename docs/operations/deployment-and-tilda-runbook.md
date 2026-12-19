# Re'Me Clinic Wheel of Fortune — Deployment, Operations & Tilda Integration Runbook

Single-process production deployment, operations, and Tilda integration guide for Re'Me Clinic (`ООО «РАЗВИТИЕ»`).

---

## 1. Domain & Surface Architecture (One Process, One SQLite DB)

| Hostname (Configurable) | Surface & Role | Routing & Cookie Isolation |
| :--- | :--- | :--- |
| **`reme-clinic.ru`** | Existing Tilda clinic website | **Unchanged.** Hosted on Tilda (`project7012411`). Links out or embeds `/c/<slug>?embed=1`. |
| **`wheel.reme-clinic.ru`** | Public campaigns & certificates (`PUBLIC_APP_ORIGIN`) | `/` redirects `302` to active `/c/<slug>` (preserving UTM); `/admin*`, `/api/admin*`, `/api/auth*` return **`404`** at both Caddy and Nitro. Host-only recovery cookies (`Path=/api/public/campaigns/<slug>`). `robots.txt` closes `/admin` and `/api/` (except the share images `og.jpg` and `og.png`); each campaign page, including the `?embed=1` copy, carries a canonical URL without UTM. |
| **`admin-wheel.reme-clinic.ru`** | Staff workspace (`ADMIN_APP_ORIGIN`) | `/` redirects `302` to `/admin` (`/admin/campaigns` for admin, `/admin/redeem` for reception, `/admin/login` when signed out); `X-Robots-Tag: noindex, nofollow`, `robots.txt` disallows everything. Host-only, HttpOnly session cookie with the Secure attribute over HTTPS. |

**Local development & verification URLs (single process on port `3000`):**
- Public host simulation: `http://wheel.localhost:3000` (`/admin/*` blocked `404`)
- Staff host simulation: `http://admin-wheel.localhost:3000` (`/` enters staff portal)
- Combined single-origin fallback: `http://localhost:3000`
- The Tilda mock-up page `/admin/tilda-playground` exists only under `pnpm dev`: a production build omits it, because it would frame the live campaign (real spins and analytics events). For inline testing, add the playground origin to `TILDA_ALLOWED_ORIGINS`. For example, use `http://admin-wheel.localhost:3000` for the split-host playground. The default production allowlist contains the clinic Tilda origins.
- The clinic site owns the analytics consent notice. Verify that it shares `reme_analytics_consent=granted` with `wheel.reme-clinic.ru` for accepted analytics. Direct visitors without a readable grant get first-party attribution only.

---

## 2. Infrastructure Assessment & Zero-Recurring-Cost Requirement

1. **Existing Clinic Infrastructure Audit:** Passive inspection of `reme-clinic.ru` confirms Tilda Publishing (`project7012411`), SQNS online booking (`app3.sqns.ru?orgid=15452`), Yandex Metrica (`94949330`), and VK Ads (`3386239`). **No existing clinic-owned Linux server is publicly visible or confirmed yet (`UR-3`).**
2. **Regulatory & Cost Guardrails:**
   - Primary storage of RF patient phone numbers (`wheel.db` and backups) **must reside inside the Russian Federation** (152-FZ Art. 18(5) / 23-FZ). Foreign free tiers (Vercel, Fly, Render, Oracle) are ineligible.
   - **Zero additional recurring costs:** Deploy onto an existing RF Linux host already paid for by ООО «РАЗВИТИЕ» / owner, an always-on dedicated clinic Linux mini-PC on static IP + UPS (separate from shared reception workstations), or a verified permanent non-expiring RF cloud free tier. Do not purchase paid hosting without owner approval.
3. **Minimum Server Requirements:**
   - **OS:** Ubuntu 24.04 LTS or Debian 12/13 (x86_64 or arm64) inside RF
   - **Compute & Disk:** 1–2 vCPU, 1–2 GB RAM, 10+ GB **local SSD/NVMe** (SQLite WAL must never run over NFS/SMB network mounts)
   - **Runtime** — Node.js 24 LTS (`^24.15.0`) at `/usr/bin/node`, the pnpm version pinned in `package.json`, `caddy`, `sqlite3`, `age`, `tar`, `curl`.

---

## 3. Production Provisioning Step-by-Step

### 3.1 System User & Directories
```bash
sudo useradd --system --home-dir /var/lib/reme-wheel --create-home --shell /usr/sbin/nologin remewheel
sudo mkdir -p /opt/reme-wheel/releases /var/lib/reme-wheel/uploads /var/backups/reme-wheel /etc/reme-wheel /srv/maintenance
sudo chown -R remewheel:remewheel /var/lib/reme-wheel /var/backups/reme-wheel
sudo chmod 750 /var/lib/reme-wheel /var/backups/reme-wheel
```

### 3.2 DNS Configuration (Do Not Touch Root `reme-clinic.ru` Records)
At the clinic's domain DNS provider for `reme-clinic.ru`, add two `A` records pointing to the RF server's public IPv4 (leaving `@` and `www` pointing to Tilda):
```text
wheel.reme-clinic.ru.        300  IN  A  <RF_SERVER_IPV4>
admin-wheel.reme-clinic.ru.  300  IN  A  <RF_SERVER_IPV4>
```

### 3.3 Environment & Secret Configuration (`/etc/reme-wheel/reme-wheel.env`)
Generate random secrets (`openssl rand -base64 36`) and create `/etc/reme-wheel/reme-wheel.env` (`chmod 640`, `chown root:remewheel`):
```ini
NODE_ENV=production
PUBLIC_APP_ORIGIN=https://wheel.reme-clinic.ru
ADMIN_APP_ORIGIN=https://admin-wheel.reme-clinic.ru
APP_ORIGIN=https://wheel.reme-clinic.ru
NUXT_PUBLIC_APP_ORIGIN=https://wheel.reme-clinic.ru
NUXT_PUBLIC_ADMIN_ORIGIN=https://admin-wheel.reme-clinic.ru
BETTER_AUTH_URL=https://admin-wheel.reme-clinic.ru
BETTER_AUTH_SECRET=<min-32-char-random-secret>
TILDA_ALLOWED_ORIGINS="https://reme-clinic.ru https://www.reme-clinic.ru"
DATABASE_PATH=/var/lib/reme-wheel/wheel.db
UPLOADS_DIR=/var/lib/reme-wheel/uploads
SPIN_RATE_LIMIT_PER_HOUR_PER_IP=45
SPIN_RATE_LIMIT_PER_30S_PER_IP=5
ALTCHA_ENABLED=false
ALTCHA_HMAC_KEY=<min-32-char-random-secret>
TELEGRAM_BOT_TOKEN=<clinic-bot-token>
TELEGRAM_API_BASE_URL=https://api.telegram.org
# Optional gift bots (section 3.7). Leave empty to keep "По телефону" only.
GIFT_TELEGRAM_NAME=<bot_username_without_@>
GIFT_TELEGRAM_TOKEN=<separate-gift-bot-token>
GIFT_TELEGRAM_SECRET=<32-64 chars: A-Z a-z 0-9 - >
GIFT_MAX_NAME=<max_bot_name>
GIFT_MAX_TOKEN=<max-bot-token>
GIFT_MAX_SECRET=<32-64 chars: A-Z a-z 0-9 - , different from the Telegram secret>
AGE_PUBLIC_KEY=age1...
BACKUP_DIR=/var/backups/reme-wheel
BACKUP_RETENTION_DAYS=14
LOG_LEVEL=info
```

### 3.4 Build, Migrate & Provision Initial Administrator (Zero Dev Fixtures)
**Never run `pnpm db:seed` or `pnpm db:demo` in production.** The release must include `.output/`, `drizzle/`, `server/`, `shared/`, `scripts/`, `infra/`, `package.json` and installed dependencies. Migration, provisioning and restore CLIs load the application database code using Node 24. For existing installations, rehearse migration and erasure on an isolated copy first. Review the effect of retiring legacy free text on operational history before cutover.
```bash
# Inside release directory /opt/reme-wheel/releases/<timestamp>
pnpm install --frozen-lockfile
pnpm build

# Apply SQLite WAL migrations + append-only audit triggers + clinic_settings singleton
sudo -u remewheel node --env-file=/etc/reme-wheel/reme-wheel.env scripts/db-migrate.mjs

# Create the first administrator with a unique password of at least 12 characters.
sudo -u remewheel bash -c '
  read -rsp "Initial administrator password: " ADMIN_PASSWORD
  printf "\n"
  export ADMIN_PASSWORD ADMIN_EMAIL=admin@reme-clinic.ru
  export ADMIN_NAME="Администратор Re’Me"
  exec node --env-file=/etc/reme-wheel/reme-wheel.env scripts/provision-admin.mjs
'
```

### 3.5 Caddy HTTPS, `systemd` Startup & Nightly Backups
```bash
sudo cp infra/caddy/maintenance/index.html /srv/maintenance/index.html
sudo cp infra/caddy/Caddyfile /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy

sudo ln -sfn /opt/reme-wheel/releases/<timestamp> /opt/reme-wheel/current
sudo cp infra/systemd/reme-wheel.service /etc/systemd/system/
sudo cp infra/systemd/reme-wheel-backup.service /etc/systemd/system/
sudo cp infra/systemd/reme-wheel-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now reme-wheel.service reme-wheel-backup.timer
curl -fsS http://127.0.0.1:3000/api/healthz
```

### 3.6 Telegram Reachability, Updates, Rollback & Restore
- **Telegram API Check from RF Host:**
  `set -a; source /etc/reme-wheel/reme-wheel.env; set +a; ./infra/scripts/check-telegram.sh`
  *(If `api.telegram.org` is unreachable from the RF network, prize issuance is unaffected and staff see all winners and failed alerts inside `admin-wheel.reme-clinic.ru/admin/leads`.)*
- **Deploy New Release:** `sudo ./infra/scripts/deploy-release.sh /opt/reme-wheel/releases/<new-timestamp>`
- **Rollback:** `sudo ./infra/scripts/deploy-release.sh --rollback /opt/reme-wheel/releases/<prev-timestamp>`. The command switches the release and preserves the live database; it runs no migrations and no backup. The deploy command saves an encrypted pre-migration snapshot under `$BACKUP_DIR/pre-deploy`.
  - **Same schema** (the new release added no file to `drizzle/`): the command above is the whole rollback.
  - **New migrations** (compare `drizzle/meta/_journal.json` of both releases): migrations only go forward and some clear or drop columns (`0003`, `0004`), so the previous code cannot run on the migrated database. Keep the service stopped and restore the pre-deploy snapshot instead of switching code alone. Everything issued, redeemed or erased after the deploy is lost from that copy, so first save the live database (`sudo systemctl start reme-wheel-backup.service`) and export the list of certificates issued since the deploy. Then: `sudo systemctl stop reme-wheel`; from the **previous** release directory, because the restore migrates the copy with that release's `drizzle/` folder, run `sudo AGE_IDENTITY_FILE=/secure/offline-key.txt ./infra/scripts/restore.sh $BACKUP_DIR/pre-deploy/<archive>` (it reapplies erasures from the live database); then `sudo ./infra/scripts/deploy-release.sh --rollback <prev-release>`. This path has not been rehearsed yet: rehearse it on a disposable copy before the first release with new migrations. Tell reception which certificates must be honoured by the exported list.
  - Nightly cleanup also deletes `pre-deploy` archives older than `BACKUP_RETENTION_DAYS`. Roll back within that window or copy the archive aside before a risky release.
- **Planned Maintenance Banner:** `sudo touch /srv/maintenance/ENABLED` (remove with `rm` to resume).
- **Backup & Restore Verification:**
  - Manual snapshot: `sudo systemctl start reme-wheel-backup.service`
  - Non-destructive verify drill: `sudo AGE_IDENTITY_FILE=/secure/offline-key.txt ./infra/scripts/restore.sh --verify-only /var/backups/reme-wheel/reme-wheel-<stamp>.tar.gz.age`
  - Before a full restore, retain the latest intact database with all known erasures. By default the script reads it from `DATABASE_PATH`. If that copy was lost, set `ERASURE_SOURCE_DB` to a secure, current copy when invoking the command. Without a reliable source, keep the service offline and reconcile erasure requests before releasing the restored data. Do not use the old backup itself as the erasure source.
  - The full restore migrates the staged copy, reapplies later erasures and retention, then compacts and checks SQLite before switching files. The verify-only drill checks the archive, leaving this recovery path untested.
  - Full restore: `sudo systemctl stop reme-wheel && sudo AGE_IDENTITY_FILE=/secure/offline-key.txt ./infra/scripts/restore.sh <archive> && sudo systemctl start reme-wheel`. Set `DATABASE_PATH` and `UPLOADS_DIR` explicitly when using custom locations.
- **Logs:** `sudo journalctl -u reme-wheel -f` (all phones, names, emails, cookies, and tokens are redacted by Pino).

---

### 3.7 Gift Bots in Telegram and MAX (Optional)
- A campaign can deliver the gift in a chat (`Как получить подарок`: Telegram, MAX or the guest's choice). The editor blocks publishing until the selected bot is configured. Use a gift bot that is separate from the staff alert bot (`TELEGRAM_BOT_TOKEN`); the server rejects identical tokens.
- Webhooks are registered once by hand on the public host. The server never calls `setWebhook` itself:
  - Telegram: `curl -sS "https://api.telegram.org/bot$GIFT_TELEGRAM_TOKEN/setWebhook" -d url=https://wheel.reme-clinic.ru/hooks/gifts/telegram -d secret_token=$GIFT_TELEGRAM_SECRET -d allowed_updates='["message"]'`
  - MAX: `curl -sS -X POST https://platform-api2.max.ru/subscriptions -H "Authorization: $GIFT_MAX_TOKEN" -H 'Content-Type: application/json' -d '{"url":"https://wheel.reme-clinic.ru/hooks/gifts/max","update_types":["bot_started","message_created"],"secret":"'$GIFT_MAX_SECRET'"}'`
- Rehearse each bot on a draft campaign before publishing: open the campaign, spin, press «Забрать в …», start the bot, and, with «Запрашивать номер в боте» on, share the number. The code arrives from the queue within a few seconds; the page shows the certificate when the guest returns to it.
- A restore clears the chat queue and chat links (section 3.6), so restored gifts are not sent to guests again.

## 4. Tilda Integration Guide (For Non-Technical Clinic Staff)

Open **`Акции → Ссылка и Tilda`** (or the **`Ссылка и Tilda`** button in the campaign constructor header) to copy a direct link, QR code or T123 inline embed. Select Telegram, VK, MAX or WhatsApp in «Ссылка» to review or download the published link cover. A chat may cache an earlier image. Review unpublished artwork separately under «Оформление → Обложка ссылки и логотип».

1. **Direct Link & Tilda Button/Banner (Recommended Primary Replacement for GameLead):**
   - Today `reme-clinic.ru` links out from the `Специальные предложения Re’Me` slider (`t1196`) to `game-lead.ru/...`.
   - Replace that button URL with `https://wheel.reme-clinic.ru/c/<slug>` (or `https://wheel.reme-clinic.ru/` to always open the currently active campaign) and republish the Tilda page once.
   - Optional: paste the **UTM Pass-Through** snippet once into Tilda Footer (`Настройки сайта → Ещё → HTML-код перед </body>`) so incoming `utm_*`, `yclid`, `rb_clickid`, `_ym_uid`, `gclid` and `fbclid` tags automatically carry over to the wheel.
2. **Printed Clinic QR Codes:**
   - Download `PNG` (print) or `SVG` (vector layout) from **`Ссылка и Tilda → QR на стойке`** (`?utm_source=qr_clinic` included).
3. **Inline block (T123)**
   - Add **«Другое → T123 HTML-код»** to the target Tilda page. Paste the snippet from **«Код для Tilda → На странице»**. Retain the fallback link. The inline frame reports its height and can reveal the form or certificate in the parent page.
   - Inventory any existing popup snippets and `#reme-wheel` links. Replace each one with a direct campaign URL or the current inline embed. Republish and check each page. Updating the dashboard alone does not change published Tilda pages.
   - **Framing and recovery** — Only `/c/:slug?embed=1` can be framed, and `TILDA_ALLOWED_ORIGINS` lists each allowed parent by its exact origin. Add the exact preview origin to use a `tilda.ws` preview. Browsers can restrict storage and recovery cookies in cross-site previews. Verify certificate recovery after publishing on the same-site clinic domain.

---

## 5. Checklist of Required Clinic-Side Access, Credentials & Decisions

Before production launch, collect the following from the Re'Me Clinic owner / administrator:

- [ ] **1. RF Linux Host (`UR-3`):** SSH access to an existing clinic/owner Linux host in RF (Ubuntu 24.04 / Debian 12+, 1+ GB RAM, 10+ GB local SSD) — confirming zero additional recurring cost.
- [ ] **2. Domain DNS Access (`reme-clinic.ru`):** Ability to add two DNS `A` records (`wheel.reme-clinic.ru` and `admin-wheel.reme-clinic.ru`) without altering existing Tilda `@`/`www` records.
- [ ] **3. Initial Staff Accounts:** Work emails and names for the clinic Administrator(s)/Marketer(s) and Reception operator(s).
- [ ] **4. Telegram Bot & Chat ID:** Bot token from `@BotFather` (created under clinic ownership) + numeric `Chat ID` of the clinic staff Telegram group, plus verification that `api.telegram.org` is reachable from the chosen RF host.
- [ ] **5. Tilda Editor Access (Optional Cutover Step):** Tilda editor access to replace the `game-lead.ru` button URL on `reme-clinic.ru` once the first real campaign is published.
- [ ] **6. Reception Checkout Decision (`UR-1`):** Confirm whether reception will click `Погасить подарок` at `/admin/redeem` on checkout or use lightweight SQNS `visit.comment` + phone lookup.
- [ ] **7. Legal & Privacy Sign-Off (`UR-2`):** Clinic lawyer confirmation on `>4 000 ₽` certificate wording, unbundled 156-FZ consent URLs on `reme-clinic.ru`, 38-FZ contraindications text, and keeping `telegram_include_pii = false` by default.
- [ ] **8. Backup Key Custody & Font Check (`UR-4`):** Owner storage of the offline `age` private recovery key (`age-keygen -o reme-wheel-recovery-key.txt`) and optional `Alethia Next` subdomain webfont license confirmation (`Geologica Variable` is active by default).
