# Programs V2 — Sprint 07 Security Audit

**Scope:** targeted source and automated-test review of Sprint 01–06 on the Development feature branch. This is not an external penetration test or certification. No Production credentials, data or services were accessed.

## Authority and identity controls

- Clerk subject maps to the existing PostgreSQL `User`; primary persona and persisted Admin capabilities remain server-authoritative. UI hiding is not relied on for authorization.
- Student identity, LMS entitlement, Enrollment, Course publication, Batch membership and commercial Entitlement/Delivery remain separate authorities.
- Student-specific `DISABLED` remains the strongest LMS denial. Marketplace learner identity is provenance only and cannot independently grant LMS access.
- Admin operations require persisted permissions and exact scoped ownership. Client-supplied role, actor, Student, Batch and review state are rejected or ignored by canonical services.
- D4 per-run schemas are created only on the local `_test` database after the test helper verifies database identity. Teardown drops only the generated `d4_<24 hex>` schema.

## Registration and consent

- Invitation bearer values are exchanged from the URL fragment, removed before navigation, and not placed in request URLs. Persisted invitation lookup uses digests, expiry/revocation and capacity checks.
- Status reads are read-only. Claiming is an explicit authenticated same-origin POST with bounded empty input, rate limiting and a serializable Batch-locked transaction; same-account retries are idempotent.
- Enrollment approval remains manual and requires persisted same-Batch sponsorship authorization and consent attestation bound to the Student. These are **staff attestations**, not independently validated legal evidence.
- Pending applicants receive no Enrollment, membership or Course access. No automatic sponsorship, consent inference or approval exists.

## Live classrooms and academic media

- A join destination is obtained only through the authorized POST after checking current Clerk/User, LMS entitlement, canonical Enrollment, published Course/content, exact active Batch membership and the configured time window. No meeting URL is projected in initial markup. Join does not mutate attendance.
- Resource/PDF and recording reads are private and reauthorized. Recording authorization also checks the exact Batch's membership at session start or a current active membership, in addition to course enrollment and entitlement; Attendance is not required and playback never changes attendance.
- Range streaming validates byte ranges and closes streams on abort. Responses use private/no-store behavior. Storage references are opaque; the schema does not persist public playback or signed URLs.
- Development supports local private media adapters. Production `configuredRecordingStore()` fails closed without a configured supported store. There is no durable multi-instance production video adapter today.

## Marketplace and payment boundary

- Marketplace offering visibility and checkout remain separate from academic Enrollment and LMS access. Program publication alone does not create a purchase or entitlement.
- Order settlement and commercial grant creation require verified provider evidence/reconciliation, provider and database idempotency, amount/currency checks and immutable purchase-policy acknowledgement. Browser return is not authoritative.
- Razorpay Live payment activation remains intentionally rejected. No Test or Live transaction was created during Sprint 07.

## Rate limits, host and request protections

- Mutations use same-origin checks, bounded schemas, persisted-identity limits and transactional idempotency as applicable. Caller-supplied forwarding headers are not trusted for source identity.
- School invitation exchange uses a global protective cap plus a persisted-invitation-scoped cap, preventing one valid invitation's bucket from blocking another. Invalid guesses do not allocate attacker-selected Redis keys.
- A trusted ingress is not configured/verified in this environment. Real client-IP/network-source throttling at ingress is a **HIGH production readiness blocker**; the application does not infer a trusted source from spoofable headers.
- Host allowlists and internal redirect allowlists reject unapproved authorities/destinations. Caching for identity/academic projections is private and non-shared.

## Findings

| Severity                        | Finding                                                                                                                              | Evidence / disposition                                                                                                                                                                                                              |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HIGH (release gate)             | School sponsor authority, guardian identity/consent and minor-data legal process are not independently verified.                     | Application intentionally keeps applications pending absent manual attestation; owner/legal policy, external verification and retention decisions are required before real school activation. No code shortcut should replace them. |
| HIGH (release gate)             | No trusted ingress source-IP limiter has been verified.                                                                              | App ignores spoofable client address headers. Configure/test trusted proxy limits before public exposure.                                                                                                                           |
| HIGH (release gate)             | Production private recording store, retention and backup are absent.                                                                 | Local store is Development-only; production store lookup fails closed.                                                                                                                                                              |
| MEDIUM (verification gap)       | Deployed Clerk/cookie/host/callback behavior and the ten-persona real staging boundary were not tested on a deployed staging origin. | Local Development Clerk sessions and isolated Postgres were used; a secured staging environment and authorized synthetic identities are required.                                                                                   |
| MEDIUM (verification gap)       | Genuine Webinar.gg room handoff was not tested.                                                                                      | Synthetic URL validation and authorized route tests only.                                                                                                                                                                           |
| LOW (resolved during this pass) | Marketplace M2–M6 browser projects initially refused startup under the existing public-config hash.                                  | A safe test-origin optimized build was produced and M2–M6 then passed 10/10. No application startup guard was weakened.                                                                                                             |

No exploited IDOR or privilege-escalation defect was identified in the tested paths. This statement is limited to reviewed code and tests, not proof of absence. Test results and exact suite boundaries are in `PROGRAMS-V2-SPRINT-07-REPORT.md`.

## Final certification evidence update (2026-12-04)

- The previously skipped D4 no-database fallback variants were exercised separately with synthetic Clerk Development sessions on desktop and mobile: **2 passed**. This exposed duplicate accessible headings/IDs on the dashboard unavailable state; the fallback now has distinct, hierarchical headings, and the tests assert both panels and unique IDs. The normal isolated-database D4 run remains **6 passed, 2 skipped** because those cases are intentionally disabled when a database is configured.
- A fresh local school lifecycle passed through **82 real Next.js HTTP requests** using four synthetic Clerk identities and a disposable Test schema. Persisted state showed two approved and consent-attested applications, two canonical Enrollments and active Batch memberships, a published recording, one assignment submission, no Marketplace offering or Entitlement, and an explicit DISABLED override for Student B. Consent/sponsor references were synthetic staff attestations only; the join destination was synthetic and no Webinar.gg provider was contacted.
- The pre-V2 migration-aware artifact at `5be9c2a57a16d23c6596d9ec3510a45159b07573` was built and run against that same populated 28-migration Test schema. Anonymous Admin returned 401; Admin overview returned 200 only for Admin and 403 for Student/Instructor; Student Dashboard and authorized LMS/PDF routes returned 200; disabled/cross-Batch access was denied; Marketplace ownership remained false; unsupported V2 registration returned 404; and a payment-order attempt failed closed. Academic, registration, audit and Marketplace row counts were unchanged. Recording delivery returned 503 because no Production storage adapter is configured; this is fail-closed behavior, not successful media playback.
- The 28-entry manifest and all SQL checksums verified. Production migration, credentials, DNS, payment activation and external provider setup were not exercised. Local Test evidence does not establish Production safety by itself.
