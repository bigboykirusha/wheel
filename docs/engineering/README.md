# Phase 2 — Engineering Foundation: Re'Me Clinic Wheel of Fortune

> **Status:** Finalized, Reconciled with [`10-independent-review.md`](./10-independent-review.md) (`A1`–`A16`), and Initialized (`Phase 2B` Complete)
> **Guardrails:** Approved product scope lives in [`../product/README.md`](../product/README.md). Visual design finalization belongs to **Phase 3**. Production feature implementation starts in **Phase 4**.
> **Hard Business Constraint:** **Zero additional recurring costs** — no paid managed DB, no staging server, no paid S3/monitoring/APIs/proxies/subscriptions, and no paid fallback approved. Production hosting remains explicitly unresolved (`UR-3`) until existing resources are confirmed.

---

## 1. Approved Final Stack (Verified Dec 2026)

| Layer | Approved Selection | Verified Version & License | ADR |
| :--- | :--- | :--- | :---: |
| **Runtime & Package Manager** | **Node.js 24 LTS** (`engines >= 22.14`) · **TypeScript 5.x** · **`pnpm`** | Node 24 LTS (`pnpm 11.x`) | `ADR-001` |
| **Full-Stack Application** | **Nuxt 4, Vue 3, Nitro** (`node-server`) — **single app, single deployable process, no monorepo** | `nuxt@4.7.1`, `vue@3.5.46` (MIT) | `ADR-001` |
| **Database & ORM** | **SQLite (WAL)** via **`better-sqlite3`** (N-API) + **Drizzle ORM** + **Zod v4** | `better-sqlite3@13.2.0` (MIT), `drizzle-orm@0.45.4` (Apache-2.0), `drizzle-kit@0.31.11` (MIT), `zod@4.6.7` (MIT) | `ADR-002` |
| **Staff Authentication** | **Better Auth** (email+password + `twoFactor` TOTP/backup codes, Drizzle-SQLite adapter, public sign-up disabled, OAuth/magic-link/org plugins off) | `better-auth@1.7.29` (MIT, past Nov 2026 `1.7.16` security fixes) | `ADR-003` |
| **Outbox & Telegram** | **SQLite transactional outbox** (`telegram_deliveries`) + single in-process poller + native `fetch` + in-app recent winners & failure visibility | Built-in (zero Redis, zero paid proxies) | `ADR-004` |
| **UI Primitives & Styling** | **Reka UI** (copy-owned headless components) + selective **Nuxt UI** where beneficial (never default appearance blindly) · **Tailwind CSS v4** (`@theme inline`, gated by Metrica Safari `<16.4` check) | `reka-ui@2.12.0`, `@nuxt/ui@4.13.1`, `tailwindcss@4.3.5` (MIT) | `ADR-005` |
| **Wheel & Motion** | **Custom `<svg>` wheel** animated on an **HTML wrapper `<div>`** via WAAPI (`transform: rotate()`) + `rAF` pointer tick *(avoids WebKit SVG transform-origin bugs)* | Web Standards (0 deps) | `ADR-006` |
| **Domain & Export Utilities** *(installed as phases need them)* | `libphonenumber-js`, `@maskito/phone`, `sharp` + `file-type`, `qrcode`, `papaparse`, `write-excel-file` (XLSX kept when needed); TanStack Table optional | Permissive MIT / Apache-2.0 | `ADR-007` |
| **Anti-Abuse (Zero-Cost)** | Honeypot + generous single per-IP limit (CGNAT-safe) + canonical E.164 phone uniqueness + optional **ALTCHA PoW** *(evaluated on low-end mobile before mandatory)* | `altcha-lib` (MIT) — zero paid CAPTCHA/SMS | `ADR-008` |
| **Deployment & Backups** | Portable single-process Linux deploy (Caddy TLS + static Maintenance Fallback, `systemd` or single container, `VACUUM INTO` + `age` backups, local synthetic-data restore drills) — **host unresolved (`UR-3`)** | Apache-2.0 (Caddy) / BSD-3 (`age`) | `ADR-009` |
| **Testing & A11y** | **Vitest** (unit + real-SQLite concurrency) + **Playwright** + **`@axe-core/playwright`** + real-device mobile WebView checklist | `vitest@5.1.2` (MIT), `@playwright/test@1.65.2` (Apache-2.0), `@axe-core/playwright@4.14.1` (MPL-2.0 devDep) | `ADR-010` |

Production builds and checks use Node 24 LTS. The older repository engine floor of 22.14 predates Nuxt 4.7.1, which reports it as unsupported.

---

## 2. Engineering Documentation Index

| Document | Owned Scope |
| :--- | :--- |
| [`01-technology-evaluation-and-stack.md`](./01-technology-evaluation-and-stack.md) | Final stack selection, verified late-2026 versions/licenses/advisories, and trade-offs vs alternatives. |
| [`02-architecture-and-repo-structure.md`](./02-architecture-and-repo-structure.md) | Single-process Nuxt 4 architecture, directory structure, `BEGIN IMMEDIATE` spin transaction (`A1`/`A2`), bounded recovery (`A3`), outbox (`A9`/`A10`), and `INV-1.1`–`INV-10.3` mapping. |
| [`03-database-schema-and-api-contracts.md`](./03-database-schema-and-api-contracts.md) | SQLite WAL schema (Better Auth tables + 8 domain tables), authoritative Entitlement State Transition Table (`A8`), complete analytics events (`A16`), and Nitro API contracts. |
| [`04-security-privacy-and-operations.md`](./04-security-privacy-and-operations.md) | Better Auth hardening (`A13`/`A14`), CGNAT-safe anti-abuse (`A7`), complete 152-FZ erasure (`A4`/`A5`), Telegram reachability/privacy (`A6`), upload/export hardening, and operational recovery. |
| [`05-frontend-engineering-foundations.md`](./05-frontend-engineering-foundations.md) | Dual-surface Vue/Nuxt architecture, unified CSS token layer, Reka UI / selective Nuxt UI, HTML-wrapped SVG wheel + WAAPI, forms/phone/tables, and performance budgets. |
| [`06-infrastructure-and-deployment.md`](./06-infrastructure-and-deployment.md) | Zero-additional-recurring-cost deployment strategy, unresolved hosting (`UR-3`), Caddy TLS & Maintenance Fallback, `VACUUM INTO` + `age` backups, synthetic-data restore drills, and simple rollback. |
| [`07-skills-agents-and-workflow.md`](./07-skills-agents-and-workflow.md) | Lean `AGENTS.md`, glob-scoped `.agents/rules/`, curated text-only `.agents/skills/` synthesized from vetted references, and selective subagent discipline. |
| [`08-testing-and-quality-strategy.md`](./08-testing-and-quality-strategy.md) | Lean 3-gate quality pipeline, `AT-01`–`AT-15` mapping, real-SQLite concurrency proof, Playwright/axe mobile gates, and real-device WebView checklist. |
| [`09-adrs-and-implementation-roadmap.md`](./09-adrs-and-implementation-roadmap.md) | Accepted Architecture Decision Records (`ADR-001`–`ADR-010`) and Phase 3–7 implementation roadmap. |
| [`10-independent-review.md`](./10-independent-review.md) | Independent Phase 2A review preserved verbatim for audit traceability (all accepted findings reconciled across `01`–`09` and `docs/product/`). |
