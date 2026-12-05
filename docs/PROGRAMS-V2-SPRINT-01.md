# Programs V2 — Sprint 01

Development branch: `feature/unified-programs-admin`. Audited initial development commit: `fc754c91588a2091ee81d13371a69af577005db1`. Approved Production baseline: `9612994b093c89c4e13332189804b5127544ebd1`. No Production access, deployment or main integration is part of this sprint.

## Baseline audit

The initial commit added ProgramsHub, its page and an optional CourseEditor Program preselection. Baseline typecheck/lint and the existing A2 domain (20) and navigation (4) tests passed. Integration gaps remained:

- The closed Admin path allowlist did not accept `/admin/programs`; `adminHref` could fall back to `/admin`. Sidebar grouping, path permissions and Learning destinations did not include the hub.
- The page had no exact academic server-side page guard. Existing academic APIs and transactional writes already correctly required persisted `ACADEMICS_MANAGE`; no client-only authority was added.
- Programs/Courses were first-page only. Creating a Program cleared selection instead of proceeding to Courses; existing Programs could not be edited in the hub. Guided Course creation allowed changing the selected parent.
- Program authoring remained duplicated in the old Courses tabs. Builder foregrounded Section/item implementation rather than Course/Program context, session counts and next steps.
- Browser axe exposed an existing Builder `aria-label` on a generic div. The curriculum region now has an explicit valid role.

## Implemented workspace

Learning → Programs is the academic setup entry. Select/search/page Programs, create/edit a Program, add Courses to its fixed selected parent, page Courses and enter the existing Course Builder. Creating a Program selects it immediately. Both lists suppress stale/error data while requests are loading or fail.

Six visible setup stages explain Program → Courses → Curriculum → Batches → Registration → Delivery. Guided stages 4–6 are explicitly future work, with no pretend controls. Working specialist Batch/Live Session/public catalogue links remain permission-scoped. `/admin/courses`, existing creation intents, Course editing, assessment/bank routes, Batches and delivery tools remain available. The old Courses list links back to the hub instead of duplicating Program authoring tabs. Independent Courses remain supported through specialist administration.

Curriculum sessions are an authoring presentation of existing Sections, **not BatchSession occurrences**. The Builder explains this distinction. Live Session learning items and their Batch occurrences retain their existing models and scheduling tools. Program ownership/title, independent Course publication, total/draft/published session counts, content counts and next-step guidance are visible. Section/item API paths, publication hierarchy and LMS visibility gates remain unchanged. Guidance does not certify readiness: existing server validators check actual content when publishing. Draft content need not all be published to release the ready subset.

## Authority and schema

No Prisma/schema/migration change; all 25 migration files remain unchanged. Existing Program has title metadata only; Course belongs to an optional Program and owns separate Sections/items/publication. Batch scope remains its existing Course-or-Program contract; multiple Course-specific Batches reuse one curriculum. BatchMembership still controls cohort membership, not curriculum duplication.

MarketplaceOffering remains public/commercial catalogue authority, Enrollment remains academic membership, MarketplaceEntitlement remains verified commercial ownership, MarketplaceDelivery remains provisioning/provenance authority. Program/Course authoring does not create any of them or alter Student IDs, StudentProfile, personas, progress, payment history or grants. No enrollment, purchase or registration shortcut was introduced.

The new page uses an exact server-side `ACADEMICS_MANAGE` check. API/service reads and transactional writes continue checking persisted ADMIN/capabilities; Marketplace-only staff are denied. Opaque handles and closed Admin host/redirect allowlists remain enforced. Builder DTO adds only `programTitle`; existing fields/contracts remain intact. No Clerk/auth configuration change.

## Validation and evidence

Run `npm run test:programs-v2:domain` (8 tests) and `npm run test:programs-v2` (4 browser tests). New database-backed browser tests use the real React components plus canonical AcademicAuthoring services behind a test-only transport, with isolated local Test PostgreSQL schemas. They do **not** claim an end-to-end Clerk or deployed Next route test. No Production data or credentials are copied. Fixture creation and teardown are confined by the existing `_test`/loopback/identity/schema guards.

Focused tests cover correct parent binding, creation/editing, independent draft/publication, pagination beyond 20, permission denial/revocation, two Batches sharing one Course, no automatic financial/learning grants, desktop/mobile layout and axe. The existing Admin UI fixture suite retains specialist/legacy routes, permissions, browser history, responsive light/dark views and accessibility. Shared A1/A2/roles/L1–L4/M5/M6/navigation domain regressions are also run.

Ignored evidence: `docs/reviews/programs-v2-sprint01/`. Capture names: `1440-programs.png`, `390-programs.png`, `1440-course.png`, `390-course.png`; wider Admin UI regression captures are in its `admin-ui/` subdirectory. Test logs record intermediate failures as well as final results; baseline results are not presented as new final executions.

A safe optimized build blanks local provider configuration in the child environment and blocks external network. Next tooling may attempt advisory/telemetry probes; these are blocked before outbound traffic. This is a non-Production build, not a deployment.

## Limits and review boundary

No guided school registration, Webinar.gg, upload/provider integration, new Batch workflow, new scheduling or automatic learning delivery is implemented. Existing specialist functionality is preserved, not relabeled as new integration. Session-first authoring is a foundation over Sections; a richer session domain would require architectural review. Existing backend content/size limits and publication validation still apply. No Production inspection, migrations, main merge, push or deployment. Stop for architectural review before Sprint 02.

## Verified Sprint 01 results

| Check                                  | Result                                                                          |
| -------------------------------------- | ------------------------------------------------------------------------------- |
| TypeScript / ESLint                    | Passed                                                                          |
| Changed-file Prettier / git diff check | Passed                                                                          |
| Prisma schema validation               | Passed; no schema change                                                        |
| New Programs domain suite              | 8 passed, 0 failed/skipped                                                      |
| A1 / A2 / roles                        | 6 / 20 / 16 passed                                                              |
| L1 / L2 / L3 / L4                      | 11 / 9 / 16 / 11 passed                                                         |
| Marketplace M5 / M6                    | 45 / 84 passed                                                                  |
| Admin navigation unit tests            | 4 passed                                                                        |
| Total final domain tests               | 230 passed, 0 failed/skipped                                                    |
| New database-backed UI suite           | 4 passed; 1440/390 creation/editing/session/content/pagination/permission flows |
| Existing Admin UI regression           | 35 passed; responsive 1440/1024/820/390/320, light/dark and axe                 |
| Optimized provider-free build          | Passed; 0 external requests sent                                                |
| Source/history/client credential scan  | 0 findings; private client-value matches 0                                      |

Intermediate typecheck was run concurrently with generated Next route types and failed on stale generated types; the final post-build typecheck passed. An initial browser accessibility failure was fixed with the curriculum region role. The build wrapper initially classified blocked Prisma tooling telemetry as an application attempt; the actual build passed, no outbound request was sent, and the final build independently passed with zero application-provider attempts. Intermediate logs are retained for transparency. The repository-wide formatting debt in three baseline Production files is not changed; every Sprint 01 changed/new source/test/doc file passed formatting.
