# Phase 17 to 18 transition - 2026-11-30

<!-- MYFARM-STATUS-START -->
- Documentation review: REVIEWED - Phase 18 approved scope, implementation, security, migration and final local acceptance evidence.
- Implementation status: REFERENCE ONLY - Phase 18 software verified locally at 7/7; owner/hosted/release conditions remain.
- Last reviewed: 2026-12-01 (Africa/Nairobi).
- Related phase/task IDs: MYF-P18-T001 through T007; MYF-P18-R001/R002; D-P18-002/D-P18-003.
- Verified completed work: 1638 unit/component, 525 integration, 13 final non-UTC, 104 anonymous and 282 signed-in desktop/mobile cases; normal/fixture builds, zero drift, 35 migration checksums and actual recovery pass.
- Remaining work/blockers: P18-C1 through C4 and inherited release conditions; no commit/push, hosted rollout or Phase 19 authorization.
- Evidence/report links: [Phase 18 closeout](../reports/phase-18-closeout-2026-12-01.md); [document review](../reports/phase-18-document-review-2026-12-01.md).
<!-- MYFARM-STATUS-END -->

## Authorization and scope

The owner requested "proceed with next milestone" after Phase 17's completed simulation-only implementation at `bcc7538`. The next roadmap milestone is Phase 18, Farm Economic Profile. D-P18-001 authorizes starting it and accepts the local Phase 17 checkpoint for sequencing; hosted CI/publication, live-provider/legal activation, hosted rollout and inherited conditions remain open. No push, deployment, shared database write, lending integration or Phase 19 work is inferred. The unrelated Phase 13 specification edit remains untouched.

The Phase 18 specification identifies Q28 windows, coverage, verified years, repayment evidence and sharing expiry as unresolved. Its instruction is: "Resolve affected policy before dependent tasks; do not invent rules." The approval request below is a project-policy decision, not a permission requirement invented by a skill. The owner's advancement instruction does not select these financial/privacy rules automatically.

## Concrete Q28 proposal - approved in D-P18-002

Subsequent owner instruction: "complete T001 -T007", then "Approve the documented defaults". D-P18-002 records approval of all five defaults below. The initial checkpoint and its verification remain historical; current implementation and final verification are recorded separately. No commit, push or hosted rollout was requested.

1. Build a private, current farm-owner-only Farm Economic Profile. No organization, agent, administrator or potential financier receives access merely from its role. Three completed calendar years and the current year to date are distinct, explicitly dated views; partial periods are not annualized or treated as complete years.
2. Reuse existing deterministic accounting/analytics formulas and their disclosed basis, gross-margin meaning, exact currency grouping, yield units, missing-denominator rules and source provenance. Never add unlike currencies, crops or yield units. Show recorded seasons and production observations; do not invent "Strong" transaction history, "High" consistency, a universal credit score or creditworthiness assessment from source examples.
3. Operating years and repayment history remain unknown without an approved verified source. Record presence is not a verified operating year or complete coverage. Exclude all Phase 17 simulation data from economic evidence; bookkeeping payments do not establish loan repayment. No real payment/loan provider or lender integration is approved.
4. Persist reproducible immutable snapshots only after their actual source/version and formula/coverage contracts are approved. A snapshot describes what was recorded at generation, with its boundaries and limitations; it is not evidence that omitted records or years are zero. Existing record/audit retention applies; immutability does not imply indefinite retention or exemption from reviewed account closure.
5. Sharing requires separate exact owner confirmation of a named authenticated recipient, selected field groups, a stated purpose and an expiry within 30 days. No public bearer links or automatic partner access. Every fetch rechecks current owner/recipient eligibility, consent, selected fields, expiry and revocation; stale/replayed requests cannot regain access. Audit disclosure and revocation without copying raw private profile data into logs. Revocation blocks future access and cannot recall copies already obtained.

The alternative offered is to keep the profile private while sharing policy is deferred, or to specify different policies. No response or elapsed time is recorded as approval. Real partner verification, underwriting, insurance offers and loan decisions belong to later explicitly authorized work.

## First independent implementation and reuse

`src/modules/economic-profile/contracts/provenance.ts` validates explicit date windows and a reviewed source-reference subset: accounting records, harvests, production events, seasons and crop cycles. `domain/coverage.ts` counts distinct references within that explicit window, rejects another farm even outside the window, rejects duplicates and future dates, and returns first/last recorded dates or null. Empty and sparse evidence always retain `completeness: NOT_VERIFIED`. No default year window, financial average, verified years, repayment claim, consent or sharing behavior is selected by this increment.

The implementation reuses existing Zod, UUID/calendar validation and FoundationError. The data-flow review traced the dashboard through FarmProfitabilityService, current farm authorization, reportSources/recognizedEvents, exact reporting/metric functions and tenant/farm-scoped repositories. Those existing financial and yield formulas will be reused after Q28; a parallel accounting engine would risk inconsistent figures. Existing analytics unavailable reasons are metric-specific, so this new provenance-only result states its separate, narrower coverage limitation without changing those formulas.

Source references are internal repository evidence, not an authorization credential or a public ingestion API. The pure function neither queries storage nor verifies a record's existence, current ownership, completeness or historical database visibility. As-of date validation is not a durable as-of source checkpoint. Snapshot capture, source versioning, authorized loading and actual economic metrics remain dependent work. The 10,000-reference limit refuses oversized input instead of silently truncating evidence; it is not a production pagination design.

Expected affected files for the next approved increment are the economic-profile contracts/domain/application/repositories, a minimal reviewed additive snapshot/consent schema when needed, current owner/recipient guards, private UI/API and targeted tests. Existing shared form/navigation, exact arithmetic, audit and export patterns should be reused. No new dependency, major framework, identity provider or external service has been justified. Schema cardinalities and recovery must be inspected and tested before any migration; none is created or applied in this first increment.

## Observed verification

The targeted provenance suite passes 24 cases. Lint, typecheck, import boundaries and all 1,623 unit/component cases pass. The normal production build also passes after preserving the prior build cache inside the workspace; no build configuration or timeout changed. [Observed commands/results](evidence/phase18-start-2026-11-30/verification.json), [unit completion output](evidence/phase18-start-2026-11-30/unit.log), [normal build](evidence/phase18-start-2026-11-30/build.log). Documentation metadata, changed-link and source-preservation validation is recorded in [the review inventory](evidence/phase18-start-2026-11-30/document-validation.json).

Cases cover absent and partial history, inclusive boundaries, reproducible row ordering, UUID canonicalization, cross-farm references, duplicate/altered identity, future dates, leap-day/date validation, unsupported simulated/credit/repayment/verified-years evidence, fabricated fields and oversized input. Source examples are not seeded as farmer facts. Integration, browser, migration and provider checks are NOT RUN for this pure increment: no persisted service, endpoint, screen, financial calculation or sharing capability is enabled. Those checks remain mandatory for dependent tasks. T001 remains partial; 0/7 tasks and neither full acceptance criterion are complete.
