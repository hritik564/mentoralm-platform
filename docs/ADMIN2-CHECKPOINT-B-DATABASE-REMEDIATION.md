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

The local PostgreSQL service also exposes an isolated `mentoralm_test` database at loopback port `5433`. Its `public` schema is currently empty. The same local OS role is privileged there. `.env.local` does not contain `TEST_DATABASE_URL`; the explicit test opt-in `ALLOW_DATABASE_TESTS=1` was not configured or used. No Test database writes were made.

The historical `20261205120000_webinar_provider_mapping` SQL was absent from this branch. Its SHA-256 was independently calculated from commit `c6d5b6a` and matched the already-applied Development ledger checksum before restoration. The file was restored byte-for-byte from that commit. The matching checksum is pinned in the release migration manifest so the restored historical directory is included in the verified migration manifest. The SQL was not edited.

## Pending migration review

All three pending SQL files were inspected. They are additive and contain no `DROP`, table rewrite, backfill, or update/delete of existing business rows. Existing records remain valid through nullable columns and defaults.

1. **Program metadata** — adds nullable `Program.description` and `Program.thumbnailPath` plus bounds/allowlist checks. No existing Program is backfilled.
2. **Batch sessions** — adds nullable `Batch.description`, `BatchSession.sectionId`, and `BatchSession.completedAt`; adds a Section foreign key with `ON DELETE RESTRICT`, a completion/status check, and indexes. Existing sessions remain unlinked and unchanged. The new Section FK and indexes require schema/table DDL privileges.
3. **Batch enrollment** — adds nullable positive `Batch.seatLimit`, two enums, and new `BatchRegistrationLink` and `BatchRosterEntry` tables with checks, unique indexes, and foreign keys. No students, enrollments, memberships, or invitation rows are created. PostgreSQL type/table/index/constraint privileges are required.

No migration has been tested by execution against either database. Static SQL review and read-only schema/ledger inspection only.

## Safe isolated Test rehearsal procedure and blocker

The supported command is `npm run db:migrate:admin2:test`. It requires a local Development process, Clerk Development configuration, `MENTORALM_ENV=local`, `NODE_ENV=development`, `ALLOW_DATABASE_TESTS=1`, and a strict loopback PostgreSQL URL targeting exactly `mentoralm_test` on port `5433` with only `schema=public` as an optional query parameter. It verifies the release manifest and migration prefix before calling `prisma migrate deploy`, then verifies the complete ledger.

**The current command is not yet able to rehearse this exact pending set:** its allowlist contains only the Batch-session and Batch-enrollment migration names and caps pending migrations at two, so it rejects the additional Program-metadata migration. Keep the command fail-closed. Before a future authorized rehearsal, update and test that guard to allow exactly these three names and no others, then configure `TEST_DATABASE_URL` locally with mode `600` and explicitly opt in. Run it only after separate authorization. This procedure has not been run.

## Validation and authorization boundary

The restored SQL and manifest checksum match the historical source. `git diff --check` passes. No database migrations, resets, schema writes, Production/staging/recovery access, deployments, or credential changes occurred.

The next database step requires the owner's explicit approval to apply the three reviewed migrations to the isolated local Development and Test databases, plus a separately reviewed exact-three migration-guard correction. This report does not authorize either action.
