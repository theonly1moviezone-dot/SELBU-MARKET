# SELBU MARKET — Combined release readiness audit (2026-12-10)

## Decision

**Do not merge PR #7 and PR #16 directly and do not apply either migration set to Production yet.** Both PRs are open Drafts, and their base branches differ:

- PR #7: `fix/full-system-audit-remediation` based on `feature/customer-care-command-center`.
- PR #16: `feat/selbu-ai-account-synced-cart-2026-12-09` based on `fix/selbu-ai-retrieval-intelligence-2026-12-09`.

The branches have distinct migration histories. PR #16 intentionally moved 29 historical incremental scripts into `supabase/legacy-migrations/`; those scripts are not a bootstrap sequence. Its active migration chain expects a reviewed schema-only baseline named `20261209110000_selbu_market_schema_baseline.sql`. That file is currently absent, so the PR #16 database replay job is skipped.

Production migration history currently reports only four payout-method migrations (versions `20261209141001`, `20261209141054`, `20261209141342`, `20261209141606`). This does not prove that earlier SQL was never applied: much of the legacy schema was created manually. The live schema must be reconciled against a schema-only dump before a safe replay order can be certified.

## Migration inventory

### PR #7 — 12 active migration files

1. `20261205090000_product_moderation_integrity.sql`
2. `20261205100000_customer_pricing_search_rpcs.sql`
3. `20261205110000_customer_care_assignment_scope_hardening.sql`
4. `20261205120000_customer_support_request_insert_guard.sql`
5. `20261205130000_checkout_idempotency_and_price_snapshot.sql`
6. `20261205140000_product_image_gallery.sql`
7. `20261205150000_product_video_cloudinary.sql`
8. `20261205160000_animals_plants_quantity_units.sql`
9. `20261205170000_services_marketplace_foundation.sql`
10. `20261205180000_marketplace_reliability_hardening.sql`
11. `20261205190000_identity_access_and_staff_permissions.sql`
12. `20261205200000_iam_api_security_followup.sql`

PR #7's deployment guide additionally identifies prerequisites from the existing Customer Care command-center schema and `supabase/sql/customer_care_order_centric_upgrade.sql`. Those prerequisites must be verified before the Customer Care assignment migration.

### PR #16 — 12 active migration files

1. `20261209120000_account_synced_cart.sql`
2. `20261209121000_seller_commission_summary_rpc.sql`
3. `20261209130000_multi_role_account_architecture.sql`
4. `20261209140000_seller_reactivation_workflow.sql`
5. `20261209150000_unified_account_access_context.sql`
6. `20261209160000_seller_role_write_guards.sql`
7. `20261209170000_safe_product_archive_trigger_compatibility.sql`
8. `20261209180000_active_seller_public_visibility.sql`
9. `20261209190000_account_cart_realtime.sql`
10. `20261209200000_preserve_seller_only_role_intent.sql`
11. `20261209210000_restrict_non_api_security_definer_helpers.sql`
12. `20261210100000_customer_care_contact_reveal_permission.sql`

The account-role architecture depends on the existing `auth.users`, `seller_applications`, `orders`, `order_items`, `service_bookings`, wallet/payout and Customer Care structures. The later visibility and write-guard migrations depend on the account-role tables created earlier. Preserve timestamp order.

## Safe test sequence (not yet certified for Production)

1. Take and retain a verified backup/snapshot of the target schema.
2. Export **schema only** from the intended source database into `supabase/migrations/20261209110000_selbu_market_schema_baseline.sql` using `scripts/export-selbu-schema-baseline.ps1`. Do not export user or transaction rows. Review the dump for schema objects only.
3. Build a disposable local Supabase database from that baseline.
4. Replay PR #7 migrations in timestamp order, after verifying its Customer Care prerequisite schema and order-centric upgrade are represented in the baseline. If the baseline already includes equivalent changes, test idempotency and semantic compatibility; do not blindly replay duplicate DDL.
5. Replay PR #16's 11 account/cart migrations in timestamp order.
6. Replay the Customer Care contact-reveal permission fix last, after the current Customer Care staff guard and contact-reveal RPC exist.
7. Run `supabase db advisors`, the read-only acceptance SQL in `supabase/validation/combined_release_acceptance.sql`, application tests, lint, TypeScript and production build.
8. Run authenticated acceptance tests with separate Buyer, Seller, Marketplace Admin, Platform Super Admin and Customer Care accounts. Confirm cross-account reads fail.
9. Only after all results are reviewed should a release PR be built against the actual intended production branch. No merge or remote migration is authorized by this audit.

**Important:** The list above is a proposed dependency-aware test order, not permission to run it against Production. The schema baseline must decide which historical changes are already represented and which migrations are safe to replay.

## Security review findings

- PR #7's product moderation migration replaces seller INSERT/UPDATE policies, requires seller ownership and approved status, forces content edits back to pending moderation, and limits browser product writes to an explicit column list. Preserve these controls.
- PR #7's IAM deployment notes require a controlled first Platform Super Admin bootstrap using an independently verified Auth UUID. The migration intentionally does not create a default administrator.
- PR #16's account model separates Buyer and Seller roles in database tables and retains seller approval as the grant path. Seller-only accounts are not silently given Buyer privileges.
- PR #16's active-seller visibility migration adds restrictive public-read policies and checks active Seller role in catalogue RPCs. Keep this paired with the role migration; do not cherry-pick it alone.
- Customer Care contact reveal remains gated by authenticated identity, AAL2 MFA, active staff membership, explicit `permissions.actions` grant, rate limiting and audit-log counting. The new allowlist entry does not itself grant the permission.
- The Supabase Security Advisor currently reports 14 RLS-enabled tables with no policies. Several are clearly intended as service/backend-only stores, but each must be checked for browser grants and SECURITY DEFINER access paths; RLS enabled/no policy is not by itself proof of exposure.
- The Advisor also reports 13 SECURITY DEFINER functions executable by `anon`, 66 executable by `authenticated`, and leaked-password protection disabled. These are review queues, not proof that every function is vulnerable: each RPC must be checked for its internal identity/role/ownership checks and intended public access. Do not blanket-revoke public catalogue RPCs or workflow RPCs without compatibility tests.
- The new PR #16 helper-restriction migration narrows direct browser execution for selected trigger/helper functions while preserving catalogue read RPCs. Review remaining Advisor findings function-by-function.

## Integration and external work

The source branches are not merged. Their changes overlap in account, cart, AI route, seller lifecycle, admin and Supabase access-control files. A clean combined branch requires a three-way integration review and full CI after conflict resolution; this audit has deliberately not performed an unsafe automatic merge.

External integrations intentionally remain separate:
- Payment provider merchant onboarding, signed webhooks, payment verification, refund execution and seller payout transfer.
- Cloudinary account and server-only credentials for seller video.
- Email delivery for staff invitations/notifications.
- Any other third-party credentials or callbacks.

No Production SQL was written, no Production data was changed, no PR was merged and no deployment was triggered by this audit.


## Baseline acquisition — verified safe method (2026-12-10)

The linked Supabase project is confirmed as **SELBU MARKET**, project ref `ecnpqfythyiynptxjjuz`, PostgreSQL 17, status `ACTIVE_HEALTHY`. The current migration-history API reports only four entries:

- `20261209141001_seller_payout_payment_methods`
- `20261209141054_seller_payout_provider_validation`
- `20261209141342_seller_payout_additional_banks`
- `20261209141606_seller_payout_provider_change_validation`

This migration history is not a complete schema inventory. The live public schema already exposes several later product/workflow structures (for example, product quantity units, checkout idempotency fields and marketplace services), so a timestamp list alone cannot establish which PR #7/#16 migrations are already represented.

### Correct export command

Use the repository helper `scripts/export-selbu-schema-baseline.ps1` from the repository root after the local Supabase CLI is installed, authenticated and linked to the intended SELBU project:

```powershell
npm.cmd ci
npm.cmd exec supabase -- login
npm.cmd exec supabase -- link --project-ref ecnpqfythyiynptxjjuz
powershell -ExecutionPolicy Bypass -File .\scripts\export-selbu-schema-baseline.ps1
```

The helper runs:

```powershell
npm.cmd exec supabase -- db dump --linked --schema public -f .\supabase\migrations\20261209110000_selbu_market_schema_baseline.sql
```

The Supabase CLI dump is schema-only; the helper explicitly limits it to the public application schema, does not export table rows, refuses to overwrite an existing baseline, calculates a SHA-256 hash, and removes a partial file if the command fails.

**Do not substitute `supabase db pull` for this step.** `db pull` records a pulled baseline in the remote migration-history table. That is a remote metadata write, so it is excluded from this audit's no-Production-writes rule. `db dump` is the selected read-only export path.

### Handling the exported baseline

1. Confirm the CLI linked project is `ecnpqfythyiynptxjjuz` before export.
2. Keep the dump schema-only; never export auth users, order rows, payment rows, or other user data.
3. Review the SQL for schema objects, grants, policies, functions, triggers, views, extensions and any unexpected secrets before sharing or committing it.
4. Store the raw dump in the restricted audit workspace first; do not commit it automatically. A schema dump can reveal internal function source, policy logic and object names even though it contains no table rows.
5. Compare the baseline against every PR #7 and PR #16 migration by object-level semantic equivalence. Mark each migration as already represented, safely replayable, conflicting, or requiring manual rewrite.
6. Only after this reconciliation should a sanitized/reviewed baseline be committed at the exact path expected by CI and replayed against a disposable local Supabase stack.

The export helper is committed, but **the actual baseline has not yet been exported**: the CLI authentication/link and database password prompt must be completed on the user's local machine. No credentials should be pasted into chat. No remote migration, DDL, data change, merge or deployment is performed by the helper.
