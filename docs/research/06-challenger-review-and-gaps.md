# 06 — Independent Reviews, Gap Resolution & Remaining Unknowns

> **Single Source of Truth** tracking findings from both the Phase 0 Challenger (`a7eb38d1`) and the Independent Principal Review ([`07-independent-review.md`](./07-independent-review.md)), what has been empirically resolved, and what remains open.

---

## 1. Empirically Resolved Gaps (Wave 4 & Phase 1 Fact-Checking)

| Gap / Critique Raised | Resolution Outcome | Evidence Tag |
| :--- | :--- | :---: |
| **GameLead Webhook Spec** (`a7eb38d1`) | Audited `/faq/webhook`: sends `POST $_POST["GameLead"]` 5-field JSON (`contact`, `present`, `ref`, `coupon`, `unix_time`); no HMAC, no auth headers, no documented retry SLA. | `[VERIFIED-DOC]` |
| **Consent PDF Evidentiary Contents** (`a7eb38d1`) | Inspected 28.7 KB `consent-lead-9222862.pdf`: freezes verbatim checkbox text, resolved URLs, `Отмечено участником`, MSK timestamp, IP, GeoLite2/DB-IP, raw UA; omits Email/Name & policy version/SHA-256 hash. | `[VERIFIED-RUNTIME]` |
| **Phone Dedup & `8` / `+7` Mask Truncation** (`a7eb38d1`) | Confirmed `по контакту` blocks same phone (`9000000099`) server-side even with a brand-new email; confirmed BOTH `89000000099` (`+7 (890) 000-00-09`) and `+79000000099` (`+7 (790) 000-00-09`) drop the final digit. | `[VERIFIED-RUNTIME]` |
| **Campaign Expiry & Timezone** (`a7eb38d1`) | Confirmed `datetime-local` aligns to Moscow UTC+3 (`3д 14:31:44`); expired state hides form/timer and shows `Текст после завершения` beside still-visible wheel. | `[VERIFIED-RUNTIME]` |
| **End-to-End Telegram Payload (`404983208`)** (`a7eb38d1` + `07` §2.11) | Server HTTP 200 dispatch & ~1s `Доставлено` log verified; verbatim client receipt (`GameLead - новая заявка`) confirmed by user (`[USER-ATTESTED]`), proving plaintext PII (`Имя`, `Телефон`, `Почта`), `Приз`, `Купон`, `Проект (#ID)`, raw `Страница`+UTMs, with zero deep link or inline actions. | `[VERIFIED-RUNTIME]` + `[USER-ATTESTED]` |
| **SQNS Native Checkout & Booking Deep-Links** (`07` §2.2) | Verified via SQNS KB + live `app3.sqns.ru` (`orgid=15452`): **no bulk certificate import, no general promo-code pool, no API certificate endpoints**; certificates are paid fiscal advances (`чек на аванс`) without per-service limits. Verified hash service pre-selection (`#/combo/s{id}/e{id}`, «Экспресс-запись») and **post-hash `?utm_source=`** requirement to populate `visit.comment`. | `[VERIFIED-DOC]` |
| **Overstated Legal/Tax Conclusions** (`07` §2.3) | Fact-checked against `consultant.ru`/`pravo.gov.ru`/`nalog.gov.ru`: corrected НДФЛ to 35% on excess >4,000 ₽/yr + Feb 25 tax-agent PII scope; confirmed 156-FZ separate consent (`01.09.2025`), Art. 5 truthfulness vs Art. 9 scope, FAS 821/23 own-site ERID exemption (removed ERID from wheel schema), and Art. 24(7) ≥5% warning. Framed unsettled interpretations strictly as `[LAWYER]` questions. | `[VERIFIED-DOC]` |
| **Cross-Doc Contradictions & Modeling Flaws** (`07` §2.5, §2.9, §2.11) | Reconciled RBAC (`Essential`), sector range (`2–12`, warn `>8`), `#7B6F4B` on `#F5EFE7` (`4.36:1` AA fail), orthogonal Entitlement vs. Lead Follow-up state models, blocking vs. deferrable decision tiers, `#15406` `Демо` plan expiry (`08.12.2026`), and GameLead's `Купил`+`Сумма сделки` manual proxy. | Reconciled across `docs/research/` & `docs/product/` |

---

## 2. Independent Assessment of `07-independent-review.md` (Accepted vs. Balanced)

- **Fully Accepted:** Overstated operational confidence on uninterviewed clinic workflows; SQNS checkout & dual-entry risk; legal/tax corrections & lawyer brief framing; prize integrity invariants (idempotent replay, post-spin reservation precondition, guaranteed-win invariant, terms snapshot, insider & sandbox isolation); orthogonal Entitlement vs. Follow-up states; cookie-consent propagation; mobile admin & alert fallback; legacy GameLead cutover; digital brand governance ruling (`PD-10`).
- **Balanced (Not Blindly Trimmed):**
  - While `07` §2.10 rightly cuts SaaS creep (DnD forms, undo/redo/diff history, heavy server PDF engine, webhooks/MAX/A/B), we preserve a **comprehensive, reusable clinic platform** rather than a throwaway single-promo widget by using lean **Simplify** patterns (curated toggleable fields + up/down arrows, 2–4 guardrailed presets, immutable consent record + browser-printable proof, keyboard-wedge USB scanner compatibility at near-zero cost, and progressive disclosure `"Advanced"` panels).
  - Per Phase 1 direction, non-blocked product specification work proceeds immediately under explicitly labeled **`[PROVISIONAL]`** assumptions in [`docs/product/`](../product/README.md), while blocking business/domain decisions (`PD-1`–`PD-5`, `PD-11`) are cleanly surfaced in [`docs/product/07-owner-decisions-questionnaire.md`](../product/07-owner-decisions-questionnaire.md) before freezing Phase 2 architecture.

---

## 3. Remaining Non-Blocking GameLead Internals (`[NEEDS-ACCESS]`)

| Item | Why Unverified | Why Non-Blocking |
| :--- | :--- | :--- |
| **`В резерве` Pool TTL & Concurrency Race (`stock=1`)** | Server-side DB internals not externally inspectable. | Our own product defines explicit atomic DB serialization & last-item re-draw (`docs/product/04`). |
| **Signed `localStorage` Token Structure** | Sandboxed browser blocks `page.evaluate()`. | Official docs confirm zero-PII signed proof; our product specifies its own `recovery_token`. |
| **Tier-Locked GameLead Screens** (`Без логотипа`, `Meta/OG`, `gmld.ru`, `Скачать CSV`, paid analytics) | Locked behind paid tiers on researcher `Демо` account (expires `08.12.2026`). | Feature scope is documented; we do not depend on paid GameLead UI details. |
| **Mid-Spin Tab-Close & Live Sector Edit Mutations** | Not destructively tested on GameLead. | Specified deterministically in `docs/product/04` (`INV-5.1`, `INV-8.2`, `INV-8.3`). |

---

## 4. Final Decision Register & Non-Blocking Inputs Pointer

All Phase 1 owner decisions (`DEC-01`–`DEC-14`), provisional defaults (`DEF-01`–`DEF-05`), remaining non-blocking clinic/legal/hosting/brand inputs (`UR-1`–`UR-4`), and explicitly deferred/excluded features are maintained in one authoritative place: **[`docs/product/07-owner-decisions-questionnaire.md`](../product/07-owner-decisions-questionnaire.md)**.
