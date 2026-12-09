# SELBU MARKET — Session Checkpoint (2026-12-09)

This file is the durable handoff for the work completed and verified on 2026-12-09. Read it before making further changes. Do not restart completed work, overwrite newer work, or assume an unmerged branch is in Production.

## Working rules for the next session

1. Start by reading this checkpoint and checking the live GitHub branch/PR/deployment state. This document records the state at the time it was written; GitHub and Vercel may have moved since then.
2. Do not revert, recreate, or duplicate the commits listed below.
3. Do not merge AI work into Production until the full diff against the intended production branch is reviewed, required Supabase migrations are applied/verified, and CI is green.
4. Keep SELBU AI grounded in the actual repository code and verified live database results. Never claim a feature is live just because a UI, source file, or migration exists.
5. Preserve role boundaries and RLS. Never expose one buyer's or seller's private information to another user.
6. User wants direct practical progress, in Swahili, and no deployment/hosting changes beyond explicitly requested work.

## Project identity

- Repository: `theonly1moviezone-dot/SELBU-MARKET`
- Vercel project: `selbu-market`
- Supabase project ref: `ecnpqfythyiynptxjjuz`
- Production branch observed during this session: `audit/logo-ai-stability-2026-12-08`
- Production domain: `https://selbu-market.vercel.app`

## Workstream A — Super Admin access to Seller Dashboard

### Code change completed and merged to the production Git branch

- Branch: `fix/super-admin-seller-dashboard-access-20261209`
- Code commit: `d4c318aa2a61cdc9c120ae9ed544e4f9041496ef`
- PR: #17 — https://github.com/theonly1moviezone-dot/SELBU-MARKET/pull/17
- Squash merge commit on `audit/logo-ai-stability-2026-12-08`: `f3f685d7c1d22a35c2e01a6b0e3991a5680315e4`
- Changed file: `src/lib/access-control.ts`
- Change: `requireApprovedSeller()` allows a verified Platform Super Admin to enter the Seller Dashboard using `platform_is_current_user_super_admin_v1`. This is a page-entry inspection exception only. Seller APIs, ownership validation, and Supabase RLS were intentionally not relaxed.

### Deployment blocker — still unresolved at checkpoint time

- Vercel Preview env targets were updated for `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to include Preview as well as Production.
- Existing Preview deployment was built before those Preview build-time values were added; it must be rebuilt, not simply promoted.
- Vercel deployment creation returned HTTP 402 `api-deployments-free-per-day` (daily deployment API quota; retry indicated 24 hours).
- Latest known Preview deployment at the time: `dpl_EkBCzAv17c48fUZNPF5Y7UPowCM9`, branch `fix/super-admin-seller-dashboard-access-20261209`, SHA `d4c318aa2a61cdc9c120ae9ed544e4f9041496ef`, READY but built before Preview env correction.
- Do not tell the user Admin access is working on Production until a fresh deployment is built and an authenticated Super Admin verifies `/seller`.
- Do not promote the old Preview deployment without rebuilding with the correct env.

## Workstream B — SELBU AI knowledge, role boundaries, and retrieval improvements

### Current working branch and PR

- Branch: `feat/selbu-ai-account-synced-cart-2026-12-09`
- PR: #16 — https://github.com/theonly1moviezone-dot/SELBU-MARKET/pull/16
- PR status at checkpoint: OPEN, DRAFT.
- PR base at checkpoint: `fix/selbu-ai-retrieval-intelligence-2026-12-09` (not the production branch). Review the base and full diff carefully before changing PR metadata or merging.
- Latest branch commit at checkpoint: `7e54d37cfb9a5e86617b4fdc80f86fe014fe0115`.
- Earlier AI branch commits from this session: `ce799777ad9cbe9e6e6722fa6d94bd6ff4ce5886`, `b3bdb8c2b95da517d55c7ec3b0d5ad0559cd1aa9`, `523fe0bcec1a7158733a546f71bc64bd9c28bf87`, `8c33d8f5ba4ac31ce17ec1ac8d1a62bf4cb6f486`, `a076b1234d910a779dd29c3eed44cf561c28d8ac`, `7e54d37cfb9a5e86617b4fdc80f86fe014fe0115`. Do not cherry-pick or repeat without first checking the branch history.

### Files changed on the AI branch

- `src/lib/ai/agent-tools.ts`
  - Added `get_my_cart` to Buyer-only tool allowlist, so cart data is blocked unless the account has Buyer role, including at the server-side tool boundary.
- `src/app/api/ai/chat/route.ts`
  - Improved role-aware knowledge selection: Platform Super Admin can receive Seller Dashboard UI/feature knowledge.
  - Preserved staff privacy and private account-data gate; this does not grant Admin access to private seller account data.
  - Added prompt guardrails: source-derived UI/code knowledge does not prove a migration is deployed or a feature is live; use live tools for current state; tool/RPC failures must be described as unverified, not converted into “no records”.
- `scripts/build-ai-knowledge.mjs`
  - Corrected route classification: `/sell` is public seller onboarding/application information, not private Seller Dashboard knowledge; `/seller` remains seller-scoped.
  - Added Swahili-English retrieval aliases, including kikapu/cart, oda/orders, muuzaji/seller, mnunuzi/buyer, malipo/payments, risiti/receipt, marejesho/refunds, anwani/addresses, msaada/support, bidhaa/products, mapato/earnings, kamisheni/commission, and related terms.
- `tests/selbu-ai-agent-tools.test.mjs`
  - Updated Buyer-only cart tool expectation.
- `tests/selbu-ai-account-context.test.mjs`
  - Added regression tests for Buyer-only cart access, Platform Super Admin dashboard knowledge without private seller tools, public /sell classification, and Swahili-English aliases.
  - Fixed one test regex in commit `7e54d37cfb9a5e86617b4fdc80f86fe014fe0115`.

### CI verification at checkpoint time

GitHub Actions PR workflow run: `48368877054` — SUCCESS.
- Supabase migrations replayed on a disposable local database: success.
- Unit tests: success.
- ESLint: success.
- TypeScript: success.
- Production build: success.

This is CI validation of the PR branch. It is not proof that the PR is merged, Supabase Production migrations are applied, or the Vercel Production site has deployed the AI changes.

## AI behavior requirements to preserve

1. Answer SELBU MARKET questions using verified repository knowledge and current data tools.
2. Clearly distinguish implemented UI/code, tested code, migrated schema, and live Production behavior.
3. Never invent product names, prices, stock, order status, payment state, refund state, seller approval, commissions, or feature availability.
4. If retrieval, RPC, or database tool fails, say the information could not be verified; do not report “no data” as if the query succeeded.
5. Public product/site information can be explained to everyone, but private account information is only for the signed-in account owner and only through the correct role-gated tools.
6. A Buyer-only cart query requires Buyer role. Seller-specific tools must require the active Seller role and ownership checks.
7. Platform Super Admin may inspect the Seller Dashboard's UI structure and explain what each section does, but must not automatically gain permission to read individual sellers' private records or perform seller actions.
8. Staff/admin role must not be treated as a Buyer or Seller role unless explicitly authorized by access-control logic.
9. Maintain Swahili and English question coverage and clear, concise, helpful responses.
10. Do not weaken Supabase RLS, order ownership, payment security, seller ownership, or existing approval rules to make the AI answer more easily.

## Next-session execution checklist

- [ ] Read this checkpoint and query GitHub for current PR #16, PR #17, branch heads, and latest CI status.
- [ ] Inspect PR #16 complete diff against the actual intended production branch; its base was a non-production branch at checkpoint time.
- [ ] Check whether PR #16's Supabase migrations are already included in the branch and determine exactly which migrations are required; inspect schema changes before applying anything.
- [ ] Verify live Supabase Production schema/RPCs before claiming account tools or other database-backed capabilities are available.
- [ ] Run/confirm CI after any new changes.
- [ ] Only then merge the AI changes using the intended production integration strategy.
- [ ] Wait for a fresh Vercel deployment that includes the AI merge and correct env; verify deployment commit SHA.
- [ ] Test public AI questions, Buyer cart/account questions, Seller account questions, Super Admin dashboard-structure questions, and privacy denial cases.
- [ ] Separately rebuild/deploy the Super Admin Seller Dashboard page-entry fix and verify authenticated `/seller`.
- [ ] After deployment, inspect Seller Dashboard sections with the user: products, orders, store/profile, payouts/wallet, and other sections that actually exist in the current code. Do not infer absent sections.

## Stop point / user request

The user asked to preserve today's work and end the session. Do not start additional changes until the user resumes. On return, continue from this checkpoint rather than repeating the day's work.
