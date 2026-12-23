# SELBU MARKET — Phase 2 execution audit

Date: 2026-12-23  
Repository: `theonly1moviezone-dot/SELBU-MARKET`  
Working branch: `work/selbu-2027-execution-phase1`  
Audited HEAD: `22717a8cf088e94e3f38a277289e73224a14e985`

## Scope and release safety

- Work is confined to the working branch and its Vercel Preview deployment.
- Production deployment currently points to `fa32d6d0fbdb1a6dbc8e898cabdc55359fb01de4` on `fix/selbu-ai-intelligence-hardening-20261209`.
- Preview for the audited HEAD: https://selbu-market-ewbxmppyx-patricksoso2021-1894.vercel.app.
- No production deployment, production DDL, data mutation, merge, or PR #26 state transition was performed.
- PR #26 remains OPEN / DRAFT / UNMERGED.

## Implemented on the working branch

- Buyer recently viewed history is account-scoped, private under forced RLS, capped at 50 records per buyer, and records only active, approved, in-stock products.
- Product detail pages record authenticated views; the account navigation and recently viewed page expose the feature.
- Customer support least-privilege migration now enables and forces RLS; regression tests assert the intended policy/grant posture.
- Regression coverage added for recently viewed and customer-support privilege protections.

## Verification evidence

- Local unit suite: 158 passed, 0 failed.
- Local ESLint: passed.
- Local TypeScript (`npx tsc --noEmit`): passed.
- Local `git diff --check`: passed.
- GitHub Actions for HEAD `22717a8...`: lint, TypeScript, unit tests, dependency audit and production build passed.
- GitHub Actions Chromium responsive/public-auth UI E2E passed. This is isolated browser coverage without authenticated buyer/seller lifecycle testing.
- Vercel Preview deployment for HEAD is READY; homepage, `/login`, `/account`, `/account/recently-viewed`, and `/sell` returned HTTP 200 in HTTP smoke checks.

## Blocking release gates

1. Required reviewed schema-only baseline is absent: `supabase/migrations/20261209110000_selbu_market_schema_baseline.sql`.
2. GitHub Actions migration replay job fails deliberately at its baseline-presence guard; Docker/local Supabase replay is not available in the current desktop workspace.
3. The baseline must be exported from the actual linked SELBU Supabase project and reviewed against the migration history. It must not be fabricated from partial catalog metadata or migration filenames. The existing procedure is documented in `supabase/LOCAL_DATABASE_SETUP.md`.
4. Authenticated buyer/seller order-to-delivery-to-confirmation and payout lifecycle E2E remains unverified.
5. Tracking schema and location privacy/authorization still require a complete reconciliation; the expected delivery tracking tables were not present in the inspected live schema snapshot.
6. Refund-provider settlement and wallet payout ledger behavior remain unverified in a disposable/non-production environment.
7. Live `customer_support_requests` had RLS enabled but not forced, with broader table grants than its own-row policies require in the inspected live snapshot. The corrective migration is committed to the working branch but has not been applied to Production.

## Decision

Phase 2 is **not release-complete**. Code-level quality gates and isolated browser checks pass, but database replay and the authenticated financial/delivery lifecycle gates remain open. Do not start Phase 3, deploy to Production, apply migrations to Production, or merge PR #26 until these gates are resolved and independently verified.
