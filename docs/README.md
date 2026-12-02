# Re'Me Clinic — Wheel of Fortune Platform Documentation Index

> **Single Source of Truth** for project status and phase documentation. Each phase owns its domain strictly without duplicating prior specifications.

---

## Project Status

| Phase | Scope | Status | Entry Point |
| :--- | :--- | :---: | :--- |
| **Phase 0** | Product Reverse Engineering (GameLead, Re'Me Brand, SQNS, Privacy, OSS) | **Complete & Reconciled** | [`research/README.md`](./research/README.md) |
| **Phase 1** | Final Product Definition, Scope, Invariants & Acceptance Criteria | **Approved** | [`product/README.md`](./product/README.md) |
| **Phase 2A** | Engineering Research, Architecture, Independent Review (`10`) & Reconciliation | **Approved & Reconciled** | [`engineering/README.md`](./engineering/README.md) |
| **Phase 2B** | Repository Initialization, Nuxt 4, SQLite/Drizzle, Better Auth, Tooling & Skills | **Initialized & Verified** | [`engineering/README.md`](./engineering/README.md) |
| **Phase 3** | Visual Design System, Brand Direction & Interactive Prototypes | **Accepted** | [`design/README.md`](./design/README.md) |
| **Phase 4** | Production Implementation (Backend Core, Public Wheel, Admin Portal, Constructor, QA & Audit) | **Complete & Verified** | [`roadmap.md`](./roadmap.md) |
| **Phase 5** | Product simplification, public/admin host separation, auth simplification, Tilda integration & full QA | **Locally verified** | [Phase 5 coverage](./operations/phase-5-verification.md) · [Deployment and Tilda runbook](./operations/deployment-and-tilda-runbook.md) |
| **Production launch** | RF cutover, legal sign-off, live Telegram, and physical WebView QA | **Pending external inputs** | [Roadmap](./roadmap.md) |

---

## Active Non-Blocking Business Inputs (Tracked Across Phases)

- **`UR-1`** — Confirm clinic reception's real SQNS checkout flow (active `/admin/redeem` vs lightweight use; single-record callback access).
- **`UR-2`** — Clinic lawyer sign-off on 5-point legal/privacy/tax brief (`>4,000 ₽`, `Правила акции`, 38-FZ disclaimer, 156-FZ consent wording, 152-FZ erasure vs consent-proof retention, and Telegram privacy).
- **`UR-3`** — Confirm existing clinic/owner RF hosting resources & `wheel.reme-clinic.ru` DNS access under the **zero additional recurring cost** constraint (no paid fallback approved).
- **`UR-4`** — Resolve `Alethia Next` commercial webfont license for subdomain (OFL `Geologica Variable` active with `--font-brand-override` hook) and check `reme-clinic.ru` Yandex.Metrica mobile OS telemetry (Safari `<16.4` share).

*(Full decision register: [`product/07-owner-decisions-questionnaire.md`](./product/07-owner-decisions-questionnaire.md).)*
