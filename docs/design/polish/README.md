# Post-Phase 5 polish — one ruler

The campaign page and the clinic workspace share three measures: a frame, a type scale and a control scale. The campaign stays quiet and branded, and the workspace keeps its working density. Product rules, API contracts and server-side prize issuance did not change.

## Frame

- **Campaign.** Header, content, loading skeleton, end states and footer share `--cmp-content-width` (73rem) and `--cmp-gutter`. Focus objects are centred inside the frame at their own width: `--cmp-certificate-width` (57.5rem) and `--cmp-message-width` (38.75rem).
- **Workspace.** `max-w-frame` (75rem) with 16px gutters, 24px from 768px. The page title and page actions sit on the frame edges. Work pages (redemption, lead detail) cap the column at `max-w-work` (57.5rem) and align it to the frame's left edge, not the centre.
- **Constructor.** A full-width editor with its own 16/24px gutters.

## Type scale

Tailwind tokens in `tokens.css` (`@theme inline`). Weights are 400, 500 and 600.

| Token | Size / line | Use |
| --- | --- | --- |
| `text-caption` | 12 / 16 | Meta, badges, hints |
| `text-legal` | 12 / 18 | Legal copy |
| `text-label` | 13 / 18 | Field labels, tabs, column heads |
| `text-body` | 14 / 20 | Workspace text, buttons |
| `text-body-lg` | 16 / 24 | Campaign text, every input, workspace card titles |
| `text-section` | 18 / 26 | Dialog titles and single subheads (second login step, certificate line, wide campaign descriptor); not workspace cards |
| `text-title` | 24 / 30 | Page titles |
| `text-title-lg` | 30 / 36 | Page titles from 768px |

Campaign display headlines stay fluid. No text outside the wheel SVG is smaller than 12px; the one exception is `/admin/tilda-playground`, which imitates a third-party host page. When the campaign page's container is narrower than 64rem, the wheel shows the centred nominal without the descriptor.

## Control scale

- Controls are 44px. The `dense:` variant (`(min-width: 64rem) and (hover: hover) and (pointer: fine)`) lowers `sm` and `md` controls to 36px. A tablet or touch laptop keeps 44px.
- `lg` buttons, every dialog footer button and the main action of a work screen stay 44px everywhere.
- The campaign page is the one exception: the patient's main actions (spin, booking, certificate actions) are 48px at every width. Its other controls follow the 44px scale.
- Measure a field by its bordered box, not by the inner `<input>`: `UiInput` draws a 44/36px box, and a press anywhere in it focuses the field. A segmented item is 32px inside a 36px track with a mouse.
- Inputs, selects and textareas use 16px text at every width.
- A switch keeps its 22px track; its hit area extends to 44px. A switch without a visible label (a table row) takes `ariaLabel`.
- Toggle groups (preview width, prize type, stock limit, code mode) follow the segmented `UiTabs` scale: 44px on touch, 32px items in a 36px track with a mouse, `aria-pressed` on each button.
- In a dense list a whole row can be one target (the constructor's prize rows). Only an inline field, such as the weight, sits above it.

## Actions and menus

- One primary (olive) action per screen. The one exception is redemption: the search button and each found certificate's «Погасить подарок» are consecutive steps of one task, so both stay primary.
- Frequent actions stay visible as text buttons next to their object. Rare ones move to an «Ещё» menu (`UiMenu`) with text items. Destructive items confirm in a dialog that names the object.
- On phones a campaign card's «Ещё» sits in the card's top-right corner as an icon button, so «Настроить» and «Ссылка и Tilda» share one line. Below 1024px the constructor header folds «Ссылка и Tilda» and «Отменить правки» into its own «Ещё».
- The staff menu (name, two-factor protection, sign-out) replaces 2FA buttons on work screens; the drawer offers the same items on phones. Settings keeps its account card, and its staff table follows a change made from the menu.
- The constructor preview has one «Вид» menu (screen as radio items, «Выбирать области кликом» and «Шансы %» as checkbox items). An active mode shows as a chip next to the menu, and the chip turns it off.
- `UiMenu` stays modal on purpose: a tap outside an open menu only closes it and never reaches the control underneath. In the constructor that control can be «Опубликовать», which publishes a draft without a confirm. The cost is a known axe finding (`aria-hidden-focus`) while a Reka menu is open.
- Focus returns to the opener after every dialog and menu. A dialog opened from a menu item returns focus to the menu button. `UiDialog` accepts `returnFocus` for cases where the result replaces the opener.
- Dialogs, menus and toasts portal to `<body>`. `app.vue` sets `data-surface="admin"` on the body for staff routes so these overlays use workspace tokens.

## Colour

Components use semantic tokens only. Status dots, neutral and brand badges, switch tracks and thumbs, the dialog scrim and the stock meter have their own tokens. Sector colours from a campaign configuration are data, not styling. The test-mode banner (INV-10.3) keeps one fixed dark palette on every campaign theme.

## Forms

- **Patient form.** One submit reports every invalid field. Each message is tied to its control with `aria-invalid` and `aria-describedby`, and one polite summary («Проверьте 3 поля») announces the count. Focus moves to the first invalid control and keeps its label in view. Inside a Tilda frame the field is focused at once, as before, and the label check runs against the host page. Measured with a cross-origin host page at 360×640: Chromium centres the field for both the inline block and the popup; Playwright WebKit centres it in the popup, but in the inline block the host page only scrolls the field to the viewport edge (−12…32px, under a 56px sticky host header).
- **Wheel page in two steps.** The wheel screen shows the headline, the wheel and one button. The button swaps the wheel for the form in the same place («К колесу» goes back), and a valid submit brings the wheel back to spin with focus on the locked button. On a phone the whole participation fits 360×640 without scrolling between the wheel and the form (default config: form button at 613px). On a touch screen the form step focuses its title, not the phone field, so no on-screen keyboard covers the consents and the button before the visitor has seen them; a mouse gets the phone field. A campaign with all five fields scrolls a little in the form step. On ≥48rem the wheel stays on the left through both steps. The constructor preview shows the form step on the «Форма» tab. Inside a Tilda frame each step change focuses natively and then checks the new step against the host viewport. If the step is still out of view, for example in WebKit with a cross-origin inline block, the frame posts `reme-wheel:reveal` with the step's offset, and the inline T123 snippet scrolls the host page to it. Blocks pasted before this message existed simply ignore it.
- **Kit fields.** `UiInput` and `UiTextarea` keep `role="alert"` on their messages, because workspace forms do not move focus to the first invalid field.

## Motion

Only `transform` and `opacity` animate. The spin (3.6–4.2 s, landing inside 12–88% of the wedge) is unchanged. Under reduced motion there is no spin, sheen or confetti, and the result appears in place. Loading buttons keep their width and their focus: a loading `UiButton` is `aria-disabled` and ignores presses instead of becoming `disabled`, which would drop focus to `<body>`.

## Before and after

The same synthetic states, shot before the polish and after the final pass. The wheel page, redemption, campaigns, constructor and settings «after» shots were retaken after the simplification pass (two-step wheel page, calmer lists and cards). Screens are WebP at up to 1200px wide.

| State | Viewport | Before | After |
| --- | --- | --- | --- |
| Campaign start | 360×640 | [before](before/p1-start-360.webp) | [after](after/p1-start-360.webp) |
| Empty form submitted | 360×640 | [before](before/p2-validation-360.webp) | [after](after/p2-validation-360.webp) |
| Form step (new) | 360×640 | — | [after](after/p4-form-step-360.webp) |
| Certificate | 390×844 | [before](before/p3-certificate-390.webp) | [after](after/p3-certificate-390.webp) |
| Campaign start | 1440×900 | [before](before/p1-start-1440.webp) | [after](after/p1-start-1440.webp) |
| Redemption, empty | 1440×900 | [before](before/a1-redeem-empty-1440.webp) | [after](after/a1-redeem-empty-1440.webp) |
| Redemption, found | 360×640 | [before](before/a2-redeem-found-360.webp) | [after](after/a2-redeem-found-360.webp) |
| Redemption, just redeemed | 1280×800 | [before](before/a8-redeem-confirmed-1280.webp) | [after](after/a8-redeem-confirmed-1280.webp) |
| Campaigns | 1440×900 | [before](before/a4-campaigns-1440.webp) | [after](after/a4-campaigns-1440.webp) |
| Campaigns | 390×844 | [before](before/a4-campaigns-390.webp) | [after](after/a4-campaigns-390.webp) |
| Constructor | 360×640 | [before](before/a5-constructor-360.webp) | [after](after/a5-constructor-360.webp) |
| Constructor | 1440×900 | [before](before/a5-constructor-1440.webp) | [after](after/a5-constructor-1440.webp) |
| Settings | 1440×900 | [before](before/n4-settings-1440.webp) | [after](after/n4-settings-1440.webp) |
| Design gallery | 1440×900 | [before](before/g1-gallery-1440.webp) | [after](after/g1-gallery-1440.webp) |

Measured on the same states:

| Check | Before | After |
| --- | --- | --- |
| Targets under 44px, campaigns (360 / touch 768) | 15 / 23 | 1 / 1 ¹ |
| Targets under 44px, constructor (360 / touch 768) | 32 / 35 | 1 / 1 ¹ |
| Empty form: presses to see every error | 3 | 1 |
| Focus after a redemption | `BODY` | the redeemed card |
| Workspace content lines at 1440 (h1 left edge) | two: 144px and 284px | one, on the logo's edge |
| Production CLS, campaign page (10 loads × 360/1440 × reduced/full motion) | up to 0.139 | 0 |
| axe (WCAG 2.1 AA) violations, constructor | 1 | 0 |
| Horizontal overflow | none | none |

¹ What the probe still counts is not a small target: on campaigns, the 42px `<input>` inside its 44px search box; in the constructor, the 40×22px switch track, whose hit area is 48×44px.

## Gallery

Run `pnpm dev` and open `/design-gallery`. It shows the type scale, every button variant and size with disabled and loading states, fields (search, hint, error, disabled), confirmations, status badges, tabs with edge fade, menus that open a confirmation dialog, empty states and the campaign preview. The header states which control scale the current screen gets. Check both scales in two contexts: a touch viewport and a desktop with a mouse.
