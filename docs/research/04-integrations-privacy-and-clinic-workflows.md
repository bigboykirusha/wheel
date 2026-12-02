# 04 — Integration Research, Corrected Privacy/Legal Baselines & Clinic Workflows

> **Single Source of Truth** for Re'Me Clinic's integration research (Tilda, SQNS/1Denta native checkout & API, Telegram, MAX, Yandex Metrica, VK Ads), corrected RF privacy/tax/advertising baselines, SaaS complexity triage, and provisional clinic workflow models. **No integration or technical architecture is committed here.**

---

## 1. Re'Me Clinic Ecosystem Integration Findings

### 1.1 Tilda (`reme-clinic.ru`) Distribution Alternatives (`[VERIFIED-DOC]` + `[VERIFIED-RUNTIME]`)
Official constraints (`help.tilda.cc`): custom HTML runs via `T123` / Zero Block HTML (unsupported by Tilda if platform updates break it); Tilda injects global `.t-*` CSS & `t-body_popupshowed` body locks; page changes require republishing.
- **Observed Cookie-Consent Fact (`[VERIFIED-RUNTIME]`):** `reme-clinic.ru` renders an `"Использование файлов cookie"` dialog stating analytics/ad scripts load only with consent — yet in our passive audit, `mc.yandex.ru/watch/94949330` and `top-fwz1.mail.ru/counter` fired immediately on initial page load before `"Принять"` was clicked. Regardless of current Tilda drift, any new wheel distribution mode MUST honor the clinic's cookie-consent state before firing analytics/ad pixels (`PD-7`).

| Alternative | UX & Mobile Safari | Isolation & Perf | Attribution & Cookie Consent | Maintenance & Staff Effort |
| :--- | :--- | :--- | :--- | :--- |
| **(A) Inline `T123` + Shadow DOM / `<iframe>`** | Shadow DOM avoids double scroll; iframe hits iOS Safari height/keyboard quirks. | Iframe = full sandbox; Shadow DOM shares JS window (jQuery risk). | Same origin (Shadow DOM) or `postMessage` bridge (iframe). | Low after embed; Shadow DOM sensitive to Tilda updates. |
| **(B) Same-Page Modal Popup** (`#open-wheel` from `t1196` promo slider) | Keeps visitor on `reme-clinic.ru`; needs `100dvh` & scroll-lock QA vs Tilda Store cart. | On-click iframe = zero LCP/CLS impact + full CSS/JS sandbox. | **High:** parent `reme-clinic.ru` owns cookie-consent state and fires `ym`/`_tmr` via `postMessage`. | **Very low:** Tilda configured once; seasonal campaigns swap solely in Wheel Admin. |
| **(C) Branded Subdomain** (`wheel.reme-clinic.ru`) | Full-screen luxury mobile UX without Tilda chrome; directly shareable in TG/MAX/VK/QR. | Complete isolation; needs 1 DNS record. | Shares `.reme-clinic.ru` cookies (`_ym_uid`, VK pixel) & must read shared/own cookie-consent state. | Minimal; zero coupling to Tilda DOM updates. |
| **(D) Hybrid** *(B + C from one frontend)* | Best fit per channel (site modal + off-site standalone/QR full-screen). | Full sandbox + zero Tilda CLS. | End-to-end first-party continuity across site + off-site links. | Low incremental complexity (one app, two layout modes). |

### 1.2 SQNS / 1Denta (`orgid=15452`) — Native Checkout, Booking Deep-Links & API Reality (`[VERIFIED-DOC]`)
Independently verified against `sqns.ru/support-center/`, Swagger v2.1.0 (`crm2`/`crm3`), and live `app3.sqns.ru` booking bundle (`orgid=15452`):

1. **Native Gift Certificates (`Подарочные сертификаты`) — NOT Suitable for Bulk Wheel Code Pools:**
   - Created individually via a **`Визит`** (prints fiscal advance `чек на аванс`) or paid Online Booking (`sqns.ru/support-center/point4/page38`, `page39`, `page15`).
   - **Zero bulk import:** `Настройки → Загрузка из таблиц` supports exactly 10 directories — **no certificates, discounts, or promo codes** (`point8/page125`).
   - Statuses: `Используется`, `Использован`, `Просрочен`, `Аннулирован` (`point4/page40`). Documented creation fields include **no per-service or minimum-check restrictions** (general monetary balance). Whether `0 ₽` promotional certificates work without KKT fiscal distortion is `[NEEDS-ACCESS]`.
2. **Native Discounts, Promo Codes & Loyalty Bonuses:**
   - **No general promo-code pool** exists in SQNS KB. The only promo code field in Online Booking belongs to «Приведи друга» (`friendInvitation`), which is **disabled (`false`)** on Re'Me `orgid=15452` and strictly accepts 6 numeric digits.
   - Reception applies checkout discounts via `Продажи → Скидки и бонусы` (includes system `Персональная` / `Произвольная` discounts, overridable via underlined `Скидка` on a visit service line, `point4/page41`). Loyalty bonuses (`1 бонус = 1 ₽`) are spent via payment cashbox `Оплатить бонусами` (`point4/page42`).
   - **Open clinic verification (`PD-3`):** Confirm how reception applies BELLARTI wheel discounts in SQNS today (`Произвольная скидка` vs named promo rule) and whether SQNS prevents stacking discounts with `Оплатить бонусами`.
3. **Online Booking Deep-Links (`app3.sqns.ru/booking/booking?orgid=15452`) — High-Value Verified Capability:**
   - **Service & Specialist pre-selection IS supported** via AngularJS hash routes: `#/combo/s{id1}_{id2}/e{employeeId}`, `#/services/{id1},{id2}`, and official **«Экспресс-запись»** (`#/combo/i{comboId}` or `#/combo/c{slug}`, `point9/creating_express_entry`). No comment prefill param exists.
   - **Critical UTM Gotcha:** `controllers.js` appends `"\nUTM: " + $routeParams.utm_source` into SQNS **`visit.comment`** **only when `utm_source` is placed after `#`** (e.g., `#/combo/s123?utm_source=wheel_bellarti`). Pre-hash `?utm_*` params only reach Yandex Metrica and do NOT populate `visit.comment`.
4. **SQNS REST API v2.1.0 (`crm2`/`crm3`):**
   - Exposes 20 paths (`Auth`, `Client`, `Visit`, `Service`, `Commodity`, `Employee`, `Payments` [read-only 90d], `hook_settings`). **Zero endpoints exist to create, read, or redeem certificates, discounts, bonuses, or promo codes.** Webhook event schemas are undocumented (`[NEEDS-ACCESS]`).

| SQNS / Redemption Option | Reception Workflow & Dual-Entry Risk | Privacy (323-FZ) | Feasibility & Maintenance |
| :--- | :--- | :--- | :--- |
| **(A) Standalone Wheel Redemption Ledger + Manual SQNS Checkout Discount** | Reception looks up phone/code in Wheel Portal (1-click atomic `REDEEM`), then applies discount in SQNS. **Key risk:** dual entry (forgotten clicks cause drift) — requires minimal-click desk UX + reception validation (`PD-3`). | **Cleanest boundary** (zero EHR/MIS coupling). | **Immediately feasible**, zero SQNS API cost/dependency. |
| **(B) SQNS-Native Certificate Pool** *(evaluated per `07` §2.2)* | Would eliminate dual entry at checkout, **HOWEVER empirically unviable at scale** unless SQNS offers undocumented backend import (no bulk creation, no service limits, fiscal advance KKT model). | Clean. | **Blocked by SQNS product limits** (verify with Re'Me SQNS admin only as sanity check). |
| **(C) Deep-Linked SQNS Booking Handoff + Wheel Ledger** *(Recommended Baseline)* | Win screen deep-links straight to the promoted procedure (`#/combo/s{id}?utm_source=wheel_...` so `visit.comment` auto-tags the wheel!), combined with Option A's 1-click reception lookup. | **Clean 323-FZ wall** (zero MIS data leaves SQNS). | Very low cost; high patient conversion lift. |
| **(D) Optional Direct SQNS API v2 Read-Only Sync / Visit Webhook** | Could check new-vs-existing client (`GET /api/v2/client/phone/{phone}`) or flag visit booked — **cannot redeem discounts automatically**. | Elevated 323-FZ scrutiny (must never read clinical notes/diagnoses). | Medium–High (confirm `crm2`/`crm3` & API tariff first in `PD-3`). |

### 1.3 Telegram (`t.me/reme_clinic`), MAX (`max.ru/id7728309333_biz`) & Analytics (`94949330` / `3386239`)
- **Telegram:** Staff alerts are high-value, but sending raw `Name + Phone + Medical Procedure` over foreign servers risks 152-FZ cross-border exposure and ex-employee phone leaks. Prefer **PII-free alerts** (`Заявка · номинал · ссылка в портал`) paired with a **fallback alert channel** (email or admin inbox) in case Telegram degrades in RF, plus a mobile-usable admin portal (`PD-8`). Patient Telegram Mini App (`@tma.js/sdk`, `HMAC-SHA256("WebAppData")` `initData`) is **Optional/Deferred** pending channel volume (`PD-1` / `OD-1`) and legal review.
- **MAX:** Official API (`platform-api2.max.ru`) & `MAX Bridge` (`st.max.ru/js/max-web-app.js`) require verified RF org approval on `business.max.ru` and **НУЦ Минцифры Root CA** in backend OS trust store. Start with optional `@ник в MAX` contact field; defer MAX Bot/Mini App until traffic justifies maintenance (`PD-1` / `OD-2`).
- **Yandex Metrica (`94949330`) & VK Ads (`3386239`):** Fire JS goals (`open`, `spin`, `submit`, `book_click`) **subject to cookie consent**; persist `utm_*`, `_ym_uid`, `yclid`, `rb_clickid` internally so 30–90+ day cosmetology/surgery redemptions are never lost past Metrica's **21-day offline-conversion window**. Prefer pseudonymous `ClientId`/`yclid`/`rb_clickid` over hashed phone uploads to VK Ads.

---

## 2. Corrected Privacy, Security & Legal/Tax Baselines

*(Overstated legal conclusions from Phase 0 have been corrected per `07-independent-review.md` §2.3 and primary RF statutes. Unsettled legal interpretations are tagged `[LAWYER]` and consolidated in [`docs/product/07-owner-decisions-questionnaire.md`](../product/07-owner-decisions-questionnaire.md) — never hardcoded as assumptions.)*

1. **Marketing-vs-Medical Perimeter Isolation (323-FZ Art. 13 + 152-FZ Art. 10):** Store strictly marketing lead & voucher data (`name`, `phone`, optional `messenger`, `entitlement`, `expiry`, `redemption`, attribution). **Never** ingest EHR records, diagnoses, or clinical notes from SQNS; never pass health/PII strings to analytics pixels or foreign error trackers.
2. **RF Data Residency & Unbundled Consents (`[VERIFIED-DOC]`):**
   - Primary PDn collection and storage MUST reside in RF (23-FZ / Art. 18(5) 152-FZ — excludes Google Sheets & foreign-first capture).
   - **152-FZ Art. 9(1) amended by 156-FZ (effective `01.09.2025`):** PDn processing consent MUST be a separate document and separate unchecked opt-in action from Privacy Policy, Offer/Promo Rules, and 38-FZ Art. 18 Marketing Consent.
   - Persist an **immutable structured consent record** (verbatim text, policy URL & SHA-256 hash, MSK timestamp, IP, UA) with browser-printable proof export, written processor instructions (Art. 6(3) 152-FZ), defined retention periods, and 30-day DSAR **PII anonymization/tombstoning** preserving financial voucher counts.
3. **Tax & Advertising Framing (`[VERIFIED-DOC]` baselines + `[LAWYER]` confirmations):**
   - **НК РФ Art. 217(28), 224(2), 226(5):** 4,000 ₽/calendar-year exemption on promo prizes; **35% applies only to excess above 4,000 ₽** (e.g., 700 ₽ on 6,000 ₽). Key product impact is **tax-agent reporting (Feb 25 `6-НДФЛ`)**, which would force collecting full name + DOB/passport/INN beyond a phone form. Whether individualized won discounts / free services avoid tax-agent duty is a **`[LAWYER]`** question (product must support typed offers without encoding legal conclusions).
   - **ЗОЗПП Cash-Out / Expiry:** Refund/no-expiry disputes mainly affect *purchased* gift certificates; free promo prize status is **`[LAWYER]`**.
   - **38-FZ Art. 5, Art. 9, Art. 18.1 (ERID), Art. 24(7) & 138-FZ:** Stimulating lotteries were repealed from 138-FZ in 2014 (416-FZ); Art. 9 governs purchase-conditional events (free-spin classification = **`[LAWYER]`**), while **Art. 5(3)(4), 5(3)(15), 5(7)** strictly require factual truth for any published terms/discounts/prize counts. Under **FAS Order № 821/23**, ERID applies to external ad creatives, **not** the wheel's prize-terms schema (confirm pop-up / co-branded BELLARTI copy with **`[LAWYER]`**). **Art. 24(7)** mandates ≥5% area contraindications warning on medical ads (confirm own-wheel applicability with **`[LAWYER]`**).
4. **Access Control & Security Baseline:** Named staff accounts (`Owner/Admin`, `Marketer`, `Reception` — `Essential`), immutable audit logs, canonical E.164 phone dedup with clinic lobby IP allowlist, RF-safe bot protection, sanitized raster image uploads (no raw SVG XSS), and CSV/XLSX formula-injection escaping (`=`, `+`, `-`, `@`).

---

## 3. Orthogonal Domain State Models (Provisional Clinic Workflow Reference)

*(Corrected per `07` §2.5: separates authoritative **Entitlement Validity** from optional **Lead Follow-up Status**; clinic workflow timing remains `[INFERRED / PROVISIONAL]` until reception validation in `PD-3`/`PD-8`.)*

```mermaid
stateDiagram-v2
    state "Model A: Entitlement Lifecycle (Authoritative Validity)" as EA {
        [*] --> ISSUED: Atomic server win commit
        ISSUED --> REDEEMED: Reception checkout lock (staff_id + MSK time)
        ISSUED --> EXPIRED: now_msk > expires_at (deterministic)
        ISSUED --> VOIDED: Manager/Owner cancel (mandatory reason)
        EXPIRED --> VOIDED: Manager/Owner cancel (mandatory reason)
        EXPIRED --> ISSUED: Audited Manager Expiry Extension
        ISSUED --> ISSUED: Audited Manager Expiry Extension
        REDEEMED --> ISSUED: Owner audited Un-redeem / Refund reversal
        REDEEMED --> EXPIRED: Owner audited Un-redeem (if past expiry)
    }

    state "Model B: Optional Lead Follow-up (Orthogonal CRM View)" as LF {
        [*] --> NEW
        NEW --> CONTACTED
        CONTACTED --> BOOKED
        BOOKED --> WON
        NEW --> LOST
        CONTACTED --> LOST
        BOOKED --> LOST
    }
```

- **Decoupling Rule:** Reception **never** needs to touch `Lead Follow-up Status` to redeem a valid `ISSUED` entitlement; contraindications discovered at consultation happen *before* payment (entitlement stays `ISSUED` and receives an optional Expiry Extension if rescheduled); `UNREDEEM` represents payment reversal/refund or checkout mistake.

---

## 4. Final Locked Scope Triage Summary

*(Aligned 100% with [`feature-parity-matrix.md`](./feature-parity-matrix.md) and locked Phase 1 decisions in [`../product/01-scope-and-feature-priorities.md`](../product/01-scope-and-feature-priorities.md).)*

- **`Essential`:** Flexible streamlined wheel constructor (curated Re'Me presets, individual sector colors/labels/icons, wheel/pointer/hub styling, bg color/image, logo & approved typography, live desktop/mobile preview, clone & draft/publish); `2–12` sectors (warn `>8`), 3 core prize types (`₽`, `%`, `Free service / gift`), weights/atomic stock, auto-generated unique codes (optional static safely bound via phone), guaranteed-prize invariant + pre-spin terms + inclusive MSK expiry, immutable snapshots; pre-spin mandatory paste-safe RU phone + toggleable curated fields + unbundled consents; customizable result screen w/ copy feedback & idempotent replay; standalone branded subdomain (`wheel.reme-clinic.ru/c/<slug>`) + SVG/PNG QR + independent Tilda; consent-gated Metrica/VK + standalone cookie bar + first-party UTM; 2 primary roles (`Admin/Marketer`, `Reception`) + 1 unified `AuditLog`; privacy-configurable Telegram alerts w/ test/retries/log; preserved simple internal verification/redemption workflow (pending `UR-1`); zero-DB test-spin preview; sanitized raster uploads.
- **`Valuable improvement`:** SQNS online booking handoff (`#/combo/s{id}?utm_source=...`, default + per-sector override), short wedge vs. full title + 180° left-half text flip, deduplicated low-stock Telegram alerts, USB 2D scanner compatibility on lookup, subtle celebration motion, branded static maintenance fallback.
- **`Simplify`:** 2 roles + 1 unified `AuditLog`; 3 core prize types; meaningful funnel/prize/redemption analytics (no speculative financial liability `₽` / accounting); zero-DB preview test spin; curated toggleable form fields w/ up/down arrows (no DnD); 4 campaign states + `is_archived` + Clone + Terms Snapshot (no undo/redo/version history); immutable consent record + browser-printable proof; single brand countdown; MSK-only TZ.
- **`Optional or deferred` *(not a mandatory backlog)*:** TXT/CSV coupon pool imports, post-spin capture & SMS OTP, Tilda embedded widgets/popups/triggers, Telegram & MAX Mini Apps, advanced SQNS API integration, external webhooks, winner emails/secondary alert channels/automated reminders, A/B testing, Metrica Offline / VK S2S, Winning Moments/daily caps, camera QR scanner, lobby kiosk mode, non-guaranteed `NO_WIN`/`RE_SPIN`.
- **`Exclude`:** Multi-tenancy/billing/tariffs/unpaid masking, historical GameLead migration, complex RBAC/SSO, arbitrary HTML/CSS/freeform canvas/55 SMB templates/59 PNG skins, no-form mode, repeating attempt button, blind mystery wheel, 11 unused connectors (incl. Google Sheets), 7×6 heatmaps/7-day paths, speculative financial accounting, casino audio, unauthenticated phone code recovery, wheel-embedded ERID, fake 0%-weight jackpots & near-misses.
