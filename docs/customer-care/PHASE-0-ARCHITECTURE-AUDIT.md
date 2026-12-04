# SELBU MARKET Customer Care — Phase 0 Architecture Audit

**Audit branch:** `feature/customer-care-controlled-operations`  
**Audit base:** `fix/homepage-premium-jwt-session`  
**Selected operating model:** Controlled Operations  
**Status:** Source-code audit completed; live Supabase schema and deployed policy verification still required.

## 1. Executive summary

The repository already contains meaningful customer-support, payment, receipt, cancellation, refund, order-lifecycle, marketplace-admin, and privacy controls. Customer Care should extend these systems rather than create parallel order/payment/refund records or a second customer identity system.

The first implementation must be a staff-only support workspace with a separate staff sign-in route and server-enforced staff authorization. It must not impersonate buyers or sellers, reuse customer sessions, or expose broad customer data directly to browser-side Supabase queries.

## 2. Repository facts observed

Reviewed the repository at `fix/homepage-premium-jwt-session` (commit `e4346c180bb830cdc08877b63b9ed1300b704ade`).

- Next.js App Router application under `src/app`.
- Existing Supabase helpers:
  - `src/lib/supabase.ts` — browser client.
  - `src/lib/supabase-server.ts` — server client using Next.js cookies.
- Existing customer pages include account, orders, payments/receipts, support, and support request routes.
- Existing admin route: `src/app/admin/cancellations/page.tsx`.
- Existing `customer_support_requests` table and customer-only SELECT/INSERT RLS policies.
- Existing `marketplace_admins` allow-list table; its current shape is a user ID, assigner, and timestamp, not a complete staff role/permission model.
- Existing order/payment/refund records and database workflows listed below.
- No dedicated Customer Care staff portal, support-agent role system, ticket assignment model, support access audit log, or staff permission matrix was found in the inspected route/library/migration inventory.

## 3. Existing data model to reuse

| Existing table / function | Customer Care relevance |
|---|---|
| `customer_support_requests` | Existing customer-submitted support request. Has customer ID, contact fields, category, order number, subject, description and status. Reuse or extend via a carefully designed migration; do not create duplicate customer request records. |
| `customer_addresses` | Customer delivery addresses. Highly restricted; do not expose through general profile queries. |
| `orders`, `order_items` | Existing order and item records. Reuse their identifiers and lifecycle state. |
| `marketplace_payment_transactions` | Verified payment transaction and provider reference. |
| `marketplace_payment_receipts` | Receipt snapshot with buyer fields, provider reference, amount and item snapshot. Contains personal/transaction information; field-minimize and log access. |
| `marketplace_refund_transactions` | Provider-verified refund records. Do not write these directly from Customer Care. |
| `order_cancellation_requests`, `order_cancellation_request_history` | Existing cancellation/refund review workflow and history. |
| `order_item_refund_requests`, `order_item_refund_request_history` | Existing item-level refund requests and history. |
| `selbu_wallet_accounts`, `selbu_wallet_transactions` | Wallet balance and ledger. Customer Care must not edit either directly. |
| `marketplace_order_events` | Existing order lifecycle event history. |
| `seller_delivery_data_access_logs` | Existing audited seller access to delivery data; useful precedent for purpose-limited support access. |
| `marketplace_admins` | Existing marketplace admin allow-list. Do not silently treat every marketplace admin as a Customer Care agent. |

## 4. Existing security boundaries observed

- Customer addresses have RLS policies restricting read/write to their owner.
- Customer support requests currently allow customers to read and submit their own records; no staff read policy was identified in that migration.
- Payment, receipt, refund and cancellation tables have RLS enabled and are granted SELECT to authenticated users with row policies. These policies are not a reason to give every staff account broad authenticated access.
- Sensitive financial tables revoke broad table privileges and rely on narrow access paths.
- Refund/provider-verification functions are separated from customer request/decision flows. Provider-verified refund recording is restricted to `service_role` in the inspected migration.
- Seller order privacy migration removes broad seller access to buyer delivery details and uses a purpose-limited RPC with access logging.
- The existing cancellation admin UI checks `marketplace_admins` in the browser before rendering, but the database RPC also checks admin membership. Customer Care must use stronger dedicated staff-role checks in server/database boundaries; hiding UI alone is not authorization.

## 5. Required Customer Care security model

### Staff identity and authentication

- Keep the existing Supabase Auth project; do not create a parallel auth system.
- Add a dedicated route such as `/customer-care/login` and staff-only route group.
- Staff accounts are provisioned/invited by an authorized administrator. No public staff registration.
- Staff role and status are stored in protected server-controlled records. A user must never be able to grant themselves a staff role by editing profile metadata or browser requests.
- Require MFA for staff before production access; enforce session expiry and account deactivation.
- Every staff API/RPC verifies the current authenticated user, active staff membership, role, permission and any required case/purpose context on the server.

### Controlled Operations role matrix

| Capability | Agent | Senior agent | Refund specialist | Dispute officer | Supervisor | Support admin |
|---|---:|---:|---:|---:|---:|---:|
| Search with a support purpose | Yes | Yes | Yes | Yes | Yes | Limited |
| Read masked customer summary | Yes | Yes | Yes | Yes | Yes | Limited |
| Read linked order/payment status | Yes | Yes | Yes | Yes | Yes | Limited |
| Read receipt details | Case-scoped | Case-scoped | Case-scoped | Case-scoped | Case-scoped | No by default |
| Create/update support ticket | Yes | Yes | Yes | Yes | Yes | No by default |
| Add internal note | Yes | Yes | Yes | Yes | Yes | No by default |
| Request/escalate refund | Request only | Request only | Initiate within policy | Request only | Approve per threshold | No |
| Approve high-value refund | No | No | No | No | Dual approval / authorized finance role | No |
| Change verified payment status | No | No | No | No | No | No |
| Access full ID document | No by default | Just-in-time approval only if policy requires | No | Just-in-time approval only if policy requires | Approval authority | No by default |
| Impersonate customer | Never | Never | Never | Never | Never | Never |

This matrix is a proposed least-privilege baseline. Final thresholds and named approvers must be defined before enabling real financial actions.

### Customer information rules

- Standard view: internal customer ID, display name, account status, masked contact details, linked ticket, order ID/status, item ID, payment status and non-secret transaction reference.
- Reveal phone/email only where case purpose and customer verification justify it, with access logging.
- Delivery address and identity documents are restricted data; no default full-profile display.
- ID documents should use private storage, just-in-time authorization, reason capture, short-lived signed access, and an immutable audit event.
- Never expose passwords, OTPs, PINs, access/refresh tokens, full card/bank credentials, or authentication secrets.
- Never provide a “login as customer” or session impersonation feature.
- Verify the identity of a person requesting disclosure about their own account before sharing personal information.

## 6. Proposed additions (not yet migrated)

Avoid adding tables until current production schema and migration history are verified. The likely minimum additions are:

1. `support_staff_memberships` — staff user, active/suspended state, provisioning metadata.
2. `support_roles` and `support_permissions` (or a constrained role enum plus explicit permission mapping).
3. `support_ticket_assignments` — assignment, queue and escalation state for existing/new support cases.
4. `support_ticket_messages` — customer-visible communication separated from staff-only notes.
5. `support_internal_notes` — staff-only notes, not returned to customer endpoints.
6. `support_access_audit_logs` — search/profile/receipt/address/document access records, purpose, actor, case, target, outcome and timestamp.
7. `support_action_requests` and `support_action_approvals` — controlled, auditable requests for permitted operations; no direct money mutation by agents.

A schema decision is still required on whether `customer_support_requests` can safely evolve into the canonical ticket table or whether a separate ticket table should reference it. Preserve existing customer request IDs and customer-facing behavior.

## 7. Proposed route and backend layout

```text
src/app/customer-care/
  login/
  (staff)/
    layout.tsx
    dashboard/
    customers/
    tickets/
    orders/
    payments/
    receipts/
    refunds/
    disputes/
    delivery/
    staff/                 # supervisor/admin permission only

src/app/api/customer-care/
  session/
  customers/search/
  customers/[customerId]/summary/
  tickets/
  tickets/[ticketId]/
  receipts/[receiptId]/
  actions/refund-requests/

src/lib/customer-care/
  authorization.ts
  permissions.ts
  audit.ts
  schemas.ts
  data-access.ts
```

The route names are proposals, not created code. Customer data retrieval must pass through server-checked handlers or narrowly scoped database functions. Do not query sensitive tables directly from Client Components.

## 8. Implementation sequence

### Phase 0 — Verify live schema and environment (current)
- Compare repository migrations with the actual Supabase database migration history.
- Inspect deployed RLS policies, grants, RPC definitions and storage bucket policies.
- Confirm whether receipt files or identity documents exist and where they are stored.
- Confirm customer support UI behavior and existing support request lifecycle.
- Confirm deployment environment and MFA capability.

### Phase 1 — Staff identity and authorization
- Implement staff login UI and server-side session guard.
- Add staff membership and permission model only after schema verification.
- Add staff provisioning/invitation workflow.
- Add MFA/session policy and denied-access tests.
- Ensure ordinary buyers/sellers cannot access staff routes or APIs.

### Phase 2 — Support dashboard and case-scoped lookup
- Dashboard metrics based only on permitted support queues.
- Search requires a reason and preferably an associated ticket/order reference.
- Masked customer summary and linked orders.
- Audit every search and customer profile view.

### Phase 3 — Ticket operations
- Assignment, status, priority, SLA, customer-visible messages and private notes.
- Reuse the existing customer support submission flow.
- Keep internal notes inaccessible to customer-facing APIs.

### Phase 4 — Payments, receipts, delivery and disputes
- Read-only, case-scoped views.
- Receipt access logged and field-minimized.
- Delivery address reveal requires a valid operational reason and permission.
- No manual payment-success toggles or direct edits to verified financial ledgers.

### Phase 5 — Controlled action workflows
- Refund requests and escalation.
- Independent approval for higher-risk actions.
- Backend provider verification remains the only source of payment/refund truth.
- Idempotency, concurrency protection and immutable audit history.

### Phase 6 — Security and release validation
- Test role/permission matrix at API and database layers.
- Test buyer/seller attempts to access staff endpoints.
- Test disabled staff, expired sessions, MFA and unauthorized direct URL/API calls.
- Test no impersonation path and no leakage of internal notes, PII or secrets.
- Run lint, TypeScript, build and integration tests in Codespaces.
- Deploy migrations only after review and backup.

## 9. Important limitations of this audit

This GitHub-only review inspects source files and committed migration definitions. It does **not** prove that every migration has been applied to the live Supabase project, that deployed policies match repository files, or that storage buckets are configured safely. No live Supabase credentials or database inspection were used. Do not deploy support access policies based only on this document.

## 10. Next implementation gate

Before Phase 1 code is written, verify the live Supabase schema and current migration state, and inspect the full existing customer-support request UI/API and storage configuration. The implementation must preserve the open JWT PR and the separate SELBU AI work branch/stash.
