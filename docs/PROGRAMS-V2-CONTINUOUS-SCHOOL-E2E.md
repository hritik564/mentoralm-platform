# Programs V2 Continuous School Lifecycle E2E

Run date: 2026-12-04. Result: **PASS for the requested local HTTP lifecycle**.

## Environment and method

- Development branch: `feature/unified-programs-admin`; starting HEAD was `010b244e971e9bc87ddbbb76f1392a30f644bf7c`.
- Application: local Next.js development server bound to `127.0.0.1:3124`.
- Database: fresh isolated schema in the local `*_test` database; all **28 existing migrations** were applied. The schema and temporary private-file directory were removed after the run.
- Clerk: four synthetic Development identities were created: one Admin, one Instructor and two Students. Admin permission and Instructor role rows were seeded directly as prerequisite identity/authority fixtures. All Program, Course, curriculum, Batch, access, registration, attestation, Enrollment, session, assignment and recording business state was created through HTTP routes. The synthetic Clerk users were deleted in test cleanup.
- The 82 HTTP requests below are grouped by identical method/path/status/actor. Opaque route references and synthetic Student ID queries are redacted in the path template. Invitation tokens, email addresses and credentials are not recorded.

## HTTP evidence

| Count | Method | Sanitized request path                                                         | HTTP | Actor scope        |
| ----: | ------ | ------------------------------------------------------------------------------ | ---: | ------------------ |
|     1 | GET    | `/`                                                                            |  200 | admin              |
|     1 | GET    | `/admin-auth/sign-in`                                                          |  200 | admin              |
|     1 | GET    | `/`                                                                            |  200 | anonymous          |
|     1 | GET    | `/api/admin/overview`                                                          |  401 | anonymous          |
|     1 | GET    | `/api/admin/overview`                                                          |  200 | admin              |
|     1 | POST   | `/api/admin/academic/programs`                                                 |  200 | admin              |
|     1 | POST   | `/api/admin/academic/courses`                                                  |  200 | admin              |
|     1 | POST   | `/api/admin/academic/courses/:ref/sections`                                    |  200 | admin              |
|     4 | POST   | `/api/admin/academic/courses/:ref/sections/:ref/items`                         |  200 | admin              |
|     1 | POST   | `/api/admin/academic/courses/:ref/sections/:ref/items/:ref/media`              |  200 | admin              |
|     1 | POST   | `/api/admin/academic/courses/:ref/sections/:ref/items/:ref/resource`           |  200 | admin              |
|     1 | POST   | `/api/admin/academic/courses/:ref/sections/:ref/items/:ref/assignment`         |  200 | admin              |
|     4 | POST   | `/api/admin/academic/courses/:ref/sections/:ref/items/:ref`                    |  200 | admin              |
|     1 | POST   | `/api/admin/academic/courses/:ref/sections/:ref`                               |  200 | admin              |
|     1 | POST   | `/api/admin/academic/courses/:ref`                                             |  200 | admin              |
|     2 | POST   | `/api/admin/school-batches/:ref`                                               |  200 | admin              |
|     2 | POST   | `/api/admin/batches/:ref/access`                                               |  200 | admin              |
|     2 | POST   | `/api/admin/school-registration/:ref/:ref/sponsors`                            |  200 | admin              |
|     2 | POST   | `/api/admin/school-registration/:ref/:ref/invitations`                         |  200 | admin              |
|     1 | GET    | `/`                                                                            |  200 | student-a          |
|     1 | GET    | `/school-registration`                                                         |  200 | student-a          |
|     1 | POST   | `/api/school-registration/exchange`                                            |  200 | student-a          |
|     3 | GET    | `/api/school-registration/status`                                              |  200 | student-a          |
|     1 | POST   | `/api/school-registration/claim`                                               |  200 | student-a          |
|     1 | POST   | `/api/school-registration/submit`                                              |  200 | student-a          |
|     4 | GET    | `/api/admin/school-registration/:ref/:ref/applications?state=PENDING_APPROVAL` |  200 | admin              |
|     4 | POST   | `/api/admin/school-registration/:ref/:ref/applications/:ref`                   |  200 | admin              |
|     1 | GET    | `/`                                                                            |  200 | student-b          |
|     1 | GET    | `/school-registration`                                                         |  200 | student-b          |
|     1 | POST   | `/api/school-registration/exchange`                                            |  200 | student-b          |
|     3 | GET    | `/api/school-registration/status`                                              |  200 | student-b          |
|     1 | POST   | `/api/school-registration/claim`                                               |  200 | student-b          |
|     1 | POST   | `/api/school-registration/submit`                                              |  200 | student-b          |
|     2 | GET    | `/api/admin/students?q=:synthetic`                                             |  200 | admin              |
|     2 | POST   | `/api/admin/session-builder/:ref/:ref/schedule`                                |  200 | admin              |
|     4 | GET    | `/api/admin/session-builder/:ref/:ref?batch=:ref&occurrence=:ref`              |  200 | admin              |
|     4 | POST   | `/api/admin/session-builder/:ref/:ref/:ref/access`                             |  200 | admin              |
|     1 | GET    | `/learn`                                                                       |  200 | student-a          |
|     1 | GET    | `/api/student/courses`                                                         |  200 | student-a          |
|     1 | GET    | `/learn/lectures`                                                              |  200 | student-a          |
|     1 | GET    | `/learn/courses/:id`                                                           |  200 | student-a          |
|     1 | GET    | `/api/lms/courses/:id`                                                         |  200 | student-a          |
|     1 | GET    | `/api/lms/courses/:id/resources/:id/media?download=1`                          |  200 | student-a          |
|     1 | POST   | `/api/lms/academic/courses/:id/assignments/:id/submit`                         |  200 | student-a          |
|     1 | POST   | `/api/lms/live-classes/:id`                                                    |  403 | student-a          |
|     1 | POST   | `/api/lms/live-classes/:id`                                                    |  200 | student-a          |
|     2 | POST   | `/api/admin/sessions/:ref/recording`                                           |  200 | admin              |
|     1 | GET    | `/api/lms/recordings/:id?course=:id&item=:id`                                  |  206 | student-a          |
|     1 | GET    | `/api/lms/recordings/:id?course=:id&item=:id`                                  |  404 | student-b          |
|     1 | POST   | `/api/admin/students/:ref/access`                                              |  200 | admin              |
|     1 | GET    | `/api/lms/courses/:id`                                                         |  403 | student-b          |
|     1 | GET    | `/api/lms/recordings/:id?course=:id&item=:id`                                  |  404 | student-b-disabled |
|     1 | GET    | `/api/marketplace/commerce/ownership/synthetic-school-course`                  |  200 | student-a          |

Total HTTP requests recorded: **82**.

## Persisted state observed before isolated-schema cleanup

```json
{
  "studentsWithIds": 2,
  "approvedApplications": 2,
  "consentVerifiedApplications": 2,
  "enrollments": 2,
  "activeMemberships": 2,
  "instructorsAssigned": 2,
  "coursePublished": true,
  "publishedLearningItems": 4,
  "scheduledSessions": 2,
  "assignmentSubmissions": 1,
  "recordingStatus": "PUBLISHED",
  "marketplaceOfferings": 0,
  "marketplaceEntitlements": 0,
  "studentAOverride": null,
  "studentBOverride": "DISABLED"
}
```

The synthetic consent and sponsorship values were manual Admin attestations only; this did not prove external consent evidence. Student A inherited LMS access from the active Batch. Student B was later explicitly disabled by Admin. Marketplace ownership returned `owned: false`; the isolated schema held no Marketplace Offering or Entitlement.

## Delivery and provider boundaries

- Private PDF upload and authenticated delivery succeeded; the response was `application/pdf` with a PDF signature.
- Assignment submission succeeded and persisted.
- Student A recording range delivery returned `206`; Student B in a different Batch received `404`, and the disabled Student B also received `404`. The test used a tiny synthetic MP4-signature fixture and verified private byte-range delivery and authorization, not video decoding or an actual watch session.
- Live-session join before the configured window returned `403`; join within the window returned `200`. The returned `webinar.gg` URL was synthetic; no Webinar.gg provider connection or meeting was verified.
- No Marketplace purchase or provider transaction was created.

## Approved pre-V2 artifact compatibility

Built commit `9612994b093c89c4e13332189804b5127544ebd1` in a separate temporary source snapshot with the isolated Test database configuration. The artifact booted successfully. Read-only HTTP smoke: `GET /` -> `200`; `GET /api/health` -> `200`; `GET /api/readiness` -> `503 {"status":"unavailable"}`. The old release manifest recognizes its original 25 migrations and deliberately rejects the three later additive migrations present in the 28-migration schema. No attempt was made to bypass this guard or modify the older artifact. The pre-V2 artifact can boot and serve liveness, but is **not readiness-compatible** with the upgraded schema for rollback.

## Validation

- Continuous lifecycle Playwright: **1 passed, 0 failed**, 33.6 seconds.
- Current-branch `npm run typecheck`: passed.
- Changed-file ESLint: passed with zero warnings.
- Changed-file Prettier check: passed.
- `npx prisma validate`: passed.
- `git diff --check`: passed.
- Current-branch optimized build using Test-only URL/origin: passed after the final test-only trace/assertion refinements.
- Pre-V2 artifact optimized build with Webpack: passed; read-only smoke result is detailed above.
- The guarded harness requires a local Test database ending in `_test`, `ALLOW_DATABASE_TESTS=1`, and rejects overlap with the Development DB. No Production URL or database was used.
