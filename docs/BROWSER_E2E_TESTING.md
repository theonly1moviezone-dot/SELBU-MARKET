# Browser E2E testing (auth-independent)

## Scope and safety

Playwright runs Chromium against a locally built Next.js app. The browser job uses only the reserved loopback Supabase URL `http://127.0.0.1:54321` and an intentionally invalid publishable-key placeholder. No production project URL, credentials, database, Auth users, or provider secrets are used. Requests to the loopback Supabase endpoint are expected to fail closed; tests must not create accounts or attempt OAuth.

The suite currently covers public homepage branding, category cards, footer visibility/navigation, viewport overflow, broken image elements, visible login UI, and the existing unauthenticated `/account` redirect. It does not claim authenticated dashboard coverage or successful login/OAuth.

## Install and run locally

Node.js 22 is used in CI. Install the pinned test runner without changing the application lockfile:

```bash
npm ci
npm install --no-save --package-lock=false @playwright/test@1.58.2
npx playwright install chromium
```

Build/start with isolated local-only environment values:

```powershell
$env:NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321"
$env:NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_ci_invalid_local_only"
$env:GROQ_API_KEY = ""
npm run build
npm run test:e2e
```

The Playwright webServer starts `npm run start` automatically. Never replace the loopback URL with production credentials for this suite.

## Viewports

Chromium projects: 320, 360, 375, 390, 430, 768 (tablet), and 1440 (desktop) CSS pixels. Full-page homepage screenshots are saved under `test-results/`; HTML report and traces are retained by CI.

## Future authenticated E2E

A separate, explicitly isolated Supabase test project is required. Supply only GitHub Actions environment secrets for that test project (not production): `E2E_SUPABASE_URL`, `E2E_SUPABASE_PUBLISHABLE_KEY`, and dedicated disposable test-user credentials for tests that need them. Provider E2E additionally requires provider-specific configuration and callback allowlists. Do not add service-role keys to browser tests. Do not use this public-page CI job for authenticated tests until a separate test-only workflow and data cleanup strategy are reviewed.
