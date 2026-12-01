# Phase 18 Farmer Economic Profile

<!-- MYFARM-STATUS-START -->
- Documentation review: REVIEWED - Phase 18 approved scope, implementation, security, migration and final local acceptance evidence.
- Implementation status: COMPLETED - 7/7 software tasks, 100%; PASS WITH CONDITIONS - LOCAL VERIFICATION.
- Last reviewed: 2026-12-01 (Africa/Nairobi).
- Related phase/task IDs: MYF-P18-T001 through T007; MYF-P18-R001/R002; D-P18-002/D-P18-003.
- Verified completed work: 1638 unit/component, 525 integration, 13 final non-UTC, 104 anonymous and 282 signed-in desktop/mobile cases; normal/fixture builds, zero drift, 35 migration checksums and actual recovery pass.
- Remaining work/blockers: P18-C1 through C4 and inherited release conditions; no commit/push, hosted rollout or Phase 19 authorization.
- Evidence/report links: [Phase 18 closeout](../reports/phase-18-closeout-2026-12-01.md); [document review](../reports/phase-18-document-review-2026-12-01.md).
<!-- MYFARM-STATUS-END -->

Status: **COMPLETED - 7/7 software tasks, 100%**, 2026-12-01; **PASS WITH CONDITIONS - LOCAL VERIFICATION** under D-P18-002. Q28 defaults are approved. Both scoped ACs pass; owner acceptance and P18-C1 through C4 remain. [Closeout](../reports/phase-18-closeout-2026-12-01.md).

## A. Phase Overview

Purpose/business problem: Summarize recorded economic history for explicitly consented sharing.

Target users: Farmers/authorized financial partners. Expected outcomes: K's observable criteria. Classification: Post-MVP.

## B. Source Requirements

Source: P0835–P0863 in [complete extract](../reports/source-extract.md). Examples are illustrative. Exclusions: later-phase features and unapproved partner/provider activation. D-P18-002 supersedes the original documentation-only preparation boundary with explicit implementation authorization. No universal credit score. Missing repayment history unknown. Revocation stops future access, cannot recall existing copies.

Q28 defaults are approved in D-P18-002. Three completed calendar years plus current year to date, explicitly unknown unverified history, exact existing formulas and named-recipient field/purpose consent with expiry within 30 days govern the implemented scope. Cumulative verification and T007 pass locally; real financial-partner capability and hosted/owner/release gates remain outside this checkpoint.

| Requirement | Source | Capability |
|---|---|---|
| MYF-P18-R001 | P0837–P0854 | Profile years operating, seasons, annual revenue, margin, yield, transaction/repayment history, production consistency. |
| MYF-P18-R002 | P0855–P0863 | Explicit consent for SACCO/bank/input/equipment financier/insurance interaction; call Farm Economic Profile. |

## C. Dependencies

Prerequisite phases: Phase 17 exit gate plus cumulative earlier gates.

Database inputs: earlier owned registry/production/transaction entities actually needed plus F proposals. Phase 0 is evidence documents only. Services: BuildEconomicProfile, AssessCoverage, GrantProfileConsent, ShareProfile, RevokeShare. Infrastructure: authenticated Next.js, isolated PostgreSQL/Supabase, private object storage; Dexie/PWA sync from Phase 7.

Integrations: approved auth/persistence/provider adapters; use fakes before reviewed provider contracts. [Cross-phase matrix](../MASTER-IMPLEMENTATION-ROADMAP.md) records forward extension points. Stable IDs, tenant context and version fields precede sync/institutional features. No new infrastructure without measured need.

## D. Functional Requirements

### MYF-P18-R001

User story: as an authorized user named in A, I need this capability: Profile years operating, seasons, annual revenue, margin, yield, transaction/repayment history, production consistency. Business rules, validation and interaction: Example values not seeded as facts; missing/incomplete history clearly labeled.

### MYF-P18-R002

User story: as an authorized user named in A, I need this capability: Explicit consent for SACCO/bank/input/equipment financier/insurance interaction; call Farm Economic Profile. Business rules, validation and interaction: Recipient sees approved fields only until expiry; revoke denies future fetch.

Permissions: active farm membership or explicit organization/assignment/share grant; read/write/export separate; corrections and settlement require approved reviewer role. Admin has no automatic farm-data access.

## E. Technical Architecture

Proposed module: src/modules/economic-profile/ with contracts/, domain/, application/, infrastructure/. src/app/api/v1/ route handlers authenticate/validate then call services. Clients collect input/display; server owns authorization, authoritative computation and commits.

Services: BuildEconomicProfile, AssessCoverage, GrantProfileConsent, ShareProfile, RevokeShare. Flow: intent → schema → current authorization → domain rules → transaction/repository → audit/receipt → scoped DTO. Projections rebuild from source histories. External network calls stay outside DB transactions.

Offline: see [sync](../architecture/offline-sync-architecture.md); Phases 1–6 prepare commands/IDs, full behavior Phase 7. Offline records remain pending until server acknowledgement. Provider/partner verification cannot be claimed offline. Operator cache shows as-of or explicitly requires network.

## F. Database Design

**Approved additive implementation under D-P18-002:** EconomicProfileSnapshot stores farm/tenant/owner, capture time, formula version, transaction checkpoint, source/body fingerprints and immutable source/body JSON. EconomicProfileConsent binds the snapshot to a named recipient, selected fields, purpose, expiry and revocation/version. EconomicProfileCommand provides request identity and replay results. Migration 20261130000100_economic_profile and the runtime policy are exercised only on disposable local synthetic data. The original conceptual schema below remains reference design, not an assertion of exact implemented fields. Final cumulative verification passes locally; owner/hosted/release conditions remain.

EconomicProfileSnapshot(id UUID,tenantId UUID,farmerId UUID,asOfSequence bigint,formulaVersion text,coverage json,metrics json,generatedAt timestamp); SharingConsent(id UUID,farmerId UUID,recipientId UUID,purpose text,fields text[],validUntil timestamp,revokedAt timestamp?); ProfileShare(id UUID,profileId UUID,consentId UUID,recipientId UUID,expiresAt timestamp,accessedAt timestamp?).

Shared tenant-owned fields: id UUID, tenantId UUID, relevant farmId UUID, createdAt/updatedAt timestamptz, version integer >=1, createdBy UUID. Global catalogs, append histories and research evidence declare distinct ownership. Quantity uses numeric(18,6) plus unit; money numeric(20,4) plus currency pending precision approval. JSON evidence/contracts versioned and validated.

Relationships/constraints: enforce parent/child tenant/farm consistency through composite keys/FKs where applicable plus server policy; unique membership/occurrence/command/provider keys; restrict history deletion. Corrections append reasoned records; balance projections are never authority.

Indexes: tenantId/farmId/date/id for scoped lists, tenantId/parentId for joins, unique receipt/event keys, status/due for actual calendar/queue queries. Global catalog/research uses lookup key rather than fictitious farm scope.

Migration: approve cardinalities/questions; additive fields/backfills with row-count/orphan checks; rehearse isolated migration/restore; preserve API/IndexedDB compatibility. Later activity/provider/billing relations arrive only in their phase.

## G. UI/UX Requirements

Pages/dashboards/forms/navigation: Profile/coverage/provenance preview; field/recipient/purpose consent; share history/revoke. Show current farm/organization scope. Mobile: one-column input, large touch targets, readable money/units, optional-field disclosure. Consequential review shows amount/unit/date/scope.

Loading announced; recoverable errors retain input and safe retry. Empty states distinguish no data, denial and provider failure and offer permitted next action. Verify keyboard, labels, focus and screen-reader statuses. Offline shows cached vs pending vs confirmed records; never silently change scope.

## H. Implementation Tasks

Execute these small stages sequentially after authorization. Field/model/provider policies remain proposals until affected decisions are resolved. Each capability separates contract/domain work, authorized service/evidence work, and user-visible acceptance. T001-T007 and both approved scoped acceptance criteria are verified locally; the task definitions below remain the acceptance contract. Hosted/owner/release conditions are separate.

### MYF-P18-T001 — Specify and implement domain contract for MYF-P18-R001

- Description: For MYF-P18-R001, define validated DTO/value objects and deterministic rules for: Profile years operating, seasons, annual revenue, margin, yield, transaction/repayment history, production consistency. Approve the F subset and implement only necessary schema/repository contracts.
- Dependencies: phase prerequisites and affected open Q/ADR decisions.
- Files/modules: src/modules/economic-profile/contracts/, domain/; reviewed prisma/ schema/migration subset when required.
- Expected behavior: Example values not seeded as facts; missing/incomplete history clearly labeled. Domain/schema design supports this oracle without UI/provider-dependent authority.
- Acceptance criteria: MYF-P18-AC001 for this stage; final full criterion verified by the third stage. No unauthorized effect/later scope.
- Required tests: Domain validation/golden fixtures relevant to: Partial-year, seasons, absent repayment and reproducible snapshots. Check unit/currency/date/scope types and constraints.

### MYF-P18-T002 — Implement authorized application service for MYF-P18-R001

- Description: Implement the scoped service/repository/adapter for MYF-P18-R001; use current authorization, transaction/version checks, audit and replay receipt where relevant.
- Dependencies: MYF-P18-T001.
- Files/modules: src/modules/economic-profile/application/, infrastructure/; src/app/api/v1/ phase endpoint; tests/economic-profile/integration/.
- Expected behavior: Example values not seeded as facts; missing/incomplete history clearly labeled. Invalid/denied/repeated command has no unauthorized or duplicate effect.
- Acceptance criteria: MYF-P18-AC001 for this stage; final full criterion verified by the third stage. No unauthorized effect/later scope.
- Required tests: Real isolated DB/policy/rollback/duplicate tests and relevant adapter cases: Partial-year, seasons, absent repayment and reproducible snapshots.

### MYF-P18-T003 — Connect UI and verify acceptance for MYF-P18-R001

- Description: Connect the existing service contract to the phase G form/view for MYF-P18-R001; verify mobile/error/empty/permission/offline behavior appropriate to the capability.
- Dependencies: MYF-P18-T002.
- Files/modules: src/app/ phase pages; src/modules/economic-profile/ UI components; tests/economic-profile/component/ and E2E/.
- Expected behavior: Example values not seeded as facts; missing/incomplete history clearly labeled.
- Acceptance criteria: MYF-P18-AC001 for this stage; final full criterion verified by the third stage. No unauthorized effect/later scope.
- Required tests: Component/E2E plus full acceptance oracle: Partial-year, seasons, absent repayment and reproducible snapshots.

### MYF-P18-T004 — Specify and implement domain contract for MYF-P18-R002

- Description: For MYF-P18-R002, define validated DTO/value objects and deterministic rules for: Explicit consent for SACCO/bank/input/equipment financier/insurance interaction; call Farm Economic Profile. Approve the F subset and implement only necessary schema/repository contracts.
- Dependencies: MYF-P18-T003.
- Files/modules: src/modules/economic-profile/contracts/, domain/; reviewed prisma/ schema/migration subset when required.
- Expected behavior: Recipient sees approved fields only until expiry; revoke denies future fetch. Domain/schema design supports this oracle without UI/provider-dependent authority.
- Acceptance criteria: MYF-P18-AC002 for this stage; final full criterion verified by the third stage. No unauthorized effect/later scope.
- Required tests: Domain validation/golden fixtures relevant to: Wrong recipient, consent revoke/expiry, guessed link and disclosure audit. Check unit/currency/date/scope types and constraints.

### MYF-P18-T005 — Implement authorized application service for MYF-P18-R002

- Description: Implement the scoped service/repository/adapter for MYF-P18-R002; use current authorization, transaction/version checks, audit and replay receipt where relevant.
- Dependencies: MYF-P18-T004.
- Files/modules: src/modules/economic-profile/application/, infrastructure/; src/app/api/v1/ phase endpoint; tests/economic-profile/integration/.
- Expected behavior: Recipient sees approved fields only until expiry; revoke denies future fetch. Invalid/denied/repeated command has no unauthorized or duplicate effect.
- Acceptance criteria: MYF-P18-AC002 for this stage; final full criterion verified by the third stage. No unauthorized effect/later scope.
- Required tests: Real isolated DB/policy/rollback/duplicate tests and relevant adapter cases: Wrong recipient, consent revoke/expiry, guessed link and disclosure audit.

### MYF-P18-T006 — Connect UI and verify acceptance for MYF-P18-R002

- Description: Connect the existing service contract to the phase G form/view for MYF-P18-R002; verify mobile/error/empty/permission/offline behavior appropriate to the capability.
- Dependencies: MYF-P18-T005.
- Files/modules: src/app/ phase pages; src/modules/economic-profile/ UI components; tests/economic-profile/component/ and E2E/.
- Expected behavior: Recipient sees approved fields only until expiry; revoke denies future fetch.
- Acceptance criteria: MYF-P18-AC002 for this stage; final full criterion verified by the third stage. No unauthorized effect/later scope.
- Required tests: Component/E2E plus full acceptance oracle: Wrong recipient, consent revoke/expiry, guessed link and disclosure audit.

### MYF-P18-T007 — Audit and close phase

- Description: execute all applicable checks; audit implemented scope/AC/security/integrity, remediate findings, retest and issue evidence-backed verdict.
- Dependencies: MYF-P18-T001 through MYF-P18-T006.
- Files/modules: phase module/tests, docs/reports/ and docs/PROJECT-STATUS.md; [closeout template](../engineering/phase-closeout-template.md).
- Expected behavior: no blocker or failed mandatory gate closes the phase.
- Acceptance criteria: all K and L with evidence; approved nonblocking conditions have owner/deadline.
- Required tests: J plus [quality gates](../engineering/definition-of-done.md); Phase 0 evidence/document review and explicit N/A application commands.

## I. Security Requirements

Current authentication required online; expired/revoked session cannot commit. Authorize every operation, relation, export/file grant server-side. Derive tenant from verified membership/grant, never client actor/role/ownership claim. Validate schema/units/money/dates/parents server-side.

Minimize contacts/GPS/finance/media, use private short-lived scoped file grants, redact secrets/content from logs. Audit sensitive writes, grants, corrections/exports with actor/time/scope/request/command. No universal credit score. Missing repayment history unknown. Revocation stops future access, cannot recall existing copies.

## J. Testing Strategy

Unit: H golden examples and domain validation. Integration: isolated real PostgreSQL constraints/rollback, scoped repositories and provider contracts. E2E: permitted journey, mobile/keyboard, empty/loading/error/reconnect. Security: two tenants, guessed IDs, forged scope/parent, revocation/expired session, search/export/media. Failures: DB/provider timeout, invalid payload, version conflict, duplicate/concurrent command, partial media. Regression: cumulative gates, financial/stock reconstruction and farmer offline. H specifies unique phase edge cases.

Run npm run lint, npm run typecheck, npm test, npm run build plus applicable integration/E2E/security/migration suites; concurrency tests exercise actual DB constraints.

## K. Acceptance Criteria

- **MYF-P18-AC001**: Example values not seeded as facts; missing/incomplete history clearly labeled. Verification: Partial-year, seasons, absent repayment and reproducible snapshots.
- **MYF-P18-AC002**: Recipient sees approved fields only until expiry; revoke denies future fetch. Verification: Wrong recipient, consent revoke/expiry, guessed link and disclosure audit.

## L. Phase Exit Gate

Proposed gate: reproducible historical profile; explicit recipient/field consent; no fabricated creditworthiness. All K criteria have evidence, cumulative prerequisites hold, blocking security/integrity defects absent, required command results logged. PASS WITH CONDITIONS cannot waive failing mandatory tests; every nonblocking condition has owner/deadline. Later source-silent gates are proposed and need approval before execution.

## M. Risks and Limitations

Technical: concurrency, browser/provider compatibility and unbounded queries. Operational: support/training, shared-device privacy and recovery ownership. Integrity: wrong scope/unit/currency, missing history, duplicated retries, misunderstood metrics. Q28 defaults are approved; verified operating years, complete averages, repayment and consistency remain explicitly unknown without approved evidence. Deferred: real partner verification, later phases, hosted rollout and inherited release conditions.

## N. Deliverables

Reviewed phase module/mobile UI, approved/rehearsed migrations where needed, API/adapter contracts, tests/quality/security evidence, recovery notes and closeout report.

## O. Completion Checklist

- [x] MYF-P18-T001 complete with evidence.
- [x] MYF-P18-T002 complete with evidence.
- [x] MYF-P18-T003 complete with evidence.
- [x] MYF-P18-T004 complete with evidence.
- [x] MYF-P18-T005 complete with evidence.
- [x] MYF-P18-T006 complete with evidence.
- [x] MYF-P18-T007 complete with evidence.
- [x] Every K criterion verified.
- [x] Security/integrity audit, remediation and retest complete.
- [x] Applicable quality/E2E/integration/migration evidence recorded.
- [x] Approved scoped local L gate verified; closeout/status updated from evidence. Owner acceptance and release conditions remain open.
