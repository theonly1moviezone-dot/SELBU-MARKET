# Delivery tracking migration security review (Phase 5A)

Status: **NOT APPROVED for application to the linked production Supabase project.**

Reviewed source: `supabase/migrations/20261215150000_delivery_location_and_tracking.sql`.
The linked project was inspected separately: the three tracking tables and six tracking RPCs were absent, and the migration is not in its applied migration list. This review did not apply DDL or modify production tracking schema.

## Findings

| Area | Finding | Required remediation |
|---|---|---|
| Token generation | `create_delivery_tracking_token_v1` accepts a caller-supplied 64-character hash. A caller can choose a predictable value; the database cannot establish entropy. | Generate at least 256 bits with a CSPRNG in a trusted server route; derive the hash in trusted server/database code. Never accept a hash from the browser. |
| Token storage | Hash is stored, which is preferable to storing a bearer token, but caller controls it. | Keep only SHA-256 hash, unique constraint, and return raw bearer token once from an authenticated creation response. |
| Rotation | Multiple tokens can remain valid for one order item. There is no atomic rotation operation. | Add transactionally scoped rotation that revokes all prior active tokens for that delivery before inserting the new hash. |
| Public verification | Resolver returns distinct invalid/expired/revoked/unavailable reasons and has no rate limiting. | Normalize public invalid/expired/revoked/unavailable responses; rate limit before resolver; use a service-only endpoint and no-store headers. |
| Public data | Resolver exposes product name, internal delivery status and precise GPS coordinates. | Return a minimal delivery state and coarse freshness; location must be separately consented and explicitly scoped. Remove product names and identifiers. |
| Location authorization | Buyer write checks buyer/order item; seller read checks assigned seller ID. Seller approval/role status is not revalidated. | Reuse the authoritative seller-approval guard and ensure order-item seller ownership is current. |
| Function privileges | Tables have RLS and no direct grants; functions are SECURITY DEFINER with fixed search_path. Explicit function ownership and effective EXECUTE grants have not been tested on a disposable database. | Verify owner, role grants, default privileges and adversarial role matrix after baseline replay. |
| Audit/retention | Access log has no retention policy and accepts a request fingerprint column without a defined privacy-safe derivation. | Use keyed, rotating fingerprint; retain only bounded audit period; add cleanup job and index/volume controls. |
| Lifecycle | Location can be written for processing/shipped items; no trigger automatically stops sharing when delivered/cancelled/refunded. | Stop or invalidate location access transactionally on terminal lifecycle changes. |
| Abuse resistance | No per-token/IP rate limit or creation quota. | Add atomic rate limiting with bounded storage and uniform failure behavior. |

## Current role-permission intent (not yet verified by executable adversarial tests)

| Principal | Live location | Token creation/revocation | Public resolve |
|---|---|---|---|
| Anonymous | None | None | Minimal fields only, through rate-limited server endpoint |
| Buyer | Write/stop own order item only | Own order item only | No privileged RPC |
| Assigned approved seller | Read assigned order item only | Assigned order item only if business policy permits | No privileged RPC |
| Unrelated seller | None | None | No privileged RPC |
| Customer Care | No GPS by default; support workflow only | None unless separately authorized | No privileged RPC |
| Marketplace admin | No implicit GPS/token access | None | No privileged RPC |
| Platform Super Admin | No implicit GPS/token access | None | No privileged RPC |
| service_role | Server-only resolver and narrowly scoped operations | Server-only | Resolver execution |

## Approval gate

Do not apply this migration to production until the reviewed schema-only baseline exists, a fresh disposable Supabase database genuinely replays every migration, and executable RLS/RPC tests cover all principals above. CI currently skips database replay when the reviewed baseline is absent; a skipped step is not evidence of replay success.

No public tracking UI should be built against the current resolver contract. No tracking schema was applied to production as part of this review.
