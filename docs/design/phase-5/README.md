# Phase 5 — Product craft

- **Participation.** The public page uses one offer across desktop and mobile. The wheel scales to its container, the pointer and hub stay fixed, and six-sector wheels with a top pointer keep the top prize label horizontal. Validation identifies and focuses the affected control. A mobile spin brings the wheel into view when needed, then moves focus to the certificate. Booking appears ahead of the optional reception QR.
- **Constructor.** The scaled preview uses the same campaign component across all sizes and scrolls to show long forms and legal copy. Settings and preview have separate views on narrow screens. The toolbar can turn on direct editing or show probabilities. Test spins use the existing preview-only flow.
- **Clinic workspace.** Campaign search and results come first, with operational alerts and recent issuance nearby. Reception hides prior results as the query changes and discards superseded responses. Lead detail puts the certificate and patient first. Analytics shows prize metrics together on mobile. Navigation, focus, control sizing and labels are shared across the portal.

## Browser comparisons

All captures were made against local synthetic fixtures. The issued prize and code can differ between captures.

| Screen | Before | After |
| --- | --- | --- |
| Campaign, desktop | [1440 × 900](before/campaign-desktop-1440.png) | [1440 × 900](after/campaign-desktop-1440.png) |
| Campaign, small mobile | [360 × 640](before/campaign-mobile-android-360.png) | [360 × 640](after/campaign-mobile-android-360.png) |
| Validation, mobile Safari emulation | [390 × 844](before/validation-mobile-ios-390.png) | [390 × 844](after/validation-mobile-ios-390.png) |
| Certificate, mobile Safari emulation | [390 × 844](before/certificate-mobile-ios-390.png) | [390 × 844](after/certificate-mobile-ios-390.png) |
| Campaign management, mobile | [390 × 844](before/campaigns-mobile-390.png) | [390 × 844](after/campaigns-mobile-390.png) |
| Constructor, desktop | [1440 × 900](before/constructor.png) | [1440 × 900](after/constructor.png) |
| Constructor, mobile | [390 × 844](before/constructor-mobile-390.png) | [390 × 844](after/constructor-mobile-390.png) |
| Constructor, tablet | [768 × 1024](before/constructor-tablet-768.png) | [768 × 1024](after/constructor-tablet-768.png) |
| Reception, desktop | [1440 × 900](before/reception.png) | [1440 × 900](after/reception.png) |
| Lead detail, desktop | [1440 × 900](before/lead-detail.png) | [1440 × 900](after/lead-detail.png) |

The [offer-above-wheel alternative](alternatives/offer-above-wheel.png) gives the headline ownership of the illustration. The shipped desktop layout places the offer immediately above the form and gives the wheel a larger stage. This keeps the instructions and participation together. [Component gallery capture](after/component-gallery.png).

## References and skills

- Direct selection and viewport controls informed the constructor toolbar. [Shopify preview inspector](https://help.shopify.com/en/manual/online-store/themes/customizing-themes/theme-editor/preview-inspector) · [Webflow preview mode](https://help.webflow.com/hc/en-us/articles/40881969908627-Preview-mode).
- Campaign and lead lists place search and filters close to the results. Field-level messages connect errors with the relevant control. [Shopify index table examples](https://shopify.dev/docs/api/app-home/latest/patterns/compositions/index-table) · [GOV.UK error message patterns](https://design-system.service.gov.uk/components/error-message/).
- The project keeps the existing craft, motion, and Playwright QA skills. The additional workspace skills contain pinned text and license files only. [Anthropic frontend-design, Apache 2.0](https://github.com/anthropics/skills/tree/6e83444ffacecd38b93d1be8381967de84a427f6/skills/frontend-design) · [Vercel Web Design Guidelines v1.1.0, MIT](https://github.com/vercel-labs/agent-skills/tree/5a37a6329fbad3666c3207392a6a7c0110e92efb/skills/web-design-guidelines).
- OpenAI retired its curated frontend skill. Impeccable's current skill uses an executable. Emil's motion review overlaps the local runbook, and Antfu's current Nuxt guidance targets Nuxt 5. [OpenAI removal commit](https://github.com/openai/skills/commit/11c643813b4645ca9f25d49ca180697732e0141a) · [Impeccable](https://github.com/pbakaus/impeccable) · [Emil's skills](https://github.com/emilkowalski/skills) · [Antfu's Nuxt skill](https://github.com/antfu/skills/tree/main/skills/nuxt).

## Verification

Run `pnpm check`, `pnpm build`, and `pnpm test:e2e`. Set `PHASE5_CAPTURE=after` when intentionally refreshing the Playwright screenshots. The gallery runs at `/design-gallery` in development.

The local browser pass covered 135 preset, state, and viewport combinations at 360 × 640, 390 × 844, and 1280 × 800. It also covered 2-, 6-, 8-, and 12-sector wheels and all certificate statuses in the gallery. The Playwright workflows exercise spin, recovery, keyboard navigation, staff authentication, redemption, exports, and the constructor at 390, 768 and 1440 pixels. Axe checks run on representative public and staff states, including the full-motion certificate reveal.

The physical iOS Safari, Telegram, VK, and MAX WebView checks remain part of pre-launch verification. The production environment was outside this phase.
