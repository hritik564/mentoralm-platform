# Development database synchronization preparation

**Status:** Read-only preparation only. No roles/ACLs/backups/database contents/migrations were changed or created by this work.

## Current branch verification — 2026-12-08

The preparation notes below describe the earlier 29-migration Development snapshot and are retained as history. On the current `feature/admin2-premium-ui` branch, read-only preflight verified 32 applied migrations in both `mentoralm_dev` (`127.0.0.1:5432`) and the separate `mentoralm_test` (`127.0.0.1:5434`), with 33 source/checksum entries. The only pending source is this branch's additive `20261208120000_school_batch_admission_authorization`. It has been applied only by disposable isolated Test schemas used by domain tests; no persistent Dev or Test migration was executed. The Development runtime role is the non-elevated `mentoralm_dev_app`; the Test migrator is `mentoralm_test_migrator`. `dev:local` remains correctly blocked by the pending Development migration. No Production, staging or recovery target was accessed.

## Verified Development target

Read-only preflight confirmed the local PostgreSQL 16.15 cluster at `127.0.0.1:5432`, database `mentoralm_dev`, schema `public`. Database OID is `16384`; the independently pinned cluster fingerprint is recorded only in ignored local configuration. The database is approximately 13 MB, with 66 table/partition relations. No data was dumped or copied.

The ledger has 29 successful migrations. The three pending Admin 2.0 migrations are:

| Migration                                       | SHA-256                                                            |
| ----------------------------------------------- | ------------------------------------------------------------------ |
| `20261207120000_admin2_program_metadata`        | `1df067b2226ca96d61aaf4e444e8ef23d4fbc6490a1059277707be68978db35b` |
| `20261207150000_admin2_phase1_batch_sessions`   | `4270d4d72bb16a7d6292cc1572fdb61d5554fd851260943400e0e67f5b22f469` |
| `20261207170000_admin2_phase1_batch_enrollment` | `d30642e641cf11da2da8f8d93d79b57001e58b476d6b70106735f9b1b5361fb8` |

Each SQL checksum matches the committed 32-entry migration manifest. The live Test preflight still passes on the separate cluster at `127.0.0.1:5434`: 32 successful migrations, no pending entries, all 32 sources verified, dedicated non-elevated `mentoralm_test_migrator`. The sanitized baseline and upgrade evidence remains outside the repository under the Test cluster's evidence directory.

## Existing role and ACL findings

The only non-system login role in the Development cluster is `hritikgupta`; it is SUPERUSER, CREATEDB, CREATEROLE and BYPASSRLS. It owns the Development database and all 67 inspected table-like objects (66 relations plus a sequence). No dedicated application, migration, or backup role exists. The displayed `pg_monitor` memberships are PostgreSQL built-in role relationships, not a MentoraLM runtime role.

Current `mentoralm_dev` database ACL: PUBLIC has CONNECT and TEMPORARY; `hritikgupta` has CONNECT, CREATE and TEMPORARY. `public` schema ACL: PUBLIC has USAGE; `pg_database_owner` has USAGE and CREATE. There are no default ACL entries and no explicit ACLs on the 66 tables/sequences inspected. Effective checks as the current superuser show CONNECT, database CREATE, schema USAGE/CREATE, and SELECT/INSERT on all 66 tables. These are superuser capabilities, not least-privilege grants; preflight therefore does not treat a successful query as proof that a future application role is authorized.

### Proposed role split (not created)

- **`mentoralm_dev_app`** — LOGIN, NOSUPERUSER, NOCREATEDB, NOCREATEROLE, NOREPLICATION, NOBYPASSRLS; no memberships. Grant CONNECT only to `mentoralm_dev`, USAGE on `public`, SELECT/INSERT/UPDATE/DELETE on required application tables, and the sequence USAGE/SELECT/UPDATE required by existing write paths. No schema CREATE, ownership, or migration access. Configure as the application `DATABASE_URL` only after the role and its privileges are separately approved and verified.
- **`mentoralm_dev_migrator`** — separate LOGIN and the same non-elevated global attributes; no memberships and no access to other clusters. Prisma DDL needs schema CREATE for new types/tables, ownership of existing objects it alters (at minimum Program, Batch, BatchSession and `_prisma_migrations` for these three migrations), and REFERENCES on the tables used by new foreign keys. PostgreSQL has no general GRANT ALTER TABLE privilege: ownership is required. New objects should be owned by this migration role; default privileges should grant the app role only needed DML/sequence access. Existing object ownership must be transferred narrowly and reviewed; do not use cluster-wide `REASSIGN OWNED` from `hritikgupta` because it can affect shared objects/databases outside this one target.
- **`mentoralm_dev_backup`** — optional dedicated LOGIN with no elevated attributes or memberships; grant only CONNECT, schema USAGE, SELECT on the Development tables and SELECT on the sequences needed by `pg_dump`. The current superuser must not become the application's runtime role. Role provisioning and ownership/ACL changes require explicit authorization.

## Backup readiness and proposed procedure

Available tooling: PostgreSQL `pg_dump`/`pg_restore` 16.15 and GnuPG 2.5.24. One local GPG secret key is present. The data volume reports 31 GiB free; the database size is about 13 MB. No archive was created and no restore was attempted because this preparation authorizes no database-content export, database creation, or role changes.

After separate authorization for a read-only backup role and archive creation:

1. Confirm `mentoralm_dev` identity, 29-entry ledger, pending names/checksums, and source manifest with `npm run db:preflight -- dev` immediately before dumping. Do not use a URL in shell arguments or history.
2. Use an owner-only backup directory outside the repository, `umask 077`, and a mode-600 `PGPASSFILE` outside Git. Run PostgreSQL 16 `pg_dump --format=custom --host=127.0.0.1 --port=5432 --username=mentoralm_dev_backup --dbname=mentoralm_dev --file=<owner-only-archive>`. Keep the secret out of command-line arguments and output.
3. Encrypt the archive immediately with the owner-controlled GPG key or a GPG pinentry-protected passphrase; preserve only the encrypted archive in the approved secure backup location. Verify the encrypted file and decryptability locally without displaying plaintext or passphrases.
4. Before migration authorization, restore the decrypted custom archive into a separately authorized, empty disposable Development-cluster database; never restore over `mentoralm_dev`. Use `pg_restore --exit-on-error` and stop on any error. Compare the full migration ledger/checksums, table/sequence counts, and representative row counts; retain sanitized verification output and delete plaintext only under the owner's recovery policy.

The tools and disk capacity are verified, but backup completion and restoreability are **not yet verified**. They require explicit authorization for the backup role and controlled archive/restore operations.

## Migration runner and execution boundary

Inspection found the guarded Admin 2.0 runner incorrectly required Development on port 5433 in both URL validation and server identity checks, despite the verified Development target being 5432. The Test target remains fixed at `mentoralm_test:5434`. The local runner guard and its regression tests were corrected to require `mentoralm_dev:5432` and reject 5433, 5434, non-loopback endpoints, and the Test database. This is code-only; no migration was run.

After separate authorization, the exact command is `npm run db:migrate:admin2:local`. Before that step: create and verify the separate app/migrator roles, grant only the reviewed object-level privileges, create and independently verify an encrypted/restore-tested backup, then run read-only Development and Test preflights. The runner must report precisely the three approved pending migrations and target identity before Prisma runs. Do not use `migrate resolve`, reset, retry, or edit `_prisma_migrations` manually.

After migration, use `npm run db:preflight -- dev --require-current`, Prisma validation, and representative read-only Prisma queries for Program, Batch, BatchSession, BatchRegistrationLink, BatchRosterEntry, Course and User. Then sign in through the normal Clerk Development browser flow with the existing authorized synthetic student/admin identities. Verify Admin course/session views and `/learn` session/course visibility using existing persisted data; test an authorized student request and an unauthorized cross-Batch/disabled-user denial. Do not bypass Clerk or manufacture authorization data.

If a migration fails, stop immediately, preserve the database and sanitized logs, and do not retry or alter the ledger. Because application rollback does not reverse additive database migrations, first test the prior application build against the additive schema. Recover data only by restoring the encrypted backup into a separate verified copy; never overwrite the source database as an automatic rollback.

## Worktree configuration and reuse

`.env.local` is ignored and mode `600`; this worktree currently has no Development `DATABASE_URL`. Do not use the current superuser URL as the app URL. Once the separately authorized `mentoralm_dev_app` role exists, enter its connection only into each worktree's ignored mode-600 `.env.local`, alongside the existing Test URL and local cluster-identity pins. Never put URLs in documentation, shell history, logs, Git, or chat. Reuse the same local Dev/Test clusters and per-cluster system-identifier pins across worktrees; do not recreate or reset either cluster.

## Authorization still required

No roles, ACLs, backups, database objects, migration records, or application data were changed. No Development migration was executed. The next owner authorization must explicitly cover (a) narrow Development role/ownership/ACL setup, (b) encrypted backup creation and separate restore test, and (c) applying exactly the three reviewed migrations. Production, staging, recovery, merge/deploy, and Checkpoints C/D remain out of scope.
