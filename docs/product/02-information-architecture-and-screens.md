# 02 — Information Architecture, Roles, Screen Inventory & UI States

> **Single Source of Truth** for platform navigation, simplified 2-role permissions, screen/component requirements, and UI state coverage across the **Public Standalone Subdomain** and **Mobile-Usable Clinic Portal**.

---

## 1. Information Architecture & Navigation Sitemap

```mermaid
flowchart TD
    subgraph Public["Public Patient Surface (wheel.reme-clinic.ru — Independent of Tilda)"]
        P1["Campaign Page (wheel.reme-clinic.ru/c/:slug)"]
        P2["Pre-Start / Paused / Ended / Exhausted Views"]
        P3["Result Screen & Session-Persisted Voucher"]
        P4["Promo Rules & Legal Links (reme-clinic.ru)"]
        P5["Branded Static Maintenance Fallback"]
    end

    subgraph Portal["Clinic Staff Portal (Authenticated, Desktop + Mobile-Usable)"]
        L["Staff Login (/admin/login)"]
        R["Verification & Redemption Desk (/admin/redeem) — Default Home for Reception"]
        C["Campaigns List (/admin/campaigns) — Default Home for Admin / Marketer"]
        CE["Flexible Wheel Constructor (/admin/campaigns/:id/edit) + Zero-DB Test Spin"]
        LD["Leads & Entitlements Directory (/admin/leads)"]
        LDD["Lead & Entitlement Detail (/admin/leads/:opaqueId) + Printable Consent Proof"]
        AN["Simplified Campaign Analytics (/admin/analytics)"]
        ST["Settings, Staff Accounts, Telegram Alerts & Unified Audit Log (/admin/settings)"]
    end

    L --> R
    L --> C
    C --> CE
    C --> LD
    LD --> LDD
    C --> AN
    C --> ST
```

### Navigation & Security Rules
- **Role-Tailored Entry:** `Reception` lands directly on **`Погашение` (`/admin/redeem`)** with a clean 2-item bar (`Погашение`, `Мои погашения за смену`, `Выход`). `Administrator / Marketer` lands on **`Кампании`** with clean 5-item navigation (`Кампании`, `Погашение`, `Заявки`, `Аналитика`, `Настройки`).
- **Non-Enumerable Opaque Lead IDs:** All `/admin/leads/:opaqueId` links (including deep links inside Telegram alerts) MUST use cryptographically non-enumerable opaque IDs (never sequential integers) to prevent IDOR enumeration.
- **Mobile-Usable Admin Portal:** Because Telegram alerts link straight to `/admin/leads/:opaqueId`, both **Lead Detail** (tap-to-call `tel:`, offer summary, quick note/follow-up) and **Verification & Redemption Desk** MUST work smoothly on `390×844` mobile viewports with `>=44×44px` touch targets.
- **Reception Lead Detail Scope:** By default, `Reception` operates inside `/admin/redeem` (no full Leads directory, no bulk exports, no Consent Proof or IP/UA). If clinic workflow (`UR-1`) later assigns direct callback handling from Telegram alerts to receptionists, grant strictly single-record access via opaque link with `Consent Proof` & `IP/UA` hidden.

---

## 2. User Roles & Permissions Matrix (Simplified 2-Role Model)

| Capability / Action | `Reception` | `Administrator / Marketer` |
| :--- | :---: | :---: |
| **Quick Lookup** (normalized phone, unique code, or USB 2D scan — supports multi-entitlement matches) | ✅ | ✅ |
| **View Matched Entitlement Card(s)** (name, phone, frozen `terms_snapshot`, expiry, status, `min_age`) | ✅ | ✅ |
| **Execute Atomic `REDEEM`** *(logged to unified `AuditLog` with staff ID & MSK timestamp)* | ✅ | ✅ |
| **View Own Shift Redemptions** | ✅ | ✅ |
| **Browse / Filter Full Cross-Campaign Leads Directory (`/admin/leads`)** | ❌ | ✅ |
| **View Full Lead Detail (`/admin/leads/:opaqueId`), Delivery Log & Printable Consent Proof** | ❌ *(unless single-record callback enabled in `UR-1`)* | ✅ |
| **Update Optional Lead Follow-up Status (`New / Contacted / Booked / Won / Lost`) & Note** | Optional (`UR-1`) | ✅ |
| **Create / Edit / Clone / Publish / Pause / End / Archive Campaigns & Flexible Constructor Settings** | ❌ | ✅ |
| **Run Zero-DB Test Spin & Send Telegram Test Notification** | ❌ | ✅ |
| **Execute Audited `EXTEND` (incl. on `ENDED` campaigns), `VOID`, and `UNREDEEM` (refund/mistake)** *(mandatory reason)* | ❌ | ✅ |
| **View Simplified Campaign Analytics (`/admin/analytics`)** | ❌ | ✅ |
| **Export Formula-Safe CSV / XLSX** *(logged in unified `AuditLog`)* | ❌ | ✅ |
| **Manage Staff Accounts (`Admin/Marketer` & `Reception`), Telegram Alert Settings (incl. privacy-default toggle), Analytics IDs & Default SQNS Link** | ❌ | ✅ |
| **View Unified Append-Only `AuditLog` & Execute 152-FZ DSAR PII Erasure** | ❌ | ✅ |

> **Security Note:** Simplifying from 3 roles to 2 primary roles MUST NOT compromise `Administrator / Marketer` account security. Administrator and reception accounts use password sign-in with progressive backoff and bounded sessions.

---

## 3. Complete Screen Inventory & Component Requirements

### A. Public Patient Screens (`wheel.reme-clinic.ru`)

| Screen | Core Components & Functional Requirements |
| :--- | :--- |
| **`S-PUB-01` Campaign Page** (`/c/:slug`) | Re'Me header (configurable logo/wordmark), one headline per step, optional MSK countdown pill, accessible responsive Wheel (`2–12` sectors, individual colors, short wedge labels auto-flipped upright on left half, optional sector icons, configurable rim/pointer/center hub, background color/image), contact form open from the start (wheel below it on phones, beside it on desktop), configured in-flow form inputs (`>=16px` font, mandatory paste-safe RU phone), **unchecked mandatory PDn consent checkbox**, optional additional terms and `Правила акции` link, Spin CTA with submit lock, **38-FZ Art. 24(7) medical contraindications block**, accessible screen-reader live announcement, and [consent-gated analytics](./05-clinic-workflows-integrations-and-cutover.md#3-standalone-distribution--cookie-consent-behavior). |
| **`S-PUB-02` Result Screen & Persisted Voucher** | Customizable win reveal (global or per-sector headline/copy/optional sanitized image, subtle brand celebration respecting `prefers-reduced-motion`), frozen full offer title from `terms_snapshot`, unambiguous code in **selectable text** + **1-tap Copy (`"Скопировано!"` w/ synchronous in-app WebView fallback)**, explicit inclusive MSK expiry, redemption rules (`Phone-bound`/`Transferable`, non-stacking, `18+`), optional QR encoding an **opaque entitlement lookup token** (never raw static promo text), **primary SQNS Booking CTA** (per-sector override or campaign default), and phone-lookup reassurance note, and optional reminders with visible advertising consent and a withdrawal control. |
| **`S-PUB-03` Lifecycle & Fallback Views** | Branded Re'Me views for: **Pre-Start** (scheduled MSK start + clinic booking CTA), **Paused**, **Ended / Exhausted** (custom ended copy + `reme-clinic.ru` / SQNS CTA), **Already Participated (unverified browser)** (privacy-safe guidance — zero prize/code leak), and **Static Maintenance Fallback** (clinic phone `+7 499 372 27 97` + SQNS booking link). |

### B. Authenticated Clinic Portal Screens

| Screen | Core Components & Functional Requirements |
| :--- | :--- |
| **`S-ADM-01` Staff Login** | Email and password sign-in with progressive backoff and bounded sessions. |
| **`S-ADM-02` Verification & Redemption Desk** (`/admin/redeem`) | Autofocus search bar accepting **phone (any RU format)**, **unique code**, or **USB 2D scanner string + Enter**. Renders a **prioritized multi-entitlement match list** (active `ISSUED` sorted by nearest expiry at top; `REDEEMED`/`EXPIRED`/`VOIDED` collapsed below). Searching a shared `STATIC` code prompts **`"Статический промокод — введите телефон пациента для идентификации"`**. Each card shows clear color+icon+text Status badge, Campaign Name, Patient Name & Phone, frozen `terms_snapshot` (Full Offer, Eligible Services, Min Check, Non-Stacking, Transferability, `18+`, Inclusive Expiry MSK), and per-card **`Погасить подарок`** confirmation (optional note) + collapsible `"Мои погашения за смену"` below. |
| **`S-ADM-03` Campaigns List** (`/admin/campaigns`) | Cards/table grouped by campaign status, with a separate archive filter, MSK schedule, spins/issued/redeemed counts, remaining finite stock indicator, quick actions: `Редактировать`, `Тест`, `Ссылка и QR`, `Клонировать`, `Пауза / Активировать`, `Архивировать`, plus `+ Создать кампанию` (from curated Re'Me preset). |
| **`S-ADM-04` Flexible Wheel Constructor** (`/admin/campaigns/:id/edit`) | Two-pane layout: left **live responsive preview** (`Desktop`, `Mobile 390×844`, `Mobile 360×640` with safe-area guide); right **5 streamlined sections** (`Кампания и сроки`, `Оформление`, `Сектора и призы`, `Форма и согласия`, `Экран результата и публикация`) using `Basic` vs. collapsed `Дополнительно` progressive disclosure (`01` §3). Panel content scrolls within the viewport while the command bar and section controls stay visible. The command bar contains the campaign name, status, unsaved indicator, **`Тестовый спин` (Zero-DB Preview)**, **`Сохранить`**, and **`Опубликовать`** (actionable publish-readiness checklist on invariant failures). |
| **`S-ADM-05` Leads Directory** (`/admin/leads`) | Cross-campaign filterable table (`Campaign`, `Entitlement Status`, optional `Lead Follow-up Status`, `Prize`, `Date MSK`, `UTM source`, `Search phone/code/name`), summary count, **`Экспорт CSV`** & **`Экспорт XLSX`** (formula-sanitized, logged in `AuditLog`). |
| **`S-ADM-06` Lead & Entitlement Detail** (`/admin/leads/:opaqueId`) | Mobile-friendly card layout: **Contact card** (`tel:` quick call, copy phone, optional `@nick`), **Entitlement & Frozen Terms card** (code, copy, status badge, expiry, frozen offer rules, actions: `Погасить`, `Продлить срок`, `Аннулировать`, `Отменить погашение`), **Optional Lead Follow-up card** (status pills, staff note), **Telegram Delivery card** (status, timestamp, `Отправить ещё раз`), **Attribution card** (entry URL, UTM badges), **Consent Proof card** (checkbox states, policy SHA-256, MSK time, IP, UA, **`Печать / PDF согласия`**), and **Entitlement History** (filtered slice of unified `AuditLog`). |
| **`S-ADM-07` Simplified Analytics** (`/admin/analytics`) | MSK date selector (`Сегодня`, `7 дней`, `30 дней`, `За кампанию`, custom) + Campaign filter; KPI cards (`Показы`, `Прокрутки / Заявки`, `Клики на запись`, `Погашения`, `Конверсия %`, `Готовность виджета`), Micro-Step Funnel, Per-Prize distribution table (`Выдано / Остаток / Погашено / %`), UTM & Device breakdown. *(Zero speculative financial liability or accounting math.)* |
| **`S-ADM-08` Settings & Unified Audit Log** (`/admin/settings`) | `Administrator / Marketer` workspace: `Сотрудники` (2-role account CRUD + security controls), `Telegram и интеграции` (Telegram chat IDs, **notification privacy/field toggles [PII-free default]**, `Отправить тест`, Yandex Metrica & VK Pixel IDs, default SQNS booking link, Clinic IP allowlist if needed), `Журнал аудита` (filterable unified append-only `AuditLog`: `CONFIG / ENTITLEMENT / ACCESS / AUTH`), and `152-ФЗ и данные` (retention settings & DSAR PII erasure tool). |

---

## 4. UI State Coverage Matrix

| State Category | Public Patient Surface | Clinic Portal (`Admin / Marketer` & `Reception`) |
| :--- | :--- | :--- |
| **Loading** | Branded skeleton preserving container height (zero CLS); Spin CTA locks with spinner on click (`INV-5.4`). | Inline skeletons; lookup spinner; disabled spinner during `REDEEM` / `SAVE` / `PUBLISH`. |
| **Empty** | Not applicable (cannot publish with 0 eligible sectors). | Actionable empty states (`"Создать кампанию из пресета Re'Me"`, `"Совпадений по номеру или коду не найдено"`). |
| **Validation Error** | Inline accessible field errors (`aria-invalid`, `aria-describedby`) for phone, required fields, or unchecked PDn consent. | Actionable publish-readiness blocker checklist linking directly to any failing invariant. |
| **Network / Server Error** | Calm Russian error with retry preserving `idempotency_key` (`INV-5.1`); selectable code fallback in restricted WebViews. | Non-destructive toast preserving unsaved editor inputs; failed Telegram delivery flagged red with 1-click `Отправить ещё раз`. |
| **Success** | Smooth deceleration + customized result screen + `"Скопировано!"` feedback + session recovery. | Crisp confirmation toast (`"Подарок погашен · 14:22 · Иванова А."`, `"Настройки сохранены"`). |
| **Disabled / Locked** | Spin CTA locked while spinning or paused/ended/exhausted; depleted sector marked `"Разобран"` or hidden. | Already-`REDEEMED`/`EXPIRED`/`VOIDED` cards disable `Погасить` with clear explanatory banner (`"Использован 12.12 в 15:10, Петрова Е."`). |
| **Exceptional States** | Mid-form pause/end (`INV-8.3`, zero PDn saved); unverified duplicate phone (privacy-safe guidance); Zero-DB `TEST-0000` preview code; Static Maintenance Fallback; recoverable campaign load error. | Multi-entitlement phone match list; static-code phone prompt; concurrent double-redemption race (`"Только что погашен другим сотрудником"`); `TEST-*` code hard-rejection. |
