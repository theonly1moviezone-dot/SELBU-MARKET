# SELBU MARKET Customer Care Command Center

## Deployment

The live diagnostic shared for this project showed the V2 Customer Care RPCs, but did not show the V3 assignment/MFA RPCs. Use the consolidated SQL Editor script:

- `supabase/sql/customer_care_command_center_setup.sql`

It contains, in order:

1. Phase 1.2: AAL2 MFA enforcement, staff ticket claiming/assignment foundation, case-scoped access and rate limits.
2. Phase 1.3: priority, department, escalation and SLA fields; internal notes; customer/staff messages; staff assignment; ticket routing; audit events; staff and customer conversation RPCs.

Run the complete SQL script in the intended Supabase project's SQL Editor. Do not run phase 1.3 alone on a database that has not had phase 1.2 applied.

## Application changes

- `src/app/customer-care/dashboard/page.tsx`: responsive staff Command Center with queue filters, priority/status visibility, role-aware actions, ticket details, conversation, internal notes, assignment, classification and escalation.
- `src/app/account/support/[requestId]/page.tsx`: customer-visible ticket conversation and reply page. Internal notes are not returned to customers.
- `src/app/account/support/request/page.tsx`: links each customer's support request to its conversation.

## Operational boundaries

- Staff actions are enforced by database RPCs, active staff membership and AAL2 MFA.
- Ticket metadata and conversation access are audited.
- Priority-based SLA targets are set to 15 minutes (urgent), 1 hour (high), 4 hours (normal) and 24 hours (low). These are initial operational defaults and should be aligned with SELBU's published support policy.
- Customer replies are stored in the ticket conversation. Email/SMS/WhatsApp delivery notifications are not configured by this phase.
- Secure attachments are not enabled because a private storage bucket and upload policy have not yet been verified.
- Order, payment-provider, refund, seller-verification and payout investigation panels are not connected yet. They must be implemented against the exact live table/column/RLS output, rather than guessed from migration filenames.

## Validation

The GitHub file references and RPC names were cross-checked. This change has not been run through the user's Codespace terminal, `npm run lint`, `npm run build`, or a live Supabase project. Run those checks after syncing the branch and applying the SQL.
