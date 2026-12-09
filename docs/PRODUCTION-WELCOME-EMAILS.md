# Production welcome email activation

## Current implementation

The Clerk webhook route is `/api/webhooks/clerk`. It accepts only signed Clerk events, processes `user.created` and `user.updated`, and relies on Clerk's current user record before sending. The installed Clerk event contract does not define an `email_address.verified` event; `user.updated` is used to wake queued accounts after verification.

Only a `user.created` whose `created_at` is at or after `WELCOME_EMAILS_ENABLED_AFTER` can create a welcome outbox row. `user.updated` never creates one, so existing accounts are not backfilled. Duplicate `user.created` events are protected by the unique Clerk user ID. Before sending, the worker confirms the app account is a Student; it treats an unprovisioned account according to the existing Student-default behavior without creating a local user or changing roles. Admin and Instructor identities are suppressed. The worker sends only to the verified primary email address and falls back to `there` when the Clerk first name is empty.

The email uses the published Resend template configured by `RESEND_WELCOME_TEMPLATE_ID`, sends `USER_FIRST_NAME`, and uses `MentoraLM <hello@mentoralm.com>`. The outbox keeps a recipient snapshot only while sending or retrying, then clears the email and name when the row reaches a terminal state. Resend requests use a stable per-user idempotency key. Automated retries stop before Resend's idempotency window expires; uncertain sends move to manual review instead of risking a duplicate.

The webhook acknowledges after durable enqueueing. Missing Resend configuration leaves the job queued and does not block Clerk account creation. `npm run prod:welcome-email-worker` processes a bounded batch when explicitly invoked.

For local Development, `npm run dev:welcome-email-worker -- --confirm-development` first requires a current read-only Development preflight, then requires the explicit `--confirm-development` flag, local `mentoralm_dev` on loopback with the `mentoralm_dev_app` role, Clerk test keys, and Development Resend configuration. It is a one-shot command, not a workflow or scheduler. It must not run against a hosted or Production database.

No Replit workflow or scheduler is configured by this change.

## Production activation gates

Do not activate until the owner separately approves and completes all of these:

1. Review and apply the additive migrations `20261209120000_welcome_email_outbox` and `20261209130000_welcome_email_outbox_runtime_privileges` through the guarded Production migration process. The first creates only the outbox enum/table/indexes and grants the runtime role `SELECT`, `INSERT`, and `UPDATE`; the second revokes the inherited runtime `DELETE` privilege on this table only. Neither migration changes default privileges, backfills users, or changes roles, enrollment, courses, or learning access.
2. Bind `CLERK_WEBHOOK_SIGNING_SECRET` and `RESEND_API_KEY` as Production secrets. The existing `CLERK_SECRET_KEY` is also required by the worker.
3. Set the non-secret `RESEND_WELCOME_TEMPLATE_ID` to the approved published template ID and verify the sender domain in Resend.
4. Set `WELCOME_EMAILS_ENABLED_AFTER` to the exact UTC rollout cutoff immediately before registering the webhook. Keep this value after activation; it is the no-backfill boundary.
5. Register a Clerk Production webhook at `https://students.mentoralm.com/api/webhooks/clerk` for `user.created` and `user.updated` only. Do not add unsupported email-address event names.
6. Configure an owner-approved scheduled one-shot invocation of `npm run prod:welcome-email-worker` using the least-privileged application `DATABASE_URL`, not `MIGRATION_DATABASE_URL`. Do not run it in the serving web process as a persistent worker.
7. Verify the Development instance first with synthetic accounts and a Development Resend configuration. Confirm signature rejection, duplicate events, verified-primary-only behavior, retry/idempotency, and that no existing account receives a message.

The template ID supplied for the published Development template is `328f9aa1-8bef-4b0b-8fbe-d980baf765c5`; Production activation must confirm that the same published template is available in the correct Resend account.

## Rollback

Sending email is externally visible and cannot be undone. To stop future sends, stop the scheduled worker first, then disable the Clerk webhook. Do not drop the outbox table or attempt a destructive down migration. A code rollback may leave the additive table unused; retain it until a separately reviewed cleanup is approved. Review and resolve queued or `REVIEW` rows through a future audited operator procedure rather than editing them ad hoc.
