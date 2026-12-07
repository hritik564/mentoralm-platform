# Reusable local MentoraLM environment

## Worktree configuration

Each worktree keeps its own ignored `.env.local`; never commit it or copy its contents into logs, terminal transcripts, screenshots, or chat. Set restrictive permissions with `chmod 600 .env.local`. Configure the Clerk **Development** keys and `MENTORALM_ENV=local` through the approved local secret workflow. Do not use Production keys.

Pin each local cluster with its corresponding `MENTORALM_DEV_PGDATA` / `MENTORALM_DEV_SYSTEM_IDENTIFIER` or `MENTORALM_TEST_PGDATA` / `MENTORALM_TEST_SYSTEM_IDENTIFIER` pair. These are local identity metadata, not credentials. Populate them only after independently verifying the running service's postmaster PID file and `pg_controldata` output. Do not silently accept a changed system identifier or infer a cluster identity from a database name alone.

Database targets are intentionally fixed:

| Target      | Variable            | Database         | Loopback port | Use                                                |
| ----------- | ------------------- | ---------------- | ------------- | -------------------------------------------------- |
| Development | `DATABASE_URL`      | `mentoralm_dev`  | `5432`        | Local application data; never use as a test target |
| Test        | `TEST_DATABASE_URL` | `mentoralm_test` | `5434`        | Existing isolated, persistent Test cluster         |

For Test runs set `ALLOW_DATABASE_TESTS=1` explicitly. The Test credential is for `mentoralm_test_migrator` only. Do not recreate/reset the Test cluster, copy Production or staging credentials, or make the Test URL point to the Development database. Preserve any unrelated keys already in a worktree’s `.env.local`.

## Read-only preflight

Run one target at a time:

```sh
npm run db:preflight -- dev
npm run db:preflight -- test
```

The preflight loads the current worktree’s ignored configuration and does not run Prisma commands that write to a database. It verifies local environment mode, Development Clerk key prefixes, target URL shape, loopback host/port/database, connected database/schema/role, and the physical PostgreSQL cluster system identifier from local `pg_controldata` against the configured local data directory and postmaster port. It also verifies the migration directory manifest and SHA-256 checksums, and the ordered, successful migration-ledger prefix. It prints only sanitized endpoint and migration metadata plus a one-way cluster fingerprint; never add credentials to diagnostics.

For Development, pending migration names are reported as `PENDING_MIGRATIONS`. A missing, failed, rolled-back, out-of-order, unknown, or checksum-mismatched ledger is an error. Missing or changed migration source files report the affected migration and corrective action. Production-like, deployed, CI, or unknown environment modes are refused. Test preflight additionally requires `ALLOW_DATABASE_TESTS=1` and the dedicated non-elevated `mentoralm_test_migrator` role.

The Test cluster is the existing separate PostgreSQL service at `127.0.0.1:5434`, with its own data directory. It is not a Development database. Worktrees reuse it by configuring the approved Test connection in their own ignored file; no database or role provisioning is part of normal setup.

## Start and preview

Use the single fail-closed startup command:

```sh
npm run dev:local
```

It runs Development preflight with `--require-current` and starts Next.js bound to `127.0.0.1` only after the configured Development database has the complete, source-verified migration ledger. Preview at `http://127.0.0.1:3000`. If migrations are pending, startup exits with the exact names and asks for separate migration review/authorization; it never applies them automatically. To inspect a behind database without starting the app, run the read-only preflight directly.

Database test access is always explicit and separate. Use the project's focused test command only after checking its database harness and opt-in requirements; the preflight itself never creates schemas, applies migrations, resets data, or changes role/database configuration.

## Rehearsal baseline and present state

The reusable Test cluster's previously approved rehearsal established 32 successful migrations: the verified 29-migration historical prefix followed by exactly the three approved Admin 2.0 migrations. Its source and checksums are checked against the repository manifest at every preflight. A read-only Development preflight at `127.0.0.1:5432` confirmed 29 successful migrations and these three pending entries:

- `20261207120000_admin2_program_metadata`
- `20261207150000_admin2_phase1_batch_sessions`
- `20261207170000_admin2_phase1_batch_enrollment`

No Development migration is authorized by this workflow. Therefore `npm run dev:local` correctly remains stopped until those migrations are separately reviewed and authorized. The current worktree’s `.env.local` does not include `DATABASE_URL`; configure Development through the approved local secret workflow before startup. The read-only diagnostic observed that the existing `hritikgupta` role has superuser/create-role/create-database attributes; this workflow did not alter it. Avoid persisting that role as an application runtime credential. A dedicated non-elevated Development runtime role remains advisable and would need separate authorization to provision.

## Troubleshooting

- `DATABASE_URL`/`TEST_DATABASE_URL` missing: configure the named variable in this worktree’s ignored `.env.local`, then verify mode `600`.
- Wrong database, port, or host: use the fixed target table above; do not repoint one environment to another.
- Clerk keys missing or not Development keys: load the existing Clerk Development configuration; never substitute Production credentials.
- Test role is elevated or wrong: stop and request a reviewed role correction; do not grant permissions as part of preflight.
- Pending migrations: preflight reports them; stop before startup if `--require-current` is used and obtain separate authorization for any migration.
- Missing/changed migration source or ledger mismatch: restore/review the approved migration source and investigate. Never edit `_prisma_migrations` to make preflight pass.
- Database identity query fails: check that PostgreSQL is listening on the approved loopback endpoint and that the configured role can read `current_database`, `current_schema`, `pg_database`, `pg_roles`, and `public._prisma_migrations`. The preflight intentionally does not require elevated SQL access to `pg_control_system`; cluster identity is independently read from the local data directory. Do not add elevated grants automatically.
