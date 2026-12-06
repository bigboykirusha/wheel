# Re’Me Clinic Wheel of Fortune — Design System

Reference for the dual-surface design system and live components. See the [shared ruler (frame, type and control scales)](./polish/README.md) and the [Phase 5 changes and browser comparisons](./phase-5/README.md).

> Product invariants live in [`docs/product/README.md`](../product/README.md). Engineering ADRs live in [`docs/engineering/README.md`](../engineering/README.md).

## 1. Dual-Surface Architecture

One token system (`app/assets/css/tokens.css`) governs both surfaces via `data-surface`:

| Surface | Scope | Visual Character | Primary Accent |
| --- | --- | --- | --- |
| **Customer Campaign** | `[data-surface="campaign"][data-preset="..."]` | Editorial, architectural Re’Me Clinic brand expression; configurable via 5 curated presets | Preset-scoped (`#5A5037`, `#5E5438`, `#5E4955`, `#435240`, `#7A4735`) |
| **Clinic Admin Portal** | `[data-surface="admin"]` | Neutral zinc/white operational workspace (`#FAFAFA` canvas, `#FFFFFF` surfaces, `#E4E4E7` hairline borders) | Restrained Re’Me olive-bronze (`#5A5037`, hover `#473F2B`) |

Zero cold SaaS blues anywhere. All color pairs satisfy WCAG 2.1 AA (`≥ 4.5:1` body text, `≥ 3:1` UI/large text).

## 2. Consolidated Typography (Self-Hosted, Zero External CDNs)

Only three font packages are bundled (`app/assets/css/fonts.css`):

- **Display (`.reme-display`):** `Geologica Variable` (`font-variation-settings: 'wght' 380, 'CRSV' 0, 'SHRP' 0`) — closest OFL geometric counterpart to brandbook **Alethia Next**, with `--font-brand-override` CSS hook for future commercial font drop-in.
- **UI & Body (`--font-sans`):** `Golos Text Variable` — crisp Cyrillic readability across forms, tables, and mobile WebViews.
- **Codes & Tabular Metrics (`--font-mono`):** `IBM Plex Mono` (`font-variant-numeric: tabular-nums`) — promo codes, slugs, weights, MSK timestamps, and SHA-256 hashes.

Inputs use `font-size: 16px` at every width (no iOS Safari zoom). Sizes come from the type scale tokens in the [polish notes](./polish/README.md).

## 3. Five Curated Customer Presets (`shared/constants/presets.ts`)

Every public campaign and constructor live preview renders the exact same `<CampaignPage>`, `<WheelStage>`, and `<CertificateCard>` components:

1. **Архитектура Re’Me (`brandbook-olive`)** — Light alabaster + olive-gold `#5A5037`, `architectural` 12h Breguet pointer.
2. **Тёплый травертин (`warm-travertine`)** — Warm travertine stone + espresso `#5E5438`, `sculpted` 3h dart pointer.
3. **Минеральный инжир (`mineral-fig`)** — Dark obsidian-fig `#241F1A` with a champagne `#CFB87C` main action, `medallion` 12h obelisk pointer.
4. **Ботанический шалфей (`botanical-sage`)** — Mineral ivory + sage `#435240`, `architectural` rim.
5. **Тёплая глина (`warm-terracotta`)** — Soft porcelain + terracotta `#7A4735`, `sculpted` rim.

## 4. Production-Bound Component Inventory

- **UI Primitives (`app/components/ui/`):** `UiButton` (`primary | secondary | ghost | danger`; `sm | md | lg`), `UiBadge`, `UiInput`, `UiTextarea`, `UiSelect`, `UiCheckbox`, `UiSwitch`, `UiTabs` (`underline | segmented`, edge fade on overflow, `wrap` for narrow panes), `UiMenu` (Reka dropdown), `UiDialog`, `UiPopover`, `UiToast` (+ `useToast`), `UiEmptyState`, `UiSkeleton`, `UiStockGauge`, `QrCodeSvg`.
- **Wheel (`app/components/wheel/`):** `WheelSvg`, `WheelStage` (2–12 sectors, depleted hatching and strike-through, `разобран` descriptor on wider wheels with up to six sectors, WAAPI `transform` spin physics on outer wrapper), `MiniWheelIcon`.
- **Campaign & Certificate (`app/components/campaign/`):** `CampaignPage` (all 9 public and preview states, clear separation between campaign countdown and certificate validity, an adaptive in-flow Step 2 / desktop split-stage contact form with single 152-FZ PDn consent), `CertificateCard` (2-panel perforated ticket, calm fade-in, zero duplicated nominal/terms, accurate browser-recovery & clinic-redemption copy, collapsible mobile Reception QR, 1-tap Canvas 2D PNG download, all 4 effective entitlement states), `PreviewStageFrame`.
- **Admin Chrome (`app/components/admin/`):** `AdminShell` (single-row A2 topbar, 2-role IA: `Администратор` 5-item nav vs `Ресепшн` focused `Погашение` nav).

## 5. Motion & Interaction Guardrails

- Wheel spin runs exclusively on the GPU compositor (`transform: rotate(...)` via WAAPI) with smooth deceleration (`3.9s`, landing inside `[12%, 88%]` of the winning wedge — zero near-misses).
- Reduced-motion (`prefers-reduced-motion: reduce`) bypasses spin choreography and reveal transforms cleanly.
- Copy-to-clipboard (`app/utils/clipboard.ts`) includes Telegram/VK/Instagram WebView fallback.

## 6. Component gallery and evidence

Run `pnpm dev` and open `/design-gallery` on the local origin. The gallery renders shared inputs, actions, status indicators, overlays, and campaign previews with synthetic data. Switch preset, viewport, and page state to review typography and layout. Production builds omit the route.

Current comparisons are in [Phase 5](./phase-5/README.md). The [Phase 3B showcase](./showcase/) records the earlier design exploration.
