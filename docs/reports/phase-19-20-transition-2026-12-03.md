# Phase 19 to 20 transition - 2026-12-03

<!-- MYFARM-STATUS-START -->
- Documentation review: REVIEWED - Phase 19 checkpoint and hosted rollout, source P0886-P0911, Phase 20 requirements and the existing photo, assistant and officer boundaries.
- Implementation status: STARTED - Phase 20 authorized (D-P20-001); 0/7 tasks verified; Q30 pending owner decision.
- Last reviewed: 2026-12-03 (Africa/Nairobi).
- Related phase/task IDs: MYF-P20-T001 through T007; MYF-P20-R001/R002; D-P20-001; Q30.
- Verified completed work: Authorization recorded and requirements/reuse inspected; no task or acceptance criterion verified.
- Remaining work/blockers: Q30 approval before dependent quality, vision, knowledge, risk and review work; inherited P19 and earlier release conditions.
- Evidence/report links: [Phase 20](../phases/phase-20-image-intelligence.md); [Phase 19 closeout](phase-19-closeout-2026-12-01.md); [hosted rollout](hosted-rollout-2026-12-02.md); [decisions](../DECISION-LOG.md).
<!-- MYFARM-STATUS-END -->

## Authorization and sequencing

The owner requested "proceed to phase 20" on 2026-12-03. Phase 19 is pushed, hosted CI run 46965927294 passes, and hosted development carries the Phase 14-19 schema and policies (D-P19-005). D-P20-001 starts Phase 20 and accepts the Phase 19 checkpoint for sequencing only; P19-C1 owner acceptance, P19-C3 real partners, P19-C4 field acceptance and inherited conditions carry forward.

Phase 20 requires: "Resolve affected policy before dependent tasks; do not invent rules." Q30 covers model, region accuracy, calibration, reviewer availability and escalation SLA. Starting the phase does not select them.

## Reuse found

- Phase 7 photos: the browser re-encodes to JPEG at most 1600 px (which drops EXIF and GPS); the server checks magic bytes (JPEG/PNG/WebP), declared-type match and the 2 MB limit, and writes append-only, tenant-scoped private storage objects keyed by request ID.
- Phase 11 assistant: a clearly labeled fake explainer instead of an AI provider; no provider packages, keys or paid APIs (the scope guard still forbids them); agronomy questions get an uncertainty referral rather than advice.
- Phase 14 extension officers: consented officer assignments with audited access, which is a candidate pool for human review.
- `sharp` is present only as a transitive dependency of Next; it is not a direct dependency.

## Concrete Q30 proposal - pending owner approval

1. **No real model yet.** A deterministic, conspicuously labeled test vision adapter (`SIM_VISION_V1`) returns candidates for fixture images only. No vision provider, package, key, paid API or model download. Every result records adapter, model and knowledge versions.
2. **No accuracy or calibration claims.** Results are "possible conditions", never a diagnosis. Show only qualitative bands (low / medium / higher possibility), labeled as unvalidated; unknown crops, low confidence and unrecognized subjects show "We can't tell - ask a reviewer". Numeric confidence requires a reviewed per-crop, per-region evaluation corpus before any real model, which is a separate decision.
3. **No treatment advice.** Knowledge entries are a small reviewed-content catalog marked as synthetic; they describe what the condition is and that expert confirmation is needed. No product, dose or treatment instruction is shown until a qualified reviewer approves real content.
4. **Risk is rule-based.** Each catalog condition has a reviewed risk class (LOW / ELEVATED / URGENT). Animal photos and URGENT or unknown results always prominently recommend human review. Risk is never lowered by the model.
5. **Human review through existing consented officers.** The farmer explicitly chooses to share one assessment and its photo with a currently assigned, active extension officer (the Phase 14 relationship). Sharing is revocable; reviewers append a review outcome and never edit the assessment. Admins get no automatic access. **No response time is promised**; pending, answered and withdrawn states are visible.
6. **Image intake.** Reuse the Phase 7 rules (signature, type match, 2 MB, browser re-encode), and add: the server rejects JPEGs that still carry EXIF/APP1 metadata, enforces a minimum and maximum dimension read from the image header, and requires the farmer to pick the subject type (leaf, fruit, plant, animal, pest) and crop or animal. Quality checks (too dark, too small, unreadable) run in the browser as guidance. Server-side pixel quality checks would need `sharp` as a direct dependency; that is **not** proposed by default (option below).
7. **Retention.** Assessment photos follow the existing record-photo retention: private, append-only, owner export, no deletion path beyond existing policy. Reviewer access ends when sharing is revoked or the officer assignment ends.

Options for the owner: approve these defaults; approve them and also adopt `sharp` as a direct dependency for server-side quality checks (adds about 30 MB of native binaries; justification: authoritative dark/blur rejection); or keep Phase 20 at policy-independent preparation only.

## First policy-independent increment

T001 can start without Q30: an image-intake contract that reuses Phase 7 detection and adds header-only dimension parsing for JPEG/PNG/WebP, EXIF/APP1 detection and a subject/crop selection schema. It makes no inference, storage, disclosure or review effect, and needs no migration or dependency.
