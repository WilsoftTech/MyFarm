# Hosted development rollout of Phases 14-19 - 2026-12-02

<!-- MYFARM-STATUS-START -->
- Documentation review: REVIEWED - authorized hosted development schema/policy rollout and its verification.
- Implementation status: COMPLETED - 10 pending migrations and all 26 provider policy files applied to hosted development; verification passes.
- Last reviewed: 2026-12-02 (Africa/Nairobi).
- Related phase/task IDs: D-P19-005; P14-P19 hosted schema conditions (including P18-C2 and P19-C2 migration/policy parts).
- Verified completed work: verified local backup and isolated restore (48/48 tables match), migrate deploy, ordered policies, record preservation, RLS/browser denial, runtime reads and drift.
- Remaining work/blockers: Known LivestockBatch drift (P2-C3) untouched; hosted browser/session acceptance, the inherited officer 503 review and production remain outside this rollout.
- Evidence/report links: [evidence](evidence/hosted-rollout-2026-12-02/); [Phase 19 closeout](phase-19-closeout-2026-12-01.md).
<!-- MYFARM-STATUS-END -->

## Authorization and trigger

On 2026-12-02 the owner reported a runtime `UNAVAILABLE` error on `/market` from the local dev server, which uses the hosted development project. The hosted database stopped at Phase 12 (`202611190001_voice_expense_drafts`); the ten migrations for Phases 14-19 had never been applied. The owner then approved: "full local backup of hosted dev + isolated restore check, then `prisma migrate deploy`, then all provider policy files in provisioning order, then drift/privilege/record-preservation checks". This is the procedure used for the Phase 12 rollout. No production deployment, credential change, Auth setting change or data correction was performed.

Earlier the same day the project was unreachable (DNS NXDOMAIN, pooler "tenant/user not found"), which also caused sign-in to fail; it was restored by the owner before this rollout.

## Procedure and results

| Step | Result | Evidence |
|---|---|---|
| Read-only inventory: PostgreSQL 17.11, 48 app tables, 27 applied migrations, 10 pending, 1 historical migration not in the repository (`202610240001_poultry_batches`, P2-C3) | PASS | [before](evidence/hosted-rollout-2026-12-02/before.json) |
| Backup of `public` and `myfarm_private` with pg_dump 17.11 over CA-verified TLS; stored locally in `.cache/hosted-backups/` (real data, not committed) | PASS, 370,270 bytes, 48 table-data entries, SHA-256 recorded | [backup](evidence/hosted-rollout-2026-12-02/backup.json) |
| Restore into a uniquely named database in the disposable local container, row counts compared, database dropped | PASS, 48/48 tables match; only "schema public already exists" ignored | [rehearsal](evidence/hosted-rollout-2026-12-02/restore-rehearsal.json) |
| `prisma migrate status`, then `prisma migrate deploy` | PASS, all 10 pending migrations applied | [log](evidence/hosted-rollout-2026-12-02/migrate-deploy.log) |
| All 26 provider SQL files in `supabase/provisioning.json` order, one transaction each | PASS, 26/26 | [policies](evidence/hosted-rollout-2026-12-02/policies.json) |
| Verification (read only) | PASS: existing row counts unchanged; 33 new tables, only the seeded synthetic partner row; 37 migrations, none failed; RLS on every public table; anon/authenticated have no table privileges; runtime role can log in, is not superuser/BYPASSRLS, and cannot update/delete append-only tables; 189 policies (same as local); the application runtime connection reads all Phase 14-19 tables | [verify](evidence/hosted-rollout-2026-12-02/verify.json) |
| Schema drift (`prisma migrate diff`) | Only the known `LivestockBatch` table from P2-C3; left untouched | [drift](evidence/hosted-rollout-2026-12-02/drift.sql) |

All migrations were reviewed as additive before applying: no table, column or row is dropped or deleted; the two `DROP CONSTRAINT` statements immediately re-add the same constraint with a broader check.

## Rollback and limitations

Rollback is restore-from-backup into a new project, not destructive down migrations; financial and consent history must be preserved. Hosted signed-in browser acceptance, the inherited unexplained officer 503 review, real partner activation and any production use remain open. Phase 17-19 features on hosted development remain simulations with synthetic partners only.
