# Customer Care Phase 1.1 — Security hardening

This follow-up migration hardens the initial staff workspace without changing customer authentication, order/payment tables, wallet data, or payment provider flows.

## Changes
- Replaces authenticated access to the original broad-list/status RPCs with hardened v2 RPCs.
- Ticket list RPC returns metadata only; complaint descriptions are fetched through a separate RPC and every detail read is audit logged.
- Status updates are enforced by database role:
  - `agent`: Open, In Progress, Awaiting Customer Response
  - `senior_agent`: agent statuses plus Resolved
  - `supervisor` and `support_admin`: all five supported statuses
- Rejects null request IDs and null/invalid statuses.
- Audit records include status before/after and staff role.
- Direct authenticated access to audit logs remains revoked; RLS remains enabled with no staff read/write policy.

## Migration
Apply `supabase/migrations/20261204120000_customer_care_security_hardening.sql` after the original Customer Care workspace migration.

## Verification required before production use
1. Confirm all three v2 RPCs exist and are executable by authenticated users only.
2. Confirm the original RPCs no longer have EXECUTE for authenticated/anon/public.
3. Test ordinary customer denial for every v2 RPC.
4. Test inactive staff denial.
5. Test each role against every status, including null status and null request ID.
6. Confirm list RPC does not return complaint descriptions.
7. Confirm detail reads and status changes create audit records.
8. Confirm customers can still submit and read only their own support requests.
9. Run project lint, typecheck, and production build.

No staff account is provisioned by this migration. No migration is applied to Supabase by this repository commit alone.


## Phase 1.2 superseding controls

The Phase 1.1 v2 RPCs are retained in migration history for traceability but are revoked from browser roles by the Phase 1.2 migration. The current dashboard uses v3 RPCs, which add mandatory AAL2 MFA, ticket claiming/assignment, case-scoped detail/status access, and per-action rate limits.

See `PHASE-1.2-SECURITY-VALIDATION.md` for the migration, controls, and required non-production test matrix. Do not apply the Phase 1.2 migration until it has been reviewed and tested in a non-production Supabase project.
