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
4. Browser tests for enrolled student success, unenrolled student denial, disabled student denial, missing/wrong course/lesson denial, expired token denial, copied/unsigned link denial, and mobile playback. Database fixture state and access prerequisites were checked using read-only Neon queries. Application runtime tests and signed Bunny playback are not yet verified. GitHub Actions isolated workflow is provided, but its execution status must be confirmed.
5. Confirm Bunny token expiry does not interrupt long (80–90 minute) playback. The present 10-minute lifetime intentionally favors a short-lived demo token and may require a documented refresh strategy for production.
6. Confirm no Production app, Neon database, Clerk users or secrets were changed.

## Still outside this spike
- Persisted mapping between Bunny video and a course lesson or batch session recording.
- Admin upload, replacement, deletion and publishing workflow.
- Playback analytics / progress.
- Webinar.gg automation.
- Any Production deployment or database migration.

The canonical existing batch-session recording route and private storage provider are unchanged. Phase 2 should integrate a Bunny adapter into the durable recording lifecycle instead of preserving a one-off environment-variable mapping.
