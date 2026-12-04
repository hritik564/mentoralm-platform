# Programs V2 — Sprint 02: guided sessions and live classes

Development only, on `feature/unified-programs-admin`, after approved Sprint 01 `89b1580b770b2ef2c1887f158064601ad2522148`. Production/main baseline remains `9612994b093c89c4e13332189804b5127544ebd1`. Draft PR #1 retains Sprint 01 history. This implementation authorizes no deployment, Production migration or Sprint 03.

## Architecture audit

Program → Course → Section → LearningItem already represents curriculum. BatchSession references an existing LIVE_SESSION item and canonical Course, allowing one curriculum to serve multiple Batches. BatchMembership, BatchInstructor and Enrollment remain separate. Existing scheduling enforces Batch dates/scope, primary INSTRUCTOR authority/assignment, context/history fences and audit; publication validates content → Section → Course. Existing LMS entitlement and Enrollment provenance enforce explicit DISABLED and commercial-refund rules.

Gaps: Sections lacked structured objectives; BatchSession had only a deployment-owned external target ID, with no private admin-entered meeting URL, live-access publication, revision or submission identity. LMS had no published Batch-class projection/authorized join route. A new schedule/enrollment authority was unnecessary.

## Session Builder

Open a curriculum session from a Course’s Curriculum tab. Five progressively disclosed areas provide Session Details, Teaching Content, Batch Scheduling, Live Class Access, and Publication & Student Preview. Program/Course context is visible. Stage selection survives opening existing content editors. All stages remain discoverable on mobile; dialog keyboard/focus handling reuses the existing accessible component.

Details edit the existing Section title/description plus bounded learning objectives. Existing session ordering, content editors, publication and deletion/history fences remain canonical. Teaching Content opens those editors in the same contextual workflow. Draft content, curriculum publication, Course publication, schedule status and live-access publication are distinct. Preview is a policy/readiness summary, not Student impersonation or a guarantee that a particular Student is entitled.

## Batch scheduling

`GuidedSessions` runs serializable PostgreSQL transactions and reuses `persistBatchSession`, extracted from the existing AdminOperations method without duplicating its policy/audit logic. Guided authoring requires persisted **ACADEMICS_MANAGE + BATCHES_MANAGE**; client claims never authorize it. Academic-only staff may view curriculum/context but never receive private links or scheduling controls. Marketplace permissions confer neither capability.

Each request carries a UUID submission ID. A unique database request key, unique Batch/item/start fingerprint, canonical duplicate checks, section/Batch advisory locks, revisions and bounded serialization retries protect double submission, response loss and stale/concurrent edits. Reusing a request ID with different data conflicts. New occurrences reuse selected LIVE_SESSION content; if none exists, one draft anchor is atomically created under academic authorization, never automatically published. No Course is copied and no Enrollment/grant is created.

Eligible guided Batches explicitly reference this Course or its Program and are PLANNED/ACTIVE. Unscoped legacy Batches retain their specialist behavior but are not implicitly eligible for new guided classes. Instructor assignment is revalidated at scheduling and live-access publication. Date bounds and history rules remain enforced. Canonical specialist creation cannot duplicate a guided occurrence; legacy edits cannot bypass guided revisions/publication. Batch scope cannot be rebound once guided schedules exist. Managed schedules are edited through the guided workspace; staff need both capabilities for that workflow.

Published times/content/instructor require unpublishing access before editing. Explicit status-only HELD/CANCELLED transitions preserve context and are revision-checked. HELD retains a completed visible entry and disables joining; CANCELLED hides the entry. Neither transition records attendance. Existing attendance/recording history prevents context/start rewrites. Existing Batches, Live Classes, Recordings, Attendance, Assignments and Resources routes remain available; legacy schedules keep their existing target-registry flow.

## Time and join policy

Admin supplies separate local date/time, explicit IANA timezone and duration (5–480 minutes). Server derives UTC instants; ambiguous/nonexistent DST times and invalid zones/dates are rejected rather than guessed. Class timezone is persisted and used for Student date/time display. Quarter-hour offsets are supported.

**Proposed release-review policy:** new guided classes open 15 minutes before start and close exactly at end. Optional `LMS_LIVE_JOIN_EARLY_MINUTES` accepts integers 0–120; invalid configuration fails closed. This default is visible to admins, does not change legacy external-target policy, and needs architectural approval before rollout. Students can refresh schedule data; join eligibility is always checked again server-side.

## Webinar.gg links

Private links are saved separately, then explicitly published. The conservative allowlist accepts only canonical HTTPS `webinar.gg` paths. Credentials, ports, query parameters, fragments, encoded/non-path characters, double slashes and obvious redirector paths are rejected. No arbitrary redirect URL or embed is accepted; the server never fetches a supplied link. No Webinar.gg API/account integration is installed.

**Release gate:** confirm the actual owner-supplied room host/path format and perform an actual room handoff. `www`, alternate/subdomains, query-bearing links and other providers are deliberately unsupported pending review. Public homepage inspection is not evidence that a specific room URL works. Browser tests intercept navigation and send no request to Webinar.gg.

## Student LMS and URL secrecy

Lectures now includes published live classes with Course/session, assigned Instructor display name where available, timezone, upcoming/live/completed state and join action. Upcoming classes are selected separately from bounded recent history so old rows cannot displace them. Ordinary lecture items omit LIVE_SESSION placeholders; a published Section alone never creates an upcoming class.

Every list/join requires the existing MentoraLM User/Student ID, LMS entitlement (DISABLED strongest), valid independent or Marketplace-backed Enrollment, published Course/Section/LIVE_SESSION, published access, matching canonical Course/Batch context and applicable current ACTIVE exact-Batch membership. Batch must be ACTIVE and within its current date bounds. Another Batch does not qualify. Join additionally requires SCHEDULED status and the configured time window. Held/ended entries cannot yield a join URL; cancelled entries are hidden.

Initial Student projections contain **no meeting URL**. `POST /api/lms/live-classes/[sessionId]` authenticates via existing Clerk/User, applies existing mutation limiting and same-origin/bounded-body checks, reauthorizes in PostgreSQL and returns the URL through private/no-store delivery only then. It does not update attendance/progress. Private links are absent from public catalogue and audit/log payloads. Admin reads recheck permissions after optional identity lookup. Instructor names use the same Clerk directory; lookup failure affects display only.

## Additive migration

`20261203120000_guided_live_classes`

SHA-256: `fefdea44071dbb1f7a656ed32d21aa80a0c16bc2c44d30ad0f48830f891b8d51`

- Section.objectives: non-null text array, default empty, bounded to 12 entries/3,600 aggregate characters; server additionally bounds each objective to 300 characters.
- BatchSession.liveAccess: inverse optional relation.
- BatchSessionLiveAccess: sessionId PK/restricted FK, requestId UUID unique, fingerprint unique, revision UUID, timezone, nullable private meetingUrl/publishedAt, createdAt/updatedAt, publication index and URL/publication checks.
- No new enum, schedule authority, User/Enrollment/financial/attendance/progress model, historical SQL edit or seed/backfill. Existing Section rows acquire only an empty metadata default.

All original 25 SQL files remain byte-for-byte unchanged; manifest now pins 26. Clean isolated Test schemas and populated 25→26 upgrade/schema comparison passed. Historical L3/A3 fixtures explicitly insert only columns existing at their old baseline; this avoids current Prisma client defaults and preserves their original upgrade assertions. Older Marketplace migration commands now correctly refuse the newly pending guided migration; their guards were not broadened.

Guarded repeatable Development command: `npm run db:migrate:programs:local`. It checks local mode/Development identity/origins, loopback mentoralm_dev/public identity, full release hashes and contiguous ledger; only this one migration may be pending. **Executed on local mentoralm_dev/public: one migration applied; final ledger 26 with matching checksums, independently reread in a read-only transaction.** Isolated Test migrations/cleanup affect only validated randomized `_test` schemas. No shared database reset, Production connection or migration occurred. Rollback is compatible code/forward-fix; do not delete access/history or reverse applied migrations.

## Verified tests

| Suite                              | Final result                                                                            |
| ---------------------------------- | --------------------------------------------------------------------------------------- |
| New guided policy/domain/migration | 19 passed                                                                               |
| Sprint 01 + Admin navigation unit  | 12 passed                                                                               |
| Dashboard/L1–L4/A1–A4/roles        | 158 passed                                                                              |
| Marketplace M1–M6                  | 406 passed                                                                              |
| P1/provider unit                   | 24 passed                                                                               |
| Legal policy                       | 6 passed                                                                                |
| Total domain/unit/integration      | **625 passed, 0 failures/skips**                                                        |
| New guided browser                 | 5 passed: 1440/820/390, readiness, lifecycle, permissions, private Student join handoff |
| Sprint 01 browser                  | 4 passed                                                                                |
| Existing Admin UI regression       | 35 passed                                                                               |
| Total browser                      | **44 passed**                                                                           |

TypeScript, ESLint, Prisma validation, changed-file formatting, Git diff checks and safe optimized build pass. Build child configuration excludes local provider values and blocks egress; no external provider requests sent. Source/history/client signature scans and private client-value checks report zero findings. Full repository formatting has pre-existing debt in three unchanged baseline Production files; no unrelated formatting edits are included.

New tests cover independent curriculum/Batch reuse, editing/order/objectives, instructor reassignment, publication gates, duplicate/replayed requests, stale concurrent schedule/access updates, no URL in initial projections/audit, wrong Batch/unenrolled/disabled/inactive denial, scope drift, DST/quarter-hour conversion, join boundaries, expired/held/cancelled behavior, attendance preservation and Marketplace refund versus independent access. Existing enrollment/progress/financial histories retain their regression assertions. Initial accessibility labeling and historical-fixture failures were corrected; intermediate logs remain retained, not reported as final passes.

The new UI suite runs real React and canonical services over a test-only transport against isolated Test PostgreSQL. Existing Admin UI regression is fixture-based. **Real Clerk + deployed Next HTTP-route E2E was not executed and remains a mandatory release gate.** No authenticated room/provider acceptance or Production readiness is claimed. Bounded choices/lists retain existing authoring limits (50 Batches; 100 schedule rows; 50 upcoming + 50 recent Student rows). No new permanent fake Development business records were seeded.

Ignored evidence: `docs/reviews/programs-v2-sprint02/` with logs, ledger proof, safe-build/network results and desktop/tablet/mobile draft/published screenshots. No review images, environment files or test recordings are committed. The owner reference image remains untouched and untracked.

## Scope exclusions / stop

No school registration/link issuance, automatic school enrollment, payment workflow, Razorpay Live activation, Webinar.gg API/embedding, recording/PDF/assignment upload infrastructure, Production deployment/cache/DNS/auth/environment change, merge or Sprint 03. Architectural review must approve schema design, permission boundary, actual meeting format, join policy and real authentication E2E before any release progression.
