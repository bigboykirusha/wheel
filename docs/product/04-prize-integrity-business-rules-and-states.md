# 04 — Prize Integrity, Business Rules, State Models & Acceptance Test Matrix

> **Single Source of Truth** for core Prize Integrity & Operational Reliability invariants (`INV-1.1`..`INV-10.3`), orthogonal state models, 3-type Prize Taxonomy, inclusive MSK expiry, unified audit trail, zero-DB preview test spin, and 15 deterministic Acceptance Tests (`AT-01`..`AT-15`). **Strictly domain-level — zero tech-stack or DB-engine lock-in.**

---

## 1. Authoritative Prize Integrity & Reliability Invariants (10 Pillars)

### Entry modes and final selection

- New campaigns use `form_first`. The default form asks only for the phone number and mandatory data-processing consent. In `spin_first` the visitor first reserves a gift, then provides their phone and consent before issue. On a wide page (from 56 rem) the form is shown at once: one press reserves the gift and, when no second attempt is offered, claims it with the phone already given. The server path and the recorded mode stay `spin_first`. Both modes use the same server-side prize pool.
- A single optional featured prize uses a champagne highlight. Every sector offers a real benefit. A colour change never alters the weight.
- A hold belongs to a rate-limited attempt with an HttpOnly cookie. It expires after at most five minutes or at campaign close, whichever comes first. `allowRespin` permits one replacement before issue. The server excludes the previous prize when another eligible prize exists, replaces the reservation atomically and preserves the deadline. Replaying a request returns the existing choice. A hold creates no entitlement.
- A telephone reminder requires the visitor's separate action on the certificate. The one-tap action records the exact wording and version. Cancellation removes the permission for future contacts. The form, issue, booking and recovery steps never opt a visitor into reminders.

### Pillar 1: Server-Authoritative Draw & RNG Fairness
- **`INV-1.1` (CSPRNG Draw):** Winning sector selection executes exclusively server-side via a cryptographically secure RNG — never client-side, never `Math.random()`, never time-seeded PRNGs.
- **`INV-1.2` (Zero Client Exposure):** Public initialization responses contain strictly visual & legal metadata (`sector_id`, `display_order`, `short_label`, `color`, `icon_url`, `depleted_flag`, `offer_rules`, `schedule_status`, `expires_display`) — **never** `weight`, `remaining_stock`, `stock_cap`, unissued codes, or probabilities.
- **`INV-1.3` (Honest Landing — Zero Near-Misses):** Wheel deceleration lands strictly inside the winning wedge's interior `[12%, 88%]` safe zone. Artificial "slow-crawl tease" past high-value wedges is prohibited.

### Pillar 2: Probability Normalization & Honest Depletion
A sector $i$ is **draw-eligible** ($i \in E$) iff `status == ACTIVE`, `weight >= 1`, and (`stock_cap IS NULL` OR `remaining_stock > 0`). For $i \in E$:
$$P(i) = \frac{w_i}{\sum_{j \in E} w_j}, \quad w_i \in \mathbb{Z} \cap [1, 9999]$$
- **`INV-2.1` (No Zero-Weight Active Decoys / No Silent Equal Fallback):** Publishing or saving an active campaign is hard-blocked if any `ACTIVE` sector has `weight == 0` or if $\sum_{j \in E} w_j = 0$. Newly added sectors default to `weight = 10`, `stock = Unlimited`, `code_mode = AUTO_GENERATED`.
- **`INV-2.2` (Truthful Odds Copy):** Visually equal wedges with unequal weights require truthful pre-spin `Правила акции` disclosure; copy must never claim `"равные шансы"` unless all active sectors share identical weights and unlimited stock.
- **`INV-2.3` (Exhausted-Tier Auto-Rebalance & Honest Visuals):** When finite stock hits `0`, $P(i) \to 0$ atomically and remaining sectors rebalance. Configurable per campaign: **`MARK_DEPLETED`** (muted `"Разобран"` badge) OR **`AUTO_HIDE`** (remove wedge dynamically while $|E| \ge 2$; if depletion leaves $|E| == 1$ on a guaranteed campaign, deterministically fall back to `MARK_DEPLETED` keeping ≥2 slices visible so the wheel never collapses to a 1-slice circle). Unmarked unwinnable wedges are prohibited.
- **`INV-2.4` (Total Exhaustion):** If $E = \emptyset$ (possible only when `is_guaranteed_prize = false`), serve `EXHAUSTED` state (`"Призовой фонд акции исчерпан"`), block submits, and notify staff via Telegram.

### Pillar 3: Atomic Inventory & Concurrency
- **`INV-3.1` (Atomic issue and holds)** — An immediate SQLite transaction checks eligibility, deduplication, cooldown and remaining stock, draws or validates the selected reservation, consumes it, updates issued stock, creates a single entitlement, freezes terms and consent, and enqueues the configured notifications. An earlier reservation draw uses its own immediate transaction. Active holds reduce availability to other attempts without incrementing the issued count. Expired holds cease to consume inventory even before scheduled cleanup.
- **`INV-3.2` (Zero Oversell & Code Uniqueness):** Under arbitrary concurrency, `issued_count <= stock_cap`, `remaining_stock >= 0`, and every `AUTO_GENERATED` code is globally unique across active entitlements (`UNIQUE` invariant).
- **`INV-3.3` (Last-Item Contention Re-Draw):** When $N$ simultaneous requests hit `remaining_stock == 1`, exactly `1` wins the final unit; the other $N-1$ atomically refresh $E$, re-draw from remaining eligible sectors, and commit cleanly with HTTP `200` (zero HTTP 500s, zero oversell).
- **`INV-3.4` (Static Code Redemption Integrity):** When optional `STATIC` code mode is enabled for a legitimate use case, individual redemption integrity is preserved by binding each issuance to a distinct entitlement record (`phone` + unique opaque QR lookup token); reception lookup resolves static codes strictly via patient phone (never sharing one mutable redemption state across winners).
- **`INV-3.5` (Deduplicated Low-Stock Alerts w/ Replenishment Reset):** Crossing `<= threshold` (default `5`) or `0` emits **one** Telegram staff alert per threshold crossing; replenishing stock strictly above threshold resets the trigger.

### Pillar 4: Phone Normalization, Duplicate Protection & Proportionate Anti-Abuse
- **`INV-4.1` (Canonical E.164 Everywhere):** Client & server normalize pasted/typed/autofilled `+7`, `8`, `7`, `9xx`, and formatted RU inputs (plus clean international E.164 fallback) to canonical E.164 (`+7XXXXXXXXXX`) without truncating digits. All dedup and reception searches run exclusively on canonical E.164.
- **`INV-4.2` (Within-Campaign Dedup):** Default `1` win per `(campaign_id, canonical_phone)` regardless of changed Name, Email, browser, or IP.
- **`INV-4.3` (Cross-Campaign Cooldown):** Configurable per campaign: `INDEPENDENT` (1 win per campaign) OR `CLINIC_COOLDOWN_DAYS` (max 1 win across clinic campaigns within rolling `N` days).
- **`INV-4.4` (Honest Identity Boundary & Proportionate Anti-Abuse):** An unverified phone number is **NOT cryptographic proof of identity** and MUST never be represented as such in security or legal assumptions. `Phone-bound` default provides practical matching friction at reception, complemented by proportionate server-side rate limiting, honeypots, clinic-IP allowlisting (if shared lobby Wi-Fi is used), and RF-safe bot defenses — without mandatory SMS OTP in v1.
- **`INV-4.5` (Third-Party Phone Complaint Handling):** For unauthorized phone complaints, `Administrator / Marketer` executes `VOID` + 152-FZ PII erasure, clearing `canonical_phone` so the legitimate phone owner is unblocked.

### Pillar 5: Idempotent Replay & Interrupted Sessions
- **`INV-5.1` (Request Idempotency Key):** Each form instance generates a UUID `idempotency_key`. Retries, double-taps, and post-drop reconnects carrying the same `idempotency_key` return HTTP `200` with the **exact committed result** without re-running RNG, decrementing stock twice, or re-firing Telegram alerts.
- **`INV-5.2` (Bounded, Revocable Zero-PII Session Recovery):** Upon commit, server issues a bounded, revocable zero-PII recovery credential scoped to `(campaign_id, entitlement_id)` (never an eternal unexpiring bearer token in URLs/query strings or logs); refreshing mid-animation or reopening in the same browser restores the Result Screen while active, and returns `410 Gone` immediately if the entitlement is `VOIDED` or erased.
- **`INV-5.3` (Privacy-Safe Cross-Device Guard):** Submitting an already-participated phone on a clean browser (no `idempotency_key` / `recovery_token`) denies a new spin and **NEVER discloses the prize or code**, returning calm guidance (`"Этот номер уже участвовал в акции. Просто назовите ваш номер телефона администратору Re'Me Clinic — подарок уже закреплён за вами."`).
- **`INV-5.4` (UI Submit Lock):** Spin CTA locks immediately on click and preserves `idempotency_key` across graceful retry prompts.

### Pillar 6: Guaranteed-Prize Invariant
- **`INV-6.1` (Copy Coupled to Flag):** Every campaign has boolean `is_guaranteed_prize` (default `true`). Copy claiming `"Подарок гарантирован каждому"` may display ONLY when `is_guaranteed_prize == true`.
- **`INV-6.2` (Publish-Time Guaranteed Fallback Lock):** When `is_guaranteed_prize == true`, publishing is hard-blocked unless **≥1 active winning sector** has `weight >= 1` AND `stock_cap IS NULL` *(unlimited, preferring `AUTO_GENERATED`)*.
- **`INV-6.3` (Live-Edit Fallback Protection):** Active guaranteed campaigns hard-block disabling, archiving, zero-weighting, or capping the **last remaining** unlimited sector.
- **`INV-6.4` (Non-Guaranteed Campaigns):** When `is_guaranteed_prize == false`, finite-only prize pools are permitted and auto-transition to `EXHAUSTED` on total depletion.

### Pillar 7: 3-Type Prize Taxonomy & Inclusive `Europe/Moscow` Expiry

The commercial presentation (fixed discount, percentage or free service) is separate from the accounting classification (`DISCOUNT`, `GIFT`, `PROMO_PRIZE`). For gifts and promotional prizes, store the estimated value with the issued terms. Flag estimates strictly over 4,000 RUB for accounting review in the editor and exports. The platform performs no annual reconciliation or tax assessment.
- **3 Core Prize Types:**
  1. `FIXED_DISCOUNT` (`amount_rub > 0`, optional `min_check_rub`) — e.g., `Скидка 6 000 ₽ на процедуру BELLARTI` *(editor displays a non-blocking tax/lawyer reminder if `> 4 000 ₽`)*
  2. `PERCENT_DISCOUNT` (`percent 1–100`, optional `max_discount_rub`, optional `min_check_rub`) — e.g., `Скидка 10% на Morpheus8`
  3. `FREE_SERVICE_OR_GIFT` (`offer_item_name`, optional `condition_text`) — e.g., `45 минут массажа за 0 ₽` or cosmetic gift
- **Structured Offer Terms:** `eligible_services_text`, `min_check_rub`, `stackable_with_other_promos` (`false`), `stackable_with_loyalty_bonuses` (`false`), `transferability` (`PHONE_BOUND` [default] | `TRANSFERABLE`, always `single_use = true`), `patient_eligibility` (`ALL` | `NEW_ONLY` | `EXISTING_ONLY`), `min_age` (`18`).
- **`INV-7.1` (Canonical MSK Timezone):** All schedules, countdowns, expirations, and audit timestamps anchor strictly to **`Europe/Moscow (UTC+3)`** and display `МСК`.
- **`INV-7.2` (Inclusive `23:59:59.999` Validity Modes):** Both `FIXED_DATE` (`YYYY-MM-DD`) and `RELATIVE_DAYS` (`win_date_msk + N days`, optionally capped by `redemption_hard_cutoff_msk`) resolve deterministically to **`23:59:59.999+03:00`**.
- **`INV-7.3` (Single Source of Expiry Truth):** Computed `expires_at` persists immutably on the entitlement at win time (modifiable only via audited `EXTEND`) and evaluates identically across Result Screen, Lookup, and Redemption (`now_msk <= expires_at`).

### Pillar 8: Immutable Snapshots, Safe Live Edits & Mid-Form Cutoffs
- **`INV-8.1` (Frozen Snapshots & Honest Erasure):** Every entitlement persists immutable `terms_snapshot` (offer, eligibility, `min_age`, rules URL and policy digest, benefit classification, `original_expires_at_msk`) and `consent_snapshot` (verbatim consent labels, checkbox states, policy URLs, SHA-256 of the labels and configured legal terms, MSK time, IP, UA) that are never altered by later campaign edits. Upon 152-FZ DSAR erasure (`INV-9.3`), personal identifiers (phone, name, email, IP, UA) are removed across all related records without misrepresenting ordinary phone hashes as anonymization; retention of minimal non-identifying legal metadata vs. full deletion is confirmed via `UR-2`.
- **`INV-8.2` (Safe Live Edits):** Every active campaign mutation appends to the unified `AuditLog` (`before/after`, `actor_id`, `timestamp_msk`). Hard-blocks deleting any sector with `issued_count > 0` (soft-archive only), setting `stock_cap < issued_count`, or violating `INV-2.1`/`INV-6.3`.
- **`INV-8.3` (Mid-Form Pause / Expiry):** Server re-validates `status == ACTIVE` and schedule window inside the spin transaction. If `PAUSED` or `now_msk > ends_at_msk` while typing, reject cleanly with **ZERO lead, ZERO entitlement, and ZERO PDn/consent persisted**, refreshing client UI.

### Pillar 9: Orthogonal State Decoupling, Unified Audit Log & Exception Side Effects
- **`INV-9.1` (Zero Checkout Friction):** `Reception` NEVER has to update optional `Lead Follow-up Status` to redeem an `ISSUED` entitlement.
- **`INV-9.2` (No Silent Validity Mutation):** Changing `Lead Follow-up Status` to `LOST` never auto-voids an `ISSUED` entitlement.
- **`INV-9.3` (`VOID`, `EXTEND`, `UNREDEEM` & 152-FZ Erasure Semantics):** `EXPIRED` is evaluated deterministically from stored `ISSUED` + `expires_at` (`now_msk > expires_at`). `EXTEND` and `VOID` are allowed strictly on unredeemed (`ISSUED` or expired-unredeemed) entitlements (blocked on `REDEEMED`/`VOIDED`). `UNREDEEM` applies only to `REDEEMED`, clears redemption fields (`redeemed_at`, `redeemed_by_staff_id`, `redemption_note`), and records the reversal in `AuditLog`. `VOID` **never** returns stock to `remaining_stock` and **never** resets anti-repeat (stock replenishment is strictly an audited `stock_cap` edit). 152-FZ DSAR erasure auto-`VOID`s open `ISSUED` entitlements (with confirmation warning), revokes recovery credentials, cancels/scrubs related Telegram delivery payloads, clears `canonical_phone`, free-text lead attribution and PII across all lead/entitlement notes (unblocking third-party victims), never logs raw PII into `AuditLog`, and retains anonymized aggregate counts.
- **`INV-9.4` (Post-Close `EXTEND` Permission):** Audited `EXTEND` (`Administrator / Marketer`) is permitted even when parent campaign is `ENDED`, preserving `original_expires_at_msk` in `terms_snapshot`.
- **`INV-9.5` (Unified Append-Only `AuditLog` & Role Integrity):** Single append-only `AuditLog` (zero edit/delete surface) records `CONFIG`, `ENTITLEMENT` (`ISSUED`/`REDEEMED`/`UNREDEEMED`/`EXTENDED`/`VOIDED`), `ACCESS` (`EXPORT`/`DSAR_ERASE`), and `AUTH` events with `actor_id`, `timestamp_msk`, diff/reason — providing clear insider accountability across both roles without heavy multi-table audit sprawl.

### Pillar 10: Zero-DB Preview & Test-Spin Isolation
- **`INV-10.1` (Staff-Only Access):** Initiated strictly by authenticated `Administrator / Marketer` inside the editor/preview (works on `Draft`, `Paused`, and `Active` campaigns). Public URLs can never toggle test spin.
- **`INV-10.2` (Zero Production Side Effects & No DB Writes):** Preview test spins run without creating database leads/entitlements, without decrementing stock, without firing Metrica/VK pixels, without mutating anti-repeat state, and without sending live staff Telegram alerts. *(Isolated backend & Telegram integration verification uses the dedicated `Отправить тест` action plus automated E2E tests against isolated test databases — no standalone sandbox platform.)*
- **`INV-10.3` (Reserved `TEST-` Prefix & Redemption Rejection):** Preview win screens display the reserved placeholder code `TEST-0000`; production custom prefixes reject `TEST-`, and `/admin/redeem` hard-rejects any `TEST-*` input (`"Тестовый код — погашение запрещено"`).

---

## 2. Orthogonal State Models

### 2.1 Campaign Lifecycle (4 States + Orthogonal `is_archived` Flag)
```mermaid
stateDiagram-v2
    [*] --> DRAFT: Create / Clone
    DRAFT --> ACTIVE: Publish (passes INV-2.1, INV-6.2)
    ACTIVE --> PAUSED: Emergency pause
    PAUSED --> ACTIVE: Resume (re-validates invariants)
    PAUSED --> PAUSED: Publish changes (validated; stays paused)
    ACTIVE --> ENDED: now_msk > ends_at OR Manual End
    PAUSED --> ENDED: Manual End
```
An active campaign with a future start shows the pre-start state. Drafts, paused and ended campaigns can be archived. Archiving is an explicit target state. Resuming a paused campaign or publishing a draft brings it into the active list. Publishing edits to a paused campaign preserves its pause. Only an explicit resume restarts it.

### 2.2 Entitlement Lifecycle (Authoritative Validity) vs. Optional Lead Follow-up
```mermaid
stateDiagram-v2
    state "Model A: Entitlement Lifecycle (Verification & Redemption Truth)" as ENT {
        [*] --> ISSUED: Atomic win commit
        ISSUED --> REDEEMED: Atomic checkout lock (staff_id + MSK)
        ISSUED --> EXPIRED: now_msk > expires_at (deterministic)
        ISSUED --> VOIDED: Admin/Marketer cancel (mandatory reason; no stock return)
        EXPIRED --> VOIDED: Admin/Marketer cancel (mandatory reason)
        ISSUED --> ISSUED: Audited Expiry Extension (allowed on ENDED campaign)
        EXPIRED --> ISSUED: Audited Expiry Extension (allowed on ENDED campaign)
        REDEEMED --> ISSUED: Admin/Marketer audited Un-redeem (refund/error, if <= expires_at)
        REDEEMED --> EXPIRED: Admin/Marketer audited Un-redeem (if > expires_at)
    }

    state "Model B: Optional Lead Follow-up (Decoupled Marketing CRM)" as CRM {
        [*] --> NEW
        NEW --> CONTACTED
        CONTACTED --> BOOKED
        BOOKED --> WON
        NEW --> LOST
        CONTACTED --> LOST
        BOOKED --> LOST
    }
```

---

## 3. Deterministic Acceptance Test Matrix (`AT-01`..`AT-15`)

| Test ID | Scenario | Required Deterministic Outcome |
| :---: | :--- | :--- |
| **`AT-01`** | Inspect initial public GET payload & DOM | Zero `weight`, `remaining_stock`, `stock_cap`, or unissued codes exposed to client. |
| **`AT-02`** | 10,000 simulated draws on `[50,30,15,5]` + landing angle check | Conforms statistically; 100% of visual landing angles fall inside `[12%, 88%]` wedge interior. |
| **`AT-03`** | Publish with active `weight = 0` or all weights `0` | Hard validation error blocks publish; zero silent uniform fallback. |
| **`AT-04`** | `stock = 1` on `6 000 ₽`; fire **25 concurrent** valid spins | Exactly `1` wins `6 000 ₽` (`stock = 0`); other `24` smoothly re-draw eligible fallbacks w/ HTTP `200`; zero oversell. |
| **`AT-05`** | `AUTO_GENERATED` burst of 500 concurrent spins | 100% unique unambiguous codes (`0/O/1/I/l` excluded, zero `TEST-*`); zero collisions. |
| **`AT-06`** | Paste `+79000000099`, `89000000099`, `8 (900) 000-00-99`, `9000000099` & iOS autofill | All normalize to `+79000000099` without digit loss; repeat spin with alternate format + new email is deduplicated. |
| **`AT-07`** | Server commits spin, client drops connection, retries with same `idempotency_key` OR reloads with `recovery_token` | Replays exact committed prize & code; stock decremented once; Telegram alert sent once. |
| **`AT-08`** | Clean browser submits already-participated phone (no `idempotency_key` / `recovery_token`) | Denied new spin; **never reveals prize/code**; shows clinic phone-lookup reassurance message. |
| **`AT-09`** | `is_guaranteed_prize = true`: try capping, zero-weighting, or archiving last unlimited sector | Hard-blocked at publish and during live edits (`INV-6.2`, `INV-6.3`). |
| **`AT-10`** | `AUTO_HIDE` campaign depletes down to `|E| == 1` unlimited fallback | Automatically falls back to `MARK_DEPLETED` keeping ≥2 slices visible (never a 1-slice wheel). |
| **`AT-11`** | Fixed expiry `2026-12-14`: redeem at `2026-12-14 23:59:58 MSK` vs `2026-12-15 00:00:01 MSK` | `23:59:58` succeeds (`REDEEMED`); `00:00:01` deterministically fails (`EXPIRED`) before any batch job runs. |
| **`AT-12`** | Patient wins `6 000 ₽`; Admin edits live sector to `5 000 ₽`; parent campaign ends and Admin extends expiry; another entitlement is `VOID`ed | Existing `terms_snapshot` stays `6 000 ₽` (`original_expires_at_msk` preserved); `EXTEND` succeeds on `ENDED` campaign; `VOID` returns `0` stock and keeps anti-repeat active; all actions logged in unified `AuditLog`. |
| **`AT-13`** | User opens form at `23:59:40`; campaign pauses or passes `23:59:59.999 MSK`; user clicks Spin at `00:00:05` | Rejected cleanly; **zero lead, zero entitlement, zero PDn/consent** saved. |
| **`AT-14`** | Returning patient with 2 active campaigns; two staff click `Погасить` simultaneously; also test searching a shared `STATIC` code | Phone lookup renders prioritized multi-card list; static code prompts for phone; exactly `1` click succeeds (`ISSUED → REDEEMED`); 2nd sees prior date & staff name; Admin `UNREDEEM` w/ reason restores state while preserving unified `AuditLog`. |
| **`AT-15`** | `Reception` attempts campaign edit, settings access, or CSV export; Admin runs 5 Zero-DB Test Spins & tries redeeming `TEST-0000` | All unauthorized `Reception` actions hard-blocked; opaque lead IDs prevent enumeration; Test Spins produce `0` DB rows / `0` analytics / `0` stock changes; `/admin/redeem` hard-rejects `TEST-0000`. |
