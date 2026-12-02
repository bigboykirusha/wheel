# 07 — Skills, Agents & Engineering Workflow (Antigravity)

> Grounded strictly in verified native Antigravity mechanisms (`AGENTS.md`, `.agents/rules/*.md`, `.agents/skills/*/SKILL.md`). All skill guidance is pinned, reviewed, text-only, and permissively licensed — zero unreviewed executables, remote scripts, automatic updaters, or telemetry-enabled CLIs.

---

## 1. Native Antigravity Customization Architecture

| Mechanism | Path | Loading Behavior | Project Role |
| :--- | :--- | :--- | :--- |
| **Root Persistent Instructions** | `AGENTS.md` *(lean ~3–5 KB; cap 24 KB)* | Always active | Stack truth, repo layout, 10 invariant one-liners, privacy/security non-negotiables, design-system & reuse discipline, continuous debt cleanup, verification command (`pnpm check`). |
| **Glob-Scoped Rules** | `.agents/rules/frontend.md`, `.agents/rules/backend-db.md` *(YAML frontmatter `trigger: glob`)* | Auto-injected **only** when matching files are touched | High-frequency constraints without context bloat: Vue/Nuxt/Tailwind/a11y/motion rules for `app/**`, and SQLite WAL/Drizzle/Better Auth/152-FZ/security rules for `server/**` & `shared/**`. |
| **Curated Project Skills** | `.agents/skills/<name>/SKILL.md` *(progressive disclosure)* | Only `name` & `description` loaded upfront; body loaded on demand | Genuine multi-step engineering, design-craft, motion-review, security-audit, and browser-QA workflows. |

---

## 2. External Reference Evaluation & Selective Reuse (Text-Only)

Rather than installing noisy third-party packs or unsafe CLIs, we inspected and selectively distilled complementary principles from vetted references into concise, conflict-free project skills:

| Reference Source | License / Audit Finding | How We Reuse It Safely |
| :--- | :--- | :--- |
| **`anthropics/skills` (`frontend-design`)** | Apache-2.0 (~70 lines, text-only) | Reused intentional aesthetic direction & anti-"AI slop" craft discipline — adapted strictly to Re'Me's **quiet medical luxury** (filtering out bold/maximalist defaults that conflict with `docs/product/06`). |
| **`pbakaus/impeccable`** | Apache-2.0, **but ships 24 commands + binary download + auto-updater + telemetry** | **NEVER installed.** Reused only high-value visual critique & refinement principles (typography hierarchy, spacing rhythm, surface restraint, visual audit steps) as clean text-only workflow guidance. |
| **`emilkowalski/skills`** | MIT (19 skills; includes conflicting library-picker & paid-course refs) | **Do not install pack.** Reused core motion/interaction engineering principles (purposeful motion, explicit easing curves, compositor-only properties, mobile touch/hover hygiene, animation review checklist). |
| **`vercel-labs/web-interface-guidelines`** | MIT (`web-interface-guidelines`; repo-level `agent-skills` license unconfirmed) | Distilled verified MIT engineering rules into our rules/skills (semantic controls, never block paste, full checkbox hit targets, `min-w-0` flex truncation, `:focus-visible`, zero `transition: all`, `Intl.*` formatting, skeleton dimensions). |
| **Vue / Nuxt Engineering Skills** (`antfu/skills`, official Vue/Nuxt docs) | MIT | Distilled Nuxt 4 (`app/`, `server/`, `shared/`) + Vue 3 `<script setup lang="ts">` composition, SSR hydration safety, and route-splitting patterns without pulling extraneous UnoCSS/Pinia preferences. |
| **`trailofbits/skills`** | CC BY-SA 4.0 (ShareAlike) | Excluded; security checklist authored natively for OWASP ASVS 5.0 + SQLite + Better Auth + 152-FZ. |

### Installed Workspace Skills (`.agents/skills/` — 4 Focused Multi-Step Workflows)
1. **`frontend-design-craft`**: Multi-step UI design, layout/composition/typography/spacing critique, dual-surface token alignment, and anti-AI-slop refinement workflow (used heavily in Phase 3 and Phases 5–6).
2. **`motion-and-interaction-review`**: Structured animation & interaction audit (HTML-wrapped SVG wheel + WAAPI, cubic-bezier deceleration, `prefers-reduced-motion`, mobile WebView touch/hover/keyboard ergonomics).
3. **`db-integrity-and-security-audit`**: Multi-step review for SQLite `BEGIN IMMEDIATE` transactions, Drizzle migrations, Better Auth hardening, `A1`–`A16` invariants, complete 152-FZ erasure, and OWASP ASVS checks.
4. **`browser-visual-and-a11y-qa`**: Real-browser verification runbook combining Playwright (`360×640`, `390×844`, `1440×900`), `@axe-core/playwright` WCAG 2.1 AA audits, and visual screenshot inspection.

---

## 3. Agent Responsibilities & Selective Subagent Use

- **Main Agent (Default Owner):** Owns architecture coherence, implementation across frontend/backend/DB, continuous self-review, debt removal, and verification (`pnpm check`). Handles routine work directly without fragmentation.
- **Selective Independent Subagents** *(invoked only where an isolated second perspective adds clear value)*:
  1. **Competing Visual Concepts (Phase 3):** Explore alternative brand-reconciled visual directions before locking the design system.
  2. **Adversarial Security & Integrity Review (End of Phase 4 & Pre-Launch):** Independent read-only review of spin concurrency, Better Auth/MFA/sessions, recovery credentials, 152-FZ erasure, and `INV-1.1`–`INV-10.3`.
  3. **Browser Visual & A11y Verification (Per Major UI Milestone):** Inspect live rendered mobile (`360×640`, `390×844`) and desktop screenshots alongside axe-core reports.
