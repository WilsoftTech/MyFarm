# Phase 17 payments and wallet closeout - 2026-11-29 to 2026-11-30

<!-- MYFARM-STATUS-START -->
- Documentation review: REVIEWED - approved Phase 17 simulation, source boundaries, implementation, audit and final observed evidence.
- Implementation status: COMPLETED - 100% (7/7 software tasks), PASS WITH CONDITIONS - LOCAL VERIFICATION.
- Last reviewed: 2026-11-30 (Africa/Nairobi).
- Related phase/task IDs: MYF-P17-T001 through T007; MYF-P17-AC001/AC002; D-P17-002/D-P17-003.
- Verified completed work: Approved simulation and immutable source journals; 1599 unit/component, 515 integration, 100 anonymous and 280 signed-in desktop/mobile checks pass; builds, recovery and drift pass.
- Remaining work/blockers: P17-C1 through C4; owner acceptance, hosted CI/rollout, real-provider/legal and inherited release gates remain separate.
- Evidence/report links: [Phase 17 closeout](phase-17-closeout-2026-11-29.md); [document review](phase-17-document-review-2026-11-29.md).
<!-- MYFARM-STATUS-END -->

## Phase identity and implementation scope

Phase 17, Payments and Farmer Wallet Ledger, 2026-11-29 (Africa/Nairobi), engineering-agent review on local Windows/Node/PostgreSQL 17. The base is locally committed Phase 16 `356fd362d99a471cc4c862b56739c631e63ab6bc`. D-P17-002 requests all seven tasks and their commit; D-P17-003 explicitly approves the Q26/Q27 simulation and balanced journal proposals. The owner accepted the Phase 16 local conditional checkpoint for sequencing. Its unpublished CI/hosted/release conditions remain inherited.

This implementation is a conspicuously labeled local simulation using synthetic money. It does not select or authenticate a real payment provider, hold funds, perform KYC, establish legal/custody compliance or activate financial services. PAYMENT, SETTLEMENT, PAYOUT and REFUND are kinds of a shared `PaymentOperation`, with immutable source identities and histories. Existing farm and organization bookkeeping retains its separate meaning; simulated payments never generate duplicate revenue, procurement or stock effects.

| Task | Delivered capability and acceptance evidence |
|---|---|
| T001 | Strict public commands and trusted observation contracts; exact amount/currency/attempt binding; approved minimal additive schema. Timeout, missing event, unknown and unverified outcomes remain pending. |
| T002 | Current farm owner or organization MANAGER/BUYER scope; durable attempt before adapter dispatch outside the transaction; server-derived seller/payer/receipt; reconciliation and verified-failure retry. Real PostgreSQL tests cover proof mismatch, response interruption, replay and current-access revocation. |
| T003 | Private payment workspace, synthetic scenarios, exact separate review/confirmation, operation history and uncertainty recovery. Desktop/mobile journeys cover timeout, settlement, withdrawals, compensation and failed refunds. |
| T004 | Exact balanced journal rules with pending/available/reserved/clearing buckets. Domain golden answer is 100,000 minus 20,000 equals 80,000; precision, overflow, corrupt/mixed/duplicate histories and pending-only spend are rejected. |
| T005 | Per-wallet transactional reservations, one financial effect per attempt/stage, linked failure compensation, settlement-before-availability, aggregate original-payment refund cap and current-authority replay. Deferred SQL constraints reject incomplete/unbalanced postings. |
| T006 | Derived balances and latest 50 immutable entries, owner-only source export, clear online requirements and exact tab recovery. Concurrent withdrawals/refunds and the visible golden balance are verified. |
| T007 | Security/concurrency/export audit and remediation, cumulative checks, actual active-reservation dump/restore, migration integrity, documentation reconciliation and justified verdict. Final evidence table below controls completion. |

## Changes and migrations

`src/modules/payments-wallet/` separates contracts, deterministic domain rules, authenticated application service and PostgreSQL/adapter infrastructure. `/api/v1/payments` and `/payments` reuse the session guard, same-origin command parser, private responses, existing SAVE request limit, UI primitives and cooperative `CommandForm`. The form canonicalizes strict payment payloads both before first send and on tab recovery. Workspace/farm links expose the simulation. No dependency was added, removed or upgraded.

Reuse includes four-place BigInt money, exact procurement totals, existing cooperative membership and farm ownership checks, audit receipts, export catalog/streaming and the installed Vitest/RTL/Playwright stack. Farm exports include all seven financial source tables, excluding raw command/evidence bodies and foreign actor identities. Financial files require the current actual farm owner; general farm membership alone does not grant wallet access.

Applied only to the existing synthetic local container `myfarm-p16-20261125`, loopback port 55486, database `myfarm_phase01_test`:

1. `20261129000100_simulation_payments`: seven tables (`PaymentWallet`, `PaymentOperation`, `PaymentAttempt`, `PaymentCommand`, `PaymentProviderEvent`, `WalletJournal`, `WalletEntry`), composite wallet/currency/operation links, positive finite money, unique order/collection/settlement and attempt/stage keys, RLS, deferred balanced/complete-posting constraints and wallet locks.
2. `20261129000200_payment_receipt_required`: additive explicit non-null check for a PAYMENT receipt hash, correcting SQL CHECK's nullable expression semantics without editing the already applied migration.

`supabase/policies/payments-wallet-runtime.sql` is ordered before browser-role lockdown. Browser/PUBLIC grants are revoked; runtime financial/evidence records allow INSERT and SELECT, with narrowly granted updates only for operation/attempt lifecycle and command completion. Immutable source amounts, receipt/payer/wallet identity and journal entries have no runtime UPDATE/DELETE privileges. The established shared backend role is not a per-end-user database identity; application scope checks remain the primary caller authorization boundary.

The first payment and market correction share an order row lock. A payment freezes the exact issued collection hash and amount; later corrections use a linked refund and a newly agreed order. Rollout must install migrations/policies before application routes and upgrade all market writers together so an older writer cannot bypass the receipt freeze. No hosted SQL, push or deployment was performed. No Dexie/service-worker/outbox schema changed.

Recovery uses an actual whole synthetic database `pg_dump`/`pg_restore` into a uniquely named, guarded disposable database while an uncertain payout reservation exists. All seven source-table rows, applied migration checksums, RLS flags and browser/runtime SELECT grants are compared after restore; runtime history deletion is also refused. Only the verified temporary restore database is dropped. The original active reservation remains available for reconciliation. Rollback of a future rollout requires a consistent verified backup and coordinated write maintenance; there is no destructive down migration or historical financial rewrite.

## Security and integrity audit

- Every command and replay checks current account and source ownership/membership. Post-dispatch application rechecks permissions; a revoked actor cannot finalize an already reserved operation. Restoring valid access recovers the same durable attempt without reserving twice.
- Buyer organization and seller wallet derive from the authorized confirmed trade; client actor, tenant and verification claims are not accepted. Buyers see their own payment/refund operations without seller balances. Organization farmers/agents and global administrators do not inherit manager wallet access.
- Trusted synthetic evidence must match adapter, operation, attempt, original command, amount and currency. Changed evidence for one event key, stale attempts and contradictory terminal observations cannot post. Lost dispatch/application responses recover the stable attempt; uncertain results require reconciliation, while verified failure permits an explicit new attempt.
- A successful payment credits pending value; only verified settlement makes it available. Outgoing intents reserve available value before dispatch. Unknown results keep the reserve, verified failure appends a reserve-linked compensation, and verified success appends completion. No fees or overdraft are implemented.
- Wallet locks serialize source reconstruction, reservations and refund caps. Pending/successful refunds count against the original settled payment; failed refunds release their capacity. Original payer/payment identity remains immutable. Every journal has two exact opposite entries in one currency, and non-clearing buckets cannot be negative.
- Audit findings fixed: nullable receipt-hash SQL CHECK; overly broad farm export visibility; race between payment creation and receipt correction. Each has constraint, role/export or real concurrent-write verification. Initial fixture cleanup and invalid test-role errors were corrected; assertions, timeouts and financial checks were not weakened.
- Browser fixture isolation was verified explicitly: the payment journey initially retained its temporary inventory/crop parents, blocking subsequent poultry setup. Its teardown now removes only its recorded stock-adjustment/operation/item/store/cycle/enterprise/season/plot graph in dependency order. The payment case followed immediately by all eight poultry cases passes (9/9); the cumulative desktop/mobile run uses this corrected fixture.
- Browser controls retain exact review and request ID through a lost response/reload, block offline confirmation and require separate confirmation. Private replies are no-store; same-origin and anonymous denials are tested. No credentials, raw financial records or provider secrets are logged.

## Tests and quality evidence

All following commands completed with exit 0 on final local code. npm.cmd is the Windows npm launcher. PostgreSQL suites and browser fixtures were run sequentially for the final evidence. [Verification manifest](evidence/phase17-closeout-2026-11-29/verification.json).

| Command/suite | Result | Evidence |
|---|---|---|
| npm.cmd run lint | PASS | Manifest, exit 0 |
| npm.cmd run typecheck | PASS | Manifest, exit 0; strict TypeScript |
| npm.cmd run check:boundaries | PASS | Manifest, exit 0 |
| npm.cmd test | PASS, 1599 tests / 99 files | Manifest; 19 new strict command cases, 34 observation, 11 journal, 3 recovery component cases |
| npm.cmd run test:integration (TZ=Africa/Nairobi) | PASS, 515 tests / 46 files | [Isolated full suite](evidence/phase17-closeout-2026-11-29/integration-isolated.log) |
| Focused payment, market and farm-export integration (Africa/Nairobi) | PASS, 37 tests | [Focused final checks](evidence/phase17-closeout-2026-11-29/final-targeted-pass.log) |
| npm.cmd run build, normal configuration | PASS | [Normal build](evidence/phase17-closeout-2026-11-29/build-normal.log) |
| npm.cmd run build, signed-in local fixture configuration | PASS | [Fixture build](evidence/phase17-closeout-2026-11-29/build-fixture.log) |
| npm.cmd run test:e2e | PASS, 100 checks, desktop/mobile | [Anonymous suite](evidence/phase17-closeout-2026-11-29/anonymous.log) |
| npm.cmd run test:e2e -- --config playwright.production.config.ts | PASS, 280 checks, desktop/mobile | [Isolated signed-in suite](evidence/phase17-closeout-2026-11-29/browser-isolated.log) |
| Actual active-wallet pg_dump/pg_restore | PASS, all seven source tables and reservation/security preserved | [Recovery](evidence/phase17-closeout-2026-11-29/recovery.log) |
| Prisma migrate diff --exit-code | PASS, no difference | [Drift](evidence/phase17-closeout-2026-11-29/drift.log) |
| Applied migration/source raw byte checksums | PASS, all 34 match | [Integrity](evidence/phase17-closeout-2026-11-29/migration-integrity.json) |
| npm.cmd audit --omit=dev --json | PASS, 0 vulnerabilities | Manifest |
| actionlint quality.yml | PASS | Manifest |

The first full integration/browser runs overlapped on one database. Existing global record-count and public matching-supply assertions were contaminated; no production assertion or calculation was changed. The browser run was stopped, its recorded synthetic graph was removed with guarded existing teardown SQL, and both suites were rerun sequentially to completion. The earlier integration module snapshot also reproduced the receipt correction/payment race; the shared row lock fixes it. Cooperative test fixture failures omitted the required version increment and attempted prohibited terminal reactivation; the final fixture uses the existing version/revocation rules. A later isolated browser attempt exposed temporary payment-seed inventory retained before poultry setup. Its own dependency-ordered teardown was corrected and the payment-plus-poultry regression passes 9/9 before the final cumulative rerun. Failed/stopped logs remain in the evidence manifest alongside the passing isolated runs. No timeout, dependency, business assertion or integrity check was relaxed.

Visual review of [desktop](evidence/phase17-closeout-2026-11-29/payments-desktop.png) and [mobile](evidence/phase17-closeout-2026-11-29/payments-mobile.png) captures confirms conspicuous simulation labels, exact wallet buckets, working review controls and wrapped references; viewport overflow assertions pass. This is browser emulation, not real-phone/field acceptance. Hosted CI, hosted migrations/deployment, real-provider sandbox/authenticity/legal/KYC and real-device acceptance are **NOT RUN**, outside the approved simulation and retained as conditions. Primary database guidance reviewed: [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [Supabase changes](https://supabase.com/changelog.md), and [PostgreSQL constraint triggers](https://www.postgresql.org/docs/current/sql-createtrigger.html). No SDK or package version was changed.

## Limitations, deferred work and verdict

Verdict: **PASS WITH CONDITIONS - LOCAL VERIFICATION**, all seven software tasks (7/7, 100%) and scoped AC001/AC002 pass. Owner phase acceptance and external activation are not inferred. The following are release conditions, not claims of completed external work:

| Condition | Owner / due gate | Required evidence |
|---|---|---|
| P17-C1 | Repository owner, before phase acceptance/publication | Review the completed local scope and final commit; publish and verify hosted CI if desired. Phase 16 publication/CI is still unverified. |
| P17-C2 | Owner and financial/legal/provider reviewers, before any real funds or live-provider activation | Select provider/regions; approve custody, legal/KYC, fees/chargebacks and settlement contracts; implement actual authenticated verification and durable provider dispatch/reconciliation; pass that provider's sandbox and operational acceptance. Separate synthetic histories from any live ledger; never promote simulated value into real balances. Local simulation is the only approved executable adapter. |
| P17-C3 | Operator, before any hosted rollout | Back up and rehearse restore of the actual target; apply additive migrations and all ordered policies under coordinated maintenance; verify hosted drift, grants, mixed-writer prevention and application journeys. Local migration/recovery does not establish hosted readiness. |
| P17-C4 | Owner/operator and real users, before live release | Retain all Phase 16/earlier conditions, including operational support, genuine institutional consent/acceptance, expert/field evidence and real-device/offline storage recovery. No inherited gate is silently waived. |

Balances are rebuilt from at most 10,000 entries per wallet and the workspace supports at most 50 currencies/eligible unpaid receipts; exceeding those bounds refuses the view rather than truncating authoritative totals. Operations paginate and entry history is explicitly latest 50. A future reviewed projection/export scale change is needed beyond these bounds. Tab storage may be cleared or evicted; users must check server history before creating a replacement request. There is no financial offline queue, background reconciliation worker, automated real-provider retry or real-device durability claim.

AC001 applies to trusted synthetic evidence only; real webhook authenticity remains P17-C2. AC002 is exact immutable-source reconciliation in the approved simulation. The proposed live provider/legal gate is retained before activation, rather than represented as satisfied by a fake adapter. No Phase 18 work is started or authorized by this closeout.

## Status-update evidence

Current phase task checklist, status/roadmap, requirement traceability, approved decisions and affected financial architecture are reconciled to final observed results. Historical checkpoints and authoritative Farm Master source bytes are retained. The document register records affected-content review separately from metadata/title/status inventory; it does not revalidate every earlier implementation or complete later tasks.

Final review found an unrelated worktree edit in `docs/phases/phase-13-weather-intelligence.md`, including trailing whitespace. It is preserved unchanged and excluded from this Phase 17 commit and changed-document link scope. Whitespace review applies to the staged Phase 17 changes; the entire working tree is not represented as clean.

## Owner advancement request - 2026-11-30

After commit bcc7538, the owner requested "proceed with next milestone". D-P18-001 starts Phase 18 and accepts this local software checkpoint for sequencing. Publication/hosted CI, live-provider/legal activation, hosted rollout and inherited conditions remain unverified; no additional Git publication or external activation is inferred. [Phase 18 transition and pending Q28 proposal](phase-17-18-transition-2026-11-30.md).
