# MentoraLM Programs V2 — Accelerated Readiness Evidence

**Evidence scope:** local Development/Test only, on `feature/unified-programs-admin` at `f134c2c1081b62a2908fecef061eedae07ec8029`. This is not deployed Production evidence.

## Readiness matrix

| Workstream                           | Status                                  | Evidence / remaining gap                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------ | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Staging                              | **BLOCKED**                             | Safe local Test resources exist; no isolated deployed staging runtime/hostname, staging Clerk, trusted public ingress, durable private media or real Webinar.gg integration. No service was provisioned.                                                                                                                                                                                        |
| Continuous school lifecycle E2E      | **NOT TESTED**                          | No single HTTP-route end-to-end suite covers the full lifecycle. Existing Sprint 01–06 browser suites combine real local HTTP coverage for selected Admin/LMS flows with fixture/service interception for school registration and Programs. These are not equivalent to the requested continuous lifecycle.                                                                                     |
| Component security/regression        | **VERIFIED (prior Sprint 07 evidence)** | See test evidence below. The confirmed reports are in `docs/reviews/programs-v2-sprint07/{domain,browser,final-targeted}`. Component results do not prove cross-system continuous lifecycle.                                                                                                                                                                                                    |
| Migration 25→28                      | **VERIFIED**                            | On a populated, disposable `*_test` schema: 25-migration baseline upgraded through the last 3 migrations; all 28 `_prisma_migrations` checksums equaled SHA-256 of the repository migration SQL. Five representative rows (2 Users, 1 Course, 1 Batch, 1 Enrollment, 1 BatchMembership) remained intact.                                                                                        |
| Backup / restore                     | **VERIFIED**                            | `pg_dump` of that isolated schema restored into a second generated `d4_…` schema in the same isolated Test database. Counts matched and all 28 migration ledger rows were present. Both generated schemas were dropped after verification.                                                                                                                                                      |
| Application rollback compatibility   | **PARTIALLY VERIFIED**                  | The final three SQL migrations were reviewed and exercised as additive; populated legacy rows survive. An old application artifact was not booted against the upgraded schema, so runtime rollback compatibility remains **NOT TESTED**.                                                                                                                                                        |
| Performance                          | **LIMITED VERIFIED**                    | A local synthetic PostgreSQL workload of 100 Users, 10 Batches and 1,000 active BatchMembership rows returned 1,000 rows in 30 repeated count queries. Measured p50 0.15 ms, p95 0.26 ms, min 0.14 ms, max 0.71 ms; `EXPLAIN ANALYZE` used `BatchMembership_batchId_status_idx` (0.086 ms executor time). These are local database timings, not application/API latency or capacity benchmarks. |
| Providers / external legal decisions | **BLOCKED**                             | No public staging/provider verification. Real Webinar.gg handoff, external email delivery, public ingress rate-limiting, durable media, alert delivery, guardian-consent/legal policy review and Production payment activation remain unverified or separately gated. No Razorpay Live use.                                                                                                     |
| Production                           | **NOT TOUCHED**                         | No Production connection, resource, migration, cache, environment, DNS, deployment or payment operation occurred.                                                                                                                                                                                                                                                                               |

## Staging specification (not provisioned)

The actual environment used was the existing local Test database (`*_test`) with a per-run disposable `d4_<24 hex>` schema and a local Next.js server. It is isolated from local Development, but it is not a staging-equivalent deployment.

The next non-public staging environment should use:

1. A separate Replit Reserved VM deployment, access restricted to the review team, with its own staging hostname and no Production DNS changes.
2. A dedicated Neon non-Production branch/database with isolated credentials and restore permissions; never reuse the Development or Production connection.
3. A Clerk Development test instance and synthetic users, independent of Production Clerk identities.
4. A separate non-Production Upstash Redis instance for shared rate limits; trust client identity only from the configured ingress boundary.
5. Private object storage with test-only credentials, lifecycle cleanup and no public playback URLs.
6. Better Stack staging source plus Replit deployment logs with verified redaction and one delivered test alert.
7. A synthetic Webinar.gg test account/room and an approved external email test path.

Unprovisioned dependencies: owner-approved staging hostname/access boundary; Replit deployment permission; isolated Neon database credentials; Clerk Development credentials scoped for staging; Upstash credentials; private media bucket; Webinar.gg test room; external email sandbox; Better Stack source/alert destination. No paid resource was created in this task.

## Migration and recovery detail

The populated baseline was the approved 25th migration, `20261119120000_marketplace_delivery_activation_guard`; the rehearsal applied the remaining three migrations and reached 28/28. The last three are:

1. `20261203120000_guided_live_classes`
2. `20261203160000_guided_school_batches`
3. `20261203190000_school_registration`

The migration files add bounded fields/tables, indexes and constraints. They do not rewrite Student IDs, primary personas, StudentProfile rows, Enrollment history or Marketplace history. No historical migration was modified. The restore and checksum proof used only the guarded local `*_test` connection and disposable `d4_<24 hex>` schemas. No destructive reset was used.

## Existing regression evidence (Sprint 07)

These logs predate this readiness turn but are from the same approved feature HEAD and were reused rather than rerunning unchanged suites. The latest targeted reruns supersede the initial failures in the listed suites.

- **Domain:** 663 passed, 0 failed, 0 skipped across the existing Sprint 07 domain execution logs for Admin A1–A4, D4, LMS L1–L4, Marketplace M1–M6, P1, Programs V2, school registration/batches and guided sessions. The source logs are in the local ignored review directory and are not staged.
- **Browser, latest per suite:** 128 passed, 2 skipped, 0 outstanding failed, 0 timed out. D4's two skips are the desktop/mobile variants of the missing-database fallback case; the configured isolated-Test persistence path ran instead. The initial A1/L1/L4/M1 attempts contained 7 failures; final targeted reruns passed A1 (2), L1 (4), L4 (4), and M1 (4). M2–M6 each passed against a safe test-origin optimized build after the intentional public-config mismatch refusal.
- Browser logs include Admin UI (35), Admin A1–A4 (10), LMS L1–L4 (16), Marketplace M1–M6 (14), Dashboard D1–D4 (34 pass plus 2 skip), Programs workspace (4), guided sessions (5), school batches (4) and school registration (6).
- The suite harnesses are mixed: some workflows use real local Next routes and real Clerk Development sessions; some intentionally intercept service/API behavior. In particular, the school-registration and Programs UI suites are not full real-route lifecycle E2E. The summary is preserved here, but ignored raw logs are not part of the pushed review artifact.

## Checks executed for this readiness update

- `npm run db:validate` — **PASS**.
- `npm run typecheck` — **PASS**.
- `npm run lint` — **PASS**.
- `MENTORALM_ENV=local npm run build` — **PASS**, optimized local build; no deployment or database migration.
- `npx prettier --check docs/PROGRAMS-V2-DEPLOYMENT-RUNBOOK.md docs/PROGRAMS-V2-ACCELERATED-READINESS.md` — **PASS**.
- `npm run format:check` — **FAIL on existing baseline formatting only:** `scripts/production/bootstrap-first-governor.ts`, `scripts/production/intent.ts`, and `tests/production-providers.test.ts` are unchanged by this task. No unrelated formatting was applied.
- `git diff --check` — **PASS**.

## Owner decisions before staging / Production

- Approve the non-public staging topology, trusted ingress/rate-limit boundary, isolated Clerk tenant, private media provider/lifecycle, and real classroom provider account.
- Obtain legal/owner approval for minor/guardian consent verification, sponsorship authority evidence, retention/deletion, incident handling and student notices. Existing registration references are staff attestations, not independently verified evidence.
- Approve external mail/SMS provider and alert-delivery setup if required.
- Keep Production migrations, cache initialization, Replit runtime/domain, Clerk Production and Razorpay Live activation on separately authorized rollout plans.

## Recommendation

**NO-GO for Production rollout; continue independent review.** The safe migration and local restore rehearsal passed, and existing component regression evidence is strong. Release readiness is incomplete because a deployed staging environment and the requested single continuous real-route school lifecycle E2E have not been established; runtime rollback testing and external provider/legal gates also remain open.
