# SELBU MARKET Identity & Access deployment notes

## What this migration adds
- Server-resolved account suspension state (defaults to active when no override row exists).
- A protected platform super-admin registry; it does not bootstrap an administrator.
- Staff departments and action-level permission JSON on existing Customer Care memberships.
- Database-side permission checks in the existing MFA-protected Customer Care guard.
- A follow-up migration also blocks suspended staff at the database guard and revokes the older Customer Care v2 RPCs that do not enforce the current MFA and action-permission model.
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

## Migration order

Apply the IAM migrations only after their earlier Customer Care dependencies have been reviewed and applied in the intended environment:

1. `20261205190000_identity_access_and_staff_permissions.sql`
2. `20261205200000_iam_api_security_followup.sql`

The second migration depends on the first. It replaces the staff access assertion with an account-suspension check and removes authenticated execution from the legacy v2 staff RPCs. The current dashboard uses the v4 staff RPCs.

This does not yet provide a universal suspension barrier for every direct Supabase table operation or every unrelated security-definer RPC. Review and test the target database's complete RLS policy set before treating account suspension as a platform-wide data-access lock.
