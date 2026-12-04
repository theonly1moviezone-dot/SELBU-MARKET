# Customer Care Phase 1.2 — Security hardening and validation

## Scope

This change set adds another security layer to the existing controlled-operations staff workspace. It does not replace Supabase Auth, customer authentication, order/payment/refund workflows, wallet records, or provider callbacks.

## Security controls added

### MFA enforcement

- Every v3 staff RPC calls a private database guard.
- The guard requires an authenticated user, an active row in `support_staff_memberships`, and JWT assurance level `aal2`.
- The staff login page challenges a previously enrolled and verified TOTP factor.
- A staff account without a verified TOTP factor is denied and must be enrolled by an authorized administrator before use.
- MFA is enforced in the database even if someone bypasses the login page or calls an RPC directly.

### Ticket assignment and case access

- `support_ticket_assignments` records one staff owner per support request.
- Staff can see the unassigned queue and their own assigned requests.
- For unassigned requests, non-supervisor staff see only generic customer name, hidden email/phone, and no order number.
- Staff must claim an unassigned request before opening its complaint description or changing its status.
- Claiming is atomic; a request already claimed by another staff member cannot be claimed by a second agent.
- Supervisors may inspect the full metadata queue and open case details, with detail access logged.
- Assignment table has RLS enabled and no direct grants/policies for browser roles. Changes happen through the narrow SECURITY DEFINER claim RPC.

### RPC rate limiting

Limits are per staff user and action, with a transaction-scoped advisory lock to serialize simultaneous calls:

| Action | Limit |
|---|---:|
| List requests | 20 per 60 seconds |
| Claim requests | 10 per 60 seconds |
| Open request details | 30 per 60 seconds |
| Update request status | 10 per 60 seconds |

Successful actions, including repeated claims and unchanged status submissions, are recorded so they count toward the limit. Login/password attempt throttling remains the responsibility of Supabase Auth's configured native rate limits; this migration does not create a parallel password-login system.

## Migration

Apply only after reviewing the SQL against the target Supabase project:

`supabase/migrations/20261204140000_customer_care_mfa_assignment_rate_limits.sql`

It must run after the existing workspace and Phase 1.1 migrations. It revokes browser access to v2 RPCs and makes the dashboard use v3 RPCs. Do not apply it to production until a backup, SQL review, and a safe maintenance/recovery plan are ready.

## Required manual security tests

Use dedicated non-production test identities. Do not use a real buyer account or a production customer's support request as a test fixture.

1. **No session:** call each v3 RPC without a Supabase session; expect denial.
2. **Ordinary customer:** call each v3 RPC with an authenticated customer who has no staff membership; expect denial.
3. **Inactive staff:** set a test staff membership inactive in the test environment; expect denial.
4. **MFA:** call each v3 RPC with an active staff AAL1 session; expect `MFA_REQUIRED`. Repeat with a verified TOTP AAL2 session; expect normal role checks.
5. **Assignment:** agent A claims an unassigned test request; agent B cannot claim it or read its description; agent A can read it.
6. **Status:** agent A can change only the agent statuses on their assigned test request; cannot set Resolved or Closed.
7. **Senior agent:** can set the agent statuses and Resolved, but not Closed.
8. **Supervisor:** can inspect the full metadata queue and open a request assigned to another staff member; all detail access is audited.
9. **Support admin:** can only access unassigned/own cases unless separately assigned; role does not imply supervisor-wide case access.
10. **Rate limits:** exceed each action limit in a test environment; expect `RATE_LIMITED`, including concurrent calls.
11. **Audit:** verify list, claim, detail, and status actions create audit records. Confirm browser roles cannot read or modify the audit table directly.
12. **Customer regression:** customer users can still submit and read only their own support requests.

## Verification status

- Code has been committed to a separate security-hardening branch for review.
- The migration has **not** been applied by this branch.
- No staff accounts have been provisioned.
- Runtime tests above are pending.
- Run project lint, TypeScript, and production build in Codespaces after pulling this branch.
- Do not merge the security branch or deploy the migration until SQL review and non-production tests pass.
