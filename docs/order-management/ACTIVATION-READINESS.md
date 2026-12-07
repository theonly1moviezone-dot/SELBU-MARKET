# SELBU MARKET — Order Management Activation Readiness

## Operating rule
All optional integrations remain disabled until SELBU has selected a provider, configured credentials in the deployment secret store, applied and verified relevant migrations in staging, passed security and end-to-end tests, and explicitly enabled the feature. A UI switch is never authorization and must never replace server-side checks.

## UI feature switches (all OFF by default)
Set only variables for features that have completed their activation checklist. These are public UI visibility flags, not secrets:

| Variable | Purpose |
| --- | --- |
| NEXT_PUBLIC_SELBU_ORDER_CHAT_ENABLED | Show buyer/seller order chat links |
| NEXT_PUBLIC_SELBU_ORDER_NOTIFICATIONS_ENABLED | Show order notification UI |
| NEXT_PUBLIC_SELBU_CUSTOMER_SELLER_CALLS_ENABLED | Show consent-based call actions |
| NEXT_PUBLIC_SELBU_CUSTOMER_CARE_DISPUTES_ENABLED | Show order dispute entry points |
| NEXT_PUBLIC_SELBU_PAYMENT_GATEWAY_ENABLED | Show payment gateway UI |
| NEXT_PUBLIC_SELBU_MOBILE_MONEY_REFUNDS_ENABLED | Show Mobile Money refund UI |
| NEXT_PUBLIC_SELBU_SELLER_PAYOUTS_ENABLED | Show seller payout UI |
| NEXT_PUBLIC_SELBU_ESCROW_RELEASE_ENABLED | Show escrow release status UI |

Unset or any value other than the literal true means OFF. Never put API keys, webhook secrets, service-role keys, PINs or passwords in NEXT_PUBLIC variables.

## Activation gates

### 1. Order chat
- Review and apply supabase/migrations/20261207100000_secure_order_chat.sql in staging.
- Confirm live schema compatibility and inspect RLS with separate buyer and seller accounts.
- Verify unrelated users and other sellers cannot read or send messages.
- Test message length, terminal order closure, retention and abuse reporting.
- Only then enable the order-chat UI flag.

### 2. Payment gateway
- Choose and contract with a supported payment provider for Tanzania.
- Implement a provider-specific server adapter; credentials stay in server secret storage.
- Verify webhook signatures, amount/currency/order matching, replay protection, idempotency and reconciliation.
- A browser redirect or client response must never mark an order paid.
- Enable only after provider sandbox and controlled live tests pass.

### 3. Escrow and seller payout
- Define legal/operational fund flow, custody and settlement responsibilities, commission rules and dispute holds.
- Implement an immutable double-entry ledger, unique idempotency keys, transactional locking, reconciliation and reversal paths.
- Verify provider payout API, beneficiary ownership, KYC requirements, limits, fees and failure handling.
- seller_payout_eligibility is eligibility metadata, not proof of transfer.
- Do not enable escrow release or seller payouts before independent financial and security review.

### 4. Refunds
- Keep refund requests separate from completed refunds.
- Implement provider refund initiation and signed status verification, unique provider references, idempotency, partial-refund limits and reconciliation.
- A wallet credit is an internal SELBU ledger credit, not a Mobile Money refund.
- Enable Mobile Money refund UI only after provider confirmation.

### 5. Notifications
- Select delivery channels (in-app, email, SMS or push) and a provider.
- Implement a transactional outbox, retry policy, deduplication, delivery status, preferences and opt-out.
- Never include sensitive address, phone, payment PIN or full payment credentials in notifications.

### 6. Consent-based phone calls
- Define who may reveal which phone number and at what order state.
- Obtain explicit, revocable consent; audit disclosure and protect against unrelated users.
- Prefer a masked/relay calling provider if available. Do not expose phone numbers in public order queries.

### 7. Customer Care disputes
- Reuse existing staff roles, MFA/AAL2, case assignment and audit trail.
- Add order-linked dispute states, evidence access boundaries, SLA and resolution actions.
- Financial actions remain separate and require trusted payment-provider confirmation.
- Test buyer, seller, agent, supervisor and admin roles independently.

## Release checklist
- [ ] Provider and commercial account approved.
- [ ] Secrets stored only in deployment secret manager.
- [ ] Migrations reviewed and applied to staging.
- [ ] RLS and server authorization tests pass.
- [ ] Webhook signature, replay and idempotency tests pass.
- [ ] Ledger reconciliation and refund/payout failure tests pass.
- [ ] Buyer/seller/Customer Care end-to-end tests pass.
- [ ] Monitoring, audit logs, alerts and rollback plan ready.
- [ ] Owner explicitly approves activation.
- [ ] Enable only the specific feature that passed; keep all others OFF.

## Current state
The repository has existing order, cancellation/refund request, wallet-credit and Customer Care foundations. It does not yet prove a connected production payment provider, Mobile Money refund provider, seller payout transfer, escrow settlement, notification provider or masked-call provider. No integration is considered active merely because its UI, table or eligibility record exists.
