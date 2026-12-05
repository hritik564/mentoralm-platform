# MentoraLM Programs V2 — Sprint 04 Remediation

Development-only corrections for PR #1 review at Sprint 04 commit
`4bb9ddf835d02d7258a5647adafdd511cfd3f571`.

## Read-only status and explicit claiming

- `GET /api/school-registration/status` and the `/school-registration` page
  call only the read projection. Neither path calls `claim`, creates an
  application, assigns a User, changes its revision, or writes an audit.
- Identity binding is now `POST /api/school-registration/claim`. The operation
  requires the existing browser capability cookie, a same-origin `Origin`, a
  bounded JSON body containing no fields, an authenticated canonical Student,
  and the existing per-user mutation limiter.
- The service uses the existing serializable Batch-locked transaction. Same
  account retries are idempotent; a different account is rejected. Submission
  now requires an explicit claim first. The Student page presents a deliberate
  “Continue with this account” action before showing the submission form.
- The invitation remains in the URL fragment only until the bootstrap clears
  it. Claim does not change invitation secrecy, entitlement, Enrollment,
  membership or approval rules.

## Anonymous exchange abuse controls

- Exchange JSON is size-bounded and same-origin checked before it consumes a
  limiter bucket.
- A shared global fixed-window circuit breaker permits at most 12,000 attempts
  per minute across the application. Valid invitation exchanges also use a
  separate 60-per-minute bucket scoped to the persisted invitation ID. A
  burst against one invitation therefore cannot consume another invitation's
  bucket. Invalid random guesses consume only the global protective bucket;
  they do not create attacker-selected per-token Redis keys.
- Production uses the existing shared Upstash limiter; local Development uses
  its bounded process-local implementation. No `X-Forwarded-For`, `X-Real-IP`,
  or other caller-supplied address header is trusted. The application request
  contract does not provide a verified peer address, so network-source/IP
  throttling must be configured at a separately verified trusted ingress
  before Production exposure. Invitation-scoped isolation and the global cap
  are the application controls in this sprint.

## Manual evidence boundary and Production decisions

Sponsor and consent references, timestamps, reviewer identity and subject
binding are staff attestations and audit records. They are not independent
proof that a sponsor controls a school or funds seats, nor that a guardian/adult
identity or consent is valid. Approval remains manual and requires persisted
same-Batch sponsorship authorization and consent attestation bound to the
authenticated Student. There is no automatic sponsor inference or enrollment
approval. Unverified consent remains pending.

Before Production activation, the owner/legal team must approve and test the
external sponsor-authority and guardian/adult verification procedure, evidence
standard, identity-binding process, student/guardian notice and lawful basis,
retention/cleanup periods, withdrawal/correction/appeal handling, and operator
runbook. Real Clerk + deployed Next.js HTTP/cookie/CSRF testing, trusted-ingress
source limiting, a Production-safe migration rehearsal, and actual Webinar.gg
room handoff remain independent release gates. No Production change or Sprint
05 work is included here.

## Verification

- Sprint 04 domain/security/concurrency: `npm run test:school-registration:domain`
  — 24 tests passed, 0 failed, 0 skipped.
- Sprint 04 browser: `npm run test:school-registration` — 6 passed, including
  responsive Admin/Student states, explicit claim, cross-site navigation/status
  read with no claim, and fragment secrecy.
- Sprint 01–03 domain: Programs 8, guided sessions 19, school batches 16 passed.
- Sprint 01–03 browser: Programs 4, guided sessions 5, school batches 4 passed.
- TypeScript, ESLint, Prisma validation and changed-file Prettier checks passed.
- Safe optimized production build passed. Provider configuration was blanked
  in the build child and egress blocked: zero external requests sent, zero
  application-provider attempts, zero dependency-unavailable events; one
  blocked npm-metadata tooling probe.
- Full `npm run format:check` reports only the three unchanged baseline files
  `scripts/production/bootstrap-first-governor.ts`,
  `scripts/production/intent.ts`, and `tests/production-providers.test.ts`.
  No unrelated formatting changes were made.
