# Bunny Stream Phase 1 — isolated Development playback spike

## Scope
This branch adds an **unpublished, opt-in, Development-only proof of concept** of Bunny's signed iframe player. It is not the full lesson/recording integration and must not be merged into Production without an independent security review.

The page is `/learn/bunny-demo?course=<course-id>&lesson=<lesson-id>`. It is **not** linked from LMS navigation. The page fails closed unless `MENTORALM_ENV=development` and every Development-only configuration value is present and valid.

The page calls the existing `LearningRepository.lesson(courseId, lessonId)` before signing the URL. This requires an authenticated, entitled STUDENT, active course enrollment, published course/section/lesson, and a VIDEO-format lesson. It does **not** grant a new course entitlement. Tokens expire after 10 minutes.

## Development-only environment values
Set only in a genuinely isolated Development environment (never in Replit Production):
- `MENTORALM_ENV=development`
- `BUNNY_STREAM_DEMO_LIBRARY_ID=838647`
- `BUNNY_STREAM_DEMO_VIDEO_ID=9ebb7225-7ec8-4b97-ad77-46e90ed1b7df`
- `BUNNY_STREAM_DEMO_COURSE_ID` — existing Development course with a real enrolled test student
- `BUNNY_STREAM_DEMO_LESSON_ID` — published VIDEO lesson in that course
- `BUNNY_STREAM_EMBED_TOKEN_KEY` — Bunny **token authentication key**, NOT the management API key; keep secret and inject locally only.

**Do not commit secrets, paste them into chat, or reuse Production auth/database credentials.**

## Required before acceptance
1. Provision isolated Development Clerk + Neon data and verify the chosen course/lesson mapping with test data.
2. Add the real Development preview hostname to Bunny's Allowed domains. The current Production-only allowlist of `students.mentoralm.com` will block playback from other origins. Never weaken Production restrictions just for the preview.
3. Run `NODE_OPTIONS=--conditions=react-server npx tsx --test tests/bunny-demo.test.ts`, typecheck, lint and build locally.
4. Browser tests for enrolled student success, unenrolled student denial, disabled student denial, missing/wrong course/lesson denial, expired token denial, copied/unsigned link denial, and mobile playback. No tests have yet been run in this GitHub-only authoring session.
5. Confirm Bunny token expiry does not interrupt long (80–90 minute) playback. The present 10-minute lifetime intentionally favors a short-lived demo token and may require a documented refresh strategy for production.
6. Confirm no Production app, Neon database, Clerk users or secrets were changed.

## Still outside this spike
- Persisted mapping between Bunny video and a course lesson or batch session recording.
- Admin upload, replacement, deletion and publishing workflow.
- Playback analytics / progress.
- Webinar.gg automation.
- Any Production deployment or database migration.

The canonical existing batch-session recording route and private storage provider are unchanged. Phase 2 should integrate a Bunny adapter into the durable recording lifecycle instead of preserving a one-off environment-variable mapping.
