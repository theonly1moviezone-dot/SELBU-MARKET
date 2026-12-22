# SELBU MARKET platform quality assessment

## Scope and state

This review starts from PR #26 at e80dc14. The branch remains open and in draft.
The work is a first stability and AI security phase. It does not establish
production readiness or replace a complete end-to-end review.

## Module assessment

| Module | Status | Evidence and limits |
| --- | --- | --- |
| Account access and PIN recovery | Not verified end to end | Server-side access context, PIN validation, hashing and reset grants exist. Live identity providers and full database replay remain unverified. |
| Buyer cart and checkout | Partially implemented | Account cart persistence and checkout RPCs exist. Archived SQL uses price snapshots and idempotency; live concurrency and current schema remain unverified. |
| Seller and inventory | Partially implemented | Seller approval checks and product write guards exist. Real inventory races require a disposable database. |
| Payments and wallet | External dependency blocked | The provider registry lists institutions. Listing a provider does not establish a working payment integration. Provider sandbox and reconciliation evidence are still required. |
| Commission and Premium | Not verified | Pricing RPCs read numeric commission tiers. Archived Premium SQL specifies TSh 75,000 and a 12-item default. Live tier boundaries, subscription confirmation and limits need database verification. |
| Delivery and tracking | Partially implemented | Invitation, assignment, buyer PIN and privacy guards are present. Real concurrent and provider-backed tests remain outstanding. |
| Administration and support | Partially implemented | Server access context, staff MFA checks and support permission migrations exist. Live policy and grant verification requires the reviewed schema. |
| SEO and responsive UI | Working but needs improvement | Existing metadata, sitemap and responsive browser tests cover public journeys. Full accessibility and authenticated device testing remain outstanding. |
| SELBU AI | Working but needs improvement | Groq streaming, scoped read-only tools and role-specific knowledge exist. Live provider quality and multilingual evaluation remain unverified. |

## Changes in this phase

- Corrected the six existing ESLint errors in delivery, login and seller
  assignment components. Added the missing router dependency in payment
  settings. The login return path rejects backslashes and control characters.
- Retained one preceding user question for recognized English and Swahili
  follow-ups. New requests do not receive unrelated history. Prior text cannot
  supply identity, permissions or database results.
- Validate tool arguments on the server, restrict execution to the tools
  available to the verified session, and cap streamed calls and argument sizes.
  Database context is passed as untrusted user data.
- Fail closed when the shared AI rate-limit RPC fails before calling Groq.
  The RPC is defined in the archived pricing migration. Its presence in the
  deployed schema must be verified before enabling this change in an environment.
- Make knowledge generation deterministic and omit unrelated retrieval
  entries. The generated index contains interface text, not proof of live
  database state.

## Boundaries and remaining work

The assistant currently exposes read-only retrieval and approved navigation.
It cannot publish listings, change prices, approve orders or initiate
payments. Any future write tool needs a separate authorization and explicit
confirmation design. Conversation continuity is limited to the current
browser chat and does not persist across devices.

The reviewed schema-only baseline at
`supabase/migrations/20261209110000_selbu_market_schema_baseline.sql` is
missing. Follow `supabase/LOCAL_DATABASE_SETUP.md` to obtain and review it
from the authorized source, then replay migrations in disposable local
Supabase. Check RLS, grants, functions and transactional races. Never apply
unreviewed migrations to production.

Prioritize payment sandbox verification, commission boundary tests,
inventory concurrency, cross-account RLS checks and authenticated browser
journeys. Live Google, email and Groq tests require configured test providers
and accounts. Broader UX, accessibility, performance measurement,
support workflows and cross-device AI history remain future work.
