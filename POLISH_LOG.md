# Polish log — branch `auto-polish`

This log records the decisions of the autonomous polish pass, in order. Each entry says what changed and why.

**Who did what.**

- A Haiku scout scanned for dead code.
- Sonnet agents wrote and ran the browser capture: 64 screens of the patient and staff paths at 360, 390, 768 and 1440, with console, network, overflow and small-text checks. They also moved seven workspace files onto the type and control scale.
- The lead (Opus) decided what to change, reviewed every diff and the captured screens, and made the small fixes directly. Each of those was a few lines, so a hand-off would have cost more than the edit.
- An independent checker reviewed the result before it was called done.

## Phase 1 — Audit (2026-12-03)

**Starting point.** Branch `design/post-phase5-polish` at `0e69cc4`, after Phase 5 and two polish passes. `pnpm check` was green: typecheck, lint, format, and 30/30 unit and integration tests. A production build ran on its own port with a fresh synthetic database. None of the 64 screens overflowed horizontally. Staff pages logged no console errors except the expected anonymous `401` on the login page.

### Plan

1. **Remove.**
   - The unused `UiTooltip` component and its two colour tokens.
   - Nothing else qualified. There was no TODO/FIXME, `console.log` or `debugger` in `app/`, `server/` or `shared/`. The other exports flagged as unused are either used inside their own module or define a type.
2. **Finish or cut.**
   - Every first visit to a campaign logged a red console error. `POST …/recovery` answered `404` when the browser had no recovery cookie.
   - `/admin/tilda-playground` was linked from settings and the share dialog. In production its popup and inline previews could not load, because the embed's `frame-ancestors` lists only `TILDA_ALLOWED_ORIGINS`. Making them load would frame the live campaign: real spins, real `wheel_open` events with a made-up `utm_source`, and pixels after cookie consent. So the page was cut from production (see Phase 4).
3. **Redo in the UI.** These fixes came from the captured screens:
   - the focus ring on the certificate after a reload;
   - day plurals («21 дн.», «21 дней»);
   - a stray rule above campaign message states;
   - analytics labels;
   - the Telegram button on the lead card;
   - Tilda link names and sizes;
   - the workspace screens that predate the type and control scale.

## Phase 2 — Cleanup and function

- **Tooltip removed.** `app/components/ui/UiTooltip.vue`, `--color-tooltip` and `--color-on-tooltip` are gone, along with their mentions in the docs.
- **Recovery answers `204`.** `POST /api/public/campaigns/:slug/recovery` now answers `204` with no body when the browser has no usable recovery cookie. Expired cookies still get `404`. Unknown, voided and erased tokens still get `410` and the cookie is cleared. The JSDoc and the API contract docs (`docs/engineering/02`, `03`) say so.
- **Telegram button on the lead card.** It reads «Отправить» when nothing was ever sent and «Повторить» once deliveries exist. Before, it said «Повторить» in both cases.

## Phase 3 — Design system and screen polish

The design system already exists: tokens in `app/assets/css/tokens.css` and the ruler in `docs/design/polish/README.md` (frame, type scale, 44/36px controls, one primary action). No new system was invented. This phase moves the screens that predate the ruler onto it and fixes what the captured screens showed.

- **Certificate after reload.** Recovering a certificate on page load used to move focus to its heading, so Chromium drew a dark focus ring around the amount with nothing pressed. The heading now takes focus only after a valid form submit starts the spin. A tap on «Правила», the cookie bar or an invalid submit before the recovery answer arrives no longer counts. The e2e test checks both cases.
- **Day plurals.** «сертификат действует 21 дн.», «14 дней» and «21 дней» came from two separate builders, one on the server and one in the constructor preview. The preview also ignored the redemption cutoff. Both now use `formatValidityRu` from `shared/domain/msk.ts`, which gives «21 день (не позднее 30.04.2027 МСК)». A unit test covers it. The text is computed live, so certificates already issued keep their frozen terms.
- **Message states.** The hairline above the icon is gone from the ended, paused, sold-out and already-participated screens. On a phone it read as a stray line over empty space.
- **Campaign dates.** A draft without dates read «Не задан – Бессрочно». It now reads «Даты не заданы», «до 03.03.2027» or «с 02.12.2026, без даты окончания».
- **Analytics.** «Прямой переход» was set in the monospace font meant for raw `utm_source` values. Each stock gauge repeated the prize nominal from its own row; it now reads «Осталось».
- **Redemption.** «(16 ч)» no longer breaks across lines in the shift history title.
- **Share dialog.** The «Открыть» link follows the 44/36px control scale.
- **Type tokens.** The patient files (`CampaignPage`, `CertificateCard`, `index`, `c/[slug]`) now use scale tokens instead of raw `text-xs/sm/base/lg`. Sizes are unchanged. One line height moved: the wide-screen descriptor went from `text-lg` (18/28) to `text-section` (18/26). Hover styles apply only when a mouse is present. The loading fallback uses theme tokens instead of hex colours.
- **Workspace screens on the ruler.** These screens now use scale tokens instead of raw sizes: lead detail, the leads list, analytics, settings, login, the admin redirect and the share dialog.
  - Card titles are 16px semibold (`text-body-lg`), as on redemption, campaigns and empty states. Before they were 14px.
  - Page titles moved from `text-2xl tracking-tight` (24/32) to `text-title` (24/30) without the tight tracking, like the other workspace pages.
  - The second login step's title is `text-section` (18px, was 20px), the same as dialog titles.
  - Data rows use `text-label` and meta uses `text-caption`.
  - Text links and raw buttons follow the 44/36px control scale, and every hover is mouse-only.
  - The ruler's table was corrected: block titles in the workspace were already 16px, and only dialogs use 18px.

## Phase 4 — QA through the user's eyes

Two rounds of fixes after QA, the limit.

**Round 1.** Production build, fresh synthetic database, the same 64 states:

- No horizontal overflow.
- No console errors or failed requests on the patient path; the `recovery` 404 is gone.
- Still logged by design: the anonymous `401 GET /api/admin/me` on the staff login page. The page probes the session so a signed-in employee goes straight to work, and `401` is the right answer to an anonymous probe.

**Round 2.** The checker's findings:

- **Tilda mock-up page is local only.** An earlier step in this pass let the staff origin frame the embed so the page would work in production. The checker showed what "work" meant: live analytics events with a fake source, real spins and stock decrements, and no way to switch embedding off with an empty `TILDA_ALLOWED_ORIGINS`. That step is reverted. `frame-ancestors` again comes only from `TILDA_ALLOWED_ORIGINS`.
  - `/admin/tilda-playground` is now dropped from production builds, the same way as `/design-gallery`. The links in settings and the share dialog render only in development.
  - The e2e checks that a production build neither links nor serves the page. The generated Tilda snippets (button, popup, inline block, UTM pass-through) are still covered on the Tilda fixture page.
  - To bring the page back in production, remove `'/admin/tilda-playground'` from the `devOnly` set in `nuxt.config.ts` and the two `showTildaMockup` guards. First make the embed record nothing in that mode.
- **Focus.** It moves only on a requested spin (see Phase 3).
- **Docs.** The docs and this log were corrected. The settings card «Онлайн-запись SQNS, счётчики и Tilda» is now «Онлайн-запись SQNS и счётчики», since its only Tilda element was the dev-only link. The design gallery's type-scale rows match the ruler.
- **Flaky e2e step.** Once, the admin sign-in typed into the login form before hydration, and the email was wiped. This is the same race the previous commit fixed for redemption. The test now waits for the page to settle before typing.

**Verification.**

- `pnpm check`, `pnpm build` and `pnpm test:e2e` all pass. The e2e run has 8 skips, all by project filter: each spec runs only in its own viewport project.
- Screens are in `data/auto-polish/before`, `after` (round 1) and `after2` (final, with the already-participated state at 360 and 1440). They are gitignored and local only, made by `data/auto-polish/qa.mjs` and `already.mjs`. In the final run the only console entries are the anonymous `401` on login and the intended `404` for the mock-up page.

## Open points for the owner

- **Node version.** This machine runs Node 22.14.0. Nuxt 4.7 warns that it supports `^22.21` or `^24.11`. `.nvmrc` says 24, while `package.json` still allows `>=22.14`. Nothing fails, but production should run Node 24 LTS, and `engines` could be raised to `>=22.21`.
- **Lead stage after redemption.** A redeemed lead keeps the follow-up stage «Новая заявка» until staff change it. Moving it forward automatically on redemption is a product decision that changes the meaning of the stage.
- **`data/` folder.** It holds local databases, logs and screenshots from earlier phases (`phase5-*`, `polish-*`, `auto-polish-*`). Git ignores it, and `data/wheel.db` is probably the live dev database. It was left untouched.
