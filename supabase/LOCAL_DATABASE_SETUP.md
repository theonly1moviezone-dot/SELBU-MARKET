# SELBU MARKET — Local Supabase migration testing

This workflow is designed to avoid paying for a Supabase development branch
and to avoid changing the main SELBU MARKET database while new SQL is tested.

## What is active

- `supabase/legacy-migrations/` contains the 29 historical incremental SQL
  scripts. They are retained for reference and are not replayed on a fresh DB.
- `supabase/migrations/` contains the active migrations for account-synced
  cart, Buyer/Seller roles, seller lifecycle, access controls, and marketplace
  safeguards.
- The reviewed schema-only baseline is required before CI can replay the
  active migrations from a fresh local database. Its exact path is
  `supabase/migrations/20261209110000_selbu_market_schema_baseline.sql`.

## Requirements on Windows

1. Install Docker Desktop and start its Linux/WSL2 container engine.
2. Open PowerShell in a separate SELBU worktree or a clean clone. Do not use a
   worktree containing unrelated uncommitted changes.
3. Make sure Node.js 22 is available. On the configured Windows machine, add
   Node to PATH for this PowerShell session:

```powershell
$env:Path = "C:\Users\Varis\nodejs\node-v22.16.0-win-x64;$env:Path"
node --version
npm.cmd --version
```

## Export only the current application schema

Authenticate with the Supabase CLI and link this local checkout to the intended
SELBU project. The link operation selects the target project but does not apply
SQL:

```powershell
npm.cmd ci
npm.cmd exec supabase -- login
npm.cmd exec supabase -- link --project-ref ecnpqfythyiynptxjjuz
```

Then run the repository helper. It exports only the public schema and writes
the exact filename expected by GitHub Actions:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\export-selbu-schema-baseline.ps1
```

The helper runs:

```powershell
npm.cmd exec supabase -- db dump --linked --schema public -f .\supabase\migrations\20261209110000_selbu_market_schema_baseline.sql
```

The dump is schema-only; it does not include table rows or transaction data.
The command does not update remote migration history. The CLI may ask for the
database password in the local terminal. Enter it there; never paste it into
ChatGPT, source code, GitHub files or a commit.

Before committing the generated file, review it and confirm it contains schema
definitions only (tables, functions, triggers, policies, indexes and grants)
and no data inserts/copies. The schema dump can still reveal internal function
source, policies, grants and object names, so treat it as sensitive until
reviewed and sanitized.

Do not use `supabase db pull --remote` for this initial export: the goal is to
create a reviewable schema-only file without changing the main project's
migration-history records.

## Replay locally

After the baseline has been generated and reviewed, ensure Docker Desktop is
running, then execute:

```powershell
npm.cmd exec supabase -- start
npm.cmd exec supabase -- db reset
npm.cmd exec supabase -- migration list
```

`db reset` recreates only the disposable local database. It does not reset
the linked remote project. The CLI applies the schema baseline first, then
the active migrations in timestamp order.

The GitHub Actions workflow has a dedicated disposable-database job. It stays
skipped until the reviewed baseline file is committed at the exact path above.
Once present, CI starts its own temporary Supabase stack, replays the migrations
from an empty database, and stops the stack at the end.

## After a successful local replay

1. Review the migration output and confirm all active migrations applied in
   order without errors.
2. Run `npm.cmd test`, `npm.cmd run lint`, `npx.cmd tsc --noEmit` and
   `npm.cmd run build`.
3. Review the read-only acceptance checks in
   `supabase/validation/combined_release_acceptance.sql`.
4. Only after those results pass should pending live database changes be
   planned. Do not run `supabase db push --remote` or apply migrations to the
   main project without a separately reviewed release/backup plan and explicit
   approval.

## Important boundaries

- No Supabase development branch is required for this workflow.
- The baseline is schema only; no production records are exported.
- The main Supabase database is not altered by local replay.
- The 29 archived migrations remain in Git for traceability.
- Never run `supabase db reset --remote` against the main SELBU project.
