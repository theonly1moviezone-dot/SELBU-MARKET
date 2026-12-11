# SELBU MARKET — Owner Inputs and Release Gates

This checklist separates implementation work from information or credentials that only the SELBU owner can supply. Do not put secrets in GitHub, source files, screenshots, or ChatGPT messages.

## Inputs required from the owner

| Input | Why it is needed | Safe handoff |
|---|---|---|
| Confirmed public domain | Canonical URLs, production metadata, sitemap and search indexing | Set `NEXT_PUBLIC_SITE_URL` in the local environment after the domain decision |
| Supabase project URL and publishable key | Local application connection | Add to `.env.local`; never commit it |
| Groq API key and approved model | SELBU AI responses | Add `GROQ_API_KEY` and `GROQ_MODEL` to `.env.local` |
| Official SELBU logo and app icons | Favicon, PWA icons, social previews and brand consistency | Supply original SVG/PNG assets and confirm permitted variants |
| Payment provider selection and merchant onboarding | Real collections, signed callbacks, refunds and payouts | Confirm provider, merchant account and sandbox access; store credentials only in local secrets/environment |
| Payment webhook signing secret | Verify provider callbacks and prevent forged payment confirmations | Configure only in secret storage after provider supplies it |
| Email/SMS provider and sender identity | OTPs, receipts, order updates and support notifications | Confirm provider, sender ID/domain and sandbox credentials |
| Courier/fulfilment partners | Delivery quotes, booking and tracking | Confirm provider contracts, coverage and sandbox/API access |
| Legal business details and policies | Terms, privacy notice, returns/refunds, seller agreement and regional compliance | Supply approved legal wording and company identity |
| Support contact details | Customer Care public contact and escalation | Confirm official email, phone and service hours |
| Final language and country rollout | Locale, currency, tax and country-specific checkout | Approve launch countries, languages and currency rules |
| Database schema baseline | Reproducible local migration replay without modifying production | Owner runs the documented schema-only export locally; database password stays in the local terminal |

## Local setup

1. Copy `.env.example` to `.env.local`.
2. Add the Supabase URL and publishable key from the SELBU Supabase project.
3. Add the Groq key and model only if SELBU AI is enabled locally.
4. Leave `NEXT_PUBLIC_SITE_URL` empty until the public domain is confirmed. The new robots route blocks indexing on local/test builds when this value is absent.
5. Run `npm.cmd ci`, then `npm.cmd test`, `npm.cmd run lint`, `npx.cmd tsc --noEmit`, and `npm.cmd run build` on Windows.

## Database safety gate

The schema-only baseline is intentionally not generated from source code. It must be exported from the actual project and reviewed because the live schema contains objects created outside the current migration history.

Run the export locally using the existing instructions in `supabase/LOCAL_DATABASE_SETUP.md`. Enter the database password only in the local CLI prompt. Never commit database passwords, service-role keys, customer data or production dumps.

Do not run the full migration chain against production until the baseline, migration replay, schema diff and role-based acceptance tests have passed.

## Payment and operations safety gate

Payment provider logos or a provider registry do not constitute a working payment integration. Before enabling live payments, verify initiation, signed webhook validation, idempotency, reconciliation, refunds, ledger entries and seller payouts in provider sandbox tests.

Do not mark orders as paid from a browser redirect or user-uploaded screenshot. Payment state must be confirmed server-side from a verified provider response.

## Not performed by this branch

- No production database migration or configuration was changed.
- No live payment, refund or payout was initiated.
- No provider credentials, legal details, official contact details or brand assets were invented.
- No deployment or domain change was performed.