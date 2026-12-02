---
name: frontend-design-craft
description: >-
  Use when designing, building, or critiquing UI layouts, design tokens, typography,
  spacing, visual hierarchy, or component polish for Re'Me Clinic's dual-surface
  campaign pages and clinic admin portal.
---

# Frontend Design Craft & Visual Critique Workflow

Synthesizes curated, text-only design-engineering principles (intentional aesthetic direction, visual restraint, layout/typography critique, and WAI-ARIA web interface standards) tailored strictly to Re'Me Clinic.

## 1. Establish Surface Intent Before Writing Markup

- **Customer Campaign (`/c/:slug`, `[data-surface="campaign"]`):** Quiet medical luxury — warm alabaster/stone/espresso/olive-bronze palette, generous breathing room, crisp editorial hierarchy, zero cold blue, zero casino/arcade clutter, zero generic SaaS purple gradients or uniform cookie-cutter cards.
- **Clinic Portal (`/admin/*`, `[data-surface="admin"]`):** Calm operational clarity — high legibility on clinic monitors and `390×844` mobile screens, clear information hierarchy, tabular numerals, WCAG semantic status badges (color + icon + Russian label).
- Never blend surfaces or let Nuxt UI default styles bleed into customer-facing campaign screens.

## 2. Structural & Visual Discipline Checklist

1. **Token-First Styling:** Use semantic CSS custom properties from `app/assets/css/tokens.css` (`@theme inline`). Add a new token only when it serves a semantic role across surfaces.
2. **Typography & Rhythm:** Establish clear size/weight contrast between display headline, body, metadata, and legal micro-copy. Enforce `>= 16px` on form inputs and readable line-height (`1.4–1.6`) on Russian Cyrillic copy and legal consents (never 1-line mid-word truncation).
3. **Composition & Restraint:** Choose one focal anchor per screen (the Wheel on `/c/:slug`, the active voucher card on `/admin/redeem`, the live preview on `/admin/campaigns/:id/edit`). Eliminate decorative borders, redundant nested cards, and visual noise.
4. **Complete Interaction States:** Every control and view must define `default`, `hover` (desktop `@media (hover: hover)`), `focus-visible`, `active`, `disabled`, `loading` (dimension-matched skeleton/spinner), `empty`, and `error` states.
5. **Contrast & Brand Guardrails (`docs/product/06`):** Verify `>= 4.5:1` for normal text and `>= 3:1` for large text/boundaries; block white text on `#CFB87C`/`#D6CCA6`, block `#7B6F4B` body text on `#F5EFE7`, and separate adjacent wheel slices cleanly.

## 3. Iterative Critique Pass (Before Marking UI Done)

Review the implemented screen critically across 4 questions:

1. **Does it look unmistakably like Re'Me Clinic** rather than a generic AI template?
2. **Does `360×640` mobile fit header + wheel + form + two unbundled consents + 38-FZ notice + cookie bar** without clipping, overlap, or horizontal scroll?
3. **Can any wrapper, shadow, border, or redundant label be removed** to make the screen calmer and clearer?
4. **Are all interactive hit targets `>= 44×44px`**, keyboard-focusable, and free of blocked paste or dead checkbox labels?
