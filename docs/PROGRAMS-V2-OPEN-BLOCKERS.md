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
- Complete one documented synthetic school-to-learning lifecycle over real local Next.js HTTP routes, including independent Batch A/B student identities, pending/disabled/unenrolled denial and exact media boundaries. Current evidence is distributed across focused domain/browser suites; it is not a single end-to-end run.
- Run a representative safe synthetic performance/load exercise and record actual DB/query and media measurements. No benchmark is claimed.
- Run the D4 infrastructure-dependent skipped cases in an explicitly configured isolated staging/test harness if those cases are release acceptance requirements; report skips accurately until then.

## Migration and operations — HIGH

- Restore-test a Production-shaped backup and approve quiescence, deployment ordering, abort thresholds and forward-fix procedure.
- Establish migration observability and post-deployment smoke checks before any Production rollout.
- Confirm production video retention/deletion and backups are consistent with the approved legal retention policy.

## Decision

Current recommendation is **NO-GO for Production**. `CONDITIONAL GO` is limited to Development or isolated staging and only after listing its exact conditions. No artifact or test result in this sprint authorizes Production deployment, Production migration, DNS/provider changes, real enrollment, or Live payment collection.
