# SELBU MARKET — Execution Control Record

> **Authoritative project status:** live repository, CI, Preview and Supabase evidence only. This file is the single execution ledger; phase reports elsewhere are supporting evidence, not competing status sources.
>
> **Last reconciled:** 2026-12-23  
> **Repository:** `theonly1moviezone-dot/SELBU-MARKET`  
> **Working branch:** `work/selbu-2027-execution-phase1`  
> **Remote branch HEAD at reconciliation:** `198657bc30e7657310e3312625e812266a5cb5eb`  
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
- `rls_enabled_no_policy`: 16 tables. This may be intentional for server-only tables, but each table's grants, function access paths and owner/bypass behavior must be reviewed. Do not add permissive policies merely to silence the warning.
- `anon_security_definer_function_executable`: 13 functions. Review each function body, intended public API status, input validation, output fields, ACL inheritance and call sites; revoke PUBLIC/anon execution where not intentionally public.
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
| Unit tests | Previous audited commit `0922100`: 158 passed; later Terms regression test work has changed the count | Re-run on exact remote HEAD `198657b` |
| ESLint | Passed on `0922100` | Re-run on exact remote HEAD |
| TypeScript | Passed on `0922100` | Re-run on exact remote HEAD |
| Production build | Passed on `0922100` with non-production placeholder Supabase env | Re-run on exact remote HEAD |
| Chromium responsive/public-auth E2E | Passed in GitHub Actions run `51247924519` for `0922100` | Not equivalent to authenticated buyer/seller workflow E2E |
| Database replay | Stopped at baseline-presence guard before DB start | BLOCKED |
| Authenticated order/delivery/refund/payout E2E | Not evidenced | NOT VERIFIED |
| Security Advisor | Live read-only snapshot 2026-12-23 | FINDINGS OPEN |

## 6. Owner-only / external dependencies

1. **Supabase CLI authenticated schema export:** an authorized project-linked CLI session is required to export the real schema-only baseline. Existing helper: `scripts/export-selbu-schema-baseline.ps1`; runbook: `supabase/LOCAL_DATABASE_SETUP.md`. The dump must be reviewed for schema-only content and sensitive function/policy definitions before commit. No password/token should be sent in chat.
2. **Disposable local database runtime:** Docker Desktop/WSL2 or an equivalent disposable PostgreSQL/Supabase environment is required for safe migration replay if the current cloud workspace cannot provide it.
3. **External payment/payout/email/SMS/courier providers:** merchant accounts, verified credentials, signed webhook secrets and provider sandbox access must be authorized by the owner. No real money movement or customer messaging is permitted during tests.
4. **Legal/business settings:** official legal entity, consumer terms/privacy wording, refund/dispute policy and jurisdictional approvals require owner/legal confirmation.
5. **Production release:** domain/SEO production settings, secrets, production migrations, deployment and go-live require separate owner authorization.

## 7. Current execution queue (strict order)

1. Reconcile local workspace with remote without losing dirty/untracked files; do not reset, stash destructively or force-push.
2. Run lint, typecheck, unit tests and a build that does not regenerate/overwrite the user's dirty AI knowledge file, against the exact remote commit where possible.
3. Recover complete phase/feature inventory from GitHub issues, branch/PR history and repository docs; add only evidence-backed requirements to this record.
4. Finish Phase 1 foundation audit and role-by-role authorization/E2E; fix discovered defects in the working branch and verify them.
5. Finish Phase 2 migration baseline/replay and marketplace business workflow integration tests; reconcile the 11 live migration records against 29 active files safely.
6. Complete Customer Care Phase 0–5 and Security Definer 5A.2 as dependencies within the appropriate overall phase gate.
7. Re-run security/performance advisors; resolve high-risk findings with policy-preserving migrations tested in disposable DB.
8. Only after Phase 1 and Phase 2 acceptance gates close, proceed to the next evidenced marketplace phase.

## 8. Change log

- 2026-12-23: Initial authoritative reconciliation record created from GitHub PR #26 metadata, working-branch snapshot, local workspace status, repository migrations/docs, live Supabase migration history/table listing and Security/Performance Advisor snapshots.
- This record does not declare any phase 100% VERIFIED or CLOSED.
