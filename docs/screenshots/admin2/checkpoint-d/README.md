# Admin 2.0 Development review captures

The latest Admin captures were made on 2026-12-08 from this worktree's local Development server at `127.0.0.1:3002`, using the existing authorized Development Governance Admin through a short-lived Clerk Development sign-in session. They are genuine application screenshots, not static fixtures. The Admin test masks the account, activity list and table bodies; detail captures also mask the Batch enrollment panel.

Light and dark captures cover Programs, Courses, Course detail, Session management, Batches, Batch detail, Live Classes, Assignments, Assessments, Students, Instructors, Marketplace, Communications, Support, Users & Permissions, and Settings. `programs-mobile-dark.png` shows the responsive Admin navigation drawer. Course, curriculum Session, and Batch detail captures are added only when the current Development API returns a real accessible record; tests do not create business data to manufacture screenshots. Detail captures mask student table rows and one-time registration secrets while leaving the rest of the enrollment methods workspace visible.

The responsive review also captures Courses at tablet width, Programs at 390px and 320px in light mode, and Programs with the open navigation drawer at 390px in dark mode. The Playwright review asserts no horizontal overflow and runs axe checks at desktop, tablet, mobile and 320px widths. Scheduled live-class start/end times display the saved IANA timezone (or an explicit UTC fallback) rather than browser-local time.

The authenticated Student Learn and Session regression captures in `../checkpoint-c/` were refreshed from the same local Development application using the preauthorized existing Development student. No credentials, sign-in ticket, or private storage reference appears in screenshots.

Registration signup remains policy-gated and is not represented as a working new-user flow. There are no screenshots for unavailable quiz authoring or a separate Manage Live Class page.
