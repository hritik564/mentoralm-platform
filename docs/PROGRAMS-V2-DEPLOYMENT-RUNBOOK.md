# Programs V2 — Production Deployment Runbook (Planning Only)

**Status: NOT EXECUTED.** This document is a checklist, not deployment authorization. No Production resource, credential, backup, migration, DNS record or provider was accessed or changed.

**Certification status (2026-12-04): Production NO-GO.** Local/Test lifecycle and rollback evidence is recorded in [the final go-live certification](PROGRAMS-V2-GO-LIVE-CERTIFICATION.md). It does not constitute deployed staging or Production verification.

## Preconditions / owner approvals

1. Approve documented legal basis, school sponsorship authority and guardian/adult identity/consent verification, notices, withdrawal/correction, retention/deletion and incident response.
2. Resolve all `PROGRAMS-V2-OPEN-BLOCKERS.md` items, including real Clerk staging, trusted ingress limits, durable media and provider handoff.
3. Pin a reviewed commit and artifact; require green typecheck, lint, Prisma validation, full required browser/domain suites and security review. Sprint 07 verified Marketplace M1–M6 browser coverage: M1 4 tests, M2 6, M3–M6 one each (14 total). M2–M6 first refused a mismatched public-config build, then passed against a safe test-origin optimized build. This is local Development evidence, not deployed staging/provider verification.
4. Ensure no Production payment activation or real school enrollment is included without a separately approved launch plan.

## Provider readiness checklist

| Component          | Required future configuration                                                                                                                       | Current status                                                             |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Replit runtime     | Reserved VM/deployment, health checks, immutable build, secrets injection, graceful shutdown, log retention                                         | READY FOR OWNER APPROVAL; not provisioned/verified here                    |
| Neon PostgreSQL    | Production database, least-privilege runtime/migration roles, TLS, Singapore direct endpoint, connection limits                                     | BLOCKED; no connection or migration performed                              |
| Clerk              | Production instance, exact public domains/redirects, callback/session cookies, owner/admin and synthetic test identities                            | BLOCKED; Development only                                                  |
| Upstash            | Production Redis credentials, quota/availability, shared limiter verification                                                                       | BLOCKED; no changes made                                                   |
| Trusted ingress    | Verified client-address semantics and network rate limits                                                                                           | BLOCKED; no trusted proxy verification                                     |
| Private recordings | Durable private multi-instance object/stream storage, opaque references, per-request authorization, lifecycle/cleanup, encrypted backup and restore | BLOCKED; local Development adapter only and production lookup fails closed |
| Webinar.gg         | Approved provider account, real room creation/invitation flow, authorized attendee handoff and operational ownership                                | BLOCKED; synthetic destinations only                                       |
| DNS/TLS            | Cloudflare records and certificate/host verification for public, admin and student LMS domains                                                      | BLOCKED; no DNS changes                                                    |
| Observability      | Better Stack and Replit logs, redaction, alerts, runbooks, access retention                                                                         | READY FOR OWNER APPROVAL; no Production source/token configured            |

## Safe forward-only sequence (future)

1. Freeze release commit; review migration SQL and migration checksums against the approved source baseline.
2. Establish a change window and announce operational quiescence. Confirm no concurrent schema writer or Admin operation that invalidates the rehearsal assumptions.
3. Take a provider-native encrypted Production backup and verify a restore into an isolated environment. Record backup ID, timestamp, retention and restore evidence outside secrets.
4. Build the same immutable artifact using approved Production public configuration. Run offline configuration validation without printing values. Verify only expected Production variables are present and all local paths/test flags are absent.
5. On a restored isolated copy, apply the exact migrations with a dedicated least-privilege migration identity, capture migration ledger and run smoke tests. Never use a Production target for rehearsal.
6. Deploy an application version compatible with the additive schema. Apply only approved forward migrations in the owner-approved order. Abort on unexpected diff, migration checksum mismatch, failed backup/restore, identity mismatch, unavailable dependencies, or failed health/smoke check.
7. Run read-only health checks, Admin denial checks, Student entitlement/Enrollment boundaries, private media authorization and audit/log-redaction checks using authorized synthetic Production test identities only. Do not create real payments or enrollments absent separate approval.
8. Observe logs/alerts and error rates through a defined soak period. Keep user-facing enrollment and commerce disabled until their independent legal/provider gates pass.

## Rollback and abort

- Prefer application rollback to the prior compatible artifact while keeping additive schema. Do not automatically reverse/drop an applied migration.
- For data/schema defects after migration, stop writes to affected features, preserve evidence and use a reviewed forward fix. Restore from backup only after an owner-approved incident plan and verified recovery point; restoring can discard post-backup writes.
- Abort before migration on any hash drift, unexpected destructive SQL, incomplete backup/restore proof, mismatched environment, inadequate quiescence, provider outage without rollback plan or failing authorization smoke test.
- Abort rollout and disable affected entry points on authentication leakage, cross-tenant read/write, public media exposure, payment settlement discrepancy, consent/sponsorship bypass or failure to produce audit evidence.

## Post-deployment smoke checks (future)

Verify public domain TLS; canonical Admin/LMS host routing; authenticated and unauthenticated route behavior; current user identity isolation; one read-only course listing; no unauthorized Enrollment or recording; private media denial on wrong Batch; rate-limit behavior; structured redacted logs; alert delivery; migration ledger; backup schedule and a documented restore rehearsal. No destructive reset or seeded real student data.

**No step above has been executed against Production.**

## Sprint 07 accelerated readiness assessment

- **VERIFIED local test resources:** guarded loopback PostgreSQL `*_test` database with separate local Development database, fresh `d4_<24 hex>` schema support, existing Clerk Development integration, local Playwright/Next server bound to `127.0.0.1`, and `pg_dump`/`pg_restore`/`psql` client tools available. No secret values are included in this report.
- **NOT a deployed staging-equivalent:** there is no verified staging hostname/runtime, isolated staging Clerk environment, trusted public ingress, production-like shared rate limiter, durable private media store, or real Webinar.gg test room. The local/test config validator deliberately rejects Production-only Upstash, Better Stack and Replit bootstrap settings.
- **READY FOR OWNER APPROVAL (specification only):** a non-public Replit staging deployment, isolated database/roles, dedicated Clerk Development test identities, trusted ingress/rate-limit test, private media bucket with lifecycle, synthetic Webinar.gg account, and redacted staging logs/alerts. This task did not provision paid services or publish an endpoint.

## Migration-aware application rollback evidence

- Compatibility candidate: `5be9c2a57a16d23c6596d9ec3510a45159b07573`, directly based on the approved 25-migration baseline. Its only changes are the release migration manifest and exact copies of the three approved additive migration SQL files. It recognizes the 28-entry manifest without changing business or authorization code.
- It was built in a separate temporary worktree and run against the same populated disposable 28-migration Test schema as the synthetic school lifecycle. Authenticated legacy APIs verified Admin permission separation, Student LMS access, private PDF delivery, disabled-user denial, Marketplace ownership, unsupported V2 routes and unchanged V2 row counts.
- Recording delivery returned 503 because no private recording store was configured. It did not expose media or delete metadata. Do not treat rollback as media-available until a durable store and recovery path are staged.
- Do not use the original 25-entry artifact against a 28-entry schema: its strict readiness check rejects the newer ledger. Use only the exact migration-aware artifact after a verified checksum ledger and staged runtime rehearsal.

## Final local performance smoke

Thirty sequential loopback `GET /api/health` requests against the rollback artifact returned 30/30 HTTP 200: p50 1.85 ms, p95 11.18 ms, max 60.47 ms (approximately 195 requests/second for this local sequential loop). This is a local health-only smoke, not staging throughput, authenticated latency or a capacity estimate. No Production/staging load test was run.
