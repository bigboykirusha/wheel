# 03 — GameLead Publishing, Integrations, Leads, Analytics & Runtime Protocol

> **Single Source of Truth** for GameLead's verified publishing channels, domain-gated triggers & load rules, all 15 integrations, live Wave 3 Telegram delivery (`404983208`), webhook spec, Lead CRM & Consent PDF, Analytics, live network protocol, and compact tariff context.

---

## 1. Publishing, Embedding & Domain-Gated Triggers (`Установка`, `Тип виджета`, `Настройки`)

### 1.1 Distribution Channels (`Установка` — `[VERIFIED-UI]`)
- **Direct Standalone Link & QR:** `https://game-lead.ru/<32-hex-code>` + `QR-код` modal (`Скачать QR` — **PNG only, no SVG**).
- **`Настройки ссылки` (`Meta и Open Graph`) & Short Domain (`gmld.ru`):** Tier-locked on `Демо` (`Обновите тариф` — `Оптимальный`+ / `Всё включено`+).
- **Website JS Snippets (unlocked by binding a domain, verified with `research-test.example`, preserving direct link):**
  - Per-widget snippet: `<script src="https://game-lead.ru/set/a9330e68edb8411542f8b57fd10a8b84"></script>` (before `</body>`).
  - Unified account loader: `<script src="https://game-lead.ru/loader.js?account=36425" async></script>`.
  - Manual open API: `onclick="GameLead();"` (Tilda jQuery button hook documented in `/help/start/install-tilda`).
- **Telegram Mini App (3 modes):**
  1. `Через GameLead`: `https://t.me/GameLead_bot?startapp=<code_id>` (zero custom bot setup).
  2. `Свой бот`: BotFather Main Mini App URL `https://game-lead.ru/telegram-miniapp?bot_id=<BOT_ID>` + distribution link `https://t.me/<BOT_USERNAME>?startapp=<code_id>` (token parsed client-side to extract numeric `Bot ID`; docs state token is never stored and `initData` signature is verified server-side).
  3. `Кнопка меню`: legacy `/setmenubutton` pointing to direct widget link.
- **VK Mini App:** `ID сообщества ВК`, optional **`Требовать подписку на сообщество перед использованием виджета`** & **`Отправлять сообщение пользователю с выигрышем`** (`Токен сообщества ВК`, template `{prize}`, `{coupon}`, `{site}`). *(Notably, community subscription gating & automated winner DM exist for VK but NOT for Telegram!)*
- **iOS & Android WebView:** `https://game-lead.ru/embed/mobile/<code>` with native JS bridge (`Swift`/`Kotlin` `GameLeadAndroid` emitting `ready`, `game_started`, `lead_submitted`, `win`, `close_requested`, `error` — zero PII in bridge payload).

### 1.2 Domain-Gated Display Modes, Triggers & Load Conditions (`[VERIFIED-UI]`)
Binding `research-test.example` dynamically unlocked:
- **New Top Tab `Тип виджета`:**
  - **`Всплывающее окно` (Modal Popup):** `Время до появления (сек.)` (default `30`), `Повторный показ (часы)` (default `1`), `Показывать при выходе с сайта` (exit-intent), plus **`После получения приза`** (5 modes: `Не выбрано`, `Продолжать показывать`, `Скрывать, пока нет попыток`, `Больше не показывать этому посетителю`, and Wheel-exclusive **`Показывать полученный приз`** via signed project-scoped `localStorage` without PII).
  - **`Триггер` & `Настройки триггера`:** `Без триггера` / icon gallery / upload (`PNG/JPG ≤100 KB`), `отключать при отстутствии попыток` *(live UI typo)*, animations (`Без анимации`, `Пульсация`, `Подрагивание`, `Покачивание`, `Вращение`), 4 sizes, 6-point screen grid, delay sec (`maxlength="4"`).
  - **`Внутри страницы` (Inline):** `Селектор блока` (e.g., `.koleso`) + `Фон на всю ширину страницы`.
- **`Настройки → Условия загрузки виджета`:** Device filter (`Все` / `Мобильные` / `Десктопные`), URL filter (`На всех` / `Только на:` / `На всех кроме:`), `подгружать виджет после полной загрузки страницы`, plus **`Дополнительные условия`** rule builder (up to **5 groups × 10 conditions**, AND/OR logic over `GET`, `Cookie`, `Событие` [`CustomEvent`], `Путь страницы` with `{*}` wildcards; polled ~1/sec `[VERIFIED-DOC]`).
- **`Настройки → Email & Anti-Repeat`:**
  - `Отправка заявок на почту` (`Осталось писем: 100` on Demo) + `отправка письма клиенту о выигрыше` (subject, body, `%priz%`, `%coupon%`, 3 ready blocks, preview modal).
  - `Отправка формы → использовать ограничения`: 3 independent OR-blocking toggles (`по контакту`, `по цифровому отпечатку`, `по ip адресу`), each with allowed attempts + rolling day window + shared custom `Сообщение` (default `Вы уже крутили колесо`).
  - `Передача utm и других меток`: `Всегда` / `Только на странице входа`.

---

## 2. All 15 Integrations & Verified Wave 3 Telegram Flow

Account-level connections live under left-sidebar `Интеграции` (`Bitrix24 Webhook`, `Sms.ru`, `Roistat`, etc. via `Создать интеграцию`), then bind to projects inside `/editwidget/<id>` → `Интеграции` (`[VERIFIED-UI]`):

| # | Integration | Verified UI Configuration & Behavior (`[VERIFIED-UI]` / `[VERIFIED-DOC]`) |
| :---: | :--- | :--- |
| 1 | **`Telegram`** | `Telegram ID через запятую (до 5 шт.)` via `@GameLead_bot` + **`Отправить тест`**. No custom message template or channel-subscription gate. **Live Wave 3 verified** (see §2.1). |
| 2 | **`MAX`** | `MAX chat ID через запятую (до 5 шт.)` via `max.ru/id860944083550_bot` (`/id`, requires group admin rights). |
| 3 | **`ВКонтакте`** | Up to 5 VK profile URLs (`vk.com/gamelead_bot`). |
| 4 | **`Яндекс.Метрика`** | Numeric Counter ID; fires JS goals `gamelead_open` & `gamelead_send`. |
| 5 | **`ВК Пиксель`** | Numeric Top.Mail.Ru Pixel ID; fires `gamelead_open` & `gamelead_send`. |
| 6 | **`Вебхуки GameLead`** | Up to 5 webhook URLs + `Отправить тест`. **Verified `/faq/webhook` spec:** sends `HTTP POST` form param `$_POST["GameLead"]` containing 5-field JSON `{"contact","present","ref","coupon","unix_time"}` — **zero HMAC signing, zero auth headers, zero documented retries/timeouts**. |
| 7–9 | **`amoCRM`, `Bitrix24`, `Roistat`** | `amoCRM`: inline fields (`Домен`, `Воронка`, `Статус`, `Ответственный`, `Название сделки`, `Создавать контакт`, `Теги`). `Bitrix24` (`crm.lead.add`, masks `%prize%`/`%promocode%`/`%name%`/`%email%`/`%phone%`/`%contact%`/`%page%`, `UF_CRM_*`) & `Roistat`: select account-level integration dropdown. |
| 10–15 | **`Sms.ru`, `1C:Фитнес`, `Google Таблицы`, `Unisender`, `Dashamail`, `Push`** | `Sms.ru` (account dropdown + winner SMS); `1C:Фитнес` (JSON POST w/ analytics CIDs); `Google Таблицы` (Apps Script `/exec` — **violates RF 23-FZ localization**); `Unisender`/`Dashamail` (API key + list ID + prize/promo custom fields, requires Email); `Push` (desktop/Android browser push, DND, 5-min grouping, no iOS). *(No GA4 or public REST API exists.)* |

### 2.1 Live Wave 3 Telegram Verification (`#15406`, Disposable Chat ID `404983208`)
1. **Test Button (`[VERIFIED-RUNTIME]`):** Saved `404983208` on `#15406` and clicked `Отправить тест` → `POST https://game-lead.ru/ajax/test_telegram_integration.php` returned HTTP `200`:
   `{"status":"ok","message":"Тестовая заявка успешно отправлена в Telegram","sent":1,"failed":[]}` + green UI banner.
2. **Live Spin Delivery (`[VERIFIED-RUNTIME]`):** Spun `#15406` with UTM tags (`utm_source=tg_audit&utm_medium=phase0&utm_campaign=tg_verify`) and synthetic contact (`TG Audit User`, `+7 (900) 000-00-99`, `tg-audit@example.com`) → created Lead `#9222862` (`Тест-приз 5`, `TEST-STATIC-5`).
3. **Delivery Audit Log (`[VERIFIED-UI]`):** Lead Detail (`/project/15406/lead/9222862`) displayed header badge **`Доставлено`**, **`1 из 1 интеграции`**, **`Telegram · Доставлено · 01.12 в 21:14`**, timeline latency **~1 second** (`21:14:45` submit → `21:14:46` `Отправлено: Telegram`), and BOTH lead-level **`Отправить повторно`** and per-integration **`Отправить ещё раз`** retry buttons.
4. **End-to-End Client Receipt Verified (`[VERIFIED-RUNTIME]`, bot display name `GameLead - новая заявка`):**
   - **Handshake (`/start`):** `Telegram ID: 404983208`
   - **`Отправить тест` payload:** Plaintext `Тестовая заявка GameLead` with `Имя` (`Тест GameLead`), `Телефон` (`+79990000000`), `Почта` (`test+15406@game-lead.ru`), `Приз` (`Тестовый приз`), `Купон` (`TEST-15406`), `Проект` (`[RESEARCH-TEST] Wheel Parity Audit`), `Страница` (`test.game-lead.ru`).
   - **Live lead payload (`#9222862`):** Plaintext `Новая заявка` containing full raw PII (`Имя: TG Audit User`, `Телефон: +7 (900) 000-00-99`, `Почта: tg-audit@example.com`), `Приз: Тест-приз 5`, `Купон: TEST-STATIC-5`, `Проект: [RESEARCH-TEST] Wheel Parity Audit ( #15406 )`, and raw `Страница` URL including appended UTM query params.
   - **Confirmed UX & Privacy Gaps:** Sends **unmasked plaintext PII** over Telegram (152-FZ cross-border & staff-device retention risk), includes **no deep link to Lead Detail**, **no inline status/action buttons**, and **no PII-free alert mode**.

---

## 3. Leads Management, Consent PDF & Analytics

### 3.1 `Заявки` (`/project/15406`) & Lead Detail (`#9222862`) — `[VERIFIED-UI]`
- **Global `/leads`:** Auto-redirects to active project `/project/15406` (**no cross-project leads view**).
- **Table Controls:** Date range (`С`/`По`), presets (`Сегодня`/`Вчера`/`Последние 7 дней`/`Текущий месяц`), page size (`10–1000`), search, 13 toggleable columns (`Время`, `Имя`, `Email`, `Телефон`, `Доп поле`, `Список`, `Приз`, `Промокод`, `Страница`, `Метки`, `Комментарий`, `Telegram ID`, `Telegram Username`), `Очистить список лидов`, per-row open/delete (no multi-select bulk actions).
- **Export Discrepancy Caught (`[VERIFIED-UI]` vs `[VERIFIED-DOC]`):** Pricing page claims Excel/PDF/CSV exports on `Оптимум`+, yet **`/project/15406` has ZERO Excel/CSV/bulk-PDF export buttons**. Only per-lead Consent `PDF` exists inside Lead Detail, while `Скачать CSV` sits in `/analytics/15406` (locked to `Всё включено` / `Персональный`).
- **Lead Detail CRM-Lite View (strong pattern to adopt & upgrade):** Contact card (`Позвонить`, `WhatsApp`, `Telegram` quick links), Prize + 30-day win frequency, `Доставка`/`Интеграции` delivery log + retry buttons, `Путь по сайту` (7-day path), `История заявки` timeline, **`Работа с заявкой`** (`Новая`/`В работе`/`Купил`/`Отказ`, `Сумма сделки, ₽`, `Комментарий`), `Источник` (URL, channel, UTM pills), `Участник` (GeoIP, IP, device, resolution, OS, browser, language, attempt count, other leads). **Missing:** dedicated **Certificate/Voucher Redemption lock, expiry extension, rollback, QR lookup, or staff attribution**.
- **Consent PDF (`/project/15406/lead/9222862/consent-pdf`, 28.7 KB — `[VERIFIED-RUNTIME]`):** Freezes verbatim checkbox text, resolved policy URLs, `Отмечено участником`, Moscow UTC+3 timestamp, IP, GeoLite2/DB-IP, and raw User-Agent. **Gaps:** omits Email/Name (prints primary contact only), lacks document version ID / SHA-256 hash, and reflects GameLead's non-compliant bundled checkbox.

### 3.2 `Аналитика` (`/analytics/15406` — `[VERIFIED-UI]`)
- **Unlocked on `Демо`:** `Сегодня`/`Вчера`/`Неделя`/`Месяц`, 11 Russian timezones (UTC+2..UTC+12), **`Готовность виджета`** (`0,5 с · Отлично · замеров: 4` — nice perf health metric!), `Показы виджета`, `Заявки с колеса`, line chart.
- **Tier-Locked (`[NEEDS-ACCESS]`):** `Произвольный период` & `Расширенная аналитика / Конверсии и воронка` (`Оптимальный`+); `Скачать CSV` & `Максимальная аналитика` (`Аудитория`, `Результаты и призы`, `Повторные вращения`, 7×6 `Сезонные пики и активность` heatmap — `Всё включено`+). **Zero A/B testing or holdout control groups exist.**

---

## 4. Live Server-Authoritative Runtime Protocol (`[VERIFIED-RUNTIME]`)

Observed across `1cb47dd5...` (passive) and `#15406` (`a9330e68...`, active synthetic tests):
- **Architecture:** Standalone URL embeds same-origin iframe `/ago/widget_wheel.php?code=...`; renders via `<canvas id="wheel-canvas">` powered by unmaintained `Winwheel.js` + jQuery + `jquery.inputmask` + `intlTelInput` + `confetti.browser.min.js` + `telegram-web-app.js` + `@vkontakte/vk-bridge`.
- **Server-Authoritative Spin Flow:**
  1. Initial GET does **not** leak weights, stock counts, or promo codes in DOM/XHR; fires `POST /analytics/event/<code>` + configured Metrica (`gamelead_open`).
  2. Form submit calls `POST https://game-lead.ru/widget/lead/set`:
     - **Success:** HTTP `200` `{"error":0,"id":9222811,"coupon":"TEST-STATIC-1","spin":1,"prize_name":"Тест-приз 1 (лимит 1)","roulette_spin":0}` — server predetermines winning sector & code **before** animation completes, then fires `/widget/lead/integration/transfer`.
     - **Anti-Repeat Block (verified cross-email on same phone `9000000099`):** HTTP `200` `{"error":1,"reason":"restriction","message":"Вы уже крутили колесо"}`.
- **Unverified Runtime Edge Cases:** Raw `localStorage` signed token structure (sandbox blocked `page.evaluate`), concurrent last-item `stock=1` race conditions, and mid-spin tab-close stock rollback.

---

## 5. Compact Tariff Context (Low Priority — `[VERIFIED-DOC]`)

| Tier | Price (RUB/mo) | Projects | Email Quota | Notable Feature Gates |
| :--- | :---: | :---: | :---: | :--- |
| **`Демо`** | 7-day trial | — | 100 (verified) | Full editor/anti-repeat/Telegram; Meta/OG, `gmld.ru`, CSV & deep analytics locked. |
| **`Базовый`** | 1,290 ₽ | 1 | 300 | Website + direct link, weights, static codes, TG/MAX/Metrica/VK Pixel/Webhook. No anti-repeat, stock caps, templates, exports, white-label. |
| **`Оптимальный`** | 2,790 ₽ | 3 | 2,000 | Unlocks anti-repeat, stock limits, unique codes, templates/custom uploads, timer, win CTA, white-label, TG/VK Mini Apps, CRMs, funnels. |
| **`Всё включено`** | 5,990 ₽ | 25 | 5,000 | Unlocks short link/subdomain, CSV analytics export, max analytics heatmaps. *(Unpaid plans mask contacts & strip promo codes.)* |

### Visual Reference Evidence (Publishing, Telegram, Leads & Runtime)

| Embed Snippets & Links | Domain-Unlocked Modal & Triggers |
| :---: | :---: |
| ![Install Embed Links](./evidence/gamelead-publishing-integrations/01-install-embed-and-links.png) | ![Widget Type Modal Triggers](./evidence/gamelead-publishing-integrations/03-widget-type-modal-triggers.png) |

| Wave 3 Telegram Test Verified (`404983208`) | Lead Detail (`#9222862`) — Telegram Delivered + Timeline |
| :---: | :---: |
| ![Telegram Test Verified](./evidence/gamelead-publishing-integrations/05-telegram-test-verified.png) | ![Lead Detail Telegram Delivered](./evidence/gamelead-leads-analytics/02-lead-detail-telegram-delivered.png) |

*(Additional references: [02-install-telegram-miniapp.png](./evidence/gamelead-publishing-integrations/02-install-telegram-miniapp.png), [04-settings-email-and-antirepeat.png](./evidence/gamelead-publishing-integrations/04-settings-email-and-antirepeat.png), [06-webhook-spec-doc.png](./evidence/gamelead-publishing-integrations/06-webhook-spec-doc.png), [01-leads-table.png](./evidence/gamelead-leads-analytics/01-leads-table.png), [03-analytics-dashboard.png](./evidence/gamelead-leads-analytics/03-analytics-dashboard.png), [03-test-15406-desktop-win.png](./evidence/gamelead-runtime/03-test-15406-desktop-win.png), [05-test-15406-antirepeat-block.png](./evidence/gamelead-runtime/05-test-15406-antirepeat-block.png), [06-test-15406-expired-state.png](./evidence/gamelead-runtime/06-test-15406-expired-state.png), [07-test-15406-active-timer.png](./evidence/gamelead-runtime/07-test-15406-active-timer.png).)*
