# MentoraLM Admin 2.0 — Sidebar and Programs

## Scope delivered

- Reorganized Admin navigation into the approved Dashboard, Academics, People, Operations, and System groups. Individual entries continue to be filtered by persisted permissions; mobile drawer keyboard and focus behavior remains in the existing shell.
- Replaced the Programs selector with a searchable, paginated card directory. Course counts come from the Program/Course relation. Cards show optional metadata, Manage Program, View Courses, Edit Program, and Add First Course for an empty Program.
- Added a three-step Program creation wizard: required name and optional metadata, optional eligible Course selection, and explicit review/confirmation. Empty Programs remain valid. Course attachment is transactional and only accepts currently unassigned Courses; it does not publish, enroll, charge, or grant access.
- Added a Program workspace that uses the existing Course Builder for creating a new Course and shows existing Courses with their independent draft/published state.

## Data and authorization

Migration `20261207120000_admin2_program_metadata` adds nullable `Program.description` and `Program.thumbnailPath` columns with length and allowlist constraints. It performs no backfill. It was applied to a fresh, loopback-only isolated local `mentoralm_dev` cluster and isolated Test schemas; no existing shared Development or Production database was modified.

Reads and writes continue through the existing Admin academic API and persisted permission checks. Course references are resolved server-side, ownership is checked in the same transaction, reassignment is rejected, and Program mutations use the existing academic audit path.

## Validation

- Production build: passed with local Development-only configuration.
- TypeScript typecheck: passed.
- ESLint: passed.
- Prisma validation: passed.
- Focused navigation/Programs domain tests: 15 passed, 0 failed.
- Admin A2 domain regression: 21 passed, 0 failed.
- Focused Admin UI fixture tests: 5 passed, 0 failed. These use the repository's offline synthetic UI harness and are test evidence only, not genuine application screenshots.
- Prisma formatting, changed-file Prettier, and `git diff --check`: passed.
- Local authenticated Admin workflow: passed against the isolated `mentoralm_dev` database with a synthetic Clerk Development identity. Course create, linked Program create, empty Program create, metadata edit, workspace reads, and unauthorized API denial were exercised through the real browser and HTTP routes.
- TypeScript typecheck, ESLint, Prisma validation, production build with local-only configuration, Admin A2 domain regression, and `git diff --check`: passed; Admin A2 domain tests: 21 passed, 0 failed.
- Full-repository `npm run format:check`: reports pre-existing formatting issues in four unchanged files: `scripts/production/bootstrap-first-governor.ts`, `scripts/production/intent.ts`, `scripts/programs/rehearsal-guards.ts`, and `tests/production-providers.test.ts`. The changed implementation report passes focused Prettier validation.

## Local Development verification and screenshots

The Clerk Development keys in the ignored `.env.local` were verified without printing or changing their values. The existing local PostgreSQL instance on port 5432 had a different migration history and existing records, so it was left untouched. An isolated PostgreSQL 16 cluster was started on loopback port 5433 with a fresh `mentoralm_dev` database; all 29 migrations in this feature checkout were applied there and Prisma reports the schema up to date.

A synthetic Clerk Development identity signed in through a short-lived Clerk sign-in ticket in a real browser session. The canonical local provisioning route created its MentoraLM User record. The guarded `dev:admin-role` command added ADMIN while preserving primary STUDENT; the guarded local Governance bootstrap then granted the local synthetic operator full Admin permissions and wrote the existing audit records. No owner or real student identity was used.

The running application at `http://localhost:3000` was exercised through authenticated UI actions and the actual Admin HTTP routes. A draft Course was created through the existing Course Builder; the wizard attached it to one Program, and a second Program was created empty. Program metadata was edited, both Program workspaces opened, and their Course counts/relationship were visible. All observed authenticated Admin API responses for these actions were 200; a separate unauthenticated Admin API request returned 401. Neither Course was published and no Enrollment, payment, or LMS grant was created. Synthetic test Courses/Programs from failed/repeated screenshot passes were removed from the isolated local database after verifying they had no related academic, batch, enrollment, media, or commerce records. The final screenshot run left only one linked Program, one empty Program, and one draft Course for local review.

Genuine application screenshots (not fixtures or intercepted responses) are saved here:

- `docs/screenshots/admin2/desktop-programs-sidebar.png` — desktop Admin sidebar and Programs directory.
- `docs/screenshots/admin2/desktop-create-details.png` — wizard Step 1, Program Details.
- `docs/screenshots/admin2/desktop-create-add-courses.png` — wizard Step 2, one eligible draft Course.
- `docs/screenshots/admin2/desktop-create-review.png` — wizard Step 3, review and confirmation.
- `docs/screenshots/admin2/mobile-programs-navigation.png` — mobile Programs page with the accessible navigation drawer open.

The desktop and mobile pages had no horizontal overflow at 1440×1000 and 390×844 respectively. The mobile drawer opened via its accessible navigation button. The profile/avatar remained visible in the header. Next.js development overlays were excluded from the captures; the application UI itself is genuine.

## Local-only readiness caveat

`/api/readiness` returned 503 on this feature branch. The release readiness manifest contains the prior 28 migrations and rejects the additional additive Admin 2.0 migration. This check was left fail-closed and no release manifest or migration safety guard was changed. The Admin pages and authenticated academic APIs used for this review operated successfully against the isolated local database. This is a local readiness limitation to resolve through the release review process, not evidence of a Production database change.

## Release boundaries

This branch is for review only. No Production database, credentials, deployment, payment, Replit workspace, or DNS was accessed or modified. The additive migration has not been run against any shared or Production database.
