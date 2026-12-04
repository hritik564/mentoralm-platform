# Programs V2 Sprint 06 — Dependency and Authority Map

## Existing authorities and integration points

| Capability | Canonical owner | Existing guard / constraint | Sprint 06 integration |
| --- | --- | --- | --- |
| Program, Course, curriculum Section and LearningItem | `AcademicAuthoring`, `AcademicCatalog`, `CourseBuilder` | persisted `ACADEMICS_MANAGE`; Section → item → Course scope and publication validation | Keep the Course workspace under Programs as the contextual shell; use existing item editors and publish actions. |
| Resource / lesson file bytes | `AcademicMedia`, `LMS_FILES_ROOT`, `privateFileResponse` | same-origin multipart, actor authorization, allowlisted MIME plus content signature, 25 MiB documents / 50 MiB lesson video, opaque private keys outside `public/`, audit and orphan reconciliation | Reuse `/api/admin/academic/.../media` and existing Student media delivery; add visible progress/error state and no public URLs. |
| Assignment configuration / submissions | `AcademicAuthoring.saveAssignment`, `Assignments`, `AssignmentSubmission` / versions | published LearningItem and Course access; immutable submission history and existing review policy | Keep assignment creation/editing in the existing LearningItem editor; expose it contextually from the Course workspace. Student attachments remain whatever the existing submission service supports. |
| Batch occurrence | `BatchSession`, `GuidedSessions`, `AdminOperations` | `ACADEMICS_MANAGE` + `BATCHES_MANAGE`; exact Batch/Course/Section/LIVE_SESSION and persisted instructor/schedule rules | Recording selection starts from an actual `BatchSession` connected to the selected Course curriculum item. |
| Recording metadata / publication | `BatchSessionRecording`, `AdminRecordings` | one row per exact BatchSession, revision and cleanup fencing, READY-before-PUBLISHED, `BATCHES_MANAGE`, audited transitions | Preserve this lifecycle. Never create a recording from a curriculum item alone. |
| Recording bytes and delivery | `RecordingStore` adapter; existing private-file headers/range helper | current production store deliberately absent; student route calls `authorizedRecording` before store delivery | Add an opaque local private filesystem adapter only outside production when `LMS_FILES_ROOT` is configured. Keep Production fail-closed; use an injected private fixture in tests. No cloud resources, public URLs, credentials, or paid services. |
| Marketplace Offering and editorial page | `AdminMarketplace`, `AdminMarketplacePages`, existing `/api/admin/marketplace` | independent persisted `MARKETPLACE_MANAGE`, optimistic revision, audit, validated public publication and cache invalidation | Query offerings by the selected Course through a Marketplace-authorized operation. Reuse existing editor/publication services. Do not create a duplicate when one already exists or imply that a Program grants sibling-Course access. |
| Student authorization | LMS entitlement → canonical Enrollment → published Course/Section/item → exact active Batch membership as applicable | existing `courseAccessWhere`, `entitledStudentWhere`, resource and recording routes | Add only links to existing protected media APIs. Never trust the Admin readiness view as student entitlement. |

## Dependency flow

```text
ProgramsHub
  └─ selected Program → existing Course
      └─ CourseBuilder contextual workspace
          ├─ curriculum → LearningItem → Resource / Assignment / LIVE_SESSION
          ├─ Batch occurrence → exact BatchSession → BatchSessionRecording
          │   └─ private object reference → authorized Student playback route
          ├─ Marketplace tab → existing Course-linked Offering/editorial page
          └─ readiness projection → reports independent publication gates only
```

The contextual UI composes existing models and services. It does not merge Program, Course, Offering, Enrollment, Entitlement, Batch membership, or payment authorities. A Program is never treated as a purchasable multi-Course entitlement.

## Storage and rollout boundary

Existing private academic storage is a local filesystem abstraction and is not a durable multi-instance Production video provider. Sprint 06 can exercise local Development playback without cost using an opaque asset key, but `configuredRecordingStore()` must remain `null` in Production unless a reviewed private provider is configured in a later approved rollout. Large video bytes never enter PostgreSQL. Upload size, MIME, content signature, revision fencing, cleanup, range delivery, private/no-store headers, and no-URL projections are mandatory.

## Explicitly deferred / not represented as complete

- No new schema or migration unless final implementation proves one unavoidable; preserve all 28 historical migration files.
- No Production storage, cloud account/bucket, DNS, deployment, paid provider or external media service.
- No automatic enrollment, marketplace access, attendance, or consent/sponsorship approval.
- No alternate payment, Offering-to-Program entitlement, or LMS authorization model.
- Real Clerk + deployed Next HTTP E2E remains a release gate; this sprint's local browser/test fixtures do not satisfy it.
