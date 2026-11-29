# Phase 16 to 17 transition - 2026-11-29

<!-- MYFARM-STATUS-START -->
- Documentation review: REVIEWED - approved Phase 17 simulation, source boundaries, implementation, audit and final observed evidence.
- Implementation status: REFERENCE ONLY - Phase 17 software tasks locally verified; historical implementation statuses retained below.
- Last reviewed: 2026-11-30 (Africa/Nairobi).
- Related phase/task IDs: MYF-P17-T001 through T007; MYF-P17-AC001/AC002; D-P17-002/D-P17-003.
- Verified completed work: Approved simulation and immutable source journals; 1599 unit/component, 515 integration, 100 anonymous and 280 signed-in desktop/mobile checks pass; builds, recovery and drift pass.
- Remaining work/blockers: P17-C1 through C4; owner acceptance, hosted CI/rollout, real-provider/legal and inherited release gates remain separate.
- Evidence/report links: [Phase 17 closeout](phase-17-closeout-2026-11-29.md); [document review](phase-17-document-review-2026-11-29.md).
<!-- MYFARM-STATUS-END -->

## Observed checkpoint and authorization

The owner's instruction "proceed with next phase" on 2026-11-29 authorizes starting Phase 17 after the current Phase 16 local conditional closeout. The repository has already advanced beyond this conversation's earlier Phase 14 checkpoint: Phase 15 is owner-accepted and published, and Phase 16 is committed locally at `356fd36`. The working tree was clean and HEAD was one commit ahead of the locally known origin/main. A read-only remote check observed origin/main at 9bcb50835221a257112021ed34b4ba19c300da26; no Phase 16 CI result was verified. No push or hosted change was performed.

The Phase 16 report records 7/7 locally verified tasks, with P16-C1 through C4 carried forward. The advancement request accepts that local conditional software checkpoint for sequencing; it does not resolve its outstanding CI/publication, hosted rollout, operational or inherited release conditions. This report does not relabel Phase 16 as hosted-CI verified. No new commit/push, shared database application or deployment is inferred.

## First increment and reuse

T001 begins with strict, provider-independent evidence contracts and a pure assessment of payment, payout, settlement and refund observations. Reuse the existing UUID, positive money/currency schemas, exact four-place money arithmetic and FoundationError. A timeout, absent webhook/query result, failed verification or unknown provider status cannot imply success or failure. A verified terminal observation must match the expected adapter, operation, attempt, stable command identity, amount and currency; mismatches refuse assessment. Evidence assessment is not authentication, provider verification, an executable state transition or a financial posting.

Expected files: `src/modules/payments-wallet/contracts/provider.ts`, `domain/provider-observation.ts`, targeted unit tests, this transition and current project/roadmap/phase/decision/traceability metadata. No database migration, endpoint, UI, outbox worker, real provider, secret or new dependency is needed for this increment. T001 and full AC001 remain incomplete until affected policy and subsequent contracts are approved and verified.

## Q26 entry proposal - initially unapproved; simulation subsequently approved

Recommended first stage: a clearly labeled local simulation adapter with synthetic money only. Do not create a payment-provider account, use a live provider, hold or transfer customer funds, claim KYC/compliance, invent fees or settle actual trade obligations. Keep provider/custody/legal/KYC/region/fee decisions and official provider sandbox evidence as separate gates before live activation. A local simulation is not a provider sandbox or legal acceptance.

The alternative is to select a real provider and approved operating model now, then review current official provider terms, sandbox access, country/currency support, fees, KYC responsibilities and qualified custody/legal decisions before dependent implementation. Naming a provider alone does not approve handling customer funds.

## Q27 entry proposal - initially unapproved; simulation subsequently approved

Recommended journal design for the simulation stage:

1. Append-only balanced journals for each currency, with wallet pending and available accounts, provider-clearing and outgoing-reserved counterpart accounts. Derive all displayed balances from posted entries; no authoritative mutable balance. Do not combine currencies or invent exchange rates.
2. A payment observation alone does not create spendable value. A verified successful settlement of the exact confirmed obligation moves the seller's simulated pending value to available once. Pending value is not withdrawable. Partial settlements are out of the initial proposal; amount/currency mismatches require reconciliation.
3. A separately confirmed payout reserves available value atomically before dispatch. Verified success clears that reservation; verified failure appends compensation; timeout/missing/unknown evidence keeps it reserved until reconciliation. Never blindly resend an uncertain external payout under a new key.
4. Refunds link to an exact original settled payment, require current party/authority checks and available funds, cannot exceed the remaining refundable amount, and use the same reserve/success/failure/unknown discipline. No automatic fees, overdraft, lending, negative available value or provider chargeback handling is invented.
5. Every posting has stable business/event identities and a canonical payload digest. Duplicate identical events replay one receipt; changed payloads under an old identity conflict. Conflicting terminal facts require explicit reconciliation rather than last-write-wins. Corrections append linked compensating entries and retain originals.
6. Only currently authorized trade parties may initiate their own simulated payment or receive their own simulated seller balance; refunds require the current seller's explicit confirmation to the original payer. No organization ADMIN role gains global financial access. A buyer's initiation is not seller consent or proof of payment.
7. Trade receipts remain separate from accounting and provider evidence. Do not automatically duplicate farm revenue, institutional procurement/payment records or stock effects. Payment, payout and refund confirmation require a connection; no new browser payment queue or raw webhook-to-ledger route is implied.

This is an architecture/accounting proposal beyond the source's immutable-ledger minimum (ADR-08). It must be approved or revised before wallet/journal persistence, balances, posting or executable provider transitions. The chart, settlement timing, refund authority and supported initial scope are decisions, not implemented facts. Approval of this proposal does not resolve real provider/legal activation gates.

## Plan after decisions

Finish T001's approved intent/state/adapter/receipt contracts. Review the minimal Prisma schema and existing market/organization ownership boundaries before additive persistence. T002 implements current authorization, atomic intent/outbox/receipt writes and reconciliation; external provider work stays outside database transactions. T003 connects explicit online confirmation/status/recovery views. T004-T006 implement the separately approved immutable journal projection and acceptance. T007 runs cumulative security/integrity, isolated migration/restore, integration and desktop/mobile checks and issues an honest verdict. No task is counted complete from a file or proposal alone.

Primary risks: forged or reordered provider evidence, duplicate dispatch/posting, uncertain external outcomes, stale permissions, double spending, refund overpayment, currency/rounding mistakes and duplicate earlier-phase accounting. Tests must cover these at their actual service/database boundary, not just with pure unit fixtures.

## Verification

The new increment passes its checks, with observed exit 0 results retained in [verification records](evidence/phase17-start-2026-11-29/verification.json).

| Command | Result |
|---|---|
| node node_modules/vitest/vitest.mjs run --project unit tests/unit/payment-provider-observation.test.ts tests/unit/mvp-scope.test.ts --maxWorkers=1 | PASS, 38 tests (34 new + 4 existing scope guards) |
| npm.cmd run lint | PASS |
| npm.cmd run typecheck | PASS |
| npm.cmd run check:boundaries | PASS |
| npm.cmd test -- --maxWorkers=2 | PASS, 1566 unit/component tests |
| npm.cmd run build | PASS, normal production build |

The initial focused attempt passed the 34 new cases but timed out in the existing whole-source secret scan; the unchanged guard passed on rerun. No assertion, timeout, dependency or scope guard was relaxed. The first normal build and its outside-sandbox retry failed with the previously recorded Turbopack CSS-worker exit before connection. After preserving the generated .next directory inside the workspace cache, the clean default build outside the sandbox passed. This is an observed recovery, not a proven root-cause diagnosis; no source, dependency, build configuration or timeout changed. Both failed logs are retained alongside the successful build. Tests cover all four operation kinds, verified success/failure/unknown, timeout/missing event/provider outage, unverified evidence, exact adapter/operation/attempt/command/amount/currency binding, canonical IDs/currency/amounts, precision limits and rejected authority claims. These pure tests do not prove provider authenticity, server authorization, database idempotency, journal conservation or external settlement. Existing Phase 16 results remain historical. Integration, browser, migration and provider checks are NOT RUN for this pure increment because it enables no persisted service, route, screen or provider. They remain mandatory before the dependent functionality is accepted. No Phase 17 task or full acceptance criterion is marked complete.

## Completion and commit instruction - 2026-11-29

The owner requested "complete T001 - T007, commit after" (D-P17-002). This authorizes the completed implementation commit after verification. Q26/Q27 remain pending: one combined decision request covers the existing local-simulation and balanced-journal proposals above. The eventual commit must not describe incomplete or unverified tasks as complete. No push or shared/hosted application is requested.

The additional implementation review traced current market commands through MarketService, the market repository, authorizeSide, seller/ownerFarm and cooperative member checks. Orders and collection revisions retain their own exact price/currency and issued receipt hash. A financial intent must bind an exact confirmed receipt/value; later commercial revisions cannot silently rewrite financial history. Source relationships must be resolved through the authorized order, not trusted client tenant/owner claims.

Personal farm ownership and cooperative MANAGER/BUYER roles remain distinct authorization paths. Current rights must be rechecked after locks and on receipt replays. Existing CooperativeEntry PAYMENT and farm accounting payments are bookkeeping records; reusing them as provider settlement or wallet authority would confuse separate effects. Reuse their exact arithmetic and reviewed command/audit patterns, not their financial meaning. The existing 32-migration chain includes market orders/collections and source links; it contains no implemented Phase 17 provider/wallet journal.

After the required decision, the affected implementation remains scoped to payments-wallet contracts/domain/application/infrastructure, its route/page/components, minimal additive Prisma/provider artifacts, current market/workspace navigation, scoped export where needed, and corresponding tests/CI/evidence. No new dependency has been justified. The database review must cover composite ownership links, append-only journals/entries, per-currency conservation, stable intent/event/receipt keys, atomic reserve/post/compensate operations and current-authority locks. Provider dispatch belongs outside database transactions with durable recovery. Runtime and browser privileges require their own isolated tests before enabling routes.

This follow-up changes documentation only. The preceding 1,566-test/build results remain the last observed code verification; they are not represented as newly rerun here. No schema, provider, posting service, route or UI has been enabled while the combined decision is pending.

## Owner approval and implementation - 2026-11-29

The owner answered "approved" to the combined Q26/Q27 decision request. D-P17-003 approves the local simulation and balanced journal rules described above. Earlier pending-decision statements in this report describe their historical checkpoint. Real provider selection, credentials, custody/legal/KYC review, actual funds, fees and hosted activation remain outside this approval. The completed task evidence and current implementation are recorded in the [Phase 17 closeout](phase-17-closeout-2026-11-29.md).
