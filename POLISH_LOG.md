# Polish log — branch `auto-polish`

Decisions of the autonomous polish pass, in order. Each entry says what changed and why.

**Who did what.** A Haiku scout scanned for dead code. A Sonnet agent wrote and ran the browser capture: 64 screens of the patient and staff paths at 360, 390, 768 and 1440, with console, network, overflow and small-text checks. The lead (Opus) chose what to change and made the small fixes directly; each was a few lines, so a hand-off would have cost more than the edit.

## Phase 1 — Audit (2026-12-03)

Starting point: `design/post-phase5-polish` at `0e69cc4`, after Phase 5 and two polish passes. `pnpm check` was green: typecheck, lint, format, and 30/30 unit and integration tests. A production build ran on its own port with a fresh synthetic database. No horizontal overflow on any of the 64 screens, and no console errors on staff pages beyond the expected anonymous `401` on the login page.

### Plan

1. **Remove.** The unused `UiTooltip` component and its two colour tokens. Nothing else qualified: there was no TODO/FIXME, `console.log` or `debugger` in `app/`, `server/` or `shared/`. The other exports flagged as unused are used inside their own module or define a type.
2. **Finish.**
   - `/admin/tilda-playground` is linked from settings and the share dialog. In production its popup and inline previews could not load, because the embed's `frame-ancestors` listed only `TILDA_ALLOWED_ORIGINS`, which by default does not include the staff origin. This is inferred from the CSP code and checked in e2e. The e2e server used to list the staff origin explicitly, which hid the gap.
   - Every first visit to a campaign logged a red console error: `POST …/recovery` answered `404` when the browser had no recovery cookie.
3. **Redo in the UI.** Six fixes, found on the captured screens:
   - focus ring on the certificate after a reload;
   - day plurals («21 дн.», «21 дней»);
   - a stray rule above campaign message states;
   - analytics labels;
   - the Telegram button on the lead card;
   - Tilda link names and sizes.

## Phase 2 — Cleanup and function

- Removed `app/components/ui/UiTooltip.vue`, `--color-tooltip` and `--color-on-tooltip`, and their mentions in the docs.
- The embed's `frame-ancestors` now always includes `ADMIN_APP_ORIGIN`, so the staff check page works without extra configuration. Other parent pages still come only from `TILDA_ALLOWED_ORIGINS`. The e2e server now lists only the Tilda fixture origin, so the multi-host test proves this. The runbook and `.env.example` are updated to match.
- `POST /api/public/campaigns/:slug/recovery` answers `204` with no body when the browser has no recovery cookie. Expired cookies still get `404`, and revoked ones `410`. The API contract docs (`docs/engineering/02`, `03`) are updated to match.
- On the lead card, the Telegram button reads «Отправить» when nothing was ever sent, and «Повторить» once deliveries exist. It used to say «Повторить» in both cases.
