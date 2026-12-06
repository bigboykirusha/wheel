---
trigger: glob
globs:
  - 'app/**/*'
  - 'nuxt.config.ts'
---

# Frontend Engineering Rules (Vue 3 / Nuxt 4 / Tailwind v4)

## Architecture & Component Craft

- Use Vue 3 `<script setup lang="ts">` with strict prop/emit typing.
- Keep **two clean surfaces** via surface roots: `[data-surface="campaign"]` (quiet medical luxury on `/c/:slug`) and `[data-surface="admin"]` (crisp operational workspace on `/admin/*`, mirrored onto `<body>` for portaled overlays).
- Route-split strictly: never import admin/editor/export/table modules into `/c/:slug`.
- Prefer copy-owned **Reka UI** primitives styled with project semantic tokens (`app/assets/css/tokens.css`). Use **Nuxt UI** selectively where beneficial — never adopt default Nuxt UI aesthetics blindly.
- Never inject raw `<style>` strings or `v-html` from campaign configs; apply validated overrides strictly as whitelisted CSS custom properties via `:style`.

## Design Tokens, Layout & Responsiveness

- Reference semantic Tailwind/CSS variables (`--color-canvas`, `--color-surface`, `--color-ink`, `--color-accent`, etc.) — never hardcode arbitrary hex colors in feature components.
- Support `360×640`, `390×844` (iOS Safari + Telegram/VK/MAX WebViews), `768×1024`, `1280×800`, and `1440×900` using `min-h-dvh` (`100dvh`), zero horizontal overflow, `min-w-0` on truncating flex children, `font-size >= 16px` on all inputs, and `>= 44×44px` tap targets.
- Follow the shared ruler in `docs/design/polish/README.md`:
  - Frame: campaign `--cmp-content-width` + `--cmp-gutter`; workspace `max-w-frame` / `max-w-work`.
  - Type: `text-caption` … `text-title-lg` tokens, never arbitrary `text-[Npx]`; nothing below 12px outside the wheel SVG.
  - Controls: 44px by default; `dense:` (precise pointer from 1024px) may lower them to 36px; irreversible confirmations stay 44px.
- Build controls from `app/components/ui/*` (search via `UiInput type="search"`, rare row actions via `UiMenu`, empty results via `UiEmptyState`). Keep one primary action per screen.
- Use `tabular-nums` on phones, promo codes, weights, percentages, and counts. Use `Intl.*` for dates and numbers.
- Match skeleton dimensions to final content to keep CLS `<= 0.05`.

## Accessibility & Forms (WCAG 2.1 AA)

- Enforce `>= 4.5:1` contrast for normal text (`>= 3:1` large/UI): never place white text on champagne gold (`#CFB87C` / `#D6CCA6`) or `#7B6F4B` body text on `#F5EFE7`.
- Use semantic `<button>` for actions and `<NuxtLink>`/`<a>` for navigation; every icon-only button requires `aria-label`; never remove `:focus-visible` outlines without an accessible replacement.
- Never block clipboard paste (`@paste.prevent` forbidden); pair checkboxes/radios with full-label hit targets; bind validation errors via `aria-invalid` and `aria-describedby`.
- Lock submit buttons with loading state on click while preserving `idempotencyKey`; provide synchronous `textarea` copy fallback alongside `navigator.clipboard.writeText`.
- Always pair status colors with distinct icons and Russian text labels.

## Wheel & Motion Standards

- **Animate an HTML wrapper `<div>` containing `<WheelSvg />`** via WAAPI `transform: rotate()` — never animate `transform-origin`/`rotate` directly on SVG elements (WebKit bug mitigation).
- Never use `transition: all`; animate compositor-only properties (`transform`, `opacity`); guard hover styles with `@media (hover: hover)` to prevent sticky mobile hover states.
- Honor `prefers-reduced-motion: reduce` with calm non-animated reveals and zero confetti/spin motion.
