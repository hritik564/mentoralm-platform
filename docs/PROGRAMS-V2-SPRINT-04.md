# Programs V2 — Sprint 04: secure school registration

Development only, `feature/unified-programs-admin`, after approved Sprint 03 `b5ecf8916eb68fc6ca3a66334c3355e832846cb6`. Main/Production baseline remains `9612994b093c89c4e13332189804b5127544ebd1`. Draft PR #1 preserves Sprint 01–03 history. No merge, deployment or Sprint 05 is authorized here.

## Audit and approved operating mode

Existing Clerk sessions, canonical provisionUser, the PostgreSQL Student-ID issuer, StudentProfile, Enrollment, BatchMembership, LMS overrides, Marketplace delivery provenance, academic enrollment administration and the Sprint 03 Batch workspace are reused. There was no school invitation, verified sponsorship or child-consent authority. Marketplace enrollment intents describe commercial purchase onboarding and are not reused as school funding/consent evidence.

The owner explicitly selected **manual review; keep unverified consent pending**. Software policy version `school-manual-review-v1` records that operating mode, not a legal-compliance certification. Sponsorship and consent references and timestamps are staff attestations only; this system does not independently prove the underlying documents, authority, funding, guardian identity or consent. No automatic enrollment mode exists. New school signup requires a pre-account staff attestation; authenticated identity binding and a separate authorized review are still required before admission.

The application never creates a Clerk user through a backend SDK, changes Clerk metadata or changes a primary persona. Real provider signup/login remains the existing Clerk UI/instance. Only primary STUDENT identities can use this school membership path, consistent with existing BatchMembership constraints. Additional Admin authority on a primary Student remains independent.

## Invitation and context security

Admin issuance uses randomBytes(32), with a domain-separated SHA-256 digest stored in PostgreSQL. The raw bearer is returned only in the authorized issuance response as `<approved website origin>/school-invite#invite=<token>`. Listings and audit contain neither tokens nor digests. Forgotten links require revocation and reissuance; plaintext cannot be recovered from storage.

A minimal Route Handler serves the landing page without React, Clerk or analytics scripts. Its same-origin bootstrap removes the fragment with history.replaceState before posting the token, exchanges it for a separate random HttpOnly cookie, and replaces navigation with `/school-registration`. No token is placed in server request URLs, authentication redirects, public registration HTML/data, analytics or browser storage. The static entry uses a restrictive CSP and no-referrer/no-store/noindex headers. The cookie uses SameSite=Lax for authentication returns, root path, production Secure/__Host semantics and no Domain attribute. Every use resolves its digest and the current authoritative invitation/Batch; cookie possession alone is not a learning grant.

The public APIs enforce the existing approved website origin, bounded JSON/same-origin mutations, global anonymous abuse limiting and authenticated per-user limiting. Production limiting retains the existing distributed fail-closed implementation; no Upstash resource/configuration was changed. Anonymous pre-account contexts are bounded to `3 * maximum registrations + 20` per invitation, preventing unlimited context creation. Refined retention/cleanup policy is a release gate, not silently invented here.

Invitations bind the exact Batch and canonical Course, authorized creator, manual policy, optional staff-attested sponsorship authorization, expiry (at most 30 days), maximum (1–2,000) and accepted-submission counter. A Course must be published, its Program linked and the Batch active/planned, not ended, with school/timezone metadata. Same-name schools confer no identity or permission. Revocation and Close Registration immediately block future use/approval; issuing a fresh invitation explicitly reopens registration. Closing an invitation does not erase already authorized learning history.

## Registration state and manual review

- INVITED: valid bearer/browser context, no identity or access implied.
- REGISTERED: real Clerk identity maps to the existing MentoraLM User; the context is claimed without creating enrollment or membership.
- PENDING_APPROVAL: authenticated Student explicitly acknowledges the versioned factual registration notice and submits for review. A notice checkbox is never parental consent.
- APPROVED/REJECTED: persisted, audited administrative decisions. Rejection is terminal in this sprint; appeals/corrections require a reviewed follow-up workflow.
- ENROLLED/ACTIVE: derived from current canonical Enrollment, entitlement, publication, exact active Batch membership and dates, not duplicated enrollment state. Existing independently authorized Course access is reported separately even while the school application is pending. Session publication and join-window checks remain additional LMS gates.

A pre-account staff attestation allows the dedicated school Clerk signup entry only. The first authenticated account may explicitly claim that context through same-origin authenticated POST; status GET and page navigation are read-only and never claim identity. The claim cannot be reassigned to another account or reused as an unclaimed signup gate. Consent must be separately re-attested and bound to the authenticated applicant before approval. Only the current opaque reference, basis, staff attestor, timestamp and subject binding are stored; these fields are an audit record, not independently proven evidence. No guardian documents, birth dates, addresses or phone numbers are collected. Existing identity/profile data is preserved and Student ID allocation uses the unchanged native issuer/sequence.

Each Student has at most one application per exact Batch. Replay, another invitation and safe retries do not duplicate seats or grants. If an old pending invitation expires/is revoked, the Student can explicitly submit under a new valid invitation for the same Course/Batch. The same application/identity is retained, the new invitation consumes one acceptance slot and consent binding is invalidated for renewed review. This does not reactivate a rejected application or restore an Enrollment removed through canonical administration.

## Sponsorship and admission authority

SchoolSponsorshipAuthorization is a separate persisted staff attestation, not an inferred school identity, payment, Marketplace entitlement or automatic approval. An authorized operator records an opaque external authorization reference, exact Batch, seat limit (1–10,000), expiry (at most 366 days), manual policy and approving User. The app does not verify a contract/document or independently prove the funding authority. Reference uniqueness prevents silently reusing one allocation record. Revocation/expiry prevents future approvals; prior approved academic admissions remain under canonical academic/LMS administration, not a financial-refund mechanism.

Approval requires persisted BATCHES_MANAGE + STUDENTS_MANAGE, current invitation, eligible Course/Batch, primary Student identity/Student ID, no explicit DISABLED override, a staff consent attestation bound to that User and a current exact-Batch sponsorship attestation with available seats. These are persisted assertions, not independently verified proof. Approval runs entirely in one serializable transaction. New Enrollment uses applyLmsAccessChange; existing Enrollment is reused without resetting IN_PROGRESS/COMPLETED status, dates or progress. Existing active membership is reused unchanged; inactive/left/future membership is rejected rather than silently reactivated. A missing exact-Batch membership is created explicitly by this authorized approval. No other Batch membership is reassigned.

A separately approved school admission can reuse a Marketplace-created Enrollment. Its application stores CREATED/REUSED provenance and the exact Enrollment reference; enrollmentAccessWhere recognizes that explicit approved school provenance alongside existing independent/commercial sources. Marketplace creator/delivery/payment records are not cleared, rewritten or manufactured. Tests verify that a later mocked commercial refund preserves the independently approved school grant while ordinary unapproved/refunded commercial access remains denied. Canonical Enrollment deletion clears the new reference and retains the decision history; registration does not silently recreate revoked enrollment.

LMS access settings are never enabled by registration. Explicit DISABLED remains strongest; Course publication, native entitlement, Enrollment/provenance, current Batch/membership and existing live-class gates remain authoritative. The approved 15-minute early join policy is unchanged. Registration never writes attendance, lesson progress, assessments or certificates.

## Admin workspace and permissions

The working Student Registration tab inside Programs → Course → Batch provides expiring invitation issuance/copy-once/revoke/close; accepted/pending/enrolled counts; staff-attested sponsorship-reference creation/revocation; paginated invitations/sponsorships and private application review; consent attestations; approval/rejection; and precise Course/Batch/invitation readiness. Successful changes refresh counts and stale closed-invitation actions become unavailable. Existing specialist routes remain operational.

BATCHES_MANAGE controls invitations and aggregates. Personal Student-ID/application/consent/sponsorship-reference review requires STUDENTS_MANAGE as well. Permissions and scope are rechecked server-side; hiding a button is not authorization. The existing Programs/Course page still requires ACADEMICS_MANAGE, so guided UI users retain that page requirement; no staff role was broadened. No public school-admin or instructor privilege is inferred.

Serializable PostgreSQL transactions, shared Batch advisory locks, unique digests and Batch/User constraints, explicit revisions and bounded retries protect capacity and review writes. Invitation/sponsorship use additionally performs a guarded row write, forcing a serialization conflict if revocation committed while approval waited; an old snapshot cannot approve past that revoke. All grant prerequisites and resulting records commit together or roll back. Audit records contain actor, scope, application/invitation/sponsorship IDs and concise decisions/provenance, never bearer/cookie values or guardian evidence contents. Governance audit taxonomy and request-route redaction include the new family.

## Schema and local migration

Migration: `20261203190000_school_registration`

SHA-256: `aba4000d3ec8ca70b3da709853cacfca4eb15d8e7f1f4bdc1c4c577ea3d061ae`

Three new tables only:

1. SchoolSponsorshipAuthorization: exact Batch, approving User, unique opaque reference, policy, bounded seats, expiry/revocation, revision and timestamps.
2. SchoolRegistrationInvitation: exact Batch/Course, creator, unique token digest, optional same-Batch sponsorship, policy, bounded usage/expiry, revocation and timestamps.
3. SchoolRegistrationApplication: anonymous browser digest/support reference, optional existing User/claim time, one Batch/User application, submitted notice/decision/revision, minimal consent verification/binding, reviewer, same-Batch sponsorship, nullable canonical Enrollment reference, CREATED/REUSED provenance and timestamps.

Composite invitation/sponsorship foreign keys enforce same-Batch associations. Foreign keys preserve identity/approval history; Enrollment deletion uses SetNull. Database CHECKs reject invalid states, partial/absent approval evidence, malformed digests, over-capacity values and invalid bounds. Indexes support Batch/state/expiry, owner and Enrollment lookup. Existing models gain inverse relations only; no second canonical auth, school identity, commercial, Enrollment or BatchMembership model is created.

All original 27 SQL migrations are byte-for-byte unchanged. No destructive statement, backfill, data rewrite or seed. Clean isolated Test installation, populated 27→28 preservation and Prisma schema comparison (no differences) passed. The guarded `npm run db:migrate:programs:registration:local` applied exactly this migration to local mentoralm_dev/public. Independent read-only ledger verification reports **28 applied, all checksums matching**. Test execution uses only validated randomized schemas inside the separate loopback `_test` database. No shared reset or Production connection occurred.

## Indian privacy review and owner decisions

The [official DPDP Rules Gazette](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf), Rules 1 and 10, describes phased commencement and due diligence for verifiable parental consent, including adult identity/age checks. Relevant operational provisions have an eighteen-month commencement period. A school link or school name is not evidence that these checks occurred. This implementation makes no claim that an educational exemption applies to MentoraLM.

Before any Production activation, owner/legal review must approve and test the external guardian/adult verification procedure and proof standard, identity binding, sponsor identity and funding-allocation authority, notice wording and lawful basis for minimal pending references, retention/cleanup periods, withdrawal/correction and appeal procedures, and the operator runbook. Staff-entered references do not establish those decisions or satisfy them by themselves. Parent documents remain outside this app. Pending withdrawal can be handled through authorized review; post-admission containment uses existing LMS/Enrollment administration, with careful treatment of reused commercial/history records. Automated guardian verification, consent-management integration and a dedicated source-specific withdrawal/appeal workflow are not implemented or claimed.

The dedicated school signup entry is gated; known generic auth returns targeting school registration are routed through it. Existing unrelated public authentication remains unchanged. This is not a platform-wide age-verification system. Actual Clerk/signup fields, account switching, recovery, OAuth returns and the complete Next HTTP/cookie/CSRF path must be verified before release. No legal compliance certification or Production readiness is asserted.

## Final verification

| Check                                                                | Final result                           |
| -------------------------------------------------------------------- | -------------------------------------- |
| New school registration policy/domain/security/concurrency/migration | 22 passed                              |
| Sprint 01/02/03 domain                                               | 8 + 19 + 16 passed                     |
| D4/L1–L4/A1–A4/roles                                                 | 158 passed                             |
| Marketplace M1–M6                                                    | 406 passed                             |
| P1/provider unit                                                     | 24 passed                              |
| Admin navigation + legal                                             | 10 passed                              |
| Total domain/unit/integration                                        | **663 passed, 0 final failures/skips** |
| New school registration browser                                      | 5 passed                               |
| Sprint 01/02/03 browser                                              | 4 + 5 + 4 passed                       |
| Existing Admin UI browser                                            | 35 passed                              |
| Total browser                                                        | **53 passed**                          |

New tests cover token secrecy/expiry/revoke/close, pending-only submission, identity/duplicate/capacity limits, existing Enrollment/membership preservation, scope/permission/revocation, consent blocking/binding, explicit DISABLED, sponsor seats/revocation, native current-clock LMS access, independent school provenance through a mocked refund, blocked old-snapshot approval, rejection, renewal and populated upgrade integrity.

New browser checks exercise real React and canonical services over test-only transport with isolated PostgreSQL at 1440/820/390. They cover issuance, native Clipboard action, consent/sponsorship review, approval, Student pending/approved outcomes, signup availability, axe and responsive layout. The real static entry/bootstrap is exercised for fragment removal/token-free request URLs. Existing-account/new-account boundaries are tested with isolated DB fixtures, not invented real Clerk accounts. **Real Clerk/Next HTTP E2E is NOT EXECUTED and remains a mandatory release gate.** No real funding/guardian verification or payment/provider acceptance is claimed.

Typecheck, ESLint, Prisma validation, changed-file formatting, diff checks and safe optimized build pass. Build child configuration excludes local provider values and blocks egress: zero external requests sent, zero application-provider attempts. Source/history/client/private-value scans report zero findings. Repository-wide formatting still reports only three unchanged baseline files: scripts/production/bootstrap-first-governor.ts, scripts/production/intent.ts and tests/production-providers.test.ts.

Initial fixture/API-selection/type errors, a historical-fixture-clock assertion and missing test asset serving were corrected and affected checks rerun. Intermediate logs are retained. Final new domain evidence is domain-final-verified.log; final browser evidence is browser-final.log. Ignored evidence/captures live in `docs/reviews/programs-v2-sprint04/`, including 1440/820/390 Admin/Student captures, ledger proof, network/build and regression logs. Official brand assets are reused; no reference image is read, edited or staged.

## Files changed

- `docs/PROGRAMS-V2-SPRINT-04.md`
- `package.json`
- `playwright.school-registration.config.ts`
- `prisma/migrations/20261203190000_school_registration/migration.sql`
- `prisma/schema.prisma`
- `scripts/programs/migrate-registration-local.ts`
- `src/app/api/admin/school-registration/[...path]/route.ts`
- `src/app/api/school-registration/[action]/route.ts`
- `src/app/school-invite/bootstrap/route.ts`
- `src/app/school-invite/route.ts`
- `src/app/school-registration/page.tsx`
- `src/app/school-registration/sign-in/page.tsx`
- `src/app/school-registration/sign-up/page.tsx`
- `src/app/sign-in/[[...sign-in]]/page.tsx`
- `src/app/sign-up/[[...sign-up]]/page.tsx`
- `src/components/admin/programs/ProgramsHub.tsx`
- `src/components/admin/programs/SchoolBatchWorkspace.tsx`
- `src/components/admin/programs/SchoolRegistration.tsx`
- `src/components/admin/programs/SchoolRegistrationReview.tsx`
- `src/components/school-registration/RegistrationFlow.tsx`
- `src/components/school-registration/SchoolAuth.tsx`
- `src/lib/admin/governance/audit-projection.ts`
- `src/lib/admin/guided-batches.ts`
- `src/lib/admin/handles.ts`
- `src/lib/auth/redirects.ts`
- `src/lib/lms/enrollment-access.ts`
- `src/lib/production/log-record.ts`
- `src/lib/production/migrations.ts`
- `src/lib/school-registration/admin.ts`
- `src/lib/school-registration/core.ts`
- `src/lib/school-registration/headers.ts`
- `src/lib/school-registration/policy.ts`
- `src/lib/school-registration/server.ts`
- `src/lib/school-registration/student.ts`
- `src/lib/student/mutation-policy.ts`
- `src/styles/admin-programs.css`
- `src/styles/school-registration.css`
- `tests/helpers/admin-ui/fixture.tsx`
- `tests/helpers/school-batch-browser.ts`
- `tests/helpers/school-registration.ts`
- `tests/production-p1.test.ts`
- `tests/school-batches.spec.ts`
- `tests/school-batches.test.ts`
- `tests/school-registration.spec.ts`
- `tests/school-registration.test.ts`

## Stop

Recommendation: **PASS for independent Development architecture/code review**, with the explicit authentication, legal/operational and privacy release gates above. No Production database/Clerk/payment/DNS/Upstash/environment changes, deployment, main merge or Sprint 05. No permanent fake Development business data or real Clerk identities were created.
