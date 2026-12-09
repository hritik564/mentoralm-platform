---
name: Neon migration default privileges
description: Effective table ACLs can exceed the grants written in an individual migration.
---

New tables created by the rehearsal migration role can inherit a runtime `DELETE` grant from that role's schema default privileges, even when a migration explicitly grants only `SELECT`, `INSERT`, and `UPDATE`.

**Why:** Rehearsal inspection found `mentoralm_runtime` had a direct `DELETE` ACL from the migration role's default privileges, not from role membership.

**How to apply:** After migrations, inspect catalog ACLs and effective `has_table_privilege` results for runtime roles. Do not assume an explicit `GRANT` narrows inherited defaults, and do not change privileges without approval.
