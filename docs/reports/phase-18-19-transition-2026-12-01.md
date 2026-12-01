# Phase 18 to 19 transition - 2026-12-01

<!-- MYFARM-STATUS-START -->
- Documentation review: REVIEWED - Phase 18 local checkpoint, source P0865-P0884, Phase 19 requirements and existing ownership/profile/financial boundaries.
- Implementation status: SUPERSEDED - Phase 19 software later verified locally at 7/7; see the [closeout](phase-19-closeout-2026-12-01.md).
- Last reviewed: 2026-12-01 (Africa/Nairobi).
- Related phase/task IDs: MYF-P19-T001; MYF-P19-R001; D-P19-001; Q29.
- Verified completed work: Authorization and requirements inspected; no complete task or acceptance criterion yet verified.
- Remaining work/blockers: Q29 approval before dependent partner/product/disclosure/application/acceptance work; inherited Phase 18 and earlier release conditions remain.
- Evidence/report links: [Phase 19](../phases/phase-19-financing-insurance.md); [Phase 18 closeout](phase-18-closeout-2026-12-01.md); [decisions](../DECISION-LOG.md).
<!-- MYFARM-STATUS-END -->

## Authorization and sequencing

The owner requested "proceed to next phase" on 2026-12-01 after Phase 18's 7/7 local software checkpoint. D-P19-001 authorizes starting Phase 19 and accepts that checkpoint for sequencing. It does not assert hosted CI, production readiness, real partner readiness, publication, or resolution of the earlier unexplained officer 503s. P18-C1 through C4 and inherited release conditions carry forward. Existing uncommitted Phase 18 work and the unrelated Phase 13 edit are preserved; no commit, push, hosted SQL or deployment is inferred.

Phase 19 explicitly requires: "Resolve affected policy before dependent tasks; do not invent rules." Q29 covers partners, contracts, disclosures, savings, insurance, disputes and regulatory review. Starting a phase does not select those policies. The concrete proposal below is pending owner approval; elapsed time or silence is not approval.

## Concrete Q29 proposal - approved in D-P19-002

The owner selected "Approve simulation defaults (Recommended)" in direct response to the combined Q29 question on 2026-12-01. The five defaults below are approved for local synthetic implementation. Real partner activation and the carried release conditions remain outside that approval.

1. **Local simulation first.** Build and verify the software only with a conspicuously labeled synthetic partner and synthetic offers on isolated test data. MyFarm does not lend, underwrite, bind insurance, approve real credit, move funds or hold savings. No real partner API, paid service or hosted activation is authorized by this proposal.
2. **Explicit capabilities.** Initially demonstrate only input-financing and crop-insurance examples. Equipment financing, seasonal loans, livestock insurance and savings remain visibly unavailable until separately reviewed support exists. A synthetic account or capability flag is not evidence of a licensed or vetted real institution. All live products remain unavailable pending actual partner responsibility, contract, disclosure, support/dispute and competent regulatory review.
3. **Separate owner consent to submit.** Reuse the current actual farm-owner guard and immutable Phase 18 profile. Submission requires a separate exact confirmation of the named signed-in synthetic recipient, frozen snapshot, selected field groups, purpose and current disclosure consent. A profile-sharing grant alone is not an application or permission to accept an offer. Recheck owner/recipient eligibility, fields, expiry and revocation on every future disclosure; revocation blocks new disclosures and unsent submissions, cannot recall existing copies, and never restores access through a replay. Existing record/audit retention applies.
4. **Exact, complete terms.** Every supported synthetic offer identifies its application, farmer account, farm, partner, version, immutable reviewed terms and expiry. Show the amounts/currency, all fees and relevant repayment or coverage/exclusion conditions before separate confirmation. Missing required disclosures block acceptance. Do not invent rates, approval, coverage or guarantees from examples. The partner supplies its explicit expiry; no default offer lifetime is selected. Accepting in this scope records simulated confirmation of the exact terms, not a real financial or insurance contract.
5. **Audited, retry-safe status.** Claim durable submission/acceptance intent and receipts atomically; partner calls occur outside database transactions. Unknown outcomes remain visible and do not imply approval or automatic resubmission with a new identity. Retries/events are deduplicated and bound to the same payload. Owner withdrawal of pending work and decline of an offer preserve history; accepted records are not silently undone. Support/escalation is recorded locally for the synthetic workflow, with real partner support obligations deferred until a reviewed contract exists. No automatic accounting, wallet, stock, repayment-history or insurance-coverage posting follows a simulated acceptance.

The alternative is to keep implementation at policy-independent preparation, or supply named real partners and reviewed contracts for a separately scoped integration. No existing connection or repository document establishes a reviewed real finance/insurance partner. This proposal does not create one.

## First independent increment and reuse

The initial T001 increment will validate and compare an offer-review binding: actor, tenant/farm, partner, application/offer identity, exact terms version/fingerprint and an explicit expiry against an explicit clock. It will reject altered identities, changed terms and exact-boundary expiry. Matching a binding is not authorization, verified partner status, disclosure consent, accepted terms or an application effect. Fingerprint comparison neither fetches nor verifies the underlying document; canonical document capture remains dependent work.

The code belongs in `src/modules/financing-insurance/contracts/` and `domain/`, with targeted Vitest tests. Reuse existing Zod, `idSchema` and `FoundationError`. The end-to-end review traces Phase 18 pages/API through EconomicProfileService, actual owner guards, scoped repository capture, immutable snapshots and current consent projection. Its consent is deliberately not repurposed as an automatic application grant. Existing command receipts, request limits, exact arithmetic, reviewed CommandForm and durable payment-attempt patterns are reuse candidates after Q29 approval.

No database, API, UI, provider adapter, new dependency or data disclosure is enabled by this increment. No migration is required or applied. Domain golden cases, targeted tests, lint, typecheck, boundaries, cumulative unit/component tests and a normal build will be recorded after execution. Integration/browser/provider checks do not yet apply to an unexposed pure binding helper; they remain mandatory for dependent services and full task/phase acceptance.
