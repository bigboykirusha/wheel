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
| `text-body-lg` | 16 / 24 | Campaign text, every input |
| `text-section` | 18 / 26 | Block and dialog titles |
| `text-title` | 24 / 30 | Page titles |
| `text-title-lg` | 30 / 36 | Page titles from 768px |

Campaign display headlines stay fluid. No text outside the wheel SVG is smaller than 12px. Wheels narrower than 64rem show the centred nominal without the descriptor.

## Control scale

- Controls are 44px. The `dense:` variant (`(min-width: 64rem) and (hover: hover) and (pointer: fine)`) lowers `sm` and `md` controls to 36px. A tablet or touch laptop keeps 44px.
- `lg` buttons, irreversible confirmations and the main action of a work screen stay 44px everywhere.
- The campaign page is the one exception: the patient's main actions (spin, booking, certificate actions) are 48px at every width. Its other controls follow the 44px scale.
- Measure a field by its bordered box, not by the inner `<input>`: `UiInput` draws a 44/36px box, and a press anywhere in it focuses the field. A segmented item is 32px inside a 36px track with a mouse.
- Inputs, selects and textareas use 16px text at every width.
- A switch keeps its 22px track; its hit area extends to 44px. A switch without a visible label (a table row) takes `ariaLabel`.
- Toggle groups (preview width, prize type, stock limit, code mode) follow the segmented `UiTabs` scale: 44px on touch, 32px items in a 36px track with a mouse, `aria-pressed` on each button.
- In a dense list a whole row can be one target (the constructor's prize rows). Only an inline field, such as the weight, sits above it.

## Actions and menus

- One primary (olive) action per screen.
- Frequent actions stay visible as text buttons next to their object. Rare ones move to an «Ещё» menu (`UiMenu`) with text items. Destructive items confirm in a dialog that names the object.
- On phones a campaign card's «Ещё» sits in the card's top-right corner as an icon button, so «Настроить» and «Ссылка и Tilda» share one line. Below 1024px the constructor header folds «Ссылка и Tilda» and «Отменить правки» into its own «Ещё».
- The staff menu (name, two-factor protection, sign-out) replaces page-level 2FA buttons; the drawer offers the same items on phones.
- Focus returns to the opener after every dialog and menu. A dialog opened from a menu item returns focus to the menu button. `UiDialog` accepts `returnFocus` for cases where the result replaces the opener.
- Dialogs, menus, tooltips and toasts portal to `<body>`. `app.vue` sets `data-surface="admin"` on the body for staff routes so these overlays use workspace tokens.

## Colour

Components use semantic tokens only. Status dots, neutral and brand badges, switch tracks, tooltips and the stock meter have their own tokens. Sector colours from a campaign configuration are data, not styling.

## Forms

- **Patient form.** One submit reports every invalid field. Each message is tied to its control with `aria-invalid` and `aria-describedby`, and one polite summary («Проверьте 3 поля») announces the count. Focus moves to the first invalid control and keeps its label in view.
- **Kit fields.** `UiInput` and `UiTextarea` keep `role="alert"` on their messages, because workspace forms do not move focus to the first invalid field.

## Motion

Only `transform` and `opacity` animate. The spin (3.6–4.2 s, landing inside 12–88% of the wedge) is unchanged. Under reduced motion there is no spin, sheen or confetti, and the result appears in place. Loading buttons keep their width.

## Gallery

Run `pnpm dev` and open `/design-gallery`. It shows the type scale, every button variant and size with disabled and loading states, fields (search, hint, error, disabled), confirmations, status badges, tabs with edge fade, menus that open a confirmation dialog, empty states and the campaign preview. The header states which control scale the current screen gets. Check both scales in two contexts: a touch viewport and a desktop with a mouse.
