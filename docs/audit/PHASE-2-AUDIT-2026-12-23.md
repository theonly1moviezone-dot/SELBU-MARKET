# SELBU MARKET — Phase 2 execution audit

Date: 2026-12-23  
Repository: `theonly1moviezone-dot/SELBU-MARKET`  
Working branch: `work/selbu-2027-execution-phase1`  
Audited HEAD: `092210068e4df25161b749320e8de8b2093e87db`

## Scope and release safety

- Work is confined to the working branch and its Vercel Preview deployment.
- Production deployment currently points to `fa32d6d0fbdb1a6dbc8e898cabdc55359fb01de4` on `fix/selbu-ai-intelligence-hardening-20261209`.
- Preview for the audited HEAD: https://selbu-market-8mrfcwj0d-patricksoso2021-1894.vercel.app (Vercel deployment READY).
- No production deployment, production DDL, data mutation, merge, or PR #26 state transition was performed.
- PR #26 remains OPEN / DRAFT / UNMERGED.

## Implemented on the working branch

- Buyer recently viewed history is account-scoped, private under forced RLS, capped at 50 records per buyer, and records only active, approved, in-stock products.
- Product detail pages record authenticated views; the account navigation and recently viewed page expose the feature.
- Customer support least-privilege migration now enables and forces RLS; regression tests assert the intended policy/grant posture.
- Regression coverage added for recently viewed and customer-support privilege protections.

## Verification evidence

- Local unit suite re-run on HEAD `0922100...`: 158 passed, 0 failed.
- Local ESLint re-run on HEAD `0922100...`: passed.
- Local TypeScript (`npx tsc --noEmit`) re-run on HEAD `0922100...`: passed.
- Local `git diff --check` re-run on HEAD `0922100...`: passed.
- GitHub Actions for HEAD `0922100...` (run `51247924519`): lint, TypeScript, unit tests, dependency audit and production build passed; Chromium responsive/public-auth UI E2E passed. The migration replay job failed at the explicit baseline-presence guard before starting its local database.
- Browser coverage is isolated and does not include authenticated buyer/seller lifecycle testing.
- Latest working-branch preview deployment `dpl_BWehMjFXmCNzgeWs85xRgxwsQM1K` is READY.
- Supabase CLI in the remote desktop is v3.4.0 but has no authenticated Supabase CLI token. The linked project cannot be dumped from that environment.
- Supabase MCP read-only inspection confirms `customer_support_requests` currently has RLS enabled and `FORCE ROW LEVEL SECURITY` disabled. No production DDL was run.

## Blocking release gates

1. Required reviewed schema-only baseline is absent: `supabase/migrations/20261209110000_selbu_market_schema_baseline.sql`.
2. GitHub Actions migration replay job fails deliberately at its baseline-presence guard; Docker/local Supabase replay is not available in the current desktop workspace.
3. The baseline must be exported from the actual linked SELBU Supabase project and reviewed against the migration history. It must not be fabricated from partial catalog metadata or migration filenames. The existing procedure is documented in `supabase/LOCAL_DATABASE_SETUP.md`.
4. Authenticated buyer/seller order-to-delivery-to-confirmation and payout lifecycle E2E remains unverified.
5. Tracking schema and location privacy/authorization still require a complete reconciliation; the expected delivery tracking tables were not present in the inspected live schema snapshot.
6. Refund-provider settlement and wallet payout ledger behavior remain unverified in a disposable/non-production environment.
7. Live `customer_support_requests` has RLS enabled but not forced, with broader table grants than its own-row policies require in the inspected live snapshot. The corrective migration is committed to the working branch but has not been applied to Production.

## Decision

Phase 2 is **not release-complete**. Code-level quality gates and isolated browser checks pass, but database replay and the authenticated financial/delivery lifecycle gates remain open. Do not start Phase 3, deploy to Production, apply migrations to Production, or merge PR #26 until these gates are resolved and independently verified.
