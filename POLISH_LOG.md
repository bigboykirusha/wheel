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

## Phase 3 — Design system and screen polish

The design system already exists: tokens in `app/assets/css/tokens.css` and the ruler in `docs/design/polish/README.md` (frame, type scale, 44/36px controls, one primary action). No new system was invented. This phase brings the screens that predate the ruler onto it and fixes what the captured screens showed.

- **Certificate after reload.** Recovering a certificate on page load used to move focus to its heading, so Chromium drew a dark focus ring around the amount with nothing pressed. Focus now moves only after the visitor acted on the page (pointer, click or key). The heading still takes focus after a spin, and the e2e test checks both cases.
- **Day plurals.** «сертификат действует 21 дн.» and «14 дней»/«21 дней» came from two separate builders, on the server and in the constructor preview. The constructor preview also ignored the redemption cutoff. Both now use `formatValidityRu` from `shared/domain/msk.ts`, which gives «21 день (не позднее 30.04.2027 МСК)». A unit test covers it.
- **Message states.** The ended, paused, sold-out and already-participated screens lost the hairline above their icon. On a phone it read as a stray line over empty space.
- **Campaign dates.** A draft without dates read «Не задан – Бессрочно». It now reads «Даты не заданы», «до 03.03.2027» or «с 02.12.2026, без даты окончания».
- **Analytics.** «Прямой переход» was set in a monospace font meant for raw `utm_source` values. Each stock gauge repeated the prize nominal from its own row; it now reads «Осталось».
- **Redemption.** «(16 ч)» no longer breaks across lines in the shift history title.
- **Tilda links.** «Макет интеграции с Tilda» is now «Проверка интеграции с Tilda», the title of the page it opens. These links open an internal page, so they show an arrow, not the external-link icon. The share dialog's «Открыть» link and its Tilda link follow the 44/36px control scale.
- **Type tokens.** The patient files (`CampaignPage`, `CertificateCard`, `index`, `c/[slug]`) use the scale tokens instead of raw `text-xs/sm/base/lg`. Sizes and line heights are the same, so nothing moves on screen. Hover styles apply only when a mouse is present. The loading fallback uses theme tokens instead of hex colours.
- **Workspace screens on the ruler.** Lead detail, leads list, analytics, settings, login, the admin redirect and the share dialog use scale tokens instead of raw sizes. Section titles are 16px semibold as on the redemption and campaigns screens. Data rows use `text-label` and meta uses `text-caption`. Text links and raw buttons follow the 44/36px control scale, and every hover is mouse-only. A Sonnet agent did this pass with a fixed file list, and the lead reviewed the diff and the captured screens.

## Phase 4 — QA through the user's eyes

One round of fixes after QA; the second allowed round was not needed.

- Production build, fresh synthetic database, the same 64 states as before: no horizontal overflow, and no console errors or failed requests on the patient path. The `recovery` 404 is gone. The only text under 12px is on the Tilda check page, which imitates the third-party host page (an exception documented in the ruler).
- Still logged by design: the anonymous `401 GET /api/admin/me` on the staff login page. The page probes the session to send a signed-in employee straight to work, and `401` is the right answer to an anonymous probe.
- `pnpm check` and `pnpm build` are green, and `pnpm test:e2e` passed 7 with 8 skipped by project filters. The skips are unchanged from before: each spec runs only in its own viewport project. The multi-host test now proves the staff-origin embed rule, and the patient test checks that a recovered certificate does not take focus.
- Screens: `data/auto-polish/before` and `data/auto-polish/after` (gitignored, local only), made by `data/auto-polish/qa.mjs`.
