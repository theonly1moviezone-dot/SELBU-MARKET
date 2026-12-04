# SELBU MARKET — Customer Care Command Center

## Working branch
`feature/customer-care-command-center` (based on `feature/customer-care-security-hardening`).

## Implementation approach
This is an additive upgrade to the existing Customer Care workspace. It preserves the current Supabase Auth, TOTP/MFA flow, v3 staff RPC contract, ticket claiming, case-scoped access, audit logging, rate limiting, buyer order system, verified payment records, seller workflows, and refund workflows.

## Confirmed source-code foundation
- Customer support request submission and customer-owned request listing.
- Staff login and MFA setup.
- Staff membership roles: agent, senior_agent, supervisor, support_admin.
- Dashboard calling the v3 list, claim, detail, and status RPCs.
- Database-side MFA AAL2 guard, assignment boundary, audit trail, and RPC rate limits are defined in migration `20261204140000_customer_care_mfa_assignment_rate_limits.sql`.
- Existing order, payment, refund, seller, and lifecycle event tables are present in repository migrations.

## Important deployment distinction
The existence of a migration in Git does not prove that it has been applied to the target Supabase project. The v3 dashboard depends on the Phase 1.2 migration. Confirm the live schema before applying any new migration.

## Planned additive phases
1. Read-only live database preflight.
2. Command-center dashboard and ticket queue.
3. Unified ticket detail with customer, buyer order, seller, payment, refund, and order-event context, guarded by staff role and MFA.
4. Ticket communication, internal notes, assignment, escalation, attachments, and SLA.
5. Analytics, staff workload, customer satisfaction, and automation.
6. Security regression tests, lint, typecheck, and production build.

## Safety rules
- No live database mutation is performed by the preflight SQL.
- No payment is marked successful by staff UI.
- No refund, payout, account suspension, or other sensitive financial/admin action is automated.
- No service-role key is exposed to browser code.
- No migration is to be applied before SQL review and live schema verification.
