# SELBU MARKET — Local Supabase migration testing

This workflow is designed to avoid paying for a Supabase development branch and
to avoid changing the main SELBU MARKET database while the new SQL is being
tested.

## What is active

- `supabase/legacy-migrations/` contains the 29 historical incremental SQL
  scripts. They are retained for reference and are not replayed on a fresh DB.
- `supabase/migrations/` contains the 11 new migrations for account-synced cart,
  Buyer/Seller roles, seller lifecycle, account access, seller write guards,
  public listing visibility, cart Realtime and restricted helper-function grants.
- A schema-only baseline is still required before those 11 migrations can be
  replayed locally.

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

The Supabase CLI dump command uses `pg_dump` and, by default, does not include
table data or custom roles. It excludes Supabase-managed schemas such as Auth
and Storage. We only need the existing `public` application schema to create
the baseline.

Authenticate with the Supabase CLI and link this local checkout to the SELBU
project. The link operation selects the target project but does not apply SQL:

```powershell
npm.cmd ci
npm.cmd exec supabase -- login
npm.cmd exec supabase -- link --project-ref ecnpqfythyiynptxjjuz
```

Then export schema only. The CLI may ask for the database password in the local
terminal. Enter it there; never paste it into ChatGPT, source code, GitHub files
or a commit.

```powershell
npm.cmd exec supabase -- db dump --remote --schema public --file supabase/migrations/20261209110000_selbu_market_schema_baseline.sql
```

This is a read/export operation. It must not contain product, buyer, seller,
order, payment, address or other user rows. Before committing the generated
file, review it and confirm it contains schema definitions only (tables,
functions, triggers, policies, indexes and grants) and no data inserts/copies.

Do not use `supabase db pull --remote` for this initial export: the goal here is
to create a reviewable schema-only file without changing the main project's
migration-history records.

## Replay locally

After the baseline file has been generated and reviewed:

```powershell
npm.cmd exec supabase -- start
npm.cmd exec supabase -- db reset
npm.cmd exec supabase -- migration list
```

`db reset` recreates only the disposable local database. It does not reset the
linked remote project. The CLI applies the schema baseline first, then the 11
new active migrations in timestamp order.

The GitHub Actions workflow has a dedicated disposable-database job. It stays
skipped until the reviewed baseline file is committed. Once present, CI starts
its own temporary Supabase stack, replays the migrations from an empty database,
and stops the stack at the end.

## After a successful local replay

1. Review the database migration output and confirm all 11 active migrations
   applied in order.
2. Run `npm.cmd test`, `npm.cmd run lint`, `npx.cmd tsc --noEmit` and
   `npm.cmd run build`.
3. Only after those checks pass should the pending live database changes be
   planned. Do not run `supabase db push --remote` or apply migrations to the
   main project without a separately reviewed release/backup plan and explicit
   approval.

## Important boundaries

- No Supabase development branch is required for this workflow.
- The baseline is schema only; no production records are exported.
- The main Supabase database is not altered by local replay.
- The 29 archived migrations remain in Git for traceability.
- Never run `supabase db reset --remote` against the main SELBU project.
