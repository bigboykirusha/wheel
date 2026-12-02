---
name: motion-and-interaction-review
description: >-
  Use when implementing or reviewing animations, wheel spin physics, transitions,
  pointer choreography, reduced-motion handling, or mobile Safari and messaging WebView
  interaction feel.
---

# Motion & Interaction Engineering Review

Focused checklist distilled from proven motion-engineering standards for quiet luxury medical UI and Safari/WebView reliability.

## 1. Purposeful Motion Standard

- Every animation must serve a clear functional role: wheel deceleration anticipation, state reveal, focus guidance, or tap feedback. Remove purely decorative bouncing, pulsing floating CTAs, or arcade/casino flourishes.
- Zero sound effects. Optional subtle haptic pulse (`navigator.vibrate?.(8)`) only on supported touch devices.

## 2. Wheel Animation Implementation Rules

1. **HTML Wrapper Rotation Only:** Attach WAAPI `element.animate()` (`transform: rotate(startDeg) → rotate(targetDeg)`) to an **HTML `<div>` wrapper** around `<WheelSvg />` — never animate `transform-origin` or `rotate` on SVG elements directly (prevents WebKit/Safari pivot drift).
2. **Honest Physics (`INV-1.3`):** Duration `3.6–4.2s` with smooth monotonic deceleration (`cubic-bezier(0.12, 0.84, 0.18, 1)` or equivalent ease-out). Target angle lands strictly inside `[12%, 88%]` of the winning wedge — zero artificial slow-crawl near-misses.
3. **Pointer Tick Sync:** Run `requestAnimationFrame` strictly while spinning to deflect the stationary pointer as sector boundaries cross; stop and clean up `rAF` immediately on finish/unmount.
4. **Reduced Motion (`prefers-reduced-motion: reduce`):** Bypass wheel rotation and confetti entirely; transition calmly (`250ms` opacity fade) directly to the Result Screen and announce result via `aria-live="polite"`.

## 3. Micro-Interactions & Mobile WebView Audit

- **Compositor-only properties:** Animate `transform` and `opacity` only; **never** use `transition: all` or animate `height`/`width`/`top`/`left` on hot paths.
- **Durations & Easing:** UI enters/exits `150–250ms` with crisp ease-out (`cubic-bezier(0.22, 1, 0.36, 1)`); button press feedback immediate (`<= 100ms`).
- **Mobile Touch Hygiene:** Scope hover styles under `@media (hover: hover)` to prevent stuck hover flashes after tap on iOS Safari and Telegram/VK/MAX WebViews.
- **Keyboard & Viewport Stability:** Use `100dvh`; verify opening the mobile soft keyboard on phone input scrolls cleanly without locking the Spin CTA or consent checkboxes behind the keyboard.
- **Interruptibility:** Rapid taps on Spin lock immediately (`idempotencyKey` preserved); closing modals/drawers cleanly restores focus to the trigger.
