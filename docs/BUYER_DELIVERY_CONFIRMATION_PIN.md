# Buyer delivery confirmation PIN

This additive migration introduces a separate six-digit buyer receipt PIN for delivery confirmation. It is independent of Supabase Auth passwords, so OAuth/social sign-in accounts can use it.

## Security contract
- PIN hashes are salted with bcrypt via the project's installed pgcrypto extension in the `extensions` schema.
- Raw PIN values are accepted only in the authenticated request and are not persisted or returned.
- Five failed attempts trigger a 15-minute lock; the PIN expires after 365 days.
- Confirmation validates the authenticated buyer in the existing lifecycle function and requires the existing paid/shipped order-item state.
- A buyer-scoped idempotency key prevents repeated successful confirmation requests from creating another lifecycle event.
- The legacy browser-callable confirmation RPC is revoked; the PIN-validated wrapper is the only authenticated entry point.
- The existing payout eligibility remains `awaiting_financial_review`; this feature does not transfer money.

## Deployment and verification
Apply `20261215120000_buyer_delivery_confirmation_pin.sql` only after confirming the linked database is the intended SELBU environment and the migration's current branch is reviewed. The linked project's pgcrypto extension is installed in `extensions`. The current integration branch includes the API route and buyer order-detail PIN controls.

Offline receipt confirmation is deliberately not implemented by this migration. A raw PIN must never be stored in browser persistence; an offline intent must remain visibly pending and require an online server-verified PIN check before changing order state.
