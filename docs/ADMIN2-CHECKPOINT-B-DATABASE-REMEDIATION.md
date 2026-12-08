# Admin 2.0 Checkpoint B — Database Blocker Remediation

**Date:** 2026-12-07

**Branch / starting commit:** `feature/admin2-premium-ui` / `614104f88a8be727145c6113f3a30a5064c6183f`
**Scope:** read-only Development diagnosis, restoration of one verified historical migration source, and migration review. No migration was run and no database contents were changed.

## Authenticated LMS failure

The failing page is the authenticated server-rendered `GET /learn` route. Its `LmsBoundary` concurrently loads the student course projection, live classes, discussions, and registration status. The page's generic “Learning workspace unavailable” fallback is emitted when a loader throws an unexpected error; it does not represent an API response.

Read-only reproduction used the existing Clerk Development student identity and the local Development database. The account remained a `STUDENT` with a Student ID, explicit `ENABLED` LMS override, one active Batch membership, and one enrolled Course.

| Loader / query                                                                                                  | Result                                                                             |
| --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `LearningRepository.courses()` → Prisma `Course.findMany` with published Section/BatchSession outline selection | `P2022`, model `Course`; PostgreSQL reports missing `BatchSession.sectionId`       |
| `LiveClasses.list()` → Prisma `BatchSession.findMany`                                                           | `P2022`, model `BatchSession`; PostgreSQL reports missing `BatchSession.sectionId` |
| `Discussions.workspace()`                                                                                       | Read succeeded                                                                     |
| `SchoolRegistration.hasPendingStudentApplication()`                                                             | Read succeeded                                                                     |

This is a confirmed **schema drift** failure, not a Clerk session or student-entitlement failure. The pending `20261207150000_admin2_phase1_batch_sessions` migration adds `BatchSession.sectionId`, so it resolves the missing column. No migration was executed as part of this remediation.

## Development target and migration ledger

The application diagnostic used an ephemeral process-only loopback connection to `127.0.0.1:5432`; `.env.local` contains the Clerk Development keys but no `DATABASE_URL`, `TEST_DATABASE_URL`, or `MENTORALM_ENV` entries. The authenticated local app's Development database was verified read-only as:

- Database/schema: `mentoralm_dev` / `public`
- PostgreSQL endpoint: loopback `127.0.0.1:5432`; no Neon project/branch applies
- Connected local role: `hritikgupta` (local role has superuser, create-role, and create-database privileges)
- Mode for the diagnostic process: `MENTORALM_ENV=local`, `NODE_ENV=development`; Clerk keys are Development keys
- Migration ledger: 29 successful, non-rolled-back migrations; no unfinished rows
- Current Prisma migration directories after historical restoration: 32; exactly three are pending: `20261207120000_admin2_program_metadata`, `20261207150000_admin2_phase1_batch_sessions`, and `20261207170000_admin2_phase1_batch_enrollment`

The original local PostgreSQL service exposed `mentoralm_test` at port `5433`; this database was empty and was not used for the rehearsal. The dedicated Test-only cluster is provisioned separately at `127.0.0.1:5434`, in its own data directory. The guarded Test runner pins only Test to port `5434`; its Development target remains pinned to `5433`.

The historical `20261205120000_webinar_provider_mapping` SQL was absent from this branch. Its SHA-256 was independently calculated from commit `c6d5b6a` and matched the already-applied Development ledger checksum before restoration. The file was restored byte-for-byte from that commit. The matching checksum is pinned in the release migration manifest so the restored historical directory is included in the verified migration manifest. The SQL was not edited.

## Pending migration review

All three pending SQL files were inspected. They are additive and contain no `DROP`, table rewrite, backfill, or update/delete of existing business rows. Existing records remain valid through nullable columns and defaults.

1. **Program metadata** — adds nullable `Program.description` and `Program.thumbnailPath` plus bounds/allowlist checks. No existing Program is backfilled.
2. **Batch sessions** — adds nullable `Batch.description`, `BatchSession.sectionId`, and `BatchSession.completedAt`; adds a Section foreign key with `ON DELETE RESTRICT`, a completion/status check, and indexes. Existing sessions remain unlinked and unchanged. The new Section FK and indexes require schema/table DDL privileges.
3. **Batch enrollment** — adds nullable positive `Batch.seatLimit`, two enums, and new `BatchRegistrationLink` and `BatchRosterEntry` tables with checks, unique indexes, and foreign keys. No students, enrollments, memberships, or invitation rows are created. PostgreSQL type/table/index/constraint privileges are required.

No migration has been tested by execution against either database. Static SQL review and read-only schema/ledger inspection only.

## Isolated Test cluster and two-stage rehearsal results

The Test-only cluster uses a separate data directory at `/Users/hritikgupta/Library/Application Support/MentoraLM/postgres-test-5434/data` and loopback endpoint `127.0.0.1:5434`. Its cluster identity differs from both existing local clusters. It contains only PostgreSQL's system databases and `mentoralm_test`. `listen_addresses` is loopback-only; host authentication permits only `mentoralm_test_migrator` to `mentoralm_test`. The ignored `.env.local` is mode `600` and holds the Test URL without exposing it in this report.

`mentoralm_test_migrator` is LOGIN, NOSUPERUSER, NOCREATEDB, NOCREATEROLE, NOREPLICATION, and NOBYPASSRLS. It owns only `mentoralm_test`, has `CONNECT` only to that database, and has `USAGE, CREATE` on its `public` schema. Public connection access was revoked from the new cluster's system databases. The role authenticated to Test, failed to authenticate to both existing local Development endpoints, and has no role membership or elevated attributes. No credentials are included here.

The historical baseline was replayed with Prisma `migrate deploy` from commit `caffe79b3f9ed5303e46263e9e4b6353a35dde74` (28 original directories) plus the exact `20261205120000_webinar_provider_mapping` SQL from `c6d5b6a`. All 29 source files matched their pinned sources/checksums, and the resulting ledger reconciled to 29 successful migrations with zero unfinished/rolled-back rows before Phase 2.

Then `MENTORALM_ENV=local NODE_ENV=development ALLOW_DATABASE_TESTS=1 npm run db:migrate:admin2:test` applied exactly the three allowlisted migrations. The guarded runner verified the 32-entry release manifest, the approved baseline prefix, the strict `mentoralm_test` target and full migration readiness.

Final verification found exactly 32 successful migration records, all names/checksums matching the release manifest, and zero unfinished or rolled-back records. Required schema objects are present: six reviewed columns, two registration tables, two enums, 19 named constraints and 8 indexes. Representative Prisma reads passed for Program, Batch, BatchSession, BatchRegistrationLink, BatchRosterEntry, Course and User. User, Course, Enrollment and Batch row counts are all zero; no student or business fixtures were added.

Sanitized stage logs are stored outside the repository at `/Users/hritikgupta/Library/Application Support/MentoraLM/postgres-test-5434/evidence/` with mode `600`: `historical-baseline.log` and `admin2-upgrade.log`. These contain migration names and outcomes only, not URLs or credentials.

**Recovery:** no migration failed. If a future Test migration fails, stop and preserve the isolated Test database and logs; do not retry or edit `_prisma_migrations`. Recreate only this disposable Test database after separate authorization. Do not reset Development, Production, staging or recovery.

## Validation and authorization boundary

The restored historical SQL and manifest checksum match their sources. Guard tests passed 5/5; typecheck, lint, formatting, `git diff --check`, Prisma validation, and the 32-entry manifest check passed. The guard correction is committed at `cb48e1e8726027c3ee630cb4f4a170e253f991cb`. All writes were confined to the newly created Test cluster on port `5434`. The old Development clusters, Production, staging and recovery were not modified. No deployment, merge, or Checkpoint C/D work occurred.

## Reuse by future worktrees

Keep this local PostgreSQL cluster running as the shared isolated Test service. Future worktrees should use the same `127.0.0.1:5434/mentoralm_test` endpoint through their own ignored mode-`600` `.env.local` configuration; they should not recreate the cluster or copy the credential into Git. Start the cluster after a reboot with `pg_ctl -D '/Users/hritikgupta/Library/Application Support/MentoraLM/postgres-test-5434/data' -l '/Users/hritikgupta/Library/Application Support/MentoraLM/postgres-test-5434/postgres.log' -o "-h 127.0.0.1 -p 5434" start`. Any future schema reset or migration remains subject to explicit authorization and the guarded workflow.
