# Admin 2.0 Phase 1 — Authenticated Local Acceptance

**Date:** 2026-12-07

**Branch:** `feature/admin2-phase1-course-batches`

**Environment:** Local Development only (`localhost:3001`, isolated PostgreSQL `mentoralm_dev`); domain tests used the separate local `mentoralm_test` database and disposable schemas. No Production, Neon, Replit, deployment, or migration operation was performed for this acceptance run.

## Identity and authorization

The existing synthetic Clerk Development identity was found in Clerk Development and matched to its existing MentoraLM `User` record. The local record retains primary `STUDENT` persona and has its existing persisted `ADMIN` role assignment plus `GOVERNANCE` authorization; the current permission catalog resolves to 16 effective Admin permissions. No role, authorization row, Clerk identity, or Clerk metadata was changed. The existing second synthetic Development student was used for the CSV/existing-student scenarios; no new Clerk user was created.

A 120-second Clerk Development sign-in ticket was issued for the existing identity, consumed using Clerk's normal browser `ticket` sign-in strategy at `/admin-auth/sign-in`, then revoked. The resulting Clerk session was revoked after testing. A separate short-lived ticket was used for the existing student and similarly revoked. No ticket, key, email address, or credential is included in this report. The actual Admin page loaded with HTTP 200. An unauthenticated Admin API request returned 401.

## HTTP acceptance trace

All mutations below were made through real local Next.js HTTP routes from authenticated Playwright browser contexts. Dynamic identifiers are intentionally represented as `:ref` here; no response interception or direct service call was used. Direct PostgreSQL access was read-only and used only to identify existing synthetic accounts, inspect resulting persistent state, and obtain aggregate counts.

| Action                                       | Request                                                                                                                                                                | Identity / scope                                                                |                                                                                                                Result |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------: |
| Admin access control                         | `GET /api/admin/academic/programs`                                                                                                                                     | Anonymous                                                                       |                                                                                                                   401 |
| Admin workspace                              | `GET /api/admin/overview`                                                                                                                                              | Existing synthetic Governance Admin                                             |                                                                                                                   200 |
| Create Program                               | `POST /api/admin/academic/programs`                                                                                                                                    | Existing synthetic Governance Admin                                             |                                                                                                                   200 |
| Create Course and 3-session curriculum       | `POST /api/admin/academic/courses/wizard`                                                                                                                              | Existing synthetic Governance Admin                                             |                                                                                                                   200 |
| Create/publish curriculum items and sections | `POST /api/admin/academic/courses/:courseRef/sections/:sectionRef/items` and item/section update routes                                                                | Existing synthetic Governance Admin                                             |                                                                                                                   200 |
| Attach and publish shared Session A PDF      | `POST /api/admin/academic/courses/:courseRef/sections/:sectionRef/items/:itemRef/resource`; multipart `POST .../:itemRef/media`; `POST .../:itemRef`                   | Existing synthetic Governance Admin                                             |                                                                                                              200 each |
| Publish Course                               | `POST /api/admin/academic/courses/:courseRef`                                                                                                                          | Existing synthetic Governance Admin                                             |                                                                                                                   200 |
| Create and activate KPS 1 and KPS 2          | `POST /api/admin/academic/batches/wizard`; `POST /api/admin/batches/:batchRef`                                                                                         | Existing synthetic Governance Admin                                             |                                                                                                              200 each |
| Read student directory                       | `GET /api/admin/students`                                                                                                                                              | Existing synthetic Governance Admin                                             |                                                                                                                   200 |
| Enroll an existing student                   | `POST /api/admin/academic/batches/:batchRef/enrollment/existing`                                                                                                       | Existing synthetic Governance Admin; KPS 1                                      |                                                                                                                   200 |
| CSV preview and confirm                      | `POST /api/admin/academic/batches/:batchRef/enrollment/csv-preview`; `POST .../csv-confirm`                                                                            | Existing synthetic Governance Admin; KPS 2; existing verified synthetic student |                                                             200 each; preview disposition `EXISTING_VERIFIED_STUDENT` |
| Schedule/publish manual KPS session access   | `POST /api/admin/session-builder/:courseRef/:sectionRef/schedule`; `GET ...?batch=:batchRef&occurrence=:sessionRef`; `POST .../:sessionRef/access` (SAVE then PUBLISH) | Existing synthetic Governance Admin                                             |                                                                                                              200 each |
| Student course visibility                    | `GET /api/student/courses`                                                                                                                                             | Existing enrolled synthetic student, then KPS 2 CSV-enrolled synthetic student  |                                                                                      200 each; Course visible to both |
| Private shared PDF delivery                  | `GET /api/lms/courses/:courseId/resources/:itemId/media?download=1`                                                                                                    | Both authorized Course-enrolled synthetic students                              |                                                                                                              200 each |
| Early live-class denial                      | `POST /api/lms/live-classes/:batchSessionId`                                                                                                                           | KPS 2 student, before its join window                                           |                                                                                                                   403 |
| Authorized live-class join handoff           | `POST /api/lms/live-classes/:batchSessionId`                                                                                                                           | KPS 1 enrolled synthetic student, within configured window                      | 200; response returned a manual `webinar.gg` URL shape only; no provider request or classroom attendance was verified |
| Mark completed session                       | `POST /api/admin/session-builder/:courseRef/:sectionRef/schedule/:sessionRef` with `HELD` state                                                                        | Existing synthetic Governance Admin; KPS 1 Session A                            |                                                                               200; persisted `HELD` and `completedAt` |
| Upload and publish private recording         | `PUT /api/admin/sessions/:sessionRef/recording/upload`; `POST /api/admin/sessions/:sessionRef/recording`                                                               | Existing synthetic Governance Admin; KPS 1 Session A                            |                                                                                       200 each; persisted `PUBLISHED` |
| Authorized partial recording delivery        | `GET /api/lms/recordings/:sessionId?course=:courseId&item=:itemId`, `Range: bytes=0-15`                                                                                | KPS 1 student                                                                   |                                                                                                                   206 |
| Wrong-Batch recording denial                 | Same range request for the KPS 1 recording                                                                                                                             | KPS 2 student                                                                   |                                                                                                                   404 |
| Student recording library                    | `GET /api/lms/recordings?offset=0` and `/learn/lectures`                                                                                                               | Existing authorized synthetic KPS 1 student                                     |                                                     200; one published eligible recording and Watch control displayed |
| Player UI                                    | Click `Watch recording` in the real page                                                                                                                               | Existing authorized synthetic KPS 1 student                                     |                                                       Player element opened; no real/decodable video playback claimed |

## Persistent Development state observed

Read-only aggregate inspection after the route workflow found one published Course with three Sections and four published LearningItems (three live-session curriculum entries plus the shared PDF resource), two active Batches with LMS access enabled, two active Batch memberships, and two Course Enrollments. KPS 1 Session A is `HELD`, has a completion timestamp, and has one `PUBLISHED` recording. KPS 2 Session A remains scheduled and has no recording. The local Development database has 31 applied migration rows; none were applied during this work.

The PDF is a synthetic private fixture and its authorized media route returned 200; visual/rendering or content-quality review of the PDF is not claimed. The uploaded recording is a 24-byte synthetic MP4-header fixture. Upload, publication, access authorization, and byte-range response were exercised, but the fixture is not a real/decodable classroom recording. The screenshot of the player documents the UI state, not successful decoding. Watching the recording was not used to create attendance. No instructor was assigned in this synthetic scenario; instructor authorization was not exercised.

## Screenshots

These are genuine screenshots of the running local application under normal Clerk Development browser sessions, using synthetic Development accounts and data:

- `docs/screenshots/admin2/phase1/admin-overview.png`
- `docs/screenshots/admin2/phase1/admin-kps1-live-session.png`
- `docs/screenshots/admin2/phase1/program-ai-fundamentals.png`
- `docs/screenshots/admin2/phase1/course-sessions-abc.png`
- `docs/screenshots/admin2/phase1/student-lms-dashboard.png`
- `docs/screenshots/admin2/phase1/student-learn-empty.png` (synthetic pre-enrollment access-unavailable UI state)
- `docs/screenshots/admin2/phase1/student-lms-dashboard-csv-student.png`
- `docs/screenshots/admin2/phase1/student-lms-course-sessions.png`
- `docs/screenshots/admin2/phase1/student-lms-course-csv-student.png`
- `docs/screenshots/admin2/phase1/student-lms-recording-published.png`
- `docs/screenshots/admin2/phase1/student-recording-library.png`
- `docs/screenshots/admin2/phase1/student-recording-player.png`

## Focused validation

- `npm run typecheck` — PASS.
- `npm run lint -- --no-warn-ignored src/components/lms/RecordingLibrary.tsx src/styles/lms-reset.css` — PASS.
- `npx prettier --check src/components/lms/RecordingLibrary.tsx src/styles/lms-reset.css` — PASS.
- `npm run test:admin2-phase1:domain` against isolated local `mentoralm_test` (`ALLOW_DATABASE_TESTS=1`) — PASS, 28/28 tests.
- `npm run test:l4:domain` against isolated local `mentoralm_test` (`ALLOW_DATABASE_TESTS=1`) — PASS, 11/11 tests.
- The first Admin 2.0 domain-test invocation lacked an exported `TEST_DATABASE_URL` and failed before database-backed cases could run (1 pass, 8 fail from missing test configuration); rerunning with the existing separate local `mentoralm_test` connection and explicit test opt-in passed 28/28. No database reset or Development/Production migration was run.
- Authenticated local Playwright flow — PASS for the HTTP route assertions listed above, Admin/LMS pages, recording library listing, and opening the player UI.
- Screenshot review revealed the recording player compressed its session row. The player row now wraps at full width while open; screenshot re-capture confirms the title remains readable and the player stays within the card.
- No full end-to-end suite, actual provider classroom session, real video decode, attendance marking, student disable/re-enable, or Production check was performed.

## Batch Registration Link demonstration

The existing Admin was signed in through Clerk Development. On KPS 1 → Students → Enrollment methods, all three existing methods were visible: add existing student, bulk CSV import, and Batch registration link. The prior KPS 1 link row was absent before this demonstration. The configured/default eligibility option was `ENROLLMENT_CODE` (verified account plus Batch enrollment code).

The link was issued through the authenticated Admin UI/API (`POST /api/admin/academic/batches/:batchRef/enrollment/link`, HTTP 200) with a 24-hour expiry. Its one-time path and code were handled only in process/browser memory and omitted from screenshots, stdout/stderr, and this report. The existing verified synthetic Development student who was active in KPS 2 but not KPS 1 opened the linked registration page (`GET /batch-register/[redacted]`, HTTP 200) and saw the form. The sanitized form screenshot was captured before entering the code.

The student submitted the code through the page form to `POST /api/batch-registration/[redacted]/claim` and received HTTP 200. Read-only verification confirmed an ACTIVE KPS 1 BatchMembership, the existing active Course Enrollment, and a single successful link use. The student then loaded `/learn/lectures` with HTTP 200 and the KPS 1 Session A context was present. The link was revoked through the authenticated Admin UI (`POST /api/admin/academic/batches/:batchRef/enrollment/revoke-link`, HTTP 200) after the test; it is not left active. No identity, Clerk credential, token, or code is included in the screenshots/evidence.

The initial registration-form capture exposed a UI defect: the route sat outside the LMS style layout and used Admin-only button classes, so the form rendered unstyled. A route-local layout now loads the existing LMS styles/theme and the form uses LMS action styles. The form was recaptured in its styled state; the authorization and claim behavior was unchanged.

Additional genuine local screenshots:

- `docs/screenshots/admin2/phase1/batch-enrollment-methods.png` — settled Admin panel showing all three methods, with no student rows or generated secrets.
- `docs/screenshots/admin2/phase1/batch-registration-form.png` — signed-in synthetic student registration form with the code field blank; the token is absent from page content and the screenshot omits browser chrome.

Focused checks after the registration-route styling correction: TypeScript, ESLint, Prettier, Admin 2.0 domain tests (28/28, including Batch enrollment/claim coverage), and `git diff --check` passed. The previously run LMS L4 domain suite passed 11/11 and was not rerun because its modules were unchanged. No migration or Production operation occurred.
