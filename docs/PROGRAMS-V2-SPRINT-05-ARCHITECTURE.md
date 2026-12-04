# Programs V2 Sprint 05 — Student LMS Architecture

## Existing authorities

- `getCurrentStudent()` resolves the Clerk identity to the existing PostgreSQL `User`; LMS routes use `LmsBoundary` and `entitledStudentWhere` before showing protected data.
- `LearningRepository.courses()` returns only published Courses with valid canonical Enrollment and LMS entitlement. Its `dashboardSummaries()` projection uses the existing progress, assignment, assessment, and completion rules; Sprint 05 must present that projection without recalculating it.
- `LmsRepository.batches()` exposes the signed-in student's own Batch memberships. It is identity/context, not Course or class authorization.
- `LiveClasses.list()` is the canonical schedule projection. It checks entitlement, Enrollment, published Course/Section/LIVE_SESSION, active Batch and exact active membership. `LiveClasses.join(id)` repeats those checks and applies the 15-minute-early through scheduled-end window. The existing authenticated POST route is the only place that returns a meeting destination.
- `SchoolRegistration.read()` is read-only and distinguishes application state from actual enrollment/access. Dashboard status must be a bounded, owner-scoped read; a pending application never appears as enrollment or grants LMS access.
- Course screens, resource delivery, assignments, assessments, attendance, and certificates retain their existing route/service authorities.

## Sprint 05 composition

Compose the dashboard from a bounded number of server-side reads: identity and own Batch context, canonical learning summaries, canonical live-class list, existing academic summary services, and a small owner-scoped pending-registration status projection. Keep the response dynamic/private and avoid shared caching. Derive Program groups only from Courses already returned for this student; an independent Course remains in its own group, and no Program grouping changes authorization.

Show the next non-completed live class from `LiveClasses.list()` as the dashboard's prominent class card. Include its course, exact Batch, authorized instructor display name, scheduled timezone, and state. Reuse the existing explicit join client action and POST endpoint; never put `meetingUrl` in a page projection, prefetch, log, or analytics event. Joining changes neither attendance nor academic completion.

Keep the full schedule in the existing Lectures route, clearly separating today, later upcoming, and previous occurrences using each schedule's timezone. Curriculum sections/items and their progress continue to come from `LearningRepository`; `LIVE_SESSION` curriculum items are presented as curriculum context, while only authorized `BatchSession` rows are calendar occurrences. Existing authorized resources and assignments remain linked through their current repositories/routes; no new upload or media infrastructure is introduced. A1 recording metadata/delivery authority exists, but no student playback provider is configured (`configuredRecordingStore()` returns no store), so Sprint 05 must not show a fake Watch action.

Display an application awaiting review only as a registration message. Enrollment, Marketplace delivery, Batch membership, disabled overrides, refunds, and publication continue to decide access at their existing server boundaries. No schema migration is expected.

## Verification boundaries

Tests must cover owner isolation, Program grouping without cross-Course access, progress projection, multiple Batches, upcoming/held timezone presentation, no meeting URL in rendered or serialized projections, join window and Batch/Course denial, no automatic attendance, and pending registration without access. Responsive and accessibility browser checks use development fixtures/test databases only; no Production connection or data is permitted.
