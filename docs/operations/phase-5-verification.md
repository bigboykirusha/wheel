# Phase 5 verification

Local checks used synthetic fixtures and the Nitro production build on Node 24.22.3.

`pnpm test:e2e` passed all seven applicable cases. The eight skips were desktop-only staff and split-host cases in mobile projects. Set `PHASE5_CAPTURE=qa` to write screenshots to `test-results/phase5-screens`.

## Application and browser coverage

| Workflow | Local verification |
| --- | --- |
| Public campaign | Chromium at 360 × 640 and 1440 × 900 and WebKit at 390 × 844. Checked the active-campaign redirect with UTM, legal dialog, form validation, consent-gated pixels, normal and reduced-motion draw, certificate recovery, and duplicate participation. |
| Public and staff isolation | Chromium against `wheel.localhost` and `admin-wheel.localhost`. Checked root routing, staff/auth 404s on the public and unknown hosts, host-only HttpOnly session cookies, rejection of cross-surface mutations, and surface-specific CSP. |
| Staff account | Checked password-only sign-in, reception RBAC and access to self-service 2FA, optional TOTP setup, prior-session revocation, the TOTP challenge on the next sign-in, and disabling TOTP. |
| Campaign management | Checked creation from a preset, constructor advanced settings, publishing, pause, resume, cancel and confirm ending, public campaign states, archive, restore, and duplication. Constructor previews ran at 390, 768, and 1440 pixels. The test spin produced no lead. |
| Reception and clinic workspace | Checked `TEST-*` rejection, disappearance of stale lookup results during input changes, real certificate redemption, lead detail, CSV and XLSX download, analytics, staff directory, Russian audit labels, and the patient-data settings screen. |
| Tilda and QR | Checked copying the direct link, QR preview and both downloads, the staff playground at desktop and mobile widths, and the generated T123 code on a local Tilda fixture. The browser checked UTM forwarding, lazy popup, keyboard focus restoration, inline resizing, framing allow and deny, and prize issuance with iframe storage disabled. |
| Accessibility and visual checks | Playwright and axe on representative public and staff states. Visual review of mobile and desktop captures, with keyboard and responsive checks in the development `/design-gallery`. |

## Server and deployment coverage

| Check | Local verification |
| --- | --- |
| Type, lint, format and regression suite | `pnpm check` with 30 unit and integration tests. Tests cover SQLite concurrency and draw invariants, session handling, prize lifecycle, erasure, uploads, exports, and the outbox. All 40 staff API routes use an explicit staff guard. |
| Dependency audit | `pnpm audit --prod` found no known vulnerabilities after the scoped `tar`, `minimatch`, and `esbuild` overrides for the build and migration toolchain. `drizzle-kit check` accepted the migration metadata. |
| Production build | `pnpm build` and browser verification against the resulting `node-server` output. Nuxt emitted `NUXT_B7028` about optional Vue package metadata. |
| Two-host reverse proxy | `caddy validate` and a local Caddy 2.11.9 smoke test covered both hosts, the edge 404, the planned maintenance switch, and the upstream-outage page. |
| Initial database | Verified production seed refusal, creation of one administrator, correct password hashing, an empty campaign and lead store, and refusal to overwrite an existing account. |
| Backup | Created an `age`-encrypted `VACUUM INTO` backup with a synthetic upload. The verify-only restore passed SQLite integrity and foreign-key checks. Decryption confirmed that the upload was present. |

The production Linux host remains the place to check `systemd`, ownership on a full restore, DNS and public TLS, live Telegram reachability, and the published Tilda page. Native iOS Safari and Telegram, VK, and MAX WebViews need their own device run. See the [deployment and Tilda runbook](./deployment-and-tilda-runbook.md).
