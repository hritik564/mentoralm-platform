# Programs V2 — Open Blockers

These are release gates, not implicit approvals. All Production actions remain prohibited until the owner separately authorizes them after independent review.

## Legal, consent and school sponsorship — HIGH

- Approve who can attest school sponsorship, how authority is independently verified, and what evidence is retained.
- Define guardian/adult verification and binding of the consent subject to the student identity.
- Approve minor-data lawful basis, student/guardian notices, school data-processing terms, withdrawal/correction/appeal and retention/deletion schedule.
- Define incident response, access review and audit-evidence retention.
- Until these are approved and operationally verified, keep unverified consent pending and do not activate real school-sponsored enrollment.

## Infrastructure and security — HIGH

- Verify a trusted ingress that supplies a non-spoofable client address and configure/test network-level rate limiting. Application code intentionally does not trust arbitrary forwarding headers.
- Configure a durable private multi-instance recording/resource store, lifecycle cleanup, backup and restore; retain fail-closed Production behavior until verified.
- Conduct deployed Clerk host/cookie/callback and all-persona authorization tests in an isolated staging environment with authorized synthetic identities.
- Verify Replit runtime, Neon access roles/TLS/pooling, Upstash shared limits, Cloudflare DNS/TLS, Better Stack redaction/alerts and incident ownership.
- Execute an isolated Production-like migration rehearsal and restore verification; no Production migrations have run.

## Provider handoff — HIGH

- Test a genuine Webinar.gg room handoff with approved account and synthetic attendee identities. Current tests prove only URL shape and authorization windows.
- Do not enable payment activation. Razorpay Live remains intentionally blocked. No live transaction is authorized.

## Test coverage — MEDIUM

- Marketplace M2–M6 browser startup mismatch was resolved with a safe test-origin optimized build; all five suites passed (10 tests). No remaining M2–M6 browser blocker.
- **Resolved locally:** one synthetic school lifecycle passed through 82 actual local HTTP requests on an isolated Test schema. It used Batch A/B students and verified manual review, LMS access, join-window enforcement, private PDF, assignment, Batch A recording authorization, cross-Batch/disabled denial and Marketplace separation. This is not deployed staging; genuine Webinar.gg was not tested.
- **Resolved locally:** the two D4 no-database fallback browser cases passed on desktop and mobile with synthetic Clerk sessions. The regular database-backed D4 project still reports 2 intentional skips for those no-database cases; the separate no-database run covers them.
- **Partially measured:** 30/30 local health probes succeeded (p50 1.85 ms, p95 11.18 ms, max 60.47 ms). This is not a representative workload, capacity, database benchmark or media measurement. A safe staging workload remains required.

## Migration and operations — HIGH

- The synthetic populated 25→28 migration and isolated dump/restore rehearsal passed previously and is documented in `PROGRAMS-V2-ACCELERATED-READINESS.md`. A Production-shaped restore remains blocked because no Production copy is authorized; repeat in approved isolated staging and approve quiescence, deployment ordering, abort thresholds and forward-fix procedure.
- **Resolved locally:** the migration-aware rollback candidate passed authenticated legacy API checks on a populated 28-migration Test schema with unchanged V2 business-row counts. Its recording route remains unavailable without private storage (503 fail closed); staging must verify the actual storage/recovery path.
- Establish migration observability and post-deployment smoke checks before any Production rollout.
- Confirm production video retention/deletion and backups are consistent with the approved legal retention policy.

## Decision

Current recommendation is **NO-GO for Production**. The local HTTP lifecycle and rollback evidence are local passes, not deployed staging. An authorized restricted staging runtime, isolated services, real provider verification, legal/school approvals, recovery rehearsal and independent review remain open. No artifact or test result authorizes Production deployment, Production migration, DNS/provider changes, real enrollment or Live payment collection.
