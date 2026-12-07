# MentoraLM Admin 2.0 — Phase 1 implementation contract

**Status:** Approved product workflow; implementation pending. This document is not evidence that features are coded or tested.

## Scope boundary
Build on the existing Admin 2.0 Programs work from draft PR #4 (commit `92afa1a899a88794a6abebf98c427258fc51fd03`). Ship **Programs, standalone Courses, expandable curriculum Sessions, shared PDFs, Batches, live-class scheduling and recordings, student-facing Session states, and three Batch enrollment methods**. Reuse existing Clerk Development, local PostgreSQL 127.0.0.1:5433 and local synthetic admin testing setup if still available; do not request new infrastructure unless necessary.

**Explicitly out of scope:** School entity, school accounts, school coordinator roles, organization hierarchy, school-scoped dashboards, school billing, new payments, marketplace redesign, full UI rebrand, automated webinar-provider completion, and new workflows for unrelated sidebar sections. Names such as `KPS 1`, `KPS 2`, `KPS 3` are ordinary independent Batch names.

## Approved navigation
Dashboard; Academics (Programs, Courses, Batches, Live Classes, Assignments, Assessments — all six visible); People (Students, Instructors); Operations (Marketplace, Communications, Support); System (Users & Permissions, Settings). Maintain existing permissions and style. Sidebar implemented under PR #4, review and preserve.

## Programs
Card-based searchable/paginated directory. Three-step creation: (1) name required, optional description/thumbnail; (2) Courses optional; (3) review/create. Empty Programs allowed. Use existing PR #4, do not rewrite. Program has no independent Course-publishing authority.

## Courses and curriculum
- Standalone Course is valid; optional single Program association, reassignable via guarded workflow without destroying curriculum or enrollment.
- Three-step Course creation: (1) title, description, image, optional Program; (2) ordered Sessions with **name and description** and optional shared PDF attachments; (3) review and save Draft. Do not require Session uploads, schedules or meeting links.
- Curriculum view: inline **expandable Sessions**, edit/add/reorder without a separate Session page.
- Each Session is a curriculum item, not a Batch-specific duplicate. Course and published Sessions may be student-visible **without** schedules, meeting links, PDFs or recordings.
- PDFs: multiple per Session, Course-shared for authorized enrolled students across associated Batches. Allow upload during Course wizard and later; preview/rename/replace/remove; secure private storage, upload progress, file size/type checks, safe staging/cleanup and publication/access controls. Don't publicly expose by permanent direct URL.
- Preserve existing separate Course and Session publication gates; no auto-publishing due to creation or upload.

## Batches and live delivery
- Batch belongs to exactly one Course; can have arbitrary title (e.g. `KPS 1`), optional description/dates.
- Four-step create flow: Batch details → optional instructors → optional Session schedules → review/create. Batch can be empty, instructorless, without schedule, enrollment or media.
- All published Course Sessions display automatically for eligible Batch students. Unscheduled = **Date to be announced**.
- Session delivery in each Batch has independent scheduled date/time/timezone, instructor, secure join link, actual completion timestamp and recording. Do not duplicate curriculum.
- Only authorized Admin or appropriately scoped instructor may manually mark delivered class Completed. Audit actual completion time and corrections. Cancelled/rescheduled classes do not start the resource deadline.
- Per Batch+Session: secure uploaded video **or** allowlisted recording link; one primary recording with controlled replacement; explicit Publish/Unpublish independent of the Session/Course; only eligible enrolled students see their own Batch recording. No accidental auto-publication.
- Each completed class starts a **24-hour deadline** measured from verified **actual** completion time (not scheduled end); show admin pending/overdue indicators independently for recording and PDF availability. Course-shared PDF can meet multiple Batch deadlines independently. Never promise a definitive future resource availability if completion is unverified. 
- Student Session stages: published/unscheduled (title, description, TBA); scheduled; authorized join link at permitted time; completed (recording/PDF pending message); available published resources. Visibility requires correct Course/Session publication and authorized Batch enrollment.
- Reuse existing live-class, media, Batch and audit models wherever suitable; do not create parallel systems with inconsistent ownership.

## Batch enrollment — exactly THREE admin-facing methods
1. **Add existing students**: search existing signed-in/registered MentoraLM users, validate eligibility, enroll into selected Batch without duplicating Clerk identities.
2. **Bulk CSV import**: downloadable template → upload → row-by-row validation and duplicate detection → preview → confirm; match existing verified users; new roster rows remain pending claim until secure account ownership verification; idempotent retry. No shared passwords and no fabricated authenticated accounts.
3. **Batch registration link**: per-Batch tokenized, revocable, rate-limited link (not name-derived identifier). The link leads to Batch-specific registration, Clerk Development sign-in/sign-up and identity verification. Verified eligible users are **instantly enrolled** to that Batch, with proper LMS access, without manual per-student approval. Per-Batch eligibility is configured as either (a) school-issued enrollment **code** or (b) preapproved **roster match**; these settings are on the Batch, not a School entity. For minors, handle appropriate contact verification, consent and data minimization before any real-student rollout. Forwarded links or shared codes alone must not grant identity or enrollment.
- All methods converge on the **same** server-side Batch enrollment transaction, permission gates, audit log, capacity checks and anti-duplication rules. Do not circumvent existing explicit entitlement/payment approvals when applicable.
- No School Coordinator, School role, school portal or institution entity.

## Execution stages / checkpoints
1. **Foundation**: audit current approved PR #4 and existing models/routes/permissions; update this contract only if needed for actual schema/flow, identify incompatible legacy behavior. Keep PR #4 unmerged and Production unchanged.
2. **Courses**: implement standalone Course creation + 3-step wizard + curriculum expandable Sessions + PDF lifecycle. Tests and actual local screenshots, commit.
3. **Batches**: create/review flow, optional instructors/schedules, Batch workspace; real local tests/screenshots, commit.
4. **Live-first delivery**: Batch-specific join links, manual actual completion, 24-hour visibility/deadline, private recordings with explicit release, LMS visibility; tests/screenshots, commit.
5. **Enrollment**: existing user, CSV and Batch link, verified identity integration with Clerk, authorization, audit, idempotency, negative tests (forwarded token, wrong Batch, wrong instructor, unpublished content). Tests/screenshots, commit.
6. **Integrated local acceptance**: create AI Fundamentals + Sessions A/B/C, publish without media, create KPS 1/2/3 with missing dates/instructors, add authorized students through each method, verify each LMS view, set class link, mark complete, publish a Batch-only recording and shared PDF. Check isolation across Batches and unauthorized requests.

## Delivery rules
- Use the isolated feature branch `feature/admin2-phase1-course-batches` rooted at PR #4 commit `92afa1a`. Do not merge/destroy existing draft PR #4. Create a **draft PR targeting feature/admin2-sidebar-programs** for clean stacking, unless GitHub branch head has materially diverged; explain any rebase needed.
- Local Clerk Development + local loopback Postgres only; no Production connections, deployments, Replit Agent, paid services or production migrations. Never commit .env.local or reveal secrets.
- Inspect and preserve release readiness guard. Any new migrations must be additive where possible; apply only to isolated local test DB; no weakening of failsafe manifest.
- Avoid endless setup/audit prompts. Only ask for unavoidable user-held secrets or fundamental product decisions.
- Real authenticated localhost screenshots, not fixture screenshots, for each stage. Save sanitized captures under `docs/screenshots/admin2/phase1/`. Never imply a screenshot is from Production.
- Run typecheck, lint, Prisma validation, build and targeted integration/security tests; report actual runs, blockers and migration implications, exact commit SHA/PR links.
- User will review actual flow before merging or deploying. UI visual polish comes **after** the approved workflows are working.

## Acceptance blockers
Missing authentication or unsafe DB target, authorization bypass, wrong-Batch resource access, auto-enrollment without identity verification, unreviewed media publication, or duplicated student identities are real blockers. Existing unrelated formatting warnings and nonessential cosmetic issues do not justify blocking ongoing local product development.
