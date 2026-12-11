# Post-Phase 5 polish — one ruler

The campaign page and the clinic workspace share three measures: a frame, a type scale and a control scale. The campaign stays quiet and branded, and the workspace keeps its working density. Product rules, API contracts and server-side prize issuance did not change.

## Frame

- **Campaign.** Header, content and loading skeleton share `--cmp-content-width` (73rem) and 20–32px side gutters. On standalone phones the composition sits slightly above the viewport centre. Below 25rem the offer uses 16px block padding and 12px gaps. From 48rem the wheel and the offer sit in two columns. The certificate and lifecycle messages have their own maximum widths.
- **Workspace.** `max-w-frame` (75rem) with 16px gutters, 24px from 768px. The page title and page actions sit on the frame edges. Work pages (redemption, lead detail) cap the column at `max-w-work` (57.5rem) and align it to the frame's left edge, not the centre.
- **Constructor.** A full-width editor with its own 16/24px gutters.

## Type scale

Tailwind tokens in `tokens.css` (`@theme inline`). Weights are 400, 500 and 600.

| Token | Size / line | Use |
| --- | --- | --- |
| `text-caption` | 12 / 16 | Meta, badges, hints |
| `text-legal` | 12 / 18 | Legal copy |
| `text-label` | 13 / 18 | Field labels, tabs, column heads |
| `text-body` | 16 / 24 | Workspace text, buttons |
| `text-body-lg` | 16 / 24 | Campaign text, every input, workspace card titles |
| `text-section` | 18 / 26 | Dialog titles and single subheads (certificate line, wide campaign descriptor); not workspace cards |
| `text-title` | 24 / 30 | Page titles |
| `text-title-lg` | 30 / 36 | Page titles from 768px |

Campaign display headlines stay fluid. No text outside the wheel SVG is smaller than 12px. When the campaign page's container is narrower than 64rem, the wheel shows the centred nominal without the descriptor.

## Control scale

- Controls are 44px on touch and narrow screens, dropping to 36px on desktop (`dense:` — `(min-width: 64rem) and (hover: hover) and (pointer: fine)`). Single-line workspace fields and buttons use the 44px / 36px scale. Body and field text is 16px on touch and narrow screens; with `dense:` controls and table data are 14px, labels 13px. Interactive outlines use `--surface-control-border`; table rules use `--surface-border`.
- `lg` buttons, every dialog footer button and the main action of a work screen stay 44px everywhere.
- The campaign page uses one unified patient scale: primary actions («Крутить колесо», «Записаться в Re’Me Clinic») are 52px flat fills, form inputs and selects are 48px with 16px text and a unified custom chevron, and the consent checkbox shows an error outline and tint. Its other controls follow the 44px scale.
- Measure a field by its bordered box, not by the inner `<input>`: `UiInput` draws a 44/36px box, and a press anywhere in it focuses the field. Segmented tabs have 44px touch targets inside a padded track. Wrapped tracks grow with the number of rows.
- Touch/mobile inputs, selects and textareas stay at 16px text (no iOS Safari zoom); desktop workspace fields drop to 14px only under `dense:` (precise pointer, no zoom risk).
- A switch keeps its 22px track; its hit area extends to 44px. A switch without a visible label (a table row) takes `ariaLabel`.
- Toggle groups (preview width, prize type, stock limit, code mode) follow the segmented `UiTabs` scale: 44px on touch, 32px items in a 36px track with a mouse, `aria-pressed` on each button.
- In a dense list a whole row can be one target (the constructor's prize rows). Only an inline field, such as the weight, sits above it.

## Campaign page and wheel

- **One main action for every preset.** `--cmp-cta-bg`, `--cmp-cta-bg-hover` and `--cmp-cta-ink` colour the main action and booking from the lifecycle screens. They default to the preset accent; mineral-fig uses champagne with obsidian ink (8.59:1) on the ground and the ticket stub alike. The form has no sheet at any width: it stands on the ground, as on phones. No preset has its own button shape.
- До розыгрыша экран содержит один заголовок и одно основное действие. Срок сертификата указан на самом сертификате.
- **The header says when the campaign ends.** It shows «Акция до 5 марта» more than 24 hours before the end, and «Осталось 2 ч 0 мин» in the last day.
- **The wheel rim defines its silhouette.** Rim artwork and the pointer belong to the wheel component. The disc takes up to 84% of the available campaign width on phones and caps at 30rem on wide screens.
- **Wheel labels fit and do not break words.** `fitWedgeLabel` keeps whole words and lowers the size down to a 12-unit floor; a one-line label (9–12 sectors) takes the whole name before it shrinks. Only below the floor does it cut with an ellipsis on a word boundary (dropping trailing short letter words like «и» or «на», never numbers or prize values like «5%»), then refits the shortened line. On a phone, fitting labels render at 10–12px with 6, 8 and 12 sectors, while over-long names may shrink down to ~7.2px (triggering `WHEEL_LABEL_CRAMPED` below 10px) before cutting. A depleted prize keeps the normal size, struck through and hatched. With six or fewer sectors it also says «разобран»; a descriptor sits under the last line of a two-line name.
- **One label layout per wheel.** `resolveWheelTextMode` picks it once from all the names. «Авто» reads across the wedges under a top pointer with up to six prizes, along the radius otherwise, and along the radius when reading across would cut or cramp more names (long service names such as «Биоревитализация» or «Консультация»). The page, the OG card and the constructor warning use the same choice; «По дуге» and «По радиусу» are kept as chosen.
- **The constructor warns before publishing.** `WHEEL_LABEL_CRAMPED` is a warning on the «Призы» tab. It fires when a label would render under 10px, or would be cut, on a phone wheel. It is measured in the layout the wheel really uses, including an explicit «По дуге» or «По радиусу». It names the label and says about how many characters fit at the current prize count (`maxPhoneLabelChars`). It does not block publishing.
- Размещение на сайте, в Telegram и QR на стойке использует готовые метки. Таблица источников показывает число выданных за период сертификатов, сколько из них сейчас погашено и долю погашенных. Свои метки остаются отдельными строками.
- Ссылка SQNS и подпись кнопки записи настраиваются в призе и сохраняются в выданном сертификате. Для старых сертификатов используется прежняя подпись.
- В «Оформлении» у каждой из шести тем своя коллекция из четырёх фотографических фонов. При смене темы выбранный библиотечный фон заменяется фоном на той же позиции новой коллекции. Загрузить собственный файл можно в том же разделе «Фон страницы». Пять нажатий на «Фирменное оформление Re’Me» открывают в редакторе тему «После титров» с четырьмя иллюстрациями: два пейзажа и два ретро-пинапа. Пользовательские загрузки и выбор «Без изображения» сохраняются. «Новогодняя хвоя» использует прозрачный праздничный логотип в шапке и на сертификате. Загруженный логотип имеет приоритет.
- **Certificate.** One card groups the prize and redemption information with a single divider. Validity and the minimum check keep their own lines. Usage instructions sit next to the promo code, and booking is the filled action (no PNG download or reception QR block on the patient card).
- **Focus.** Campaign fields draw a 3px bronze `--cmp-focus-halo` ring; an invalid field keeps its danger border inside the ring.
- **Underline tabs.** Constructor and clinic settings underline tabs stay in one scrollable row on narrow screens, with a fade only on the edge that hides tabs; choosing a tab scrolls it fully into view. The mobile «Настройки / Предпросмотр» switch is segmented and `stretch`: it fills its row and splits it evenly.
- **Workspace lists.** Settings, journal filters and sharing tabs wrap on narrow screens. The staff roster and the journal use stacked rows below 1024px, where the five-column table would clip its actions. Leads use one column of cards on phones and two on tablets, with the full table from 1024px.

Contrast, measured by hand where axe cannot evaluate (gradient stage, SVG wedges), 360×640:
- mineral-fig, flat ground without glow: secondary text #CFC6B7 on #221D18 9.88:1; the form's error line #F0A69C on the ground 8.46:1 (6.77:1 on new-year-fir). Light presets: the error line #A02F22 6.21–6.59:1 on every canvas. Certificate status plates use `--cmp-status-*`; on mineral-fig and new-year-fir they are opaque dark tints with ink 7.39:1 and up.
- Wedge labels: 7.62:1 and up.
- Depleted labels: 5.78–6.64:1 on the fill, 4.53–5.08:1 on a hatch stripe.
- Every other campaign text: 6.7:1 and up on all five presets.

## Actions and menus

- One primary (olive) action per screen. The one exception is redemption: the search button and each found certificate's «Погасить подарок» are consecutive steps of one task, so both stay primary.
- Frequent actions stay visible as text buttons next to their object. Rare ones move to an «Ещё» menu (`UiMenu`) with text items. Destructive items confirm in a dialog that names the object.
- On phones a campaign card's «Ещё» sits in the card's top-right corner as an icon button, so «Настроить» and «Ссылка и Tilda» share one line. Below 1024px the constructor header folds «Ссылка и Tilda» and «Отменить правки» into its own «Ещё». On phones the header is two rows: back, the name over a quiet status line («Активна · Не сохранено») and «Ещё»; then Save and Publish as two equal halves. From 640px it is one row. Save reads «Сохранено» with a tick and is `aria-disabled` while there is nothing to save, so it stays focusable after a save.
- The staff menu shows the employee's name, role and sign-out action. The mobile drawer offers the same account details and action.
- The «Вид» menu switches the preview between campaign screen states. Staff select a prize in the settings panel to edit it.
- `UiMenu` uses a transparent pointer layer outside the menu. An outside tap closes the menu without activating controls such as «Опубликовать». Keyboard users can use the arrow keys in the menu and Escape to return to its trigger.
- Focus returns to the opener after every dialog and menu. A dialog opened from a menu item returns focus to the menu button. `UiDialog` accepts `returnFocus` for cases where the result replaces the opener.
- Dialogs, menus and toasts portal to `<body>`. `app.vue` sets `data-surface="admin"` on the body for staff routes so these overlays use workspace tokens.

## Colour

Components use semantic tokens only. Status dots, neutral and brand badges, switch tracks and thumbs, the dialog scrim and the stock meter have their own tokens. Sector colours from a campaign configuration are data, not styling. The preview certificate uses the patient layout with code TEST-0000. The constructor toolbar owns test controls.

## Forms

- **Patient form.** A compact funnel, fixed as a hard exception in `docs/design/distill.md`: no visible labels, no message under each field, no rules links. One submit marks every invalid field with a red border; each message stays `sr-only`, tied to its control with `aria-invalid` and `aria-describedby`, and one polite summary («Проверьте 3 поля») announces the count. Validation shows no visible error text: the form keeps its height. A visible line over the button appears only for a server or network failure. Focus moves to the first invalid control and keeps its label in view. Inside a Tilda frame the field is focused at once, as before, and the label check runs against the host page. Measured with a cross-origin host page at 360×640: Chromium centres the field for both the inline block and the popup; Playwright WebKit centres it in the popup, but in the inline block the host page only scrolls the field to the viewport edge (−12…32px, under a 56px sticky host header).
- Форма открыта сразу и стоит в потоке документа. Название поля выводится в плейсхолдер и связанную подпись sr-only. Шрифт ввода от 16px, высота поля от 44px. Ссылка согласия видна целиком. На телефоне колесо стоит под формой. При вращении поля заблокированы, колесо выходит в кадр над формой; на десктопе обе колонки сохраняют положение, колесо остаётся в левой колонке.
- **Offer terms.** The form keeps only the mandatory 152-FZ PDn consent. The rules summary and the full-rules link from the constructor are not shown on the patient page (owner's decision, 11.12.2026).
- **Kit fields.** `UiInput` and `UiTextarea` keep `role="alert"` on their messages, because workspace forms do not move focus to the first invalid field.

## Motion

Motion changes only `transform` and `opacity`. Hover and focus transitions may change colours. The spin (3.6–4.2 s, landing inside 12–88% of the wedge) is unchanged. The awarded certificate enters with a calm fade-in (no confetti, light-sweep sheen, or staggered bounce). Under reduced motion there is no spin, and the result appears in place. Switching on reduced motion during a spin reveals the awarded certificate at once. Loading buttons keep their width and their focus: a loading `UiButton` is `aria-disabled` and ignores presses instead of becoming `disabled`, which would drop focus to `<body>`.

## Campaign and staff interactions

- The public wheel page shows the offer and participation action. The clinic site owns the footer and cookie notice. External campaign pixels require previously granted consent.
- If the published wheel changes while someone fills in the form, the page shows the awarded certificate immediately when the displayed sector no longer matches.
- On phones, the constructor scrolls its tabs in one row and puts prize metrics below each name. Field pairs stack below a 448px pane. The constructor fits the complete device in the preview pane (compact 360, iPhone 17 Pro Max, or desktop monitor). A phone automatically selects the compact or iPhone frame, so the width switch appears from 640px, and the preview bar stays one row; «Вид» names the chosen screen beside it from 640px. The redemption dialog keeps its actions visible when the note expands.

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

### `/c/:slug`, 11.12.2026

Synthetic database, frames at 390×844, 1440×900 and 360×640 after `document.fonts.ready`: light and mineral-fig presets, form, empty submit, network error, certificate (issued, redeemed, expired), result skeleton, failed recovery, revoked access, already participated, ended, paused, 404, photo backdrop with and without veil, long data, Tilda embed. axe (WCAG 2.1 AA) is clean in every state.

| Element | Problem | Fix |
| --- | --- | --- |
| Status plate on mineral-fig | A light plate (`--status-*`) glares on obsidian | `--cmp-status-*` pairs; dark presets get opaque tints, ink 7.39:1 and up |
| «Позвонить в клинику» on a dark stub | White fill with light ink: the text could not be read | A text link with the number, in the stub's ink; one filled button per stub |
| Recovery and load errors | Fell back to the olive preset with no header and a workspace button | `CampaignNotice`: the campaign's preset and header, a display title, `.campaign-cta`, the phone as a link |
| 404 and `error-cta` | A copy of the main button without a forced-colors edge | The same `CampaignNotice` and global `.campaign-cta` |
| Desktop form | A white sheet around the form | The form stands on the ground, as on phones |
| Rules, «Все призы» | Text and folds under the button push the wheel down | Removed from the page; the prize list stays for screen readers |
| Condition icons on the certificate | The date and minimum-check icons sat 2–3px above the first line of text | A one-line `h-lh` box centres each icon |
| Visit select at 390 | The placeholder ended in an ellipsis | «Уже были в Re’Me? (по желанию)» |
| Promo code plate | A solid fill as heavy as the button; without «Копировать» (redeemed, expired) it shrank to a 32px strip under the 52px button | 52px like the button, a lighter fill (`--cmp-cert-code-plate-bg`) and a 1px border in the stub's divider colour; «Копировать» stays concentric (3px padding + 1px border, `radius-control − 4px`) |
| Clinic phone | Written out in four templates | `shared/constants/clinic.ts` |
| Result image | No edge on light paper | 1px outline at 10% ink |

Pass 1 added visible labels and a message under every field. The owner rejected it because the form outgrew the screen and pushed the wheel down. Pass 2 returned to placeholders and one error line over the button. Pass 3 removed that line too: a red border marks each invalid field. The visit field's placeholder became «Уже были в Re’Me? (по желанию)», the certificate's date and minimum-check icons are centred on the first line of text (measured offset 0px), and the promo code plate matches the booking button at 52px in every status. The wheel at 390 sits about 95px higher than before.

![Form, before and after](c-slug-form-before-after.webp)
![Desktop, before and after](c-slug-desktop-before-after.webp)
![Certificate and error states, before and after](c-slug-states-before-after.webp)

## Gallery

Run `pnpm dev` and open `/design-gallery`. It shows the type scale, every button variant and size with disabled and loading states, fields (search, hint, error, disabled), confirmations, status badges, tabs with edge fade, menus that open a confirmation dialog, empty states and the campaign preview. The header states which control scale the current screen gets. Check both scales in two contexts: a touch viewport and a desktop with a mouse.

## Constructor validation

- A save or publish attempt runs the server's own schema and readiness checks in the browser first. Fields then show their problem under them in Russian and follow every edit live.
- One field problem takes the user straight to it: the tab, prize, disclosure or form-field panel opens and the control is focused. Several are listed in the Publish popover as «Вкладка → поле: что исправить», each with «Открыть».
- Server findings the browser cannot know (a taken address) come back with a field path and open the same way. Messages come from `shared/domain/field-errors.ts`; library English never reaches staff.
