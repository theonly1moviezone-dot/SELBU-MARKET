# SELBU MARKET Identity & Access deployment notes

## What this migration adds
- Server-resolved account suspension state (defaults to active when no override row exists).
- A protected platform super-admin registry; it does not bootstrap an administrator.
- Staff departments and action-level permission JSON on existing Customer Care memberships.
- Database-side permission checks in the existing MFA-protected Customer Care guard.
- Audited staff listing, staff assignment/update, revocation, and account suspension RPCs.

## Required controlled bootstrap
After reviewing and applying `20261205190000_identity_access_and_staff_permissions.sql` in the intended Supabase project, a trusted database owner must add the first platform super-admin using the verified Auth user UUID:

```sql
insert into public.platform_super_admins (user_id)
values ('REPLACE-WITH-VERIFIED-AUTH-USER-UUID');
```

Do not use an email address, user metadata, a browser request, or a user-supplied UUID without independently verifying the Auth user record. The migration intentionally contains no default administrator.

## Operational notes
- Existing active Customer Care memberships receive a permission set matching their current role. No membership is activated or promoted by this migration.
- The Admin UI manages existing Auth users by UUID and can create seven-day, one-time staff invitations. Email delivery is not configured; the admin must share the generated link through an approved channel.
- The account status RPC defaults to `active` until an explicit suspension row exists.
- The browser cannot read or write the account status, super-admin registry, or platform audit table directly.
- Customer Care data RPCs still require AAL2 MFA and retain their existing role and assignment-scope checks.
- Apply only after reviewing the target Supabase schema and taking a backup. This repository change does not apply the migration to production.
