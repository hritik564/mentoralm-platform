# Admin 2.0 Live Classes and School Admission

## Live Classes classification

The Admin Live Classes workspace presents one selected category at a time: To Schedule, Today, Upcoming, or Past. Today/Upcoming use the Batch's IANA timezone (UTC only when the stored timezone is absent). Held and cancelled occurrences are Past regardless of their dates; a merely elapsed scheduled occurrence remains scheduled and is not silently marked held. Counts are queried per category, and each list is paginated independently.

To Schedule contains published Sections in the Batch's Course that have no non-cancelled `BatchSession` occurrence. Scheduling remains a separate operation and publication does not create an occurrence. Each `BatchSession` is projected by its own ID, so distinct occurrences are not collapsed into one curriculum row.

## Repeat-scheduling proposal — not applied

`BatchSession` currently has `@@unique([batchId, sectionId])`, which prevents more than one occurrence for a Section in a Batch. No migration has been applied for this limitation. The smallest proposed additive-schema change is:

```sql
CREATE INDEX "BatchSession_batchId_sectionId_idx"
  ON "BatchSession" ("batchId", "sectionId");
DROP INDEX "BatchSession_batchId_sectionId_key";
```

The non-unique lookup index should be created before dropping the uniqueness constraint. This changes no row data and adds no backfill. The existing scheduling service's duplicate-per-Section guard must be removed in the same separately approved release that applies this schema change; until then repeat scheduling remains unavailable. The tab queries already return and count individual occurrence rows, so once repeats are authorized and the service/constraint change is applied, each occurrence will appear independently in Today, Upcoming, or Past. To Schedule ceases to list a Section once it has at least one non-cancelled occurrence.

Rollback is not data-loss-free when duplicate occurrences exist: restoring uniqueness will fail until an owner-approved retention decision removes or relocates duplicates. Do not delete occurrences to force rollback. No rollback SQL should be run without a separate review of the data and approval.

## School-managed Batch admission

The additive `SchoolBatchAdmissionAuthorization` record is scoped to one Batch and stores the named school representative, an opaque external-record reference, policy version, expiry/revocation timestamps, and the Admin actor/audit trail. It contains timestamps for two explicit staff attestations: representative verification and the school's confirmation that guardian authorization records are held outside MentoraLM. Guardian identities and documents are not stored. This data records what staff attested; it does not independently prove representative authority or guardian consent.

The school-managed registration path requires an active authorization and an exact roster email digest scoped to the same Batch/authorization. The student must complete the normal Clerk email-verification flow before the authenticated, same-origin claim can provision the canonical account/enrollment. Email verification proves control of the email address only. Legacy enrollment-code links are not accepted for this path. Revocation/expiry denies new claims; no payment or Marketplace grant is created. Existing sponsorship, enrollment, explicit LMS-denial, and course-access gates remain authoritative.

Production and staging registration remain disabled by the existing environment guard. Legal/platform review of relying on school-held guardian records, approved notice/policy versions, and operational school/representative verification remain release blockers. Do not enable this path for real minors until those decisions and review are recorded and approved.
