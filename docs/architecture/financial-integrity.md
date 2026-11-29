# Financial and inventory integrity

<!-- MYFARM-STATUS-START -->
- Documentation review: REVIEWED - approved Phase 17 simulation, source boundaries, implementation, audit and final observed evidence.
- Implementation status: REFERENCE ONLY - Phase 17 software tasks locally verified; historical implementation statuses retained below.
- Last reviewed: 2026-11-30 (Africa/Nairobi).
- Related phase/task IDs: MYF-P17-T001 through T007; MYF-P17-AC001/AC002; D-P17-002/D-P17-003.
- Verified completed work: Approved simulation and immutable source journals; 1599 unit/component, 515 integration, 100 anonymous and 280 signed-in desktop/mobile checks pass; builds, recovery and drift pass.
- Remaining work/blockers: P17-C1 through C4; owner acceptance, hosted CI/rollout, real-provider/legal and inherited release gates remain separate.
- Evidence/report links: [Phase 17 closeout](../reports/phase-17-closeout-2026-11-29.md); [document review](../reports/phase-17-document-review-2026-11-29.md).
<!-- MYFARM-STATUS-END -->

All authoritative money/quantity calculations are deterministic application/domain services. AI may explain returned values; it cannot invent balances, recognize revenue or post financial entries. Money uses exact decimals plus currency, explicit rounding and approved basis (Q09). Do not aggregate currencies or confuse household consumption, transfers and income.

## Accounting proposals requiring decisions

Choose cash/accrual basis, direct-cost allocation, shared overhead/depreciation/finance timing, corrections, tax scope, currency precision and reporting periods before authoritative reports. Source defines gross margin = revenue − direct costs; later net farm income = gross margin − overhead − depreciation − finance costs. Phase 8 source “Farm Profit” alone is insufficient to claim net income.

Expense/income belongs to owned farm; plot/enterprise/season/activity links optional and scope-consistent. Category/provider-method changes do not rewrite historical meaning. Posted records are corrected with linked reversal/replacement plus reason/audit; draft editing policy separate.

Example proposed accrual: sale UGX 200,000, collection 80,000 → receivable 120,000; collection is settlement, not another 80,000 revenue. Cash-basis view differs and must label recognition method. Cash expense UGX 150,000 fertilizer linked to maize season counts once whether recorded via task, purchase, voice or offline replay. Activity cost references source expense.

## Stock/flock invariants

Balance(item/location)=sum approved quantityDelta in compatible base unit. Harvest 2,400−sales 1,600−loss 150=stored 650 kg. Separate ledger fixture 2,400−1,000−200−50=1,150 kg. Never combine source examples.

Transfer appends paired out/in movements atomically; quantities conserved. Source event uniqueness prevents double harvest/sale. Negative stock prohibited unless explicitly approved by item/workflow policy. Concurrent sale enforcement uses locked/serializable transaction plus bounded retry, not prior UI balance check.

Poultry: opening100+purchase20−mortality5−sale10=closing105. Eggs/feed/medication quantities use independent types/units; no bird double decrement between production and stock modules. Mortality denominator/window is Q17. Inventory value needs approved costing method (Q12); until then unavailable, not invented average or zero.

## Future wallet/settlement

Phase 17 source requires immutable LedgerEntry and derived balance. **Proposal:** balanced journals per currency, append-only posted debit/credit entries, unique provider event and business posting keys. A sale credit100,000 and withdrawal20,000 yields wallet80,000; journal counterpart accounts prevent unbalanced value creation. Distinguish pending/available/settled funds and fees. No assumption that MyFarm may hold customer funds.

Webhook authenticity, duplicate/reordered events, provider timeout, refund/reversal and payout concurrency need explicit state machine. Persist intent before provider call with stable key; verified event processing and journal/audit/receipt are atomic. DB cannot atomically commit external provider action: reconcile unknown states before retrying payout.

Dashboard/profiles are rebuildable snapshots with as-of sequence/formula/basis/coverage. Golden tests, ledger rebuild, reconciliation, replay, scope, decimals/zero/missing/unit/currency and real concurrent stock/money writes are mandatory. [DB](database-architecture.md), [payments phase](../phases/phase-17-payments-wallet.md), [analytics](../phases/phase-08-analytics-profitability.md) and [decisions](../DECISION-LOG.md) retain unresolved policy.

## Phase 4 implementation (2026-10-26)

Implemented locally under D-P04-002–010: exact numeric(20,4) money per ISO currency (never combined or converted), accrual default with a labelled cash view, one revenue/cost event per sale/purchase, payments that only settle derived balances, append-only reversals, and deterministic enterprise gross margin and money summaries. Net farm income, tax and FX remain out of scope. [Closeout](../reports/phase-04-closeout-2026-10-26.md).

## Phase 5 implementation and audit - 2026-10-29

Stock-linked crop/egg/bird sales post their one stock effect and one sale atomically, reusing the accounting transaction writer. Payments do not add revenue or stock effects. Independent accounting reversal of linked sales is rejected; coordinated stock reversal first requires posted payments to be reversed, appends opposite stock entries and preserves originals. KG and whole bird/egg quantities remain exact; effective-date stock cannot be negative. Inventory valuation stays unavailable until Phase 8. [Audit and required hosted gate](../reports/phase-05-closeout-2026-10-29.md). Phase 5 closure is pending T013/hosted CI.

Final Phase 5 audit: T001-T013 and the hosted quality workflow pass at f999449 ([run](https://github.com/WilsoftTech/MyFarm/actions/runs/40783651036)); [closeout](../reports/phase-05-closeout-2026-10-29.md). This supersedes the earlier pending-CI checkpoint, without claiming hosted Supabase application or later-phase implementation.

Phase 6 activities link to an existing posted expense or purchase and store no money, so only the accounting record counts in totals and reversals show on the activity (D-P06-005). No activity command creates or changes an accounting record. Final Phase 6 audit: [hosted run 41524090703](https://github.com/WilsoftTech/MyFarm/actions/runs/41524090703); [closeout](../reports/phase-06-closeout-2026-11-03.md).

Offline money entries go through the existing accounting service, so a lost response or retry creates one record, proved under racing retries on real PostgreSQL. Offline sale stays online-only because stock cannot be guaranteed offline. [Closeout](../reports/phase-07-closeout-2026-11-03.md).


## Phase 15 organization implementation - 2026-11-24

Organization procurement uses the existing exact four-place money and six-place quantity helpers. Price multiplication rounds half up once; overflows, mixed currencies, fractional birds/eggs, overpayment and negative effective-date stock are refused. One organization lot creates one acquisition entry, receipt and audit atomically. Store transfers and their reversals conserve quantity; payments never create stock/revenue. Reverse payments before reversing procurement. The organization ledger records its own accepted produce; no farmer stock/accounting deduction occurs and no provider payment is executed. [Implementation, verification and release limits](../reports/phase-15-closeout-2026-11-24.md).


## Phase 16 market implementation - 2026-11-25

Acceptance reserves exact KG quantities for 24 hours, respecting both confirmed source stock and unfilled demand. The market coordinator acquires sorted institutional locks, then the existing farm item lock; old stock mutations never acquire the market coordinator and inspect holds while holding their own source lock. Existing losses, sales, transfers, adjustments and reversals cannot deplete held stock. Current and future closing balances must support a present hold. Proposed/disputed collection retains its hold past the deadline. Two current, distinct parties confirm one exact measurement before a linked append-only stock movement and immutable receipt are issued atomically. Existing unilateral stock reversal cannot undo that trade. Corrections append receipt revisions, retain originals and keep the collected stock quantity unchanged; a changed quantity needs a newly agreed order. Trade value reuses exact quantity/money arithmetic and one half-up rounding. Market stock release does not automatically post duplicate financial entries or move funds. [Verified scope and release conditions](../reports/phase-16-closeout-2026-11-25.md).

## Phase 17 preparatory evidence contracts - 2026-11-29

T001 starts with pure provider-evidence assessment using the existing exact four-place money/currency schemas. Unknown, missing, timed-out or unverified observations remain pending; terminal observations must match the expected operation, attempt, command, adapter, amount and currency. This function is not authentication or provider verification and performs no financial posting. Q26 and Q27, including ADR-08's proposed balanced wallet journal, remain unapproved before dependent persistence or executable transitions. [Transition, proposals and observed checks](../reports/phase-16-17-transition-2026-11-29.md).

## Approved Phase 17 simulation journal - 2026-11-29

D-P17-003 subsequently approves the simulation subset of Q26/Q27 and ADR-08's balanced journal proposal. `PaymentOperation` represents PAYMENT, SETTLEMENT, PAYOUT and REFUND, with immutable attempt/command identities and appended provider observations. Attempts move once from pending to a terminal result; retries create new attempts, while commands mark completion without changing their payload. The seven-table implementation has no mutable wallet balance. Exact numeric(20,4) signed entries are balanced within one currency and one wallet; pending, available and reserved buckets cannot be negative. This is synthetic money only.

| Operation | Source bucket | Destination bucket | When |
|---|---|---|---|
| Payment | Clearing | Pending | Matching trusted synthetic success |
| Settlement | Pending | Available | Matching successful settlement |
| Withdrawal/refund reserve | Available | Reserved | Durable intent, before adapter dispatch |
| Withdrawal/refund success | Reserved | Clearing | Matching trusted success |
| Withdrawal/refund failure | Reserved | Available | Matching trusted failure, linked compensation |

An uncertain result keeps its intent and reservation; it is reconciled against the same latest attempt, rather than retried as a new payment. Explicit retry requires verified failure and creates a new attempt. Per-wallet locks serialize spend and refund-cap checks; deferred SQL constraints verify complete balanced postings at commit. The first payment and market receipt corrections share an order row lock, freezing the exact jointly issued receipt against races. Refunds retain their original payment and payer, require seller ownership/management and successful settlement, and cannot exceed available funds or the original amount less pending/successful refunds. No automatic earlier-phase bookkeeping entry or stock movement is generated.

Browser SQL roles have no grants. The established shared backend role has narrowly granted workflow updates and append-only financial history; current end-user authorization remains mandatory in the application, including replay and post-dispatch checks. Owner-only wallet export excludes other actors, raw provider evidence and command bodies. Reads refuse reconstruction above 10,000 entries rather than returning a partial balance. Online confirmation and tab-scoped exact review recovery reuse the cooperative form; no offline provider verification or durable background worker is claimed. [Verification, recovery and remaining release gates](../reports/phase-17-closeout-2026-11-29.md).
