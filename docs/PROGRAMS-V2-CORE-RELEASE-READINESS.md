# Programs V2 core-only release readiness

## Private uploads

`MENTORALM_PRIVATE_UPLOADS_ENABLED` is a server-side flag. In Production, missing or `false` disables new Course lesson/resource attachments and file-based Assignment submissions; only an explicit `true` enables those operations. An explicit `false` disables them in every environment. Development/Test retain their existing behavior when the flag is unset. The runtime rejects values other than `true` or `false` in Production.

Admin authoring disables file attachment controls and file-based Assignment modes when uploads are off. API routes and domain services independently enforce the flag. Existing authorized downloads and existing submission history remain readable. Text-only Assignment submission remains available. The flag does not configure storage, and it never enables recording upload or playback; the existing recording adapter remains unavailable in Production.

## Isolated Programs V2 migration rehearsal

The rehearsal is separate from the guarded Production migration procedure. It reads an explicit Neon project and branch through Neon’s API, confirms the direct database URL host belongs to an active endpoint on that exact non-primary branch, and rejects the configured Production branch ID, Production-like branch names, local/ambiguous URLs, or missing operator confirmation. It accepts only the pinned 25-migration prefix, verifies the 28-entry directory manifest and SHA-256 checksums, applies the three pending Programs V2 migrations, then validates all 28 ledger entries and unchanged row counts for every table that existed before the upgrade.

Use a disposable, isolated non-Production copy only. The command requires these local/secret environment values:

- `NEON_API_KEY` — Neon API credential, kept in a local secret manager.
- `NEON_PRODUCTION_PROJECT_ID` and `NEON_PRODUCTION_BRANCH_ID` — exact Production identifiers used only for target rejection.
- `PROGRAMS_REHEARSAL_DATABASE_URL` — direct strict-TLS URL for the isolated rehearsal branch and database.

Run with explicit reviewed target identifiers and the confirmation phrase:

```sh
npm run db:migrate:programs:rehearsal -- \
  --project-id=<verified-neon-project-id> \
  --branch-id=<verified-isolated-branch-id> \
  --database-name=<verified-database-name> \
  --confirm-isolated-copy=I_HAVE_VERIFIED_THIS_IS_AN_ISOLATED_NON_PRODUCTION_COPY
```

The script never falls back to `DATABASE_URL`, never runs `prisma migrate reset` or `db push`, and does not inherit the Neon API credential into Prisma’s migration process. It performs a one-way migration rehearsal; it does not downgrade or drop the target on failure. Re-run only after reviewing the isolated target and its migration ledger.
