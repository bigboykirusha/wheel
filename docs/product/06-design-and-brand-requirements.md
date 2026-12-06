# 06 — Design & Brand Requirements (Phase 2 Handoff Constraints)

> **Single Source of Truth** for brand inputs, visual conflicts, customer-facing vs. administrative UI separation, WCAG accessibility guardrails, mobile viewport constraints, and motion requirements. **Strictly requirements & constraints — final visual concepts and the design system are deferred to Phase 2.**

---

## 1. Visual Inputs & Unresolved Three-Source Brand Conflict (`UR-4`)

Phase 0 uncovered a direct divergence across Re'Me Clinic's three visual authorities:

| Source | Visual Language | Exact Verified Tokens / Traits | Conflicts With |
| :--- | :--- | :--- | :--- |
| **1. 2023 Brandbook** *(Natalia Vidi, 33 pp.)* | Architectural print-luxury minimalism | `#FFFFFF`, `#333333` (web H1–H6), `#000000` (print/body), `#D6CCA6`, `#CFB87C`, `#7B6F4B`; LUXOR 220 print-only foil; **strict ban on blue / cold tones**; `Alethia Next` (`Light`/`Regular`, `2.6X/1.6X/0.7X/1X`); sharp `1px` architectural hairline grids; `RE'ME` wordmark, mandatory-apostrophe `RE'`, elongated slash `\`, `FOREVER YOUNG` infinity mark. | Lacks warm cream surface tokens, dark espresso text, semantic UI status colors, and rounded digital ergonomics. |
| **2. Live Website** (`reme-clinic.ru`) | Soft warm editorial luxury | Keeps `#7B6F4B` (×166) and `Al-Nxt` (`Alethia Next` bold), **evolves** warm cream cards (`#F5EFE7`, `#EFE8D8`, `#F6F4EF`), warm espresso ink (`#43392E`, `#40362C`), and soft full-pill buttons (`25px`/`3000px`) + `20–24px` rounded cards. | Departs from brandbook's sharp `0px` hairline grid & `#333333` neutral ink; domain `reme-clinic.ru` vs `re-me.ru` on stationery. |
| **3. Live Promo Artwork** (`reme-clinic.ru` Slide 1 card) | Editorial warm-gold & **dusty lilac/violet** lit wheel | Gold rim + alternating cream and dusty-lilac wedges with gift icons (visually unrelated to the electric cobalt-blue GameLead wheel it currently links to). | Introduces dusty lilac/violet absent from both Brandbook and website CSS. |

**Mandatory Dedicated Design Phase Input (`UR-4`):** Independently evaluate competing visual directions and resolve conflicts between the 2023 Brandbook, live `reme-clinic.ru`, and seasonal campaign artwork during the dedicated Design step — **without finalizing the visual design system in Phase 1**.

---

## 2. Explicit Separation: Customer-Facing Surface vs. Admin & Reception Portal

Never force print-luxury aesthetics onto an operational clinic desk, and never restrict seasonal marketing creativity to one rigid template:

| Dimension | **Customer-Facing Wheel Experience** | **Clinic Admin & Reception Portal** |
| :--- | :--- | :--- |
| **Primary Goal** | Express Re'Me's quiet-luxury brand identity, delight mobile visitors, support seasonal campaign creativity via curated presets & flexible sector/background/result customization, and make booking effortless. | Clarity, speed, efficiency, and visual consistency across campaign creation (flexible constructor) and front-desk verification/redemption (`Reception`), compatible with Re'Me's brand without sacrificing utility. |
| **Visual Expression** | Curated Re'Me presets (warm stone/alabaster/olive-bronze/champagne defaults + tasteful seasonal accents), `RE'ME` wordmark (`1× width of R` clear space), bespoke architectural pointer & center hub, generous whitespace, calm editorial typography. | Calm, clean, neutral-warm workspace (crisp white/warm-stone surfaces, subtle `#7B6F4B` brand accent on primary actions, compact `RE'` header) maximizing readability on desktop clinic monitors & `390×844` mobile screens. |
| **Color Semantics** | Strictly brand-compatible warm palette (**zero cold blues**, zero fake CSS metallic foil, zero neon casino clutter), while permitting curated seasonal accent variations inside the constructor. | Dedicated WCAG-compliant semantic status palette (terracotta/crimson for `Error / Void / Expired / Failed`, amber for `Low Stock / Paused`, sage/forest green for `Active / Valid / Delivered / Redeemed`, warm slate for `Archived`) — always paired with distinct icons and Russian text labels. |
| **Typography** | Approved Cyrillic display/editorial typography options (subject to `Alethia Next` commercial licensing audit); crisp legible Cyrillic font for inputs, radial wedges, codes, and legal copy. | High-legibility sans-serif UI typeface with **tabular numerals (`tnum`)** and unambiguous glyphs (`0` vs `O`, `1` vs `I`) for phone numbers, promo codes, weights/percentages, and tables. |

---

## 3. Non-Negotiable Accessibility & Contrast Guardrails

All contrast ratios below are mathematically verified against WCAG 2.1 Level AA (`>=4.5:1` normal text, `>=3:1` large text `>=24px` & UI boundaries):

| Pairing | Exact Ratio | Compliance Verdict | Mandatory Design Constraint |
| :--- | :---: | :---: | :--- |
| `#333333` / `#43392E` on `#FFFFFF` or `#F5EFE7` | `9.87:1 – 12.63:1` | **PASS (AAA)** | Primary accessible text pairing for body, forms, legal copy, and admin tables (`#43392E` on `#F5EFE7` = `9.87:1`; `#333333` on `#FFFFFF` = `12.63:1`). |
| `#333333` on `#D6CCA6` or `#CFB87C` | `7.85:1` / `6.50:1` | **PASS (AA+)** | **Mandatory ink rule:** Any text/label placed on champagne gold (`#D6CCA6`, `#CFB87C`) MUST use dark charcoal/espresso ink. |
| `#FFFFFF` on `#7B6F4B` | `4.98:1` | **PASS (AA)** | Only brand accent safe for white button labels (e.g., primary CTA pills). |
| `#FFFFFF` on `#CFB87C` or `#D6CCA6` | **`1.94:1` / `1.61:1`** | **HARD FAIL** | **Prohibited** for text, icons, or button labels. |
| `#7B6F4B` on `#F5EFE7` *(site cream card)* | **`4.36:1`** | **FAIL (normal text)** | Use `#7B6F4B` on cream cards **only** for large display headings (`>=24px`) or borders; use `#43392E`/`#333333` for normal body/captions. |
| `#D6CCA6` vs `#CFB87C` *(adjacent wedges)* | **`1.21:1`** | **HARD FAIL** | Adjacent wheel slices MUST alternate high-separation warm tones (e.g., `#FFFFFF`/`#F5EFE7` vs `#7B6F4B`, or clear dark hairline dividers + distinct luminance steps) so slices remain unmistakable under mobile glare. |

---

## 4. Typography, Asset & Licensing Constraints

1. **`Alethia Next` Commercial Licensing Audit (`UR-4`):** `Alethia Next` (Pepper Type / Oleh Lishchuk; served as `Al-Nxt` on `reme-clinic.ru`) is a **commercial typeface** — NOT open source. Before finalizing visual typography:
   - Verify Re'Me Clinic's license covers a new subdomain/app (`wheel.reme-clinic.ru/c/<slug>`).
   - Verify Cyrillic glyph coverage (`Ё/Й/Щ`, curved vs angled apostrophe for `RE'ME`, tabular numerals).
   - **Avoid server-side PDF font embedding** in v1 (using browser-printable HTML consent proofs in standard Cyrillic fonts avoids separate commercial PDF embedding licenses).
   - Define a clean, licensed Cyrillic UI fallback font for `<16px` UI copy, inputs, promo codes, and Windows reception screens where high-contrast `Alethia Next Light` hairlines break up.
2. **Logo & Legal Assets:** Obtain clean vector SVG `RE'ME` wordmark, `RE'` monogram, and `\` motif directly from Re'Me's original 2023 brand files (never trace/copy GameLead assets). Respect `1× width of R` clear space and mandatory apostrophe in `RE'`.

---

## 5. Mobile Legal-Surface Budget & Wheel Ergonomics (`360×640` / `390×844`)

The hardest Phase 2 design challenge is fitting all mandatory elements on small mobile screens (including Telegram/VK/Instagram in-app WebViews and open soft keyboards) without reproducing GameLead's clipped wheel or unreadable truncated consents:

- **Must Coexist Cleanly on `360×640` (`100dvh`):**
  1. Compact Re'Me header + headline + optional MSK countdown.
  2. Crisp responsive Wheel (100% inside viewport, zero right-edge pointer clipping; **separate short wedge labels** ≤20 chars; automatic 180° left-half upright flip; clean muted state for depleted wedges if `MARK_DEPLETED` selected).
  3. Curated form inputs (`>=16px` font size to prevent iOS auto-zoom, `>=44px` height) with auto-panning above virtual keyboard.
  4. **Two separate, readable, unbundled unchecked checkboxes** (PDn Consent + optional Marketing Consent) linking directly to `reme-clinic.ru` policies (no 1-line mid-word truncation).
  5. Certificate validity beside the participation button, with optional additional terms, a `Правила акции` link and the **38-FZ Art. 24(7) medical contraindications warning** in the contact form (if lawyer confirms ≥5% area applies to own wheel, Phase 2 must prototype this exact vertical budget first before approving visual mockups!).
  6. Analytics consent uses the [shared clinic-site cookie](./05-clinic-workflows-integrations-and-cutover.md#3-standalone-distribution--cookie-consent-behavior).
- **Recommended Layout Exploration for Phase 2:** Compare a clean stacked editorial flow (compact top wheel / half-wheel peek + crisp form card below) vs. a two-panel desktop card, validating soft-keyboard ergonomics on real iOS Safari and Android Chrome.

---

## 6. Motion, Interaction & Taste Principles

- **Quiet Medical Luxury Motion:** Smooth, physically credible wheel deceleration (`3.6–4.2s`) landing squarely inside `[12%, 88%]` of the winning wedge — **zero artificial near-misses**, **zero arcade/casino sound effects**, and **zero flashy pulsing floating buttons**.
- **Celebration & Feedback:** Subtle champagne/ivory celebratory burst (`prefers-reduced-motion` reveals the certificate without animation); tactile mobile haptics optional; unmistakable `"Скопировано!"` feedback on promo copy; instant submit-button loading state.
- **No Premature Visual Commitment:** Exact component library styling, spacing grid, shadow tokens, wheel illustration rendering (vector SVG vs. Canvas), and finalized mockups are intentionally deferred to the dedicated Design step once **Phase 2 — Engineering Foundation** is underway.
