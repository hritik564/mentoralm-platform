# Bunny Stream Phase 1 — isolated Staging playback spike

## Scope
This branch adds an **unpublished, opt-in, Staging-only proof of concept** of Bunny's signed iframe player. It is not the full lesson/recording integration and must not be merged into Production without an independent security review.

The page is `/learn/bunny-demo?course=<course-id>&lesson=<lesson-id>`. It is **not** linked from LMS navigation. The page fails closed unless `MENTORALM_ENV=staging` and every Staging-only configuration value is present and valid.

The page calls the existing `LearningRepository.lesson(courseId, lessonId)` before signing the URL. This requires an authenticated, entitled STUDENT, active course enrollment, published course/section/lesson, and a VIDEO-format lesson. It does **not** grant a new course entitlement. Tokens expire after 10 minutes.

## Staging-only environment values
Set only in a genuinely isolated Staging environment (never in Replit Production). An actual staging deployment with valid non-Production Clerk keys and staging DATABASE_URL is required:
- `MENTORALM_ENV=staging`
- `BUNNY_STREAM_DEMO_LIBRARY_ID=838647`
- `BUNNY_STREAM_DEMO_VIDEO_ID=9ebb7225-7ec8-4b97-ad77-46e90ed1b7df`
- `BUNNY_STREAM_DEMO_COURSE_ID=bunny-test-course` — synthetic course already seeded in isolated Neon staging
- `BUNNY_STREAM_DEMO_LESSON_ID=bunny-test-lesson` — synthetic published VIDEO lesson already seeded in Neon staging
- `BUNNY_STREAM_EMBED_TOKEN_KEY` — Bunny **token authentication key**, NOT the management API key; keep secret and inject locally only.

**Do not commit secrets, paste them into chat, or reuse Production auth/database credentials.**

## Required before acceptance
1. **Neon staging initialized:** project `wild-shadow-25953840`, branch `br-quiet-sky-big831dg`, database `mentoralm_staging`; 31 ordered repository SQL migrations applied transactionally with SHA256 checksums in `_prisma_migrations`; 68 tables including migration ledger. Separate Clerk Development instance must still be wired into a staging app. Three synthetic users with non-login Clerk placeholders exist: `bunny-test-student` (enrolled + active batch), `bunny-test-unenrolled` (not enrolled), and `bunny-test-disabled` (explicit access disabled despite enrollment). These are NOT actual Clerk identities. Real Clerk user IDs must be verified in the Development instance before an authenticated browser test. Never reuse a Production Clerk user ID.
2. Add the real Staging preview hostname to Bunny's Allowed domains. The current Production-only allowlist of `students.mentoralm.com` will block playback from other origins. Never weaken Production restrictions just for the preview.
3. Run `NODE_OPTIONS=--conditions=react-server npx tsx --test tests/bunny-demo.test.ts`, typecheck, lint and build locally.
4. Browser tests for enrolled student success, unenrolled student denial, disabled student denial, missing/wrong course/lesson denial, expired token denial, unsigned/expired link denial and documented signed-link reuse risk, and mobile playback. Database fixture state and access prerequisites were checked using read-only Neon queries. Application runtime tests and signed Bunny playback are not yet verified. GitHub Actions isolated workflow is provided, but its execution status must be confirmed.
5. Confirm Bunny token expiry does not interrupt long (80–90 minute) playback. The present 10-minute lifetime intentionally favors a short-lived demo token and may require a documented refresh strategy for production.
6. Confirm no Production app, Neon database, Clerk users or secrets were changed.

## Still outside this spike
- Persisted mapping between Bunny video and a course lesson or batch session recording.
- Admin upload, replacement, deletion and publishing workflow.
- Playback analytics / progress.
- Webinar.gg automation.
- Any Production deployment or database migration.

The canonical existing batch-session recording route and private storage provider are unchanged. Phase 2 should integrate a Bunny adapter into the durable recording lifecycle instead of preserving a one-off environment-variable mapping.

## Verified readiness audit (2026-12-11)
- **Clerk:** Kev J was verified on the **Development** instance in the authenticated Clerk dashboard. His exact Development user ID is now associated with the `bunny-test-student` row on isolated Neon staging, preserving the existing synthetic enrollment. No Production Clerk changes.
- **Replit staging workspace:** `MentoraLM-Programs-V2-Staging` currently has root checkout `release/programs-v2-mvp` at `4e2b64206a9be911a5d44b4ac6a368b7d77ec0bc`; its live preview is an unrelated detached Admin preview running `MENTORALM_ENV=local`. It is **not** running this PR's code, and its environment fails the application's hosted staging preflight.
- **Secrets:** Replit inspection reported `BUNNY_STREAM_EMBED_TOKEN_KEY`, `DATABASE_URL`, `CLERK_SECRET_KEY`, and `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` as present in **Shared** scope, not isolated Development scope. Do not move the application forward until shared secrets are reviewed, segregated, and verified without displaying values. The exact Neon target and Clerk key prefixes must be checked privately.
- **Bunny security:** `students.mentoralm.com` is the only allowed domain currently shown. Direct play is disabled; block direct URL access, embed token authentication, and CDN token authentication are enabled. Add `staging.mentoralm.com` only after that origin is actually configured. Never remove the Production domain without an explicit decision.
- **Application guard:** `validateEnvironment` requires `STAGING_PUBLIC_ORIGIN=https://staging.mentoralm.com/`, matching host, `NODE_ENV=production`, `pk_test_` / `sk_test_` Clerk Development keys, explicit staging-vs-Production database host guards, `STAGING_SYNTHETIC_DATA_ONLY=1`, and isolated S3-compatible private storage. It refuses staging on the current ephemeral preview origin. Do not bypass the guard to make the demo play.
- **CI:** commit `9785878592864b5e22c329a62e71e248cd2a967e` passed 4 Bunny signing tests, TypeScript and focused ESLint: https://github.com/hritik564/mentoralm-platform/actions/runs/48655582951.
- **Next permitted action:** use Codex/GitHub, not a Replit Agent code modification, to integrate or review the PR. In Replit, first configure Development-only secrets with owner-controlled UI (without exposing values) and a dedicated actual staging domain/environment. Run strict preflight before loading Bunny playback. Do not publish or modify Production.

## Security boundary: copied links
The signed Bunny embed URL is a short-lived **bearer capability**. It can be reused by someone possessing the URL until it expires, subject to Bunny's allowed-domain/referrer enforcement. It is **not** bound to the individual Clerk user session, and it does not provide DRM. The app performs student entitlement checks *before issuing* the link, but cannot guarantee an already-issued URL becomes invalid immediately on enrollment revocation. Do not claim that copied signed links always fail. A short TTL, tight domain allowlist, no-referrer leakage, and further playback-session controls should be evaluated for the real LMS integration.
