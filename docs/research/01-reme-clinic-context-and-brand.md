# 01 — Re'Me Clinic Business Context, Brandbook & Live Campaign Audit

> **Single Source of Truth** for Re'Me Clinic's website (`reme-clinic.ru`), 2023 Brandbook (Natalia Vidi), live production GameLead campaign (`1cb47dd5d0c875f0887b8181e43cd78c`), real clinic workflows, and Design Phase handoff constraints. **No final design or technical decisions are locked here.**

---

## 1. Business Profile & Discovered Digital Ecosystem

| Dimension | Verified Details | Evidence |
| :--- | :--- | :--- |
| **Legal Entity & License** | **ООО «РАЗВИТИЕ»**, ИНН `7728309333`, Medical License `№ Л041-01137-77/00654513`, Moscow (пр-д Берёзовой Рощи, д. 10, м. ЦСКА), open `10:00–21:00`. | `[VERIFIED-DOC]` / `[VERIFIED-UI]` (`reme-clinic.ru`) |
| **Positioning** | Medical cosmetology & outpatient plastic surgery (`Клиника эффективной косметологии и пластической хирургии`). Evidence-based protocol: *"диагностика — выявление проблем — комплексное решение"*. Quiet medical luxury (avg doctor experience 17 yrs; 92% returning patients). | `[VERIFIED-UI]` (`reme-clinic.ru`, Brandbook p. 2) |
| **Website / CMS** | **Tilda Publishing** (`project7012411`, `page35127277`, Zero Blocks + slider `t1196` + Tilda Store/Cart/Wishlist/Discounts). | `[VERIFIED-RUNTIME]` (`reme-clinic.ru`) |
| **MIS / Online Booking & Loyalty** | **SQNS / 1Denta** (`orgid=15452`): `app3.sqns.ru/booking/booking?orgid=15452` & `app.1denta.ru/booking/booking?orgid=15452`. Loyalty program: `1 начисленный бонус равен 1 рублю` (`/about/#moreloyalty`). | `[VERIFIED-RUNTIME]` (`reme-clinic.ru`) |
| **Analytics & Ads** | **Yandex Metrica** `94949330` (+ `tag_phone.js` dynamic call tracking) · **VK Ads / Top.Mail.ru** `3386239` · Tilda telemetry. | `[VERIFIED-RUNTIME]` (`reme-clinic.ru`) |
| **Messengers & Social** | **Telegram** (`t.me/reme_clinic`) · **MAX** (`max.ru/id7728309333_biz`) · **VK** (`vk.com/remeclinic`) · Rutube / VK Video. | `[VERIFIED-UI]` (`reme-clinic.ru`) |
| **Current Wheel Usage** | **Outbound link only** on Slide 1 of `Специальные предложения Re’Me` (`Крутить Колесо фортуны` → `https://game-lead.ru/1cb47dd5d0c875f0887b8181e43cd78c`). Zero GameLead `<script>`, iframe, or popup exists on `reme-clinic.ru`. | `[VERIFIED-RUNTIME]` (`reme-clinic.ru`) |
| **Active Promo Offer** | Guaranteed certificate (`1 000 ₽ – 6 000 ₽`) for BELLARTI `"Белая коза"` procedure, valid through Dec 14; explicit medical & non-stacking notice on website: *"Акции между собой не суммируются. Имеются противопоказания. Необходима консультация специалиста."* | `[VERIFIED-UI]` (`reme-clinic.ru`) |

---

## 2. Official Brandbook Extraction (2023, Natalia Vidi)

Source: 33-page *Руководство по использованию фирменного стиля* (`Brand Identity Guideline, 2023`).

### 2.1 Logo, Motifs & Hard Rules
- **Primary Wordmark (`p. 4, 6`):** Typographic `RE\`ME` with wide geometric letterforms and signature angled grave/backslash apostrophe `\`. Positive (black, `#333333`, `#7B6F4B`, `#CFB87C`) and negative (white on those 4 fills).
- **Descriptor Lockups (`p. 8–9`):** Vertical (wordmark + `\` beside 3-line uppercase `КЛИНИКА ЭФФЕКТИВНОЙ КОСМЕТОЛОГИИ И ПЛАСТИЧЕСКОЙ ХИРУРГИИ`) and Horizontal.
- **Short Monogram (`p. 10`):** `RE\`` — **mandatory rule:** *"«Re'» используется только с апострофом"* (never drop the apostrophe).
- **Clear Space (`p. 11`):** Minimum `1× width of R` on all 4 sides.
- **Signature Elements (`p. 18–19`):**
  - Elongated apostrophe slash (`\`) for dividers, signage, and compact marks.
  - `FORever YOUng` stacked slogan with vertically interlocking `O`s forming an infinity symbol (`∞`).
  - Recurring **1px architectural hairline grid** across brandbook layouts, clinic room plaques (`p. 28`), and stationery (`p. 31`).
- **Hard Negative Constraints:**
  - **LUXOR 220 Gold Foil (`p. 7`):** Print & physical production **only** — do not fake cheap metallic foil gradients on web.
  - **Color Temperature (`p. 22`):** Light photos must be warm with subtle olive undertone; **explicit ban on blue tones and cool color temperatures** (*"Не рекомендуется использование синих цветов и холодной температуры"*).
  - **Web Headings (`p. 16`):** Use `#333333` for web headings; reserve `#000000` for print or web text blocks.

### 2.2 Typography (`p. 12–14`)
- **Primary Font:** `Alethia Next` (Thin–ExtraBold high-contrast grotesque, commercial typeface by Pepper Type / Oleh Lishchuk — see licensing audit in [05-competitive-patterns-and-oss-reuse.md](./05-competitive-patterns-and-oss-reuse.md)).
- **Defined Scale** (`X` = body size): Heading `2.6X` (`Light`/`Regular`, ALL CAPS, tracking `0`/`100`) · Subheading `1.6X` (`Regular`) · Eyebrow `0.7X` (`Regular`, ALL CAPS, tracking `300`) · Body `1X` (`Light`).

### 2.3 Color Palette & Mathematically Verified WCAG 2.1 Contrast Audit (`p. 16`)

| Swatch | HEX | Brandbook Role | Contrast vs `#FFFFFF` | Contrast vs `#333333` | Digital Accessibility Constraint |
| :--- | :--- | :--- | :---: | :---: | :--- |
| White | `#FFFFFF` | Primary canvas | `1.00:1` | `12.63:1` (AAA) | Safe background for `#333333`, `#000000`, `#7B6F4B`. |
| Soft Charcoal | `#333333` | Web headings | `12.63:1` (AAA) | `1.00:1` | Primary accessible ink on light/gold surfaces. |
| Pure Black | `#000000` | Print / web body text | `21.00:1` (AAA) | `1.66:1` | Reserve for dense body copy / high-contrast print. |
| Champagne Mist | `#D6CCA6` | Web gold (light) | **`1.61:1` (FAIL)** | `7.85:1` (AAA) | Surface fill ONLY — never text/icon color on white. |
| Warm Champagne Gold | `#CFB87C` | Web gold (mid) | **`1.94:1` (FAIL)** | `6.50:1` (AA+) | **Never put white text on `#CFB87C`** (fails AA); use dark ink `#333333`/`#000000`. |
| Deep Olive-Bronze | `#7B6F4B` | Web gold (dark) | `4.98:1` (AA) | **`2.54:1` (FAIL)** | Only brand accent that passes WCAG AA with white text (`4.98:1`). |

> **Adjacent Wedge & Site-Cream Warning:** `#D6CCA6` vs `#CFB87C` = **`1.21:1`**; `#CFB87C` vs `#7B6F4B` = **`2.56:1`**; `#D6CCA6` vs `#7B6F4B` = **`3.09:1`**; and **`#7B6F4B` on `reme-clinic.ru`'s actual cream card fill `#F5EFE7` = `4.36:1` (FAILS WCAG AA `4.5:1` for normal body text; large text/UI only)**. Neighboring wheel slices cannot rely solely on light-gold fills, and body copy on cream cards must use dark charcoal/espresso ink (`#333333` / `#43392E`).

---

## 3. Three-Way Comparison: Brandbook vs. `reme-clinic.ru` vs. Live GameLead Campaign

| Dimension | 2023 Brandbook | Live `reme-clinic.ru` (`[VERIFIED-UI]`) | Live GameLead Campaign `1cb47dd5...` (`[VERIFIED-UI]`) |
| :--- | :--- | :--- | :--- |
| **Palette** | `#FFFFFF`, `#333333`, `#000000`, `#D6CCA6`, `#CFB87C`, `#7B6F4B` (**no blue**) | Faithful (`#7B6F4B` ×166, `#F5EFE7`/`#EFE8D8` warm cream cards, `#43392E` espresso ink) | **Total clash:** cold dark-navy outer backdrop, muddy grey card, **electric cobalt blue** & grey wheel, washed-out steel-blue `rgba(14,92,169,0.49)` CTA. |
| **Typography** | `Alethia Next` (`Light`/`Regular`) | Loads `Al-Nxt` (`Al-Nxt-bold.woff`) + Arial fallback | Stock `Rubik` (500); zero brand font support. |
| **Corners & Grid** | Sharp architectural 1px hairlines | Soft luxury pills (`25px`/`3000px`) & `20–24px` rounded cards | Generic `4px` button radius; floating `GameLead` watermark badge. |
| **Legal & Trust** | Clinic identity + evidence-based trust | Links to clinic `/privacy-policy`, `/personal-data-consent`, `/advertising-consent`, medical disclaimer on promo section | Tab title `"Колесо фортуны GameLead 14099"`; **zero Re'Me logo**; missing Dec 14 expiry & medical disclaimer; links to `game-lead.ru/documents/*.pdf`; truncated low-contrast consent text. |
| **Mobile (`390×844`)** | — | Clean stacked editorial layout; floating messenger overlaps cookie banner slightly | **Broken:** right-side gold pointer **clipped off viewport** (`x=360.39 + 38 = 398.39px` on `390px` screen); 3 of 6 radial sector labels (`1.000р`, `4.000р`, `5.000р`) render **upside-down**. |
| **Inconsistencies Found** | Stationery mockup shows `www.re-me.ru`; lacks warm surface & semantic status tokens | Live domain `reme-clinic.ru`; header `tel:` links to `+79057809658` while visible text/footer shows `+7 499 372 27 97`; promo card shows custom warm-gold/lilac wheel artwork while CTA opens cobalt-blue GameLead wheel | Captures `Телефон` (req), `Имя` (req), `ваш @ник в MAX или Telegram` (opt); fires clinic Yandex Metrica `94949330` (`gamelead_open`), but off-site redirect breaks first-party `.reme-clinic.ru` session continuity. |

### Visual Reference Evidence (Side-by-Side)

| Re'Me Clinic Desktop Hero | Re'Me Promo Carousel (Wheel Card) |
| :---: | :---: |
| ![Re'Me Desktop Hero](./evidence/reme-clinic/01-reme-desktop-hero.png) | ![Re'Me Promo Wheel Card](./evidence/reme-clinic/02-reme-promo-wheel-card.png) |

| Live Production GameLead Wheel (Desktop) | Live Production GameLead Wheel (Mobile `390×844` — Clipped Pointer) |
| :---: | :---: |
| ![Live Production Campaign Desktop](./evidence/reme-clinic/05-live-campaign-desktop.png) | ![Live Production Campaign Mobile](./evidence/reme-clinic/06-live-campaign-mobile-clipped.png) |

*(Additional mobile clinic references: [03-reme-mobile-hero.png](./evidence/reme-clinic/03-reme-mobile-hero.png), [04-reme-mobile-promo-card.png](./evidence/reme-clinic/04-reme-mobile-promo-card.png).)*

---

## 4. Provisional Clinic Workflows & Operational Hypotheses (`[INFERRED / PROVISIONAL]`)

> **Verification Note:** No stakeholder interview has yet been conducted with Re'Me Clinic's owner, marketer, or reception lead. The operational workflow items below are **provisional hypotheses** derived from `reme-clinic.ru`, SQNS documentation, and Russian clinic norms — to be validated via [`docs/product/07-owner-decisions-questionnaire.md`](../product/07-owner-decisions-questionnaire.md) (`PD-1`, `PD-3`, `PD-8`) before freezing Phase 2 architecture.

Unlike generic e-commerce popups, aesthetic clinics typically operate high-consideration procedures with multi-week visit cycles and shared front-desk workstations:

1. **Marketing Manager Workflow (`[INFERRED / PROVISIONAL]`):** Needs to spin up seasonal promos (e.g., BELLARTI, Morpheus8, New Year, March 8) in minutes using **guardrailed Re'Me brand presets** (preventing accidental blue/casino visuals), set typed discounts, exact budget/stock caps, campaign dates, mandatory disclaimers, and swap active promos **without touching/republishing Tilda** on every change.
2. **Patient Journey & Edge Cases (`[INFERRED / PROVISIONAL]`):**
   - Enters via `reme-clinic.ru` promo card, Telegram (`t.me/reme_clinic`), MAX (`max.ru/id7728309333_biz`), VK, or in-clinic QR.
   - Needs full offer rules **pre-spin** (eligible service, expiry date, non-stacking rule), paste-safe Russian phone input, accessible mobile ergonomics, and a **recoverable voucher** (so closing Safari does not lose their won code).
   - Common real-world friction: forwards voucher screenshot to a friend, or spouse/assistant books under a different phone → requires explicit per-campaign policy (`Phone-bound` vs `Transferable`, `PD-4`).
3. **Reception / Front-Desk Workflow (`[INFERRED / PROVISIONAL]`):**
   - Likely works on **shared desktop PCs** running SQNS + VoIP (confirm exact hardware in `PD-3`/`PD-8`). Primary redemption flow should therefore prioritize **instant lookup by normalized phone or short human-readable code** (excluding ambiguous `0/O/1/I/l`), with USB 2D scanner input as a zero-effort accelerator.
   - **Visit & Checkout Separation:** Contraindications discovered during consultation happen *before* payment (entitlement stays `ISSUED`, eligible for an audited manager Expiry Extension if rescheduled); payment reversals/refunds use audited `UNREDEEM` (`Owner/Admin`). See orthogonal Entitlement vs. Follow-up models in [`04-integrations-privacy-and-clinic-workflows.md`](./04-integrations-privacy-and-clinic-workflows.md).
   - **Staff Accountability:** Named operator logins (no shared GameLead login) so every redemption, rollback, or extension logs `staff_id`, `timestamp`, and `reason`, deterring internal voucher abuse.

---

## 5. Design Phase Handoff Constraints (No Decisions Locked Yet)

1. **Dual-Surface Token Adaptation:** Preserve Re'Me's quiet-luxury warm stone/olive/champagne aesthetic on the **patient wheel**, while designing an ultra-legible, high-density **Admin & Reception UI** that adds a **warm, non-blue semantic status palette** (red/amber/olive-green badges for `Active / Redeemed / Expired / Void / Delivery Failed`) absent from the 2023 print brandbook.
2. **Typography & Windows ClearType Legibility:** Audit `Alethia Next` webfont/PDF commercial licensing before use; evaluate pairing `Alethia Next` display headings with a crisp Cyrillic UI typeface (with tabular numerals `tnum`) for dense forms, promo codes, legal copy, and 1080p reception tables.
3. **Mobile Viewport Budget vs. Mandatory Legal Surface:** On `360×640` / `390×844` screens (plus soft keyboard), accommodate wheel + inputs + **2 unbundled unchecked consents** + **≥5% area medical contraindications warning (38-FZ Art. 24)** + promo rules link without clipping or cramped tap targets.
4. **Radial Wedge Copy & Ethics:** Separate concise on-wheel nominal (`6 000 ₽`) from full offer title (`Скидка 6 000 ₽ на процедуру «Белая коза» BELLARTI`) shown on the win screen; define ethical visual treatment when a capped tier hits `stock = 0` (avoiding deceptive unreachable prizes); respect `prefers-reduced-motion` and tasteful luxury celebration motion.
