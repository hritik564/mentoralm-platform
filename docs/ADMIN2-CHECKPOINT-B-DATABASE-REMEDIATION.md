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

The local PostgreSQL service also exposes an isolated `mentoralm_test` database at loopback port `5433`. Its `public` schema is currently empty. Read-only `pg_control_system()` identity checks confirmed that this is a separate PostgreSQL cluster from `mentoralm_dev` at port `5432`. The current local OS role is privileged on both; `.env.local` does not contain `TEST_DATABASE_URL`; the explicit test opt-in `ALLOW_DATABASE_TESTS=1` was not configured or used. No Test database writes were made.

The historical `20261205120000_webinar_provider_mapping` SQL was absent from this branch. Its SHA-256 was independently calculated from commit `c6d5b6a` and matched the already-applied Development ledger checksum before restoration. The file was restored byte-for-byte from that commit. The matching checksum is pinned in the release migration manifest so the restored historical directory is included in the verified migration manifest. The SQL was not edited.

## Pending migration review

All three pending SQL files were inspected. They are additive and contain no `DROP`, table rewrite, backfill, or update/delete of existing business rows. Existing records remain valid through nullable columns and defaults.

1. **Program metadata** — adds nullable `Program.description` and `Program.thumbnailPath` plus bounds/allowlist checks. No existing Program is backfilled.
2. **Batch sessions** — adds nullable `Batch.description`, `BatchSession.sectionId`, and `BatchSession.completedAt`; adds a Section foreign key with `ON DELETE RESTRICT`, a completion/status check, and indexes. Existing sessions remain unlinked and unchanged. The new Section FK and indexes require schema/table DDL privileges.
3. **Batch enrollment** — adds nullable positive `Batch.seatLimit`, two enums, and new `BatchRegistrationLink` and `BatchRosterEntry` tables with checks, unique indexes, and foreign keys. No students, enrollments, memberships, or invitation rows are created. PostgreSQL type/table/index/constraint privileges are required.

No migration has been tested by execution against either database. Static SQL review and read-only schema/ledger inspection only.

## Safe isolated Test rehearsal procedure and blocker

The supported final command is `MENTORALM_ENV=local NODE_ENV=development ALLOW_DATABASE_TESTS=1 npm run db:migrate:admin2:test`. It requires the existing Clerk Development configuration plus a strict loopback `TEST_DATABASE_URL` for exactly `mentoralm_test` on port `5433` and `schema=public`. Configure this in the ignored `.env.local` with file mode `600`; do not place URLs in tracked files or command history. Create a dedicated role on the port-5433 Test cluster with `NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`; grant it `CONNECT` only to `mentoralm_test` and `USAGE, CREATE` only on that database's `public` schema. The role that applies the 29 historical migrations must also apply the final three so it owns the objects it later alters. Do not use the current superuser login in `TEST_DATABASE_URL`, grant global role memberships, or grant explicit database/schema/table privileges in Development.

An empty database is not a valid three-migration baseline. Prisma's deploy command would apply every migration directory it sees, and the existing guarded runner must not pretend that historical migrations were applied. The updated runner requires a complete ordered prefix of at least 29 migrations; an empty/missing `_prisma_migrations` ledger and any baseline shorter than 29 are rejected before Prisma deploy. It then accepts only the exact approved three-migration suffix (or a valid suffix after a previously completed prefix migration), checks directory names and SQL checksums against the 32-entry release manifest, and verifies the full ledger afterward.

For a future approved rehearsal, first initialize the empty Test `public` schema by actually replaying the historical 29 migrations: use the pinned pre-Program-metadata source commit `caffe79b3f9ed5303e46263e9e4b6353a35dde74` (28 historical migration directories), add the checksum-verified `20261205120000_webinar_provider_mapping` SQL from `c6d5b6a` as migration 29, then run `prisma migrate deploy` against only the verified Test URL. This baseline step applies real historical SQL; it must not use `migrate resolve` to mark unapplied history or the test helper's prefix fixture mode. Verify 29 successful rows and the exact Test identity, then switch to the reviewed current commit and run the final command above to apply the three Admin 2.0 migrations. This two-stage procedure has not been executed.

**Rollback/recovery:** stop on the first failed migration; do not retry or manually alter `_prisma_migrations`. Because these migrations are additive, preserve the isolated Test database and its logs for diagnosis. To reset an approved disposable Test rehearsal, obtain fresh owner authorization, take a verified local backup if it contains data, then recreate only `mentoralm_test` on the separate port-5433 cluster and replay the baseline from the pinned source before retrying. Do not reset or restore Development, Production, staging, or recovery databases. Current expected changes after both stages are 32 successful migration rows and the Program/Batch columns, checks, indexes, enums, and two enrollment tables described above; existing business data is absent in the empty Test database.

Verification after the final command: confirm database/role/host/port/schema identity again; confirm 32 successful, non-rolled-back rows and no unfinished rows; run `migrationsReady` against the full 32-entry manifest; compare the three new table/column/constraint/index definitions to the reviewed SQL; and verify the expected table/row baseline remains empty. Do not run Development data checks against this Test target.

## Validation and authorization boundary

The restored SQL and manifest checksum match the historical source. The updated non-mutating guard suite passes 5/5 tests, covering the exact approved suffix, unexpected and missing migrations, empty/incomplete baseline, wrong database, wrong port/host, and Production/deployed environment rejection. TypeScript, lint, changed-file formatting, `git diff --check`, and the 32-entry release manifest check pass. A read-only `pg_control_system()` comparison verified the Dev and Test endpoints are separate PostgreSQL clusters. No database migrations, resets, schema writes, Production/staging/recovery access, deployments, or credential changes occurred.

The next step requires explicit owner authorization for the Test-only historical baseline replay and subsequent three-migration rehearsal. Development migration is not part of this Test rehearsal. This report and guard correction do not authorize database writes.
