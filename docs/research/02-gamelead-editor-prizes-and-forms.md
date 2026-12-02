# 02 — GameLead Wheel of Fortune: Dashboard IA, Editor, Prizes & Forms

> **Single Source of Truth** for GameLead's verified authenticated workspace, Wheel Editor (`Виджет`), Prize/Probability/Inventory/Promo-Code mechanics, Timer, Forms/Consents, and Win Screen. Audited on isolated test campaign **`[RESEARCH-TEST] Wheel Parity Audit` (`#15406`)** on `Демо` plan + official Docsify docs.

---

## 1. Dashboard Information Architecture & Account Model

| Area | Verified Behavior (`[VERIFIED-UI]`) | Reference Limitations & Operator Friction |
| :--- | :--- | :--- |
| **Auth (`/log`, `/sign`)** | Email + password, `Войти через VK`, `Войти через Яндекс`. Registering via Email and VK separately creates two separate accounts unless linked in `Профиль`. | **Zero 2FA**, **zero multi-user / team RBAC roles**, **zero global API keys**. Impossible to audit which clinic receptionist edited a prize or viewed/redeemed a lead. |
| **Left Sidebar** | `Библиотека` (`/library`), `Проекты` (`Список` `/project`, `Архив` `/project/archive`), `Заявки` (`/leads`), `Аналитика` (`/analytics`), expandable `Оплата`, `Интеграции` (10 global items), `Инструкции`, `Партнерка`, `Поддержка`, `Вопрос-ответ`, `Предложить идею`. | Persistent floating support chat widget (`Напишите, если есть вопрос`) repeatedly overlaps right-side editor/integration/analytics controls. |
| **Project Wizard (`＋ Создать проект`)** | Modal `"С чего начнём?"` (`С нуля` / `Из шаблона`). Picking `Колесо фортуны` immediately provisions a standalone project (`Проекты без привязанного сайта`) and opens `/editwidget/<id>` without prompting for name or domain. | **Detached rename UX:** Project name (max 60 chars) can only be edited via the pencil icon on `/project` (`Редактировать проект` modal), not inside `/editwidget/<id>`. |
| **Project Top Tabs (`/editwidget/15406`)** | Standalone mode: `Виджет`, `Настройки`, `Интеграции`, `Установка`, `Сохранить` + header `Заявки` (`/project/15406`). Binding a domain dynamically unlocks **`Тип виджета`** (see [03-gamelead-publishing-leads-analytics-and-runtime.md](./03-gamelead-publishing-leads-analytics-and-runtime.md)). | Hidden feature discovery: operators running standalone links cannot even see `Тип виджета`, modal triggers, or `После получения приза` until a domain is attached. |

---

## 2. Wheel Editor (`Виджет` Tab — Desktop & Mobile)

- **Save & Preview Workflow `[VERIFIED-UI]`:** Two-pane layout (live preview left, vertical icon tabs right). Strictly **manual `Сохранить`** (`"Настройки сохранены"` toast) — **no autosave, no undo/redo, no version history, no inline test-spin** (`Предпросмотр` opens the live standalone URL in a new tab, consuming real stock & analytics unless manually reverted).
- **Desktop vs. Mobile Split `[VERIFIED-UI]`:** `Устройство предпросмотра` toggles `Компьютер` (10 sub-tabs) and `Телефон` (2 independent sub-tabs):
  - Mobile `Форма`: `Как на ПК` copy button, independent X/Y offsets for pointer/wheel/form, 3 layout presets, `Убирать фокус с формы`, border-radius.
  - Mobile `Фон`: custom upload (≤400 KB) and `Фон на всю ширину` (`На всю ширину` / `Дублировать` / `Фон под колесом`).
  - *Friction:* Relying on manual pixel X/Y offsets (`-1000..1000px`) instead of responsive layout causes right-edge pointer clipping on `390×844` screens (verified on both the public demo and Re'Me's live production wheel).

### Visual & Branding Sub-Tabs (`[VERIFIED-UI]`)

| Sub-Tab | Verified Settings & Limits | Reference Limitations |
| :--- | :--- | :--- |
| **`Шаблоны`** | 55 preset templates + `Без шаблона`; filtered by `Праздник`, `Сезон`, `Тематика`. Switching prompts `"Какие призы оставить?"` (`Сохранить мои призы` default vs `Призы из шаблона`). | Gated to `Оптимум`+ on paid plans; SMB/e-commerce aesthetic clashes with luxury clinical brand. |
| **`Колесо`** | ~59 preset raster wheel skins; `Положение колеса` (`Выбрать на холсте`, X/Y offset px, reset); custom wheel upload (`≥412×412px`, square, PNG/JPG **≤300 KB**). | **Major limitation:** **No per-sector fill color picker!** Sector colors are baked into raster PNG wheel skins — changing slice colors requires designing/uploading a custom PNG externally. |
| **`Указатель`** | 4 positions (`Сверху`, `Справа`, `Снизу`, `Слева`), `Сдвиг, px` (`-100..100`), `Размер указателя, %` (`25..250`), preset gallery, custom PNG/JPG upload (**≤30 KB**). | Public constructor demo returned HTTP 404 on 5 built-in pointer assets (`arrow_16..23.png`). Requires manual desktop + mobile realignment. |
| **`Фон`** | Preset gallery, custom PNG/JPG upload (**≤400 KB**), `Фон на всю ширину` (`Да` / `Нет`). | No opacity/blur/gradient overlay controls. |
| **`Цвета`** | Button (`Однотонная` / `Градиент`, text color, radius default `4px`, border `0–10px` & color); Form (title/bg/text colors, X/Y `-1000..1000`, `По дизайну`/`Горизонтально`/`Вертикально`, W `600–1920`, H `400–3000`, radius `0–300`); Fields (bg/text/border/hover, radius `0–80`, H `24–200`, font `8–72`); Consent block (`Фон блока`, bg/text, radius `0–40`, padding `0–24`). | **No custom CSS/JS**; zero WCAG contrast guardrails (allows unreadable grey-on-grey consent text as seen on live Re'Me campaign). |
| **`Шрифты`** | 13 fonts for wheel/fields/consent (`Arial`, `Inter`, `Rubik`, `Montserrat`, `Oswald`, `Roboto`, `Anton`, `Roboto Condensed`, `Open Sans`, `Golos Text`, `Shantell Sans`, `Georgia`, `Times New Roman`); 15 for titles/buttons/win screen (+`Inria Serif`, `Ms Madi`). | **No custom font upload** (cannot load Re'Me's `Alethia Next`). |
| **`Анимация`** | Idle wheel rotation (`Вращение колеса`); button hover (`Нет`, `Блик`, `Поворот`, `Подъем`); button click (`Нет`, `Нажатие и отскок`, `Рябь`, `Взрыв частиц`); win-screen confetti (`data-win-confetti`). | **No sound/audio effects, no spin duration/easing control, no `prefers-reduced-motion` handling.** |
| **Branding / White-Label** | Docs advertise `Без логотипа Game Lead` on `Оптимум`+; DOM container `#branding-widget` rendered empty on `Демо`, and live widget displays `watermark.svg` (`GameLead`). | `[NEEDS-ACCESS]` exact toggle UI on paid `Оптимум`+ plan. |

---

## 3. Prizes, Probabilities, Inventory, Promo Codes & Timer (`Сектора`)

All prize, stock, promo-code, and campaign-timer controls live inside **`Сектора`** (`[VERIFIED-UI]` & `[VERIFIED-RUNTIME]`):

- **Hard Sector Limits:** **Min = `2`** (`"Секторов не может быть меньше 2"`), **Max = `8`** (`"Секторов не может быть больше 8"`).
- **Per-Sector Fields:**
  - `Текст` (used both on wheel canvas & win screen — no separate short wheel label vs full prize description).
  - `добавить ссылку` modal: `segment_link`, `Открывать на новой вкладке`, `Цвет ссылки`, `Кнопка`, `Цвет кнопки`.
  - `Картинка в секторе`: `Библиотека иконок` (25 icons / 7 categories + search) OR custom upload (`PNG/JPG/WebP ≤2 MB`); 4 sizes (`По умолчанию`, `Большая`, `Маленькая`, `Очень маленькая`).
  - `Размер текста` (`авто` or manual), `Направление текста` (`Вдоль сектора`, `Поперёк сектора`, `Прямо, горизонтально`), `Цвет текста`.
  - Global toggle: `Скрыть призы на колесе`.
  - **Missing:** No native "No-win / Try again" sector type; no per-sector fill color; no offer-eligibility / non-stacking metadata.
- **Weight & Probability Rules (`[VERIFIED-UI]` + `[VERIFIED-RUNTIME]`):**
  - `Вес сектора`: integer **`0–9999`** (`maxlength="4"`, strips `-` and `.`). Relative weights (no forced sum to 100).
  - Live normalized formula: `Weight / Sum(Available Weights) × 100%`.
  - **Edge Cases Verified:**
    - Weight `0` decoy stays visually drawn on the wheel with `0%` server-side probability (tested on Sector #4).
    - If **all** available sectors have weight `0`, odds fall back to **uniform equal distribution**.
    - **Operator UX Trap:** Clicking `Добавить сектора` prepends the new sector at the **top** with weight `0` and stock `0` — silently leaving it disabled when stock limits are active.
- **Inventory / Stock Limits (`Использовать количество выпадений`):**
  - Reveals global `Сообщение об окончании акции` (default `Акция закончилась`) and per-sector `Количество выпадений` (default `10`).
  - **Lifetime cap only** (no daily/hourly quota or scheduled "Winning Moments").
  - Verified live on `#15406`: winning Sector #1 decremented server stock `1 → 0`, automatically dropped its live probability to `0%`, and rebalanced remaining sectors — while **keeping the depleted sector visually drawn on the wheel** (risking consumer-deception friction for high-value clinic offers).
- **Promo Code Modes (3):**
  1. **Static (`Промокод`):** Fixed string up to 100 chars.
  2. **Auto-generated (`Генерировать автоматически`):** Verified live format **`XXX-XXX`** (e.g., `F4K-GGR`, 6 uppercase alphanumeric chars) — **zero prefix, length, or charset customization** (risks ambiguous `0/O/1/I`).
  3. **Pool Upload (`Выдавать из списка`):** Modal `Промокоды сектора #N` displays counters `Всего / Доступно / Выдано / В резерве`, supports paste textarea OR `TXT`/`CSV` upload, `Удалить все невыданные`, `Журнал промокодов`, and `История загрузок` (`Добавлено / Дубли / Ошибки`). Verified live with `POOL-AUDIT-01/02`. Pool reaching `0` excludes sector (`0%`). *(Note: `В резерве` timeout/concurrency behavior is server-internal `[NEEDS-ACCESS]`.)*
- **Campaign Schedule & Timer (`Ограничить акцию по времени` — buried inside `Сектора`):**
  - Native `<input type="datetime-local">` (`Дата и время завершения`, no explicit TZ label in editor; verified live to evaluate in **Moscow UTC+3**), `Текст после завершения` (`Акция завершена`), `Показывать таймер` (`Текст таймера` + 3 styles: `Стандартный`, `Блочный`, `Плашки`).
  - **Verified Expired State:** Hides form & countdown and displays `Акция завершена` beside the still-visible wheel ([expired evidence](./evidence/gamelead-runtime/06-test-15406-expired-state.png)). **No start-date scheduling and no evergreen per-visitor countdown.**

---

## 4. Forms, Consents & Win Screen

### 4.1 `Контакты` (Form Builder — `[VERIFIED-UI]` & `[VERIFIED-RUNTIME]`)
- **Capture Mode:** `Собирать контакты` (`Да` / `Нет`). **Strictly pre-spin** (or no form) — **no post-spin lead capture exists** (contradicting an older GameLead blog post).
- **Exact Max Fields = `5` (Fixed Order — NO drag-and-drop reordering, contradicting `/help/widgets/wheel`):**
  1. `Имя`
  2. `Телефон` (10 country masks: `Выбор страны`, RU, BY, UA, US, UZ, TR, AE, PL, DE)
  3. `Email`
  4. `Произвольное поле` (single text input — e.g., Re'Me's `ваш @ник в MAX или Telegram`)
  5. `Добавить поле “список”` (select dropdown, up to 5 options)
- **Verified Critical Phone-Mask Defect (`[VERIFIED-RUNTIME]`):**
  - Pasting `+79000000099` → mangled to **`+7 (790) 000-00-09`** (duplicates `7`, drops last digit).
  - Pasting `89000000099` → mangled to **`+7 (890) 000-00-09`** (treats `8` as area digit, drops last digit).
  - Only typing 10 national digits (`9000000099`) formats cleanly (`+7 (900) 000-00-99`). Severe mobile copy-paste / iOS autofill lead-corruption bug.
- **Consents (`Согласия и политика`):**
  - `Обязательные согласие и политика` **bundles** GameLead's data processing + GameLead privacy policy + client's privacy policy URL + `Ваши реквизиты` + promo rules URL into **ONE combined unchecked checkbox** (collapses with `Развернуть`/`Свернуть`). **Non-compliant with post-Sept-2025 Art. 9 152-FZ unbundled consent rules.**
  - `Ссылка на согласие о получении рекламных рассылок` renders a **separate unchecked marketing checkbox** (good pattern to keep).
  - `Произвольное согласие` checkbox exists in UI (no textarea revealed on `Демо`).

### 4.2 `Экран выигрыша` (Win Screen — `[VERIFIED-UI]`)
- **Mode:** `Один экран для всех секторов` OR `Разные экраны по секторам` (per-sector `Создать свой экран`, `Использовать общий`, `Скопировать`).
- **Controls:** Title, description, `Текст перед промокодом`, toggles (`Показывать колесо на экране выигрыша`, `Показывать промокод приза`, `Показывать кнопку повторной попытки` + text), custom image/background upload (`PNG/JPG/WebP ≤8 MB`), `Кнопка результата` (`Из настроек приза`, `Своя кнопка` [text/URL/width/new-tab], `Без кнопки`).
- **Observed Runtime Defects:** Clicking `"Скопировать промокод"` gave **zero visible confirmation feedback** on the public demo; `"Ещё попытку"` resets the form only to immediately fail with `"Вы уже крутили колесо"` when anti-repeat is active.

### Visual Reference Evidence (Editor & Prizes)

| Editor Overview & Templates | Sectors, Stock Caps & Timer |
| :---: | :---: |
| ![Editor Overview](./evidence/gamelead-editor/03-editor-templates-overview.png) | ![Sectors Stock Timer](./evidence/gamelead-editor/04-sectors-stock-and-timer.png) |

| Promo Code Pool Upload & Audit Log | Per-Sector Custom Win Screen |
| :---: | :---: |
| ![Promo Code Pool Modal](./evidence/gamelead-editor/05-promo-code-pool-modal.png) | ![Win Screen Per Sector](./evidence/gamelead-editor/07-win-screen-per-sector.png) |

*(Additional editor references: [01-dashboard-navigation.png](./evidence/gamelead-editor/01-dashboard-navigation.png), [02-project-creation-wizard.png](./evidence/gamelead-editor/02-project-creation-wizard.png), [06-form-fields-and-consents.png](./evidence/gamelead-editor/06-form-fields-and-consents.png), [08-mobile-editor-controls.png](./evidence/gamelead-editor/08-mobile-editor-controls.png).)*
