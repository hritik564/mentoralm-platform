# Student LMS consolidation checkpoint

This checkpoint consolidates the student learning experience around the existing authorized course curriculum and Checkpoint C session page. It does not add a database migration or alter Admin, enrollment, progress, identity, or media authorities.

## Learn and scheduled-class relationship

The learning outline is `Course → Section → LearningItem`; the owner-approved LMS presents each published Section as a curriculum Session. A scheduled `BatchSession` is a distinct class occurrence and is not interchangeable with that curriculum record. The projection associates a BatchSession only when its explicit `sectionId` matches, or, for legacy rows without `sectionId`, when its `itemId` resolves to a `LIVE_SESSION` item under that Section. The projection still filters by published course, authorized enrollment, active LMS entitlement, and the student's applicable Batch membership. Unmatched or ambiguous rows are not presented as a curriculum session. No schema change is needed for the current verified relationships.

## Session-linked support dependency

`SupportTicket` currently stores its owner, category, subject, status and messages, but has no relation to `BatchSession`, `Section`, or `Course`. A client-provided session label would therefore be untrusted text and cannot satisfy the requested Admin context or prove session authorization. This checkpoint links Session pages to the existing Help Center and tells the student that session context is not attached; ordinary ticket creation remains available.

To implement the full Ask a Question workflow, approve a narrowly additive nullable relation, preferably:

```prisma
model SupportTicket {
  // existing fields
  batchSessionId String?
  batchSession   BatchSession? @relation(fields: [batchSessionId], references: [id], onDelete: Restrict)

  @@index([batchSessionId])
}

model BatchSession {
  // existing fields
  supportTickets SupportTicket[]
}
```

The follow-on API must resolve the session on the server, verify the student's current LMS entitlement, canonical Course enrollment and authorization for that exact Batch under the recording/session access policy, then persist the nullable foreign key in the same transaction as the ticket and audit event. It must ignore any client-supplied Course, Batch, or student identity. Admin ticket detail should join the referenced session, canonical Course, Batch and Student through database relations. Existing tickets keep a null relation. Add only after schema approval and migration review; no migration has been created or run here.

## Progress definitions and limits

- Course and section activity completion comes from the existing LMS `LearningRepository` projection; a scheduled class being marked HELD, attendance, or watching a recording is not conflated with learning activity completion.
- Attendance uses `attendanceProjection`: PRESENT and LATE are counted in the numerator; EXCUSED is excluded from the existing denominator. Unrecorded eligible sessions remain in that established denominator. Recording views never affect attendance.
- Assignment state is the latest version from the authorized assignment service. The dashboard reports submissions, pending and overdue by the published due date. It shows “Graded — Not available” because the current assignment review model stores review status and feedback but no numeric grade; review states are not misrepresented as grades.
- Assessment totals are based only on published assessment items in the authorized course projection that are eligible under existing completion rules. The score is the existing official latest result; no average is invented. If absent, the page says “No scores yet.”
- Scheduled-session totals describe authorized BatchSession schedule status; they do not claim attendance or completion. Session learning completion is reported separately as completed curriculum Sections using required activities.
- There is no functional notification delivery or recording-playback state beyond existing private media authorization. The UI does not fabricate either.

## Student entry points

`/learn/lectures` is retained as the canonical Learn destination: it opens the single authorized course curriculum directly, or lists multiple authorized courses. Existing certificate and discussion routes redirect to `/learn`; underlying records and Admin capabilities remain intact. The LMS shell removes the old five-tab bottom navigation and provides responsive sidebar navigation, a mobile dialog drawer, theme controls and the existing authenticated account menu.
