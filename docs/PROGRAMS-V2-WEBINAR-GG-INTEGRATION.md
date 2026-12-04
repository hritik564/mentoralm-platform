# Programs V2 — Webinar.gg integration

Development-only provider integration. The provider API credential is read at
runtime from the server environment variable `WEBINAR_GG_TOKEN`; it must never
be added to browser configuration, database rows, logs, or source control.

## Session mapping and authorization

`BatchSessionLiveAccess.providerWebinarId` is a nullable, unique, bounded
provider ID. Admin mapping saves require the ID and clean Webinar.gg base URL
to match a webinar returned by the account's authenticated webinar-list API.
The existing private `meetingUrl` remains the student-facing base destination.
Unmapped historical links keep their existing behavior.

Student joins retain the canonical LMS, Course, LIVE_SESSION, Enrollment,
entitlement, active Batch membership, and join-window checks. Instructor joins
use a separate POST route and require the persisted primary INSTRUCTOR role,
the session's exact instructor assignment, and BatchInstructor assignment.
Both paths check authorization and the 15-minute early-through-session-end
window before calling the provider. Provider join tokens are minted per request
and returned only to the authorized caller in a private, no-store response.
Tokens are not persisted or logged.

The provider quickstart documents a join-token endpoint but does not state a
token lifetime. The integration rejects an explicit expired expiry when the
provider includes one and otherwise relies on provider token semantics plus the
short MentoraLM join window; token TTL remains a provider-contract question.

## Attendance and recordings

Webinar.gg documents a `webinar.attendance.ready` webhook followed by
`GET /api/v1/webinar/:id/attendees` for attendance details. The public
quickstart does not specify webhook signature verification or payload
authenticity in enough detail to write MentoraLM AttendanceRecord safely.
Provider attendance is therefore not imported or treated as authoritative.
Existing Admin attendance remains unchanged.

The public API documentation describes cloud recording as a product feature but
does not document an API to export/download recordings. MentoraLM continues to
use its private Neon recording storage and Admin upload fallback. No provider
recording URL is treated as private media.

## Local acceptance record

The one synthetic Development webinar and its provider ID are stored outside
Git in the ignored `.local/staging/webinar-gg-test.json`, with restrictive
local file permissions. No invitation was sent. After creation the event was
updated through the documented owner-only webinar update API to require
invited-user authentication and login; an authenticated read-only listing
confirmed both settings. No passcode was configured. The event is scheduled
for 2026-12-06 at 3:30 PM Asia/Kolkata. Its authenticated listing result can
be reconciled without printing the API credential or any join token.

The current provider quickstart uses ISO `date`, `duration`, and `timezone`
for creation, but the live account endpoint rejected that shape with HTTP 400
and required separate `date`, `time`, and `meridiem` values. The successful
request used the latter fields. Provider API validation is the source of truth
for this account until its published schema is updated.
