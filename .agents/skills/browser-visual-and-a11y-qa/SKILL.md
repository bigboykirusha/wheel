---
name: browser-visual-and-a11y-qa
description: >-
  Use at UI milestones to verify responsive layouts, WCAG 2.1 AA accessibility,
  cookie-consent pixel gating, and visual craft in real browsers across mobile
  (360x640, 390x844) and desktop (1440x900) viewports.
---

# Browser Visual & Accessibility QA Runbook

## 1. Automated Playwright + Axe Gate

Run the Playwright suite (`pnpm test:e2e`) covering:

- **Viewports:** `360×640` (Chromium small Android), `390×844` (WebKit iPhone), `1440×900` (Desktop).
- **Layout Assertions:**
  - `document.documentElement.scrollWidth <= window.innerWidth` (zero horizontal overflow).
  - Every `<input>` has computed `font-size >= 16px`.
  - Interactive buttons/links/checkbox targets meet `>= 44×44px` on mobile.
  - Wheel container bounding box fits 100% inside viewport (zero right-edge pointer clip).
  - Cookie consent bar never overlaps consent checkboxes, Spin CTA, or 38-FZ disclaimer.
- **Accessibility (`@axe-core/playwright`):** `withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])` returns **0 violations** on initial, validation-error, and result states.
- **Privacy & Motion:**
  - Assert **0 network requests** to `mc.yandex.ru` or `top-fwz1.mail.ru` before clicking Cookie Accept.
  - Emulate `reducedMotion: 'reduce'` and confirm calm non-animated result reveal.

## 2. Visual Inspection Pass

- Capture 1 screenshot per key viewport (`360×640`, `390×844`, `1440×900`) and inspect them by eye (or via browser subagent) for:
  - Crisp Cyrillic typography, zero clipped/upside-down wheel labels (`2`, `6`, `8`, `12` sectors), clean depleted-sector badge.
  - Distinct quiet-luxury tone on `/c/:slug` vs clean operational density on `/admin/*`.
  - Clean focus rings during keyboard-only `Tab` traversal.

## 3. Pre-Launch Real-Device Checklist (Manual Gate)

Playwright cannot emulate native WebView quirks. Before production release, test on physical iOS Safari + Telegram + VK + MAX WebViews:

1. Soft keyboard open on phone input never traps CTA or consents.
2. QuickType / clipboard paste (`8 (900)...`, `+7...`, `900...`) normalizes cleanly without digit loss.
3. 1-tap promo code Copy confirms `"Скопировано!"` via clipboard or synchronous fallback.
4. Printed QR scan opens `/c/:slug` and SQNS Result CTA preserves post-hash `utm_source`.
