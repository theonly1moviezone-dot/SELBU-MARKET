# Customer Care Phase 1 — Staff workspace

Adds a dedicated staff login and dashboard using existing Supabase Auth and existing customer_support_requests. Staff membership is provisioned only by a trusted database administrator. No public staff registration, customer impersonation, refund execution, payment mutation, delivery-address access, or ID-document access is included.

## Deployment gate
This commit does not apply the migration to Supabase. Review the live schema and migration history, then apply supabase/migrations/20261204100000_customer_care_staff_workspace.sql in a test project first.

Provision an already-created Auth user in Supabase SQL Editor:

    insert into public.support_staff_memberships (user_id, role, is_active) values ('AUTH_USER_UUID', 'agent', true);

Revoke access:

    update public.support_staff_memberships set is_active=false, updated_at=now() where user_id='AUTH_USER_UUID';

## Verification
1. Apply migration in a test Supabase project.
2. Provision a dedicated staff Auth user.
3. Verify staff can list requests, change status, and create audit records.
4. Verify an ordinary customer cannot call the staff RPCs.
5. Verify deactivated staff immediately lose RPC access.
6. Verify customer request submission and own-request history remain intact.

MFA enforcement, ticket replies/internal notes, assignments, SLA, and customer-visible response threads are later phases and are not claimed as implemented.
