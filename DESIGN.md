# DESIGN.md — Re’Me Clinic Wheel of Fortune

The visual system for both surfaces. Engineering and product invariants stay in `AGENTS.md`; this file owns look, type, colour, components and copy. Tokens live in `app/assets/css/tokens.css`; the shared ruler (frame, type and control scales) is in `docs/design/polish/README.md`.

## World: architectural paper

Re’Me is a clinic of aesthetic medicine. Its brandbook is print: white and warm stone paper, olive-bronze, champagne, 1px architectural hairlines, a light display face. Both surfaces are built like clinic stationery, not like an app kit:

- **One ground per surface.** A page has one paper colour from the first screen to the last state. Steps change content, never the ground.
- **Hairlines before boxes.** Structure comes from 1px rules and alignment. A card appears only when it is an object (the certificate, a form sheet, a workspace record), never as a wrapper for a wrapper.
- **Type carries hierarchy.** Size and weight steps do the work; colour is reserved for meaning.
- **Bronze is rare.** The olive-bronze accent marks the one main action of a screen and a few precise details (active nav, focus). Nothing else is coloured for decoration.
- **Warm neutrals only.** No cold zinc, no mint, no lemon, no plum. Status colours are warm: sage, ochre, terracotta, stone.

Modes: the campaign page is **Persuade** for a patient on a phone, often inside a Telegram or VK WebView. The clinic workspace is **Operate** for a marketer at a desk monitor and reception at the front desk.

## Russian typography

- Short prepositions and conjunctions bind to the next word, numbers bind to their units, «Re’Me Clinic» never breaks, «23:59 МСК» stays on one line. Use `typo()` from `shared/domain/typography.ts` on display output only. Never apply it to data that is compared, parsed or measured (sector labels in wheel fitting, view models, payloads).
- Numbers use `ru-RU` formatting: a no-break space between thousands, a decimal comma, `%` after a no-break space only in prose.
- Tabular numerals for phones, codes, dates, counts and money.
- One word for one thing: «акция» (never «кампания» in the interface), «сертификат», «промокод», «погашение».
- Light fields carry a hairline border (`--stone-500`, 3.7:1 on white) and a lighter placeholder (`#766F61`, 5.0:1): the form must not outweigh the headline and the action.
- В обоих режимах название из конструктора служит плейсхолдером и доступной подписью поля. У необязательных полей есть пометка «по желанию».
- Patient dates are words: «до 31 декабря 2026 включительно», «21 день, но не позднее 30 апреля 2027». Clock time and «МСК» stay in the workspace, where staff need them.
- Field errors are short and kind: an empty field asks («Укажите номер телефона»), a wrong one names the format («Номер: +7 и 10 цифр»), one line at 360px.

## Campaign surface

- **Ground.** Each preset defines one paper (`--cmp-canvas`). The header spans the page in an opaque preset colour. The holiday preset uses champagne behind its transparent wordmark. Campaign photography appears below the header. Each standard theme has four photographic backgrounds with dedicated WebP thumbnails. The hidden «После титров» theme pairs sakura and plum with two anime landscapes and two vintage pin-up illustrations featuring adult characters.
- **Display type.** One light display step on patient pages (Geologica, `wght` 330): hero, nominal, lifecycle titles. The hero breaks the same way on phone and desktop.
- На телефоне wheel_first показывает заголовок, полное колесо и кнопку участия. На шаге контактов колесо скрыто. В form_first та же форма стоит под заголовком акции, колесо сразу под ней. При вращении поля заблокированы. На телефоне колесо выходит в кадр над формой, на десктопе обе колонки сохраняют положение. На десктопе колесо занимает левую колонку на обоих шагах.
- **Wheel.** One drawing for every preset: a flat band with two hairlines and a hairline tick at each divider, a flat hub with the RE’ monogram, a faceted finial pointer at 12 o’clock. Presets change only tones: light stone, bronze, obsidian. A light page never gets a black rim: the darkest thing on it stays the action. A light wheel casts no shadow on the paper; its hairlines carry the edge. The rim follows the preset family (terracotta gets an umber-clay band, not olive), and no wedge repeats the exact colour of the page's main action. No pegs, no gloss, no glow. Sector tones always differ from the ground, and neighbours differ by a clear luminance step.
- **Certificate.** A paper ticket: face and stub divided by one perforation, two tones only (white ticket, code plate in the page paper). The nominal is the largest type on the screen, the code and its copy action share one line at every width (both step down a size in a narrow stub), booking is the one filled action. A quiet confirmation line sits above a live certificate; on phones the result starts under the header.
- Сезонный пресет «Новогодняя хвоя» выбирают для отдельной акции. Еловый фон, клюквенные сектора, золотой обод и праздничный логотип с красной шапкой и бантом сохраняют общий ритм формы и сертификата.
- **Dark preset.** «Обсидиан и шампань» is dark through every step: ground, form sheet and ticket stub are three steps of one obsidian, champagne is the main action everywhere.
- **Lifecycle screens.** Heading, one or two sentences, booking and the clinic phone. No decorative icon above the heading.

## Workspace surface

- **Ground.** Warm stone canvas, white records, warm hairlines.
- **Scale.** Touch and narrow screens: 44px controls, 16px text in fields. Desktop with a precise pointer (`dense:`): 36px controls, 14px control text, 14px table data, 13px labels. Data is never smaller than the controls above it.
- **Statuses.** Badge = warm tint + dot + Russian word. Success sage, warning ochre, danger terracotta, neutral stone.
- **Danger.** Irreversible actions are quiet where they are offered (text button in danger ink, or inside a separate «опасная зона») and loud only inside their confirmation dialog.
- **Switches.** Off is a light track with a visible outline; on is bronze. The two states differ in lightness, not only in thumb position.
- **Swatches.** A sector colour is a small rounded square, never a circle that reads as a radio button. A preset palette is one paint-chip strip.
- **Numbers.** KPIs are ink, not status colours; percents via `formatRuPercent` («57,7 %»).
- **Save state.** «Сохранено» is a quiet ghost state; it becomes a button on the first edit.

## Components and states

- Hit areas grow outside the text box (padding plus negative margin, or a pseudo-element), never by inflating the line height.
- Disabled controls use a neutral fill and muted ink, never a transparent brand colour.
- Focus: a 2px ring in the surface focus colour; campaign fields add a soft bronze halo, and an invalid field keeps its red border visible.
- Icons come from lucide at one stroke and only when they add meaning (calendar for a date, receipt with ₽ for a minimum check).

## Verification

Visual changes are accepted only from live screenshots and 2x crops at 1440×900, 390×844 and 360×640, reviewed by the read-only `@art-director` agent (see `CLAUDE.md`).
