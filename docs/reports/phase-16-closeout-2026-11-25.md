# Phase 16 implementation and closeout - 2026-11-25

<!-- MYFARM-STATUS-START -->
- Documentation review: REVIEWED - approved Q25 scope, source, final code/schema, acceptance, security, recovery and cumulative evidence.
- Implementation status: COMPLETED - 100% (7/7 software tasks), PASS WITH CONDITIONS - LOCAL VERIFICATION.
- Last reviewed: 2026-11-25 (Africa/Nairobi).
- Related phase/task IDs: MYF-P16-T001 through T007; MYF-P16-AC001/AC002; D-P16-003/D-P16-004.
- Verified completed work: Both acceptance criteria, local software gate, cumulative quality and final affected-code recovery/browser checks pass.
- Remaining work/blockers: P16-C1 through C4; owner acceptance, hosted rollout and inherited release gates remain separate.
- Evidence/report links: [Authorization and transition](phase-15-16-transition-2026-11-24.md); [document review](phase-16-document-review-2026-11-25.md).
<!-- MYFARM-STATUS-END -->

## Phase identity and implementation scope

Phase 16 Buyer and Market Linkages, implementation on 2026-11-25 (Africa/Nairobi), based on published Phase 15 commit `9bcb50835221a257112021ed34b4ba19c300da26` plus its preserved acceptance/CI documentation and the preceding partial Phase 16 increment. The owner requested all seven tasks and their commit, then approved the concrete Q25 defaults under D-P16-003. Phase 15 remains owner-accepted closed with P15-C2 through C4 carried forward. No shared/hosted SQL, push, paid provider or deployment is authorized by this implementation/commit request.

The implemented business market publishes only explicitly reviewed product, quantity, exact grade/district labels, available/expiry dates, display name and price/currency. Supply comes from confirmed farmer crop stock or organization-owned KG lots. Accepted MANAGER/BUYER institutional memberships can publish demand and accept matching offers; membership does not claim independent KYC. There is no consumer storefront, forecast-backed sale, funds transfer or delivery guarantee.

| Task | Delivered scope and evidence |
|---|---|
| T001 | Validated supply/demand contracts, exact KG/TONNE conversion, physical-bucket deduplication, unreserved supply and demand shortfall. Source oracle: 1,250 kg = 1.25 tonnes against 20 tonnes demand. |
| T002 | Current owner/manager publication, explicit buyer membership, bounded commercial projections, expiry and matching; authoritative availability is loaded from existing source ledgers. |
| T003 | Market workspace, source selectors, offers and requests, exact confirmation and supported mobile layouts. Focused signed-in source oracle passes in both viewports. |
| T004 | Exact-price/grade/quantity acceptance, 24-hour hold state machine, bilateral collection/dispute/correction contracts and deterministic receipt content. |
| T005 | Atomic reservations, legacy stock-path protection, demand conservation, replay receipts, joint collection/release, immutable issued receipts and append-only corrections. Real database races, expiry, IDOR, role revocation and rollback tests pass. |
| T006 | Orders/buyer history, collection proposals, dispute and joint cancellation, exact second-party confirmation and receipt history; dropped-response/reload/retry is tested with one authoritative result. |
| T007 | Cumulative verification, migration/drift/recovery, security/data/UX review and document reconciliation; conditional local verdict and evidence-backed status reconciliation below. |

## Changes and migrations

The new `src/modules/market-linkages/` module separates contracts, deterministic domain rules, application authentication and scoped infrastructure. `/api/v1/market` uses existing session validation, strict input, same-origin protection, private responses and the approved SAVE request limit. `/market` and `src/components/market/` reuse the existing form, input/button primitives, navigation, money formatting, exact procurement arithmetic and tab-review recovery. A small extension validates/canonicalizes market reviews before first send and on recovery. No dependency was added or upgraded.

Existing farm stock timeline validation and cooperative stock mutations now check active market holds under their existing item/organization locks. A market command acquires its coordinator, sorted organization locks and then its farm item lock. Legacy writes acquire only their existing source locks and inspect holds; they never acquire the coordinator. Present holds must be supported by current and future closing balances, so future-dated receipts cannot back present supply. The same source cannot have two live offers through the service, and multiple orders cannot exceed the stock or the buyer request.

Additive migrations, applied only to synthetic PostgreSQL 17 container `myfarm-p16-20261125`, loopback port 55486, database `myfarm_phase01_test`:

1. `20261125000100_market_linkages`: MarketOffer, MarketRequest, MarketOrder, MarketCollection and MarketCommand; composite farm/item/store and organization/lot foreign keys, quantity/shape/approval constraints, access-path indexes and RLS enabled.
2. `20261125000200_market_stock_origin`: optional unique stock-movement/order link and a revised exactly-one-origin constraint. Existing harvest, poultry and stock-operation provenance remains valid. The first integration run found this missing origin; the additive fix preserves provenance instead of weakening the source constraint.

3. `20261125000300_market_calendar`: align the offer-window constraint with the existing Africa/Kampala farm calendar, including the first three hours after local midnight. The application reuses the existing `farmToday` helper for available/collection dates and confirmed-stock day cutoffs; expiry timestamps and 24-hour durations remain absolute UTC instants.

`supabase/policies/market-runtime.sql` is ordered after cooperative policies and before browser-role lockdown in the provisioning manifest. It grants no browser/Data API access, restricts updates to lifecycle fields, retains immutable agreement/source fields and blocks edits to issued receipts. Runtime command history has no UPDATE/DELETE grant. All three migration byte hashes and their recorded PostgreSQL checksums are in the evidence manifest. No hosted migration or provider-policy application was performed.

API additions preserve previous routes and DTOs. No Dexie version, service-worker cache, offline outbox or old farmer/officer mutation contract changes. Existing stock-depleting requests can now conflict when a business order holds the stock; this protects reservations. Full farm exports include commercial offers, their scoped orders, all collection/receipt revisions and the new stock-origin reference; they exclude the buyer institution's unrelated/private history.

Deployment order matters: apply the additive migrations and complete provider policies before switching application code. Every stock-writing instance must use the reservation guards before market acceptance is enabled; a mixed-version rollout with old unguarded writers is unsafe. Use a coordinated write-maintenance window rather than exposing that overlap.

Rollback is a backed-up restore/redeploy decision, not a destructive down migration. An old application version must not resume stock writes while live holds exist; settle/drain them or restore a consistent backed-up state under maintenance. Restore was rehearsed with actual `pg_dump`/`pg_restore`: RFQ/offer/order/collection/command records, immutable receipt hash, exact 2.5 kg remaining stock with a retained 2 kg active hold and 0.5 kg free, duplicate rejection and role restrictions survive. Original receipts are retained; issued receipt corrections require both parties and preserve collected stock quantity. A different physical quantity needs a newly agreed order and its own stock reconciliation.

## Security review

- Farm publication uses current owner, active farm membership and active FARMER membership. Organization publication uses accepted MANAGER membership; demand/acceptance uses accepted MANAGER/BUYER membership. Revoked/suspended accounts do not regain access through replay.
- Strict commands reject forged actor/tenant/role fields and nested foreign source IDs. Client IDs identify requested records; server-loaded relationships determine scope. An ADMIN membership has no automatic market/farm access.
- Buyer projections omit private farmer contacts, farm/tenant/source/origin IDs, grants and financial records. Order/receipt access is bilateral, using current membership or farm ownership. Private receipts/audit commands are not browser-readable through SQL/Data API roles.
- Two distinct, currently authorized parties confirm the same exact collection revision. New proposals invalidate prior pending approval. Disputed/proposed collection holds do not expire silently. Either party can cancel an unused reservation; later cancellation needs joint confirmation.
- Acceptance, command/audit receipts, stock release and issued receipt commit atomically. Changed replay bodies conflict. A deliberately failed final command-receipt insert rolls back the stock debit, receipt and audit; retry then commits once.
- Existing losses, sales, transfers, adjustments, source/acquisition reversals and cooperative releases respect holds. Existing unilateral reversal cannot undo a completed joint trade. No mutable stock balance or LLM-generated figure is authoritative.

The existing shared server role remains trusted infrastructure: application services enforce the current caller; shared-role SELECT policies are not claimed as end-user tenant isolation. No secret, real farmer record or provider credential is copied into evidence. Current Supabase changelog and [official RLS guidance](https://supabase.com/docs/guides/database/postgres/row-level-security) were reviewed for the additive policy work; no SDK/CLI upgrade or hosted change is involved.

## Tests and quality evidence

Final observed results and exact commands are recorded in [verification evidence](evidence/phase16-closeout-2026-11-25/verification.json). Earlier failures remain recorded and corrected, not waived.

| Command/check | Observed result at audit checkpoint |
|---|---|
| `npm.cmd run lint` | PASS |
| `npm.cmd run typecheck` | PASS |
| `npm.cmd run check:boundaries` | PASS |
| `npm.cmd test -- --maxWorkers=2` | PASS, 1,532 tests, 95 files |
| `node node_modules/vitest/vitest.mjs run --project integration` | PASS, 507 tests in Africa/Nairobi, 45 files |
| Africa/Nairobi market/cooperative/stock/export integration selection | PASS, 56 tests |
| Focused domain/component selection | PASS, 53 tests |
| `node node_modules/prisma/build/index.js migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` | PASS, zero difference |
| `node tests/support/phase16-recovery.mjs` | PASS, actual dump/restore |
| `npm.cmd run build`, normal and local signed-in fixture builds | PASS after documented cache/process retry |
| Anonymous desktop/mobile Playwright suite | PASS, 96 tests |
| Focused signed-in market acceptance | PASS, 4 tests across desktop/mobile |
| Full signed-in browser suite | PASS, 278 tests; final current-code focused acceptance passes after the audit fixes |
| Hosted CI, hosted application/provider acceptance, physical phones and production deployment | NOT RUN; separate release work |

The initial farm collection failed the existing exactly-one-stock-origin constraint. It now links the market order through its own optional FK; the original invariant is retained. A domain fixture omitted a required reversal confirmation and was corrected. The historical MVP guard explicitly requires later phase names to be removed once authorized; only the approved market names were allowed, leaving wallets/providers/lending/consumer-marketplace guards intact. Farm-export coverage was added rather than excluding its new farm model from the schema guard.

The review-recovery component test caught reordered request JSON after reload. Canonical validation now runs before the first send and on recovery; exact request bytes, account/scope separation and denial/offline behavior pass. Initial browser fixtures expected 200 from an endpoint that creates stock with 201 and contained malformed separator text; those test fixtures were corrected without changing application assertions or timeouts. The full market RFQ-to-receipt journey then passed on both viewports.

The audit also found that expiry needed a fresh database-clock check after source-lock waits; it now refreshes that clock after locking, and legacy hold guards use the same database clock. A real-lock regression waits past an offer deadline and verifies no order commits.

The first normal build hit the previously observed Turbopack CSS-worker exit before connection. Preserving the failed generated output and running a fresh default build outside the sandbox passed without changing app/build configuration or dependencies. Final normal and fixture results are separately recorded. Windows `NativeCommandError` wrappers in logs can label informational stderr even when the actual process exit is 0; the evidence records exit codes, not those wrappers as verdicts.

## Limitations, deferred work and verdict

Verdict: **PASS WITH CONDITIONS - LOCAL VERIFICATION**. T001-T007 software tasks are complete (7/7). No mandatory failed check is waived. Owner phase acceptance and hosted release remain separate under C1-C4. AC001 has domain, real database and browser evidence for unit conversion, expiry, matching, eligible unreserved stock and buyer visibility. AC002 has real transactional/concurrency/rollback/replay/role evidence plus the bilateral collection browser journey. The exit journey reconciles from RFQ through offer, order, measured pickup and receipt with one stock debit and no automatic duplicate bookkeeping. No consumer storefront or payment provider is implemented.

Release conditions to retain in the final conditional verdict:

| Condition | Owner | Required before |
|---|---|---|
| P16-C1 Final committed/published head hosted CI and owner closeout review | Engineering/owner | Hosted release acceptance; publication is separate from this commit request |
| P16-C2 Backed-up hosted cumulative migrations, complete provider provisioning, live current-session/application and restore verification, carrying P15-C2 | Infrastructure/privacy owners | Hosted institutional/market use; separately authorized rollout |
| P16-C3 Real business/shared-phone operational acceptance, retention/recovery policy and measured capacity | Product/institution/privacy owners | Farmer/business release |
| P16-C4 P15-C3/C4 and all inherited pilot/provider/expert/privacy/production conditions | Existing closeout owners | Their dependent release gates; none silently cleared |

Explicit implementation limits: KG produce only; labels match exactly without an invented grade ranking. Membership is not independent KYC and no delivery service is provided. Money recording is separate from the trade receipt; no wallet/provider funds move. One live offer per physical source, lists paginate at 50, resource selectors and matching candidates refuse above 50, collection history refuses above 100 revisions and source/reconstruction histories refuse above 10,000 rows. Matching totals are cached per product/grade/district within the consistent read transaction. These bounds fail explicitly rather than silently truncating an authoritative total; larger institutional capacity needs review under C3.

Market writes require online confirmation. Session-storage recovery is account/endpoint/scope specific; clearing storage, closing the tab or device loss may lose an uncertain review. If a successfully accepted offer disappears from availability after response loss, the original accept form may no longer be on that page: reconcile through authoritative Orders and buyer history before another request. The dropped-acceptance browser journey verifies one order and then completes pickup from that history. Reconcile with server order/receipt history before re-entering a lost request. No durable institutional offline queue or real-device durability is claimed. Quantity corrections after stock release are not silent receipt edits: preserve history and agree a new order for a physical stock change.

## Status-update evidence

Current status, roadmap, phase checklist, requirement traceability, Q25 decisions, affected architecture and the document review register are reconciled to completed observed checks. The Farm Master source extract and historical checkpoint bodies are preserved. New reports carry review metadata; the document inventory/link/source-preservation checks are evidence, not a claim that all older requirements have been implemented. The earlier Phase 16 partial reports remain historical and point to this closeout.


Final browser evidence distinction: the complete 278-test checkpoint preceded the final post-lock clock/farm-calendar checks, structural cooperative reversal guard and presentation cleanup. The final 507-test integration run (including both stock ledgers and the blocked-lock expiry regression), 1,532 unit/component tests, normal/fixture builds and focused desktop/mobile market journeys pass on the final affected code. The focused journey now deliberately drops the committed acceptance response, reloads and recovers exactly one order through history before pickup. No build configuration, timeout, application assertion or stock constraint was relaxed.

Visual audit: seller/buyer desktop/mobile captures are retained in the evidence folder. The final views use verified workspace names and source selectors, retain only meaningful order/receipt references, wrap long hashes and have no horizontal overflow. This is emulated-browser evidence, not real-phone or institutional acceptance.

Visual evidence: [seller desktop](evidence/phase16-closeout-2026-11-25/market-seller-desktop.png), [seller mobile](evidence/phase16-closeout-2026-11-25/market-seller-mobile.png), [buyer desktop](evidence/phase16-closeout-2026-11-25/market-buyer-desktop.png), [buyer mobile](evidence/phase16-closeout-2026-11-25/market-buyer-mobile.png).

Documentation checks PASS: 217 Markdown documents have review metadata; changed-document local links resolve, the source extract is unchanged and `git diff --check` exits 0. Three raw migration hashes match PostgreSQL applied history across all 32 migrations. [Document inventory](evidence/phase16-closeout-2026-11-25/document-validation.json); [migration/privilege catalog](evidence/phase16-closeout-2026-11-25/migration-history.json).

Archived console logs are decoded to UTF-8 with ANSI/trailing whitespace and blank EOF lines normalized; observed outcomes and exit statuses are preserved.

## Owner advancement request - 2026-11-29

The owner instructed "proceed with next phase" after this local conditional closeout. The current repository has Phase 16 committed locally at 356fd362d99a471cc4c862b56739c631e63ab6bc. This accepts the local software checkpoint for sequencing and starts Phase 17 preparatory work under D-P17-001. Remote origin/main was observed at Phase 15 commit 9bcb50835221a257112021ed34b4ba19c300da26; no Phase 16 hosted CI success is claimed. P16-C1's publication/CI and C2 through C4 remain. No push, hosted SQL, deployment or real payment authority is inferred. [Transition and Phase 17 pending decisions](phase-16-17-transition-2026-11-29.md).
