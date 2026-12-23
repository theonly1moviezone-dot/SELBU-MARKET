# SELBU MARKET — Execution Control Record

> **Authoritative project status:** live repository, CI, Preview and Supabase evidence only. This file is the single execution ledger; phase reports elsewhere are supporting evidence, not competing status sources.
>
> **Last reconciled:** 2026-12-23 (updated after public-pricing security remediation)  
> **Repository:** `theonly1moviezone-dot/SELBU-MARKET`  
> **Working branch:** `work/selbu-2027-execution-phase1`  
> **Remote branch HEAD at latest validation:** `611f0a2bd515759a82df06cf24dc305997ef6fa1`  
> **Local workspace HEAD:** `2c103e75791d6157814f6cc77d5bab715d2aa8c3` (behind remote by five commits and ahead by one local commit before uncommitted edits; do not reset or force-push)  
> **Production Supabase project:** `ecnpqfythyiynptxjjuz` — read-only inspection only.

## 1. Operating rules

- Execute in dependency order. A phase is not closed by code presence or a passing build alone.
- Preserve all existing user work. Never force-push, delete the working branch, or overwrite uncommitted files.
- PR #26 is protected: **OPEN / DRAFT / UNMERGED**. At this reconciliation it is open, draft=true, merged=false; head `efdae706d4d63abc4c8de430ac4159b26a230040`.
- No production deployment, production DDL, real payment/refund/payout, real customer communications, domain transfer, or irreversible account action without explicit owner authorization.
- Do not fabricate a schema baseline, migration history, provider response, or test result.
- Record external dependencies explicitly and continue independent work.

## 2. Verified repository and environment snapshot

| Item | Evidence / state |
|---|---|
| GitHub working branch | Exists: `work/selbu-2027-execution-phase1` |
| Remote branch | HEAD `198657bc30e7657310e3312625e812266a5cb5eb` |
| Local workspace | Has user/local changes: `src/lib/ai/knowledge.generated.ts`, `tests/seo-foundation.test.mjs`, untracked `src/app/terms/`; preserve all. Local branch is not synchronized with remote. |
| PR #26 | OPEN / DRAFT / UNMERGED; base `work/selbu-production-readiness-2026-12-11`; protected from state changes. |
| Active migration files in repo | 29 SQL files under `supabase/migrations/` (plus 29 historical scripts under `supabase/legacy-migrations/`). |
| Supabase recorded migration history | 11 rows returned by live `list_migrations`; names/versions do not exactly mirror active migration filenames. Requires a deliberate reconciliation, not blind push. |
| Live public schema | Supabase `list_tables` returned 55 public tables; RLS reported enabled on each returned table. |
| Baseline | Required `supabase/migrations/20261209110000_selbu_market_schema_baseline.sql` is absent from repository. |
| Production safety | No production DDL or data mutation performed during this reconciliation. |

## 3. Phase inventory and acceptance gates

### Project-wide foundation (working Phase 1 grouping)
**Status: IN PROGRESS — not 100% verified.**

Scope evidenced by repository and current architecture:
- Next.js App Router, React, TypeScript, Tailwind and Supabase SSR foundation.
- Public marketplace catalog, homepage, product/service discovery and SEO surfaces.
- Buyer, seller, marketplace-admin and platform-staff access boundaries.
- Authentication/account settings, persistent cart, seller application and product moderation foundations.
- SELBU AI route, knowledge generation, account-aware context and tool/streaming features.
- Customer Care / controlled-operations staff workspace and security controls are separately phased in `docs/customer-care/`.

Acceptance still required:
- Full route and feature inventory against current source and original requirements.
- Authenticated role-by-role browser E2E (buyer, seller, marketplace admin, platform super admin, support staff) with positive and negative authorization cases.
- Complete security review of exposed RPCs, views, storage policies, grants, RLS, session/MFA and AI data access.
- Production build, lint, typecheck, unit/integration tests and CI on the exact final commit.
- Responsive/accessibility checks on representative routes and devices.
- Resolve or formally risk-accept every critical/high issue with evidence.

### Marketplace Phase 2 execution (recent additions and release readiness)
**Status: IN PROGRESS — implemented components exist, release gates remain open.**

Verified in repository:
- Buyer recently-viewed products migration, account-scoped UI and authenticated product-view recording.
- Cart/account navigation and persistent cart foundation.
- Customer support request least-privilege migration and regression tests.
- Buyer delivery confirmation PIN, secure PIN replacement, delivery privacy and related migrations exist in repository.

Not yet proven end-to-end:
- Full migration replay from a genuine reviewed baseline.
- Buyer-to-seller order creation, payment-provider confirmation, seller acceptance, delivery assignment, delivery PIN/GPS privacy, buyer receipt confirmation and payout eligibility as one authenticated workflow.
- Provider-verified refunds and ledger consistency.
- Real mobile-money/bank payout integration and provider webhook verification.
- Concurrency/idempotency, stock reservation/release, duplicate webhook and race-condition behavior under integration tests.

### Customer Care roadmap (explicit repository documentation)
The following numbered roadmap is explicitly present in `docs/customer-care/PHASE-0-ARCHITECTURE-AUDIT.md` and companion docs. These are Customer Care workstream phases, not a replacement for the overall marketplace phase order.

| Workstream phase | Scope | Status at reconciliation |
|---|---|---|
| Phase 0 | Live schema/environment audit and existing support lifecycle | INVESTIGATING; architecture audit exists, live migration/schema mismatch remains |
| Phase 1 | Staff identity, server authorization, provisioning, MFA and denied-access tests | IMPLEMENTED in parts; runtime adversarial validation and provisioning remain |
| Phase 1.2 | MFA, assignment, rate limits and RPC security hardening | IMPLEMENTED in migration/code docs; migration/runtime tests remain gated |
| Phase 2 | Support dashboard and case-scoped lookup | IN PROGRESS / verify exact current implementation and E2E |
| Phase 3 | Ticket assignment, status, SLA, customer messages and private notes | IN PROGRESS / verify all routes and tests |
| Phase 4 | Case-scoped payment, receipt, delivery and dispute views | NOT VERIFIED end-to-end |
| Phase 5 | Controlled action workflows, approvals and audit | NOT VERIFIED end-to-end |

Additional security workstream:
- `docs/SECURITY_DEFINER_AUDIT.md` labels Phase 5A.2 IN PROGRESS, not sign-off. The complete 111-function source/caller/ACL review is not finished.
- No undocumented future phases are invented here. Any additional numbered marketplace phases must be recovered from repository history/issues/specifications before adding them to this inventory.

## 4. Live Supabase findings (read-only snapshot, 2026-12-23)

### Migration/schema consistency
- Live `list_migrations` returned 11 migration history entries.
- Repository contains 29 active migrations and 29 legacy migration scripts.
- Schema-only baseline is missing. CI migration replay has previously stopped at the explicit baseline-presence guard.
- Never reconcile this by fabricating baseline SQL, deleting migration history, or applying all migrations to Production.

### Security Advisor
- `rls_enabled_no_policy`: 16 tables. Follow-up read-only ACL inspection verified that all 16 have no SELECT/INSERT/UPDATE/DELETE grants to `anon` or `authenticated`; they are not directly exposed to browser roles by table grants. This is consistent with server-only/RPC-mediated access for sensitive tables, but function owner/bypass paths still require review. Do not add permissive policies merely to silence the warning.
- `anon_security_definer_function_executable`: 13 findings. Read-only source/ACL inspection shows this count includes an event-trigger function and trigger-only helpers that are not intended RPC endpoints, plus participant helpers whose anonymous EXECUTE privilege is unnecessarily present in Production. Two public pricing/catalogue helpers are intended public APIs, but their exact return fields require review.
- **Confirmed seller-price disclosure:** `public.get_selbu_product_customer_prices(bigint[])` is a SECURITY DEFINER RPC callable by anon/authenticated and returns `effective_seller_price` and `original_seller_price` in addition to customer prices. Repository call sites only consume customer-facing fields. This is a concrete avoidable disclosure of seller-side price data, not merely an Advisor warning.
- **Branch remediation implemented:** migration `20261223051126_public_product_customer_prices.sql` introduces `get_selbu_public_product_customer_prices` returning only product_id/customer_price/original_customer_price; revokes PUBLIC/anon/authenticated from the legacy helper and grants it to service_role; grants the narrow wrapper to anon/authenticated/service_role. SEO, Premium Showcase and SELBU AI/cart callers were switched to the narrow RPC. Regression tests cover the migration and callers.
- **Database status:** this migration is committed to the working branch but has **not** been applied to Production or replayed in a disposable database. It remains IMPLEMENTED — NOT VERIFIED until baseline/replay and SQL runtime tests pass.
- `rls_auto_enable()` is a PostgreSQL event-trigger function; its Advisor RPC-executable warning is not proof it can be invoked as an ordinary PostgREST function. Trigger-only functions likewise require ACL hygiene, but must not be called directly by clients.
- Advisor also reports authenticated execution for a subset of SECURITY DEFINER functions in prior catalog snapshots. EXECUTE does not alone prove an exploit; inspect body and effective ACL.
- Existing `docs/SECURITY_DEFINER_AUDIT.md` states 111 SECURITY DEFINER functions were observed, all with explicit search_path; complete function-level review is unfinished.
- Leaked password protection was previously reported disabled; current setting must be rechecked in Auth configuration and enabled only through authorized project settings.
- Customer support RLS/FORCE posture must be decided from actual owner/bypass and staff-RPC design; do not blindly FORCE RLS where privileged owner workflows depend on bypass.

### Performance Advisor
- Reports auth function calls re-evaluated per row in several RLS policies. Candidate optimization is wrapping stable calls as `(select auth.uid())` / `(select auth.<function>())`, but only after checking policy semantics and tests.
- Reports unused indexes (36 in the snapshot) and multiple permissive policies (9 tables). Do not drop indexes solely because current production counters show zero usage; validate workload and query plans first.

### Schema inventory
- Live table listing returned 55 public tables; all returned with RLS enabled.
- Delivery credential/request tables exist in the current live table list. This corrects the older audit's narrower snapshot that did not see all delivery objects. It does **not** establish complete secure tracking or end-to-end location behavior.
- Row counts in the listing are not used as functional test evidence.

## 5. Test and CI evidence ledger

| Check | Latest known evidence | Status |
|---|---|---|
| Unit tests | Exact remote commit `611f0a2`: 161 passed, 0 failed | VERIFIED for unit suite |
| ESLint | Exact remote commit `611f0a2`: passed | VERIFIED |
| TypeScript | Exact remote commit `611f0a2`: passed standalone `npx tsc --noEmit`; build TypeScript stage still running at time of update | VERIFIED standalone |
| Production build | Exact remote commit `611f0a2`: full Next.js production build passed with placeholder Supabase env | VERIFIED |
| Chromium responsive/public-auth E2E | Passed in GitHub Actions run `51247924519` for `0922100` | Not equivalent to authenticated buyer/seller workflow E2E |
| Database replay | GitHub Actions run `51254058523` failed at baseline-presence guard before DB start | BLOCKED |
| Authenticated order/delivery/refund/payout E2E | Not evidenced | NOT VERIFIED |
| Security Advisor | Live read-only snapshot 2026-12-23; seller-side pricing RPC exposure identified and branch remediation added | FINDINGS OPEN; migration unverified |

## 6. Owner-only / external dependencies

1. **Supabase CLI authenticated schema export:** an authorized project-linked CLI session is required to export the real schema-only baseline. Existing helper: `scripts/export-selbu-schema-baseline.ps1`; runbook: `supabase/LOCAL_DATABASE_SETUP.md`. The dump must be reviewed for schema-only content and sensitive function/policy definitions before commit. No password/token should be sent in chat.
2. **Disposable local database runtime:** Docker Desktop/WSL2 or an equivalent disposable PostgreSQL/Supabase environment is required for safe migration replay if the current cloud workspace cannot provide it.
3. **External payment/payout/email/SMS/courier providers:** merchant accounts, verified credentials, signed webhook secrets and provider sandbox access must be authorized by the owner. No real money movement or customer messaging is permitted during tests.
4. **Legal/business settings:** official legal entity, consumer terms/privacy wording, refund/dispute policy and jurisdictional approvals require owner/legal confirmation.
5. **Production release:** domain/SEO production settings, secrets, production migrations, deployment and go-live require separate owner authorization.

## 7. Current execution queue (strict order)

1. Reconcile local workspace with remote without losing dirty/untracked files; do not reset, stash destructively or force-push.
2. Complete exact-remote validation for commit `611f0a2` and inspect the GitHub CI/Preview results.
3. Recover complete phase/feature inventory from GitHub issues, branch/PR history and repository docs; add only evidence-backed requirements to this record.
4. Finish Phase 1 foundation audit and role-by-role authorization/E2E; fix discovered defects in the working branch and verify them.
5. Finish Phase 2 migration baseline/replay and marketplace business workflow integration tests; reconcile the 11 live migration records against 29 active files safely.
6. Validate the customer-only public pricing RPC migration in a disposable database, then continue reviewing every exposed SECURITY DEFINER function and 16 no-policy tables.
7. Complete Customer Care Phase 0–5 and Security Definer 5A.2 as dependencies within the appropriate overall phase gate.
8. Re-run security/performance advisors; resolve high-risk findings with policy-preserving migrations tested in disposable DB.
9. Only after Phase 1 and Phase 2 acceptance gates close, proceed to the next evidenced marketplace phase.

## 8. Change log

- 2026-12-23: Initial authoritative reconciliation record created from GitHub PR #26 metadata, working-branch snapshot, local workspace status, repository migrations/docs, live Supabase migration history/table listing and Security/Performance Advisor snapshots.
- This record does not declare any phase 100% VERIFIED or CLOSED.


## 9. Latest security remediation — seller-side price confidentiality

- Production read-only function source confirmed the legacy public pricing RPC returns seller-side effective/original prices to both `anon` and `authenticated`, although all reviewed application call sites consume only customer-facing price fields.
- A narrow customer-only RPC and privilege-hardening migration were added to the working branch. The three application call-site files and regression tests were updated.
- Exact remote commit under validation: `611f0a2bd515759a82df06cf24dc305997ef6fa1`.
- Exact-commit unit suite: 161 passed, 0 failed. ESLint passed. Standalone TypeScript passed. Full Next.js production build passed with non-production placeholder Supabase URL/publishable key.
- GitHub Actions run `51254058523`: dependency audit and unit tests passed; ESLint passed; lint, TypeScript and production build jobs passed; responsive Chromium job was still running when checked; disposable migration replay failed only because the reviewed baseline is absent.
- Preview deployment `dpl_HWujaF713iKt54sDS8ou8GqT63Kq` is READY: https://selbu-market-i9rrlqp3o-patricksoso2021-1894.vercel.app.
- The new migration is **not** applied to Production. No Production schema or data was changed.

- 2026-12-23 follow-up: exact-commit `611f0a2` validation finished with 161/161 tests, ESLint, TypeScript and production build all passing. Vercel Preview `dpl_HWujaF713iKt54sDS8ou8GqT63Kq` reached READY. GitHub Actions responsive Chromium E2E remains in progress; migration replay remains blocked by missing baseline.

- Preview smoke checks on the READY deployment for commit `611f0a2`: `/`, `/terms`, `/privacy`, `/shop`, `/services`, `/login`, `/register`, `/help`, `/account/recently-viewed` and `/seller/settings/payment-methods` all returned HTTP 200. This is route availability evidence, not authenticated workflow E2E.
- CI run `51254058523` completed/cancelled after a newer commit superseded it; unit tests, ESLint, TypeScript and production build steps had succeeded, responsive E2E was cancelled during its isolated build, and migration replay failed at the missing-baseline guard. New latest-commit CI run: `51254331595` (pending at last check).

- 2026-12-23 follow-up on the 16 RLS/no-policy tables: direct ACL query confirmed browser-role SELECT/INSERT/UPDATE/DELETE privileges are false for every listed table. Treat this Advisor warning as an intentional server-only access pattern pending review of privileged RPC callers, not as evidence of direct browser table exposure.


## 10. Continuous execution update — live migration and RPC ACL recheck (2026-12-23)

- Latest observed working-branch commit: `198657bc30e7657310e3312625e812266a5cb5eb` (`Correct terms route regression test regex`). This is newer than the previously recorded `611f0a2`; earlier 611f0a2 validation is not assumed to cover this later commit.
- Latest GitHub Actions push run for 198657b: `51252270463`. Lint/TypeScript/production-build job PASSED, including unit tests and dependency vulnerability report; Chromium responsive/public-auth browser E2E job PASSED; database replay job FAILED at step 3, the reviewed schema-only baseline presence check. The disposable DB was not started and no migration replay occurred.
- Vercel status context for 198657b: success (preview status only; not a production release).
- Supabase `list_migrations` rechecked: exact 11 rows are versions/names:
  `20261209141001 seller_payout_payment_methods`,
  `20261209141054 seller_payout_provider_validation`,
  `20261209141342 seller_payout_additional_banks`,
  `20261209141606 seller_payout_provider_change_validation`,
  `20261210135857 seller_payout_methods_available_to_all_approved_sellers`,
  `20261211141030 20261209130000_multi_role_account_architecture`,
  `20261211141034 20261209140000_seller_reactivation_workflow`,
  `20261211141039 20261209150000_unified_account_access_context`,
  `20261211170350 account_synced_cart`,
  `20261215110243 buyer_delivery_confirmation_pin`,
  `20261215111351 secure_delivery_pin_replacement`.
- This proves that the live history table is not a one-to-one filename mirror of the 29 active repository files. It does not, by itself, prove the live schema state for each migration. The five first versions align with seller payout migrations; the next three retain old migration names in their `name` field under later version timestamps; cart and delivery records follow. A full SQL object-level comparison against migration effects is still required before trusting/reconciling history.
- Live catalog recheck enumerated SECURITY DEFINER functions and ACLs. Every returned function had an explicit `search_path` setting, but several paths include `public`/extensions and require continued qualified-name review.
- Confirmed anonymous EXECUTE on ordinary SECURITY DEFINER RPCs includes: `get_premium_product_badge_status(bigint[])`, `get_premium_showcase_products(integer)`, `get_selbu_commission_quote_v1(numeric)`, legacy `get_selbu_product_customer_prices(bigint[])`, `is_order_buyer(uuid)`, `is_order_seller(uuid)`, `search_selbu_marketplace_products(...)`, `search_selbu_marketplace_products_v2(...)`, `selbu_ai_rate_limit_v1(integer,integer)`, and `selbu_is_marketplace_admin()`. Trigger/event-trigger functions with broad default ACLs are excluded from this callable-RPC list because their return types are not ordinary PostgREST RPC signatures.
- `get_selbu_product_customer_prices` remains a confirmed seller-price exposure in live Production until the narrow wrapper migration is separately authorized and applied. The branch migration is not proof of production remediation.
- `selbu_ai_rate_limit_v1` is currently executable by anon and authenticated. Its source uses a single `anonymous` actor key for all unauthenticated requests and mutates a shared rate-limit bucket; direct anonymous invocation can consume the shared anonymous quota. Review route call sites and revoke direct anon EXECUTE in a tested branch migration if the public client does not need it.
- Public product search functions expose seller-side `price`/offer fields alongside customer-facing values; this is a further data-contract review item. Do not change the response contract until every public UI/API consumer is mapped and compatibility tests exist.
- No Production DDL, data writes, migration-history changes, payment/refund/payout, or customer communications were performed in this update.
- Next executable tasks: (1) inspect app call sites and migration definitions for `selbu_ai_rate_limit_v1` and public search RPCs; (2) review order/payment/refund/payout/delivery SECURITY DEFINER source bodies and callers; (3) reconcile migration history against schema object effects and the missing baseline without guessing; (4) continue independent Phase 1 route/role test inventory.


## 11. Execution Order 003 — security remediation implementation (2026-12-23)

**Implementation commits on the working branch**
- `ce9e73174471dcc09dcee4a6b5ee4b002aae0af1` — added `supabase/migrations/20261223120000_public_search_pricing_and_ai_rate_limit_hardening.sql`.
- `8b3f8f8c2baf8ec9854b6a54c9fe8359396aaf3a` — changed `src/app/api/ai/chat/route.ts`: guests no longer consume the shared database `anonymous` bucket; authenticated users continue to use account-scoped DB quota.
- `1199330680b94be2b64cb2d274864e276d494da1` — changed `src/app/shop/ShopPageClient.tsx` to call the customer-only v2 search RPC and to render/use customer-facing prices only.
- `72351b9cfe4b1234f9069f2cc0404f2efeda0f1c` — changed `src/lib/ai/agent-tools.ts` to call the customer-only v1 search RPC.
- `ed0e5210daa2ea8fa52100ee5d9b1a8110b422b3` — added static regression tests for search result contracts, role grants, guest quota separation and browser/AI caller migration.

**New migration behavior (IMPLEMENTED — NOT VERIFIED)**
- Adds `search_selbu_public_marketplace_products_v1` and `_v2`, exposing listing metadata, quantity unit where applicable, `customer_price`, `original_customer_price`, and count only.
- Revokes browser-role execution of the original search RPCs that return seller-side `price`, `offer_price`, and `original_price`; grants those internal RPCs to `service_role`.
- Public wrapper functions are SECURITY DEFINER with empty search_path and explicit grants to anon/authenticated/service_role.
- Revokes PUBLIC/anon execution of `selbu_ai_rate_limit_v1`; authenticated/service_role retain execution.
- Guest API requests use the existing process-local IP-keyed limiter. This removes the global shared anonymous quota failure mode but is not a distributed/global limiter across serverless instances; production-grade distributed guest limiting remains a hardening requirement if no trusted edge rate-limit service is configured.
- The browser shop now uses `customer_price` as the cart display amount and `original_customer_price` for discount comparison; checkout must continue to recalculate authoritative amounts server-side.

**Verification state**
- New GitHub Actions run for `ed0e521`: `51276418295`, status pending at the time of record update. No passing result is claimed yet.
- Live Production ACL query was repeated read-only after the commits and still shows anon/authenticated execution on the legacy search, seller pricing, and AI rate-limit functions. This is expected until the new migration is safely replayed and separately authorized for application; do not describe Production as remediated.
- No migration replay, Production DDL, Production data change, payment, refund, payout, or deployment action was performed.
- Current branch changes are committed remotely; the local sandbox working tree was not available for inspection in this tool context. Earlier local dirty changes remain protected and must not be reset.
- Phase 1 and Phase 2 remain IN PROGRESS. No phase closure is claimed.

**Next executable queue**
1. Inspect CI run `51276418295`; fix actual test/build failures before additional changes.
2. Verify every repository caller of legacy search RPCs and cart price semantics; add server-side authoritative checkout price regression coverage.
3. Inspect and test all order/payment/refund/delivery SECURITY DEFINER functions and concurrency-sensitive transitions.
4. Continue migration-history reconciliation and disposable replay. Baseline remains missing; no guessed baseline or history repair.
5. Continue Phase 1 acceptance inventory and independently executable UI/API/accessibility tasks; do not close Phase 1 until evidence gates pass.


## 12. Execution Order 003 — regression correction and current verification boundary (2026-12-23)

- Working branch verified present: work/selbu-2027-execution-phase1. Latest change made during this execution: b61fd48ecbaf55a4e9d3c80a1ed7ea2c7de58b80 — Align SELBU AI search regression with public pricing RPC.
- Corrected a stale test in tests/selbu-ai-agent-tools.test.mjs: it asserted that the AI still called the legacy seller-price search RPC, contradicting the already implemented migration to search_selbu_public_marketplace_products_v1. The regression now asserts the public wrapper, customer-only result contract, and absence of seller-price result fields. This is a test-maintenance fix; no runtime feature change.
- Previously recorded CI run 51276418295 for commit ed0e521 is cancelled, not passing. A fresh run for b61fd48 was not returned by the GitHub workflow-run lookup, so no CI pass is claimed for the corrected test.
- Re-read the public-search migration: wrappers are SECURITY DEFINER with empty search_path, public execute is granted only to the wrappers, and original seller-price-bearing search functions are restricted to service_role. Implemented in branch source only; live Production ACL remains unchanged pending authorized migration application.
- Guest AI rate limiting now avoids the single shared database anonymous bucket, but currently relies on a process-local IP-keyed map. This is only partial abuse control: it is not globally consistent across serverless instances and is not a verified distributed limiter. A trusted distributed rate-limit provider/edge control is required for robust global enforcement.
- PremiumShowcase reads the public showcase RPC and then obtains displayed prices through the customer-only pricing RPC; its TypeScript row type still includes a legacy price property from the showcase response. Confirm the database function's exposed columns and ACL before claiming all public seller-price exposure is closed. Outstanding audit item.
- The corrected test has not yet been executed in CI or an available clean local checkout in this tool session.
- No disposable PostgreSQL instance or Supabase CLI session is available in the current tool context. No schema baseline was generated, no replay performed, and no migration-history reconciliation was fabricated.
- Current state remains: Phase 1 and Phase 2 IN PROGRESS; pricing/search/AI changes IMPLEMENTED — NOT VERIFIED; no Production DDL or financial operations. PR #26 remains protected and unmodified.
- Next queue: (1) validate SQL function return schemas and ACLs for public display RPCs including Premium Showcase; (2) add/execute SQL-level role boundary tests for narrow pricing/search wrappers; (3) implement durable guest rate-limit integration only if a trusted connected service is available; (4) continue transaction-level order/refund/payout audit and add integration coverage; (5) complete schema baseline export/replay when secure CLI authentication and disposable database are available.


## 13. Execution Order 003 — Premium Showcase seller-price exposure remediation (2026-12-23)

- Live read-only catalog inspection confirmed another actual public seller-price disclosure: get_premium_showcase_products(integer) is SECURITY DEFINER, returns products.price, and was executable by anon/authenticated. This was not just a stale TypeScript type; the live SQL return contract itself includes price.
- Implemented migration supabase/migrations/20261223133000_public_premium_showcase_customer_pricing.sql (commit f1ec279634b1155c305aee855076c7e2f6735dd5). It adds get_selbu_public_premium_showcase_products(integer), returning customer_price and original_customer_price only; revokes browser-role execution from the legacy seller-price function and grants that legacy function to service_role; grants public access only to the narrow wrapper. The wrapper uses the existing customer-only pricing RPC and an empty search_path.
- Updated src/components/seller/PremiumShowcase.tsx (commit fa2f1f0a5777d4a31b8ff94637fe0419578cd479) to use the narrow public RPC and no longer load or retain the seller-side price field.
- Added regression coverage in tests/selbu-database-security-migration.test.mjs (commit f3e5d02bf48fcf926c0c6babd5bc20131cc900ce) asserting the SQL role boundary, public result contract and caller migration.
- CI run 51294370182 for f3e5d02 is pending; no pass is claimed. The latest GitHub CI lookup returned the run but its jobs were not yet available.
- Production was rechecked read-only after implementation and still has the legacy get_premium_showcase_products and get_selbu_product_customer_prices executable by anon/authenticated. This is expected because no Production migration has been applied. The new narrow wrappers do not yet exist in Production. Therefore the exposure is IMPLEMENTED in branch source but NOT VERIFIED or remediated in Production.
- No Production DDL, customer data changes, financial actions, or deployment were performed. Phase 1 and Phase 2 remain IN PROGRESS; PR #26 remains untouched.

## 14. Execution Order 007 — remote implementation and CI evidence (2026-12-23)

**Repository and execution environment**
- GitHub branch ref was read directly from the Git refs API. Verified branch HEAD at the start of Order 007: `be95e47fb8fbead881db7791afade8ef48f8b15e`.
- GitHub Actions is an available disposable Linux checkout and test environment; workflow run `51294451525` checked out exactly `be95e47fb8fbead881db7791afade8ef48f8b15e` on `work/selbu-2027-execution-phase1`.
- A read-only inventory of the linked Vercel project's named sandboxes returned none. No new billable sandbox was created. GitHub Contents API supports remote branch edits; no Windows working tree was accessed and no local working-tree status can be claimed.
- PR #26 was re-read: OPEN, DRAFT, UNMERGED. No PR mutation was performed.

**Actual implementation changes in Order 007**
- `0718a8724f16fd7ae567025f84b9870cd8b61294` — added the customer-facing `customer_price` and `original_customer_price` fields to the `PremiumShowcaseProduct` TypeScript type. This addresses the exact TypeScript error reported by CI at PremiumShowcase.tsx line 341.
- `ba781a24d208940a01c9f8b57ec86db40db7ba0d` — corrected the public-pricing caller regression test. The generic product-pricing RPC assertion now covers SEO and AI callers; Premium Showcase is separately asserted to use `get_selbu_public_premium_showcase_products` and not the legacy RPC.
- Both changes were applied with GitHub's contents API using the fetched current blob SHA for each file. No force push, reset, clean, stash, or file deletion was used.

**CI evidence for the pre-fix revision**
- Workflow run `51294451525`, head SHA `be95e47fb8fbead881db7791afade8ef48f8b15e`, conclusion FAILURE.
- Quality job `158453679872`: unit tests 164 passed / 1 failed; ESLint passed; TypeScript failed with TS2339 because `PremiumShowcaseProduct.customer_price` was missing; production build compiled then failed at the same TypeScript check.
- The single unit-test failure was `public pricing callers use the narrow customer-price RPC`: its assertion incorrectly expected Premium Showcase to call the generic public product-pricing RPC, although the component uses the separate public Premium Showcase RPC.
- Browser E2E job `158453679193`: build failed at the same TS2339 error; browser test step was skipped. No E2E pass is claimed.
- Migration replay job `158453679846`: failed at the required baseline-presence guard because `supabase/migrations/20261209110000_selbu_market_schema_baseline.sql` is absent. Supabase start and migration replay were skipped. No replay pass is claimed.
- After the two corrective commits, a direct branch-ref read returned `ba781a24d208940a01c9f8b57ec86db40db7ba0d` as the new branch HEAD. The workflow-run lookup for this new SHA returned no runs at the time checked; therefore the corrective changes are IMPLEMENTED — NOT YET VERIFIED by CI. No tests were executed locally in this chat environment.

**Security and implementation status**
- Public product search and Premium Showcase customer-only RPC wrappers remain implemented in branch source, but are not Production-remediated: no Production migration was applied.
- Guest AI rate limiting remains process-local and trusts forwarded-IP headers in the current route. No durable distributed atomic rate-limit store or trusted-proxy guarantee was found in the repository dependencies or connected tools during this execution. Vercel Edge Config is available as a key-value facility but is not by itself an atomic counter/TTL limiter; no unsuitable substitute was introduced.
- No live database DDL, production deployment, payment, refund, payout, or customer-data operation was performed.
- No new financial integrity safeguards were implemented or verified in this order.

**Phase gates and next task**
- Phase 1: IN PROGRESS. Mandatory acceptance inventory and full CI verification remain open; no closure is claimed.
- Phase 2: IN PROGRESS. Public pricing hardening is implemented in branch source but requires passing tests, migration replay, and separately authorized Production rollout; distributed guest rate limiting, RPC ACL/ownership verification, and order/financial adversarial tests remain open.
- Phase 3: NOT STARTED.
- Next task: obtain a passing CI run on `ba781a24d208940a01c9f8b57ec86db40db7ba0d`; then continue with an atomic distributed guest limiter only after selecting a supported, authenticated backend and defining trusted client-IP provenance. Continue the migration baseline/replay work only from a legitimate schema-only export and disposable database.

## 15. Execution Order 008 — CI reconciliation and security recheck (2026-12-23)

**Exact branch / PR evidence**
- GitHub Actions run `51312526678` checked out exact branch `work/selbu-2027-execution-phase1` at `6600e98efb3ba7a8c7f4deeb3bc34165a64eae01` (verified from run metadata and checkout log).
- At the end of this reconciliation, branch HEAD remains `6600e98efb3ba7a8c7f4deeb3bc34165a64eae01`.
- PR #26 rechecked: state OPEN, draft=true, merged=false. No PR state change.
- The historical HEAD values in earlier sections are point-in-time snapshots, not the current branch tip.

**Run 51312526678 outcomes**
- Overall conclusion: FAILURE because the database-migrations job failed its mandatory baseline-presence guard.
- Quality job `158515280170`: SUCCESS. Unit tests 165 passed / 0 failed; ESLint passed; TypeScript passed; Next.js production build passed. Dependency audit report step completed successfully (it is an informational report step, not a zero-vulnerability assertion).
- Browser E2E job `158515280627`: SUCCESS. Chromium responsive/public-auth UI tests ran and passed; Playwright artifacts uploaded (artifact ID `17653911776`). This is not authenticated buyer/seller transaction E2E.
- Database job `158515279618`: FAILURE at step 3, exact error: required reviewed schema-only baseline `supabase/migrations/20261209110000_selbu_market_schema_baseline.sql` is missing. Node setup, dependency install, Supabase CLI verification, disposable Supabase startup and migration replay were skipped. Cleanup ran. This is a blocked migration replay, not a database migration failure after execution.
- No cancelled jobs were returned. No test result is inferred from skipped steps.

**New live Production read-only evidence (no writes)**
- Supabase `list_migrations` still returns 11 migration history entries.
- Direct catalog query confirmed live Production grants have not received the branch hardening: `get_selbu_product_customer_prices(bigint[])` remains SECURITY DEFINER, owner postgres, `search_path=""`, with anon_exec=true and auth_exec=true; `get_premium_showcase_products(integer)` remains SECURITY DEFINER, owner postgres, `search_path=public, pg_temp`, anon_exec=true and auth_exec=true; `selbu_ai_rate_limit_v1(integer,integer)` remains SECURITY DEFINER, owner postgres, `search_path=""`, anon_exec=true and auth_exec=true.
- Live `selbu_ai_rate_limit_v1` body uses `coalesce(auth.uid()::text, 'anonymous')` as actor. Thus all unauthenticated direct callers share one database bucket. Its atomic upsert/window reset is account-safe for authenticated users but is not a per-guest distributed limiter.
- The branch migration `20261223120000_public_search_pricing_and_ai_rate_limit_hardening.sql` revokes anon/PUBLIC access to the legacy search RPCs and the old AI rate-limit function and adds public search wrappers. The branch migration `20261223051126_public_product_customer_prices.sql` restricts the seller-price helper to service_role and exposes a narrow customer-only wrapper. These are branch-source changes only; Production ACLs remain exposed until a separately approved migration is applied.
- The live pricing function grants evidence means pricing RPC confidentiality is NOT fixed in Production. No Production DDL was executed.

**Distributed guest limiter design gate**
- Branch `src/app/api/ai/chat/route.ts` still uses a process-local Map for guests and reads `x-forwarded-for` / `x-real-ip`. This is not distributed and does not establish trusted proxy provenance.
- Existing database RPC uses one shared anonymous bucket. Do not simply pass a client-supplied IP into a SECURITY DEFINER RPC or expose a caller-chosen key; that would allow quota spoofing/eviction.
- No rate-limit-specific table other than `public.selbu_ai_rate_limits` was found in the inspected live schema. No distributed guest limiter was implemented or claimed complete in Order 008. Correct next design requires a server-only authenticated RPC caller with a trusted edge-provided client address (or a keyed server HMAC), an atomic upsert and bounded retention; service-role credentials must remain server-only. Verify Vercel/Supabase proxy header provenance before relying on an IP header.

**Database baseline**
- Repository runbook `supabase/LOCAL_DATABASE_SETUP.md` and helper `scripts/export-selbu-schema-baseline.ps1` describe a schema-only CLI export from project `ecnpqfythyiynptxjjuz`; the helper writes the expected baseline and refuses overwrite. The CI checkout has no baseline.
- Supabase SQL connector supports read-only catalog inspection, but does not provide a schema dump artifact or write an exported SQL file into GitHub. No existing baseline artifact was found in the branch tree. No schema was fabricated.
- Production migration history and repository active migration files remain unreconciled. Replay remains blocked until a genuine reviewed schema-only baseline is obtained and committed.

**Order and financial security**
- Existing source/tests and live catalog evidence were inspected, but Order 008 did not execute disposable buyer/seller integration workflows or concurrency/financial adversarial tests. No new order, payment, refund, wallet, or payout code was changed. No money movement or Production write occurred.
- Phase 1 remains IN PROGRESS; Phase 2 remains IN PROGRESS. No phase acceptance criterion is newly closed by this Order 008 reconciliation. Phase 3 NOT STARTED.

**Next engineering task**
1. Implement guest limiting only after trusted client-IP provenance and a server-only atomic backend caller are established; add multi-instance/concurrency tests.
2. Recheck all pricing caller paths and migration SQL in a disposable database once the genuine schema baseline exists.
3. Obtain the schema-only export through the documented authorized Supabase CLI workflow, review it, and allow the CI disposable replay job to run.
4. Add authenticated order/payment/delivery/refund/wallet/payout integration tests against disposable fixtures; keep all real money movement disabled.

