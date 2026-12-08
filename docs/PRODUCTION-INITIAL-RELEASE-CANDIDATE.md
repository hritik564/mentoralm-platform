# Initial Production Release Candidate — Admin 2.0 and Student LMS

**Status: candidate preparation only. No Production connection, migration, merge, or deployment has occurred.**

## Source reconciliation

- Candidate branch starts from Admin HEAD `7ef48d6bb0572d7cf52833145434c175413c4810`.
- GitHub security HEAD `caffe79b3f9ed5303e46263e9e4b6353a35dde74` is an ancestor of that Admin HEAD.
- Replit workspace commit `a19a684b7ce668f9d523e5b59a5fa9a2b3fd4e57` has parent `66086addcd78dfdeb2d2871aa6821c3f514ca86d`. Its four-file diff is Development-preview configuration: a local port/workflow that clears Production service variables before local Next development, generated Next guidance/type references, and a development-only origin allowlist. The published deployment commands were unchanged. These Development-only changes are not imported into the candidate. The candidate retains the existing production `.replit` build/start commands and Next security configuration.
- Replit deployment metadata does not identify the currently published source SHA. Do not assume the published site runs `a19a684` until the owner verifies that in Replit.

## Deferred admission/provider isolation

This candidate removes the school-managed Batch admission layer coherently and leaves Webinar.gg automation out of runtime:

- No provider webinar ID is read or written by application services and no Admin UI indicator or automatic classroom creation is present. The nullable `BatchSessionLiveAccess.providerWebinarId` field and its historical additive migration remain in the schema/history for compatibility, but are unused. Existing manual meeting URLs and server-side student/instructor join authorization remain.
- No Batch registration-link or roster tables/models, seat-limit field, claim page, token API, CSV roster tools, school authorization model, school-authorization columns, or associated service/UI routes.
- The future migrations remain in the Admin development branch history; this release branch omits those migration directories so `prisma migrate deploy` cannot apply them.
- Existing Admin enrollment of a previously registered student into a Batch and its Course remains through the authorized endpoint. It continues to verify persisted Admin permissions, active Clerk identity, Student role/ID, explicit LMS denial, Marketplace purchase gates, Course/Batch publication/access, and writes the existing audit event.
- Existing public school-registration code is already closed by the Production server-side feature gate. This candidate does not enable it.

## Release migration manifest

The candidate manifest contains 31 migrations: the 28-migration security baseline, the previously recorded `20261205120000_webinar_provider_mapping` migration, and exactly two Admin 2.0 migrations. This preserves a 29-migration prefix before Admin 2.0:

1. `20261207120000_admin2_program_metadata` — SHA-256 `1df067b2226ca96d61aaf4e444e8ef23d4fbc6490a1059277707be68978db35b`
2. `20261207150000_admin2_phase1_batch_sessions` — SHA-256 `4270d4d72bb16a7d6292cc1572fdb61d5554fd851260943400e0e67f5b22f469`

Both are additive. The first adds optional Program presentation metadata. The second adds optional Batch description, curriculum Section linkage and held-session completion time with FK/check/index constraints. It also prevents duplicate scheduling of the same curriculum Session in one Batch; repeat scheduling is deferred.

The release retains the earlier Webinar.gg mapping migration to preserve migration history, but removes all runtime use of that mapping; it does not create or join webinars automatically. The feature-branch migrations omitted from this release artifact are `20261207170000_admin2_phase1_batch_enrollment` and `20261208120000_school_batch_admission_authorization`. The first contains Batch-link/roster/capacity schema outside launch scope; the second depends on school authorization. Their models, APIs, and UI are also absent, so the release does not require these tables/columns. No retained migration SQL was edited. Production’s actual applied ledger remains unverified.

Migration risk review: the two Admin migrations add nullable columns with checks, a foreign key, and indexes only. They perform no backfill, row update/delete, table drop, column type change, or required-column conversion. The retained webinar mapping migration adds one nullable field, a unique index, and a format check; existing rows receive NULL, so it does not activate Webinar.gg behavior. The indexes and constraints still need ordinary PostgreSQL locks and validation work; impact on live table sizes/latency is unknown until the database is inspected. No destructive or incompatible SQL was found in the three candidate-pending migrations.

## Read-only Production preflight

An approved Neon catalog-only read confirmed project `tiny-pond-07211636`, branch `br-muddy-heart-b35to5eo` named `production`, and database `mentoralm`. The branch is ready, primary/default, and currently unprotected. The catalog shows canonical `Enrollment`, `BatchMembership`, `Batch`, and `BatchSession` objects; it does not show `BatchRegistrationLink`, `BatchRosterEntry`, or `SchoolBatchAdmissionAuthorization`. This supports that the removed enrollment-link migration is not needed for existing Admin-managed enrollment. It also shows the three candidate migration schema additions are absent: `Program.description`/`thumbnailPath`, `Batch.description`, `BatchSession.sectionId`/`completedAt`, and `BatchSessionLiveAccess.providerWebinarId`. Existing school-registration/sponsorship tables are present from prior schema history; runtime access must remain fail-closed. No application records or migration rows were read.

`PRODUCTION_READONLY_DATABASE_URL` is not configured in the local operator environment, so migration ledger names/checksums, data, full structural compatibility, and read-only role privileges remain unverified. Do not substitute a writable URL. Once the owner supplies the scoped role/connection and confirms branch identity, run `npm run prod:db:preflight -- --confirm-production=mentoralm --expected-host=<owner-verified-direct-host> --change-ticket=<ticket>`. The role needs CONNECT, public schema USAGE, and SELECT on `_prisma_migrations`; table/column inspection uses PostgreSQL catalogs, so it does not need SELECT access to student/application rows. Strict TLS certificate and hostname validation is enforced. The guard rejects elevated roles, memberships, database/schema creation, and public table/sequence writes. The preflight reports applied/pending migration names and checksums, plus a Prisma-derived public table/column name comparison that accounts for known pending additive columns. It does not compare SQL types, defaults, indexes, constraints, owners or grants; those need a reviewed structural inventory before deployment. The command does not apply migrations. If the verified ledger is the 28-migration security baseline, the required pending sequence is exactly `20261205120000_webinar_provider_mapping`, `20261207120000_admin2_program_metadata`, and `20261207150000_admin2_phase1_batch_sessions`; the removed batch-enrollment and school-admission migrations are not part of this release.

The offline check is `npm run prod:preflight -- --confirm-production-configuration`; it makes no network connection. It validates this candidate’s release manifest and configured runtime settings but cannot verify live Production values or providers.

## Runtime configuration to verify (names only)

Replit’s read-only configuration view found the names `MENTORALM_ENV`, `PRODUCTION_DATABASE_NAME`, `DATABASE_URL`, both Clerk keys, both Upstash REST keys, `RATE_LIMIT_BACKEND`, and the three public origins in Shared secrets. It found `NODE_ENV`, `PORT`, `REPLIT_BOOTSTRAP_HOST`, `PRODUCTION_HTTPS_CONFIRMED`, `MENTORALM_PRIVATE_UPLOADS_ENABLED`, and `MENTORALM_SCHOOL_REGISTRATION_ENABLED` absent from Shared secrets. These are not proof of values bound to the serving deployment; Production app secrets are configured separately. No values were read. The app’s `GET /api/readiness` returned HTTP 200 `ready`, but that alone does not prove Production mode, domain/provider binding, or migration ledger. The safe code defaults disable private uploads and school registration when either `MENTORALM_ENV` or `NODE_ENV` is production. Verify those runtime modes before replacing the app. Set `PRODUCTION_HTTPS_CONFIRMED=1` only after ingress TLS is verified to enable HSTS. The migration operator alone receives `MIGRATION_DATABASE_URL`; the read-only preflight operator receives `PRODUCTION_READONLY_DATABASE_URL`. Neither operator credential belongs on the serving VM. Optional safe-log variables are `BETTER_STACK_INGEST_URL` and `BETTER_STACK_SOURCE_TOKEN`.

Private media remains unavailable without a verified Production private-storage adapter. Do not enable uploads or recordings. Email, WhatsApp and payment activation remain outside this release; no live-payment configuration or transaction was tested.

## Rollback

The currently published app reports successful status at `https://mentoralm.com` with deployment ID `d001f252-48ba-41fc-8ae9-e3d9f5668501`. Its source SHA is not exposed. The Replit workspace source was previously observed at `a19a684` (parent `66086add`), but neither that source nor the local `66086add` publish marker is proven to be the serving artifact or a successful prior deployment. No directly promotable prior artifact was identified. Rollback is not verified as executable. The documented workflow restores a workspace checkpoint and then requires publishing again. Before deployment, the owner must identify a recoverable checkpoint/artifact, confirm its SHA and compatibility with the post-migration schema, and rehearse restore/publish on an isolated target. Application rollback does not reverse migrations; retain additive schema and use a forward-compatible app version or fix. The Production Neon branch is currently unprotected; protect it before any migration operation.

## Fast-track verification note

Targeted Admin enrollment, Live Classes, LMS, and quiz/assessment regressions are the release gate for this simplified scope. The broader Marketplace M6 domain suite is isolated from that gate: its current run reported 83 passing tests and one integrity test could not start because the ignored `docs/reviews/marketplace-m6/baseline.json` checksum evidence is absent from this checkout. That baseline was not recreated or weakened. Marketplace acceptance is not claimed by this release preparation.
