# SELBU MARKET

A privacy-first multi-vendor marketplace built with Next.js, React, TypeScript, Tailwind CSS and Supabase.

## Local development

1. Install Node.js 22 or later.
2. Copy `.env.example` to `.env.local` and fill in the Supabase publishable URL/key. Add Groq settings only when using SELBU AI.
3. Install dependencies with `npm ci` (Windows PowerShell: `npm.cmd ci`).
4. Start the app with `npm run dev` (Windows PowerShell: `npm.cmd run dev`).
5. Open `http://localhost:3000`.

## Quality checks

- `npm test` — automated unit and source-contract tests.
- `npm run lint` — ESLint.
- `npx tsc --noEmit` — TypeScript validation.
- `npm run build` — production build.

## Environment and secrets

See `.env.example` and `docs/OWNER_INPUTS_AND_RELEASE_GATES.md`. Never commit `.env.local`, service-role keys, payment secrets, webhook signing secrets or production data.

## SEO and indexing

The app provides canonical metadata, product metadata, Product structured data, `robots.txt`, a dynamic product sitemap and a web app manifest. Search indexing is intentionally disabled until `NEXT_PUBLIC_SITE_URL` is set to the confirmed public domain.

## Database safety

See `supabase/LOCAL_DATABASE_SETUP.md`. A schema-only baseline must be exported from the actual Supabase project and reviewed before fresh-database replay is considered authoritative. Do not run unreviewed migrations against production.

## Deployment

This repository is being maintained local-first. No hosting provider, production domain or deployment target is assumed by this branch.