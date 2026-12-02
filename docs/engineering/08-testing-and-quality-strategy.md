# 08 — Testing & Quality Strategy

> Lean, risk-based 3-gate quality pipeline directly proving all 15 Phase 1 Acceptance Tests (`AT-01`–`AT-15`) and review fixes (`A1`–`A16`) without redundant test layers or CI bloat.

---

## 1. Lean 3-Gate Quality Pipeline

| Gate | When It Runs | Checks & Tools |
| :--- | :--- | :--- |
| **Gate 1 — Per Change (`pnpm check`)** | Every engineering task / commit | `nuxt typecheck` (`vue-tsc`) + `eslint` (`@nuxt/eslint`) + `prettier --check` + **Vitest** unit tests (`shared/domain/*`) + **real-SQLite WAL integration tests** (concurrency, `AT-04`, `AT-07`, `A1` cross-campaign cooldown, `A2` double-tap, `A3` recovery revocation, `A4` erasure, Better Auth config). |
| **Gate 2 — Per UI Milestone** | End of Phase 3, Phase 5, Phase 6 | **Playwright** (`360×640` Chromium & `390×844` WebKit + `1440×900` desktop) with **`@axe-core/playwright`** (`0` WCAG 2.1 AA violations), zero horizontal overflow, `>=16px` inputs, `>=44×44px` tap targets, zero 3P pixels before cookie consent, and 1 visual screenshot per viewport inspected by eye. |
| **Gate 3 — Pre-Launch Release** | Phase 7 before clinic launch | (1) 10-minute **real-device mobile WebView checklist** (iOS Safari + Telegram/VK/MAX WebViews: soft keyboard `100dvh`, QuickType phone paste, synchronous clipboard fallback, printed QR → SQNS post-hash UTM); (2) one independent **security & invariant review**; (3) one **synthetic-data backup & restore drill** (`VACUUM INTO` → `age` encrypt/decrypt → integrity verify); (4) live outbound **Telegram Bot API reachability check** from confirmed prod host. |

---

## 2. Deterministic Acceptance Test Mapping (`AT-01`–`AT-15` + `A1`–`A4`)

| Test ID | Primary Automated Verification |
| :---: | :--- |
| **`AT-01`** | Inspect SSR `/c/:slug` HTML & `/api/public/campaigns/:slug` JSON — zero `weight`, `stock_cap`, `remaining_stock`, or unissued codes exposed. |
| **`AT-02`** | Vitest unit: 10,000 draws on `[50, 30, 15, 5]` (chi-square check) + 100% of computed landing angles strictly inside `[12%, 88%]`. |
| **`AT-03`** | Vitest integration: publish/save with active `weight = 0` or total weight `0` returns `422` blocker checklist. |
| **`AT-04`** | Vitest **real SQLite WAL**: `stock_cap = 1` + 25 concurrent spins → exactly `1` hero win, `24` fallback wins (`200 OK`), `0` oversell, `0` `SQLITE_BUSY` failures. |
| **`AT-05`** | Vitest real SQLite: 500 `AUTO_GENERATED` spins → 100% unique ≥8-char unambiguous codes (zero `0/O/1/I/l`, zero `TEST-*`). |
| **`AT-06`** | Vitest unit + Playwright: paste/submit `+79000000099`, `89000000099`, `8 (900) 000-00-99`, `9000000099` → normalize to `+79000000099` and deduplicate cleanly. |
| **`AT-07` + `A2`/`A3`** | Vitest real SQLite + Playwright: concurrent double-tap with same `idempotencyKey` replays exact committed code (zero 500, stock decremented once, 1 outbox row); `HttpOnly` cookie recovery restores result; `VOIDED`/erased returns `410`. |
| **`AT-08` + `A1`** | Vitest real SQLite: clean browser repeat phone returns `409 ALREADY_PARTICIPATED` with zero code disclosure; simultaneous spins across Campaign A & B under clinic cooldown allow strictly `1` win (`A1`). |
| **`AT-09`** | Vitest integration: guaranteed campaign hard-blocks capping, zero-weighting, or archiving the last unlimited sector. |
| **`AT-10`** | Vitest unit + Playwright: `AUTO_HIDE` depleted to `|E| == 1` falls back to `MARK_DEPLETED` keeping ≥2 slices visible. |
| **`AT-11`** | Vitest integration (injected clock): redeem at `2026-12-14 23:59:58+03:00` succeeds; `2026-12-15 00:00:01+03:00` deterministically fails (`ENTITLEMENT_EXPIRED`). |
| **`AT-12` + `A4`/`A8`** | Vitest integration: live edit preserves historical `terms_snapshot`; `EXTEND` succeeds on `ENDED` campaign (blocked on `REDEEMED`/`VOIDED`); `VOID` returns `0` stock; 152-FZ erasure scrubs `leads`, cancels/scrubs `telegram_deliveries`, nulls `recovery_token_hash`, keeps `audit_logs` PII-free. |
| **`AT-13`** | Vitest integration: pause/expire campaign mid-form → rejected cleanly with `0` rows in `leads`, `entitlements`, `telegram_deliveries`. |
| **`AT-14`** | Vitest real SQLite + Playwright: multi-entitlement phone sort, static-code phone prompt, 2 concurrent `REDEEM` clicks yield `1 × 200` + `1 × 409 ALREADY_REDEEMED`; `UNREDEEM` clears `redeemed_*` + logs `audit_logs`. |
| **`AT-15`** | Vitest + Playwright: `Reception` gets `403` on admin routes; non-enumerable `opaque_id`; 5 Test Spins create `0` DB/analytics/outbox rows; `TEST-0000` rejected at `/admin/redeem`. |

---

## 3. Isolated Test Harness & Telegram Stub

- **Isolated SQLite Test DBs:** Vitest integration suites run against ephemeral per-suite temp SQLite files (`os.tmpdir()` / `tests/.tmp/`) migrated fresh via Drizzle SQL migrations — never touching dev or production `.db` files — and cleaned up after each run.
- **Telegram HTTP Stub:** Local Node HTTP stub mimics `api.telegram.org` during integration/E2E tests to verify `200 OK`, `429 retry_after`, `500` backoff, `FAILED` state, manual retry, and PII-free default payloads without external network dependencies.
