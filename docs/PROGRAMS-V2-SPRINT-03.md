# Programs V2 — Sprint 03: guided school Batch management

Development branch: `feature/unified-programs-admin`. Approved Sprint 02 parent: `a525fd67c5f20b8e7fa9378c6c662bb05f35c062`. Production/main baseline: `9612994b093c89c4e13332189804b5127544ebd1`. This work authorizes no merge, Production connection, deployment or Sprint 04.

## Audit and architecture

Existing Program → Course curriculum and Batch/BatchInstructor/BatchSession authorities support school delivery without copying curriculum. Existing Batch CRUD, persisted BATCHES_MANAGE, instructor identity constraints, exact Batch membership, academic audit, LMS entitlement and Enrollment provenance remain canonical. Existing Batch scope deliberately uses either Course or Program, not both. A guided school Batch therefore stores direct courseId, leaves programId null and derives the owning Program from Course. Client-supplied Program/Course reassignment fields are rejected, not trusted.

The missing pieces were school display metadata, a persisted Batch timezone, stale-edit protection and a contextual, paginated workflow. No School/Institution identity is created. Matching school names do not link Batches or infer an institution. Metadata is optional for legacy records; there is no school-name backfill or invented identity.

## Guided workflow

Programs → selected Program → Course → Batches → selected Batch now supports:

- Create School Batch with visibly fixed Course/Program, school/name, unique uppercase code, explicit IANA timezone, local start/end, status and optional persisted instructor assignments. Creation and initial assignments are atomic. Capacity has no existing policy/model and is honestly identified as unsupported.
- Search/filter/paginate all directly associated Batches, with school/code/dates/status, instructor coverage, active membership count, valid Course Enrollment count, Batch LMS setting and next scheduled class. Program-scoped/unscoped legacy Batches are not presented as directly associated school Batches.
- Dedicated Batch overview, metadata editor, instructor assignment, scheduled sessions, permission-gated read-only Student roster and informational registration-readiness panel. Prepare Registration opens the information panel; no tokens/links or grants are issued.
- Paginated Upcoming/History/All class views, instructor search and Student-ID search. Instructor assignments are fully listed; identity lookups are chunked. The shared Clerk search implementation refuses queries exceeding its existing 100-result limit rather than silently truncating them.
- Instructor removal shows affected upcoming-class counts and references on the current session page. Removal is rejected while any upcoming SCHEDULED occurrence still uses that instructor; reassign/cancel first. Held/expired/cancelled teaching references remain intact. No persona/role change makes assignment succeed.

Batch counts are aggregates, not private Student identities. Active membership count is not an assertion of Course Enrollment. Valid Enrollment counts use existing enrollmentAccessWhere provenance; they still do not certify effective LMS entitlement. Roster identity/Student-ID/Enrollment details require both BATCHES_MANAGE and STUDENTS_MANAGE, exact Course/Batch scope and post-directory permission rechecks.

## Session Builder integration

Schedule existing curriculum directly from the Batch workspace. It opens the existing Sprint 02 Session Builder with the Batch and timezone selected, preserving its canonical scheduling, instructor, content, publication and Webinar.gg controls. An existing occurrence opens by its opaque occurrence reference. Scoped discovery can resolve a selected Batch/occurrence beyond the existing 50-Batch/100-occurrence authoring lists without silently losing it. Tests exercise those limits explicitly. A new schedule from an existing occurrence clears the old selection and tracks the new occurrence.

The Batch workspace refreshes when the session modal closes, so saved classes are immediately available. The shared Admin data hook adds an optional refresh discriminator; its default behavior is unchanged. Existing Course metadata, curriculum editors and specialist Batch, Live Classes, attendance, recording and other routes remain available. Legacy UI assertions were updated for the intentionally replaced Course Batch entry point while still verifying specialist deep-link compatibility.

The approved join policy remains **15 minutes before start until end**, with the existing configurable bound. Student list/join authorization, entitlement overrides, exact membership, Marketplace provenance and publication gates are unchanged. Batch existence/ACTIVE status alone grants no Enrollment or LMS access. This workflow never creates a Student, Student ID, profile, BatchMembership, Enrollment, MarketplaceEntitlement or MarketplaceDelivery, and never changes progress/attendance.

## Permissions, transactions and audit

New private/no-store APIs live under `/api/admin/school-batches/[...path]`. They use existing Clerk/Admin identity, opaque handles, persisted permissions, same-origin/bounded mutation bodies and mutation limiting. Reads and writes validate Course/Batch relationships server-side; directory I/O cannot preserve revoked privilege. Unknown body fields, unsafe text, invalid dates/zones/DST times, malformed scope and duplicate codes fail closed.

Batch metadata and instructor mutations reuse transaction-level helpers extracted from AdminOperations, not a competing authority. Serializable PostgreSQL transactions, existing database code uniqueness, the shared Batch scheduling advisory lock and UUID management revisions provide duplicate/stale/concurrency protection. Legacy metadata, instructor and LMS-setting mutations also rotate the revision, preventing a guided stale save from overwriting those edits. Canonical Batch date edits cannot exclude retained non-cancelled sessions; school Batch scope cannot be rebound through legacy editing. No process-local authorization state is introduced.

Existing academic audit actions record Batch creation/updates, school metadata changes and instructor assignment before/after. LMS-setting changes retain their existing audit service. The guided metadata editor preserves that setting and never enables it as a side effect.

The existing Programs/Course page shell still requires ACADEMICS_MANAGE. Full guided UI users therefore need that existing page capability plus BATCHES_MANAGE. Batch-only operators retain specialist routes and may use the appropriately authorized Batch API; they cannot author curriculum or schedule through GuidedSessions. Roles were not broadened for convenience.

## Additive migration

Name: `20261203160000_guided_school_batches`

SHA-256: `be2747bc3fa099cae74da4b268068e5367046426aef603280810b49375cf3d34`

Only:

- nullable Batch.schoolName (text), Batch.timezone (text), Batch.managementRevision (UUID)
- school/timezone metadata bounds
- Batch(courseId, status, id) index

No table/enum/identity/enrollment authority, destructive SQL, historical migration modification, data rewrite, seed or backfill. All original 26 migration SQL files remain byte-for-byte unchanged. Existing Batch values and references are preserved; new fields remain null until explicitly managed.

Clean isolated Test installation and populated 26→27 upgrade passed, including Prisma schema comparison with no differences. Historical migration fixtures now explicitly select only columns available at their pinned old schema; upgrade assertions remain intact.

Guarded repeatable local command: `npm run db:migrate:programs:batches:local`. It validates local Development mode/identity/origins, exact loopback mentoralm_dev/public identity, complete release checksums/contiguous ledger and permits only this migration to be pending. Applied to local mentoralm_dev/public: **one migration; final ledger 27, all checksums matching**, independently verified in a read-only transaction. Test writes/cleanup used only validated randomized schemas inside a separate loopback `_test` database. No shared reset or Production connection occurred. Use a reviewed forward fix rather than deleting applied migration history.

## Final validation

| Check                                      | Result                           |
| ------------------------------------------ | -------------------------------- |
| New Sprint 03 domain/concurrency/migration | 16 passed                        |
| Sprint 01 domain                           | 8 passed                         |
| Sprint 02 domain                           | 19 passed                        |
| D4/L1–L4/A1–A4/roles                       | 158 passed                       |
| Marketplace M1–M6                          | 406 passed                       |
| P1/provider unit                           | 24 passed                        |
| Admin navigation + legal                   | 10 passed                        |
| Total domain/unit/integration              | **641 passed, 0 failures/skips** |
| New Batch Playwright                       | 4 passed                         |
| Sprint 01/Sprint 02 Playwright             | 4 + 5 passed                     |
| Existing Admin UI Playwright               | 35 passed                        |
| Total browser                              | **48 passed**                    |

New tests cover scope mismatch/IDOR, two school Batches per Course, metadata, valid/invalid instructor assignment, legacy bypass fences, affected history, duplicate creation, concurrent stale writes, revocation including directory waits, exact roster isolation/counts, pagination, explicit discovery beyond authoring limits, no implicit access grants and additive populated upgrades.

New browser checks use real React and canonical services via a test-only transport against isolated PostgreSQL. They cover creation/editing, instructor assignment/removal, registration information, session scheduling/link handoff, exact occurrence reopening, saved-session refresh and 1440/820/390 layouts with axe checks. No real Webinar.gg request is sent. Existing Admin UI tests cover retained navigation, focus, light/dark layouts and accessibility.

Typecheck, ESLint, Prisma validation, changed-file formatting and Git diff checks pass. Safe optimized build passes with local provider configuration excluded in the child environment and outbound network blocked: zero external requests sent. Source/history/client signature/private-value scans report zero findings. The repository-wide format command still fails only on three unchanged baseline files: scripts/production/bootstrap-first-governor.ts, scripts/production/intent.ts and tests/production-providers.test.ts. They were not reformatted in this sprint.

Intermediate invalid-timezone error mapping, historical fixture projections and obsolete browser-entry assertions were corrected and affected checks rerun; intermediate logs are retained. An initial D4 browser command refused startup with START_REFUSED; no browser cases ran in that attempt. The correct D4 domain suite passed all 15 tests. **Real Clerk + deployed Next HTTP E2E remains unexecuted and mandatory before release.** Existing Webinar room handoff/actual room-format verification also remains a release gate; this sprint does not claim provider acceptance.

Ignored evidence: `docs/reviews/programs-v2-sprint03/`, including test logs, ledger proof, safe-build/egress results and 1440/820/390 Batch workspace/scheduling screenshots. Captures/logs, environment values, generated clients, local databases and the owner reference image are excluded from commits.

## Files changed

- `docs/PROGRAMS-V2-SPRINT-03.md`
- `package.json`
- `playwright.school-batches.config.ts`
- `prisma/migrations/20261203160000_guided_school_batches/migration.sql`
- `prisma/schema.prisma`
- `scripts/programs/migrate-batches-local.ts`
- `src/app/api/admin/school-batches/[...path]/route.ts`
- `src/app/api/admin/session-builder/[...path]/route.ts`
- `src/components/admin/academic/Builder.tsx`
- `src/components/admin/academic/CourseContext.tsx`
- `src/components/admin/client.ts`
- `src/components/admin/programs/ProgramsHub.tsx`
- `src/components/admin/programs/SchoolBatchForm.tsx`
- `src/components/admin/programs/SchoolBatchPeople.tsx`
- `src/components/admin/programs/SchoolBatchWorkspace.tsx`
- `src/components/admin/programs/SchoolBatches.tsx`
- `src/components/admin/programs/SessionBuilder.tsx`
- `src/components/admin/programs/school-batch-types.ts`
- `src/lib/admin/guided-batches.ts`
- `src/lib/admin/guided-sessions.ts`
- `src/lib/admin/operations.ts`
- `src/lib/lms/access-admin.ts`
- `src/lib/production/migrations.ts`
- `src/styles/admin-programs.css`
- `tests/admin-a1-migration.test.ts`
- `tests/admin-roles-migration.test.ts`
- `tests/admin-ui.spec.ts`
- `tests/guided-sessions.test.ts`
- `tests/helpers/admin-ui/data.ts`
- `tests/helpers/l3-fixtures.ts`
- `tests/helpers/school-batch-browser.ts`
- `tests/helpers/school-batches.ts`
- `tests/production-p1.test.ts`
- `tests/school-batches.spec.ts`
- `tests/school-batches.test.ts`

## Stop and review

Development review recommendation: **PASS**, subject to independent architecture/code review and the explicit release gates above. No Production database/config/Clerk/DNS/Upstash/payment changes, merge, deployment, registration issuance or Sprint 04. Draft PR #1 preserves Sprint 01/02 history and adds this sprint separately.
