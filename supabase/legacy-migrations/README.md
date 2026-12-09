# Legacy Supabase migrations

These SQL files are preserved for historical reference. They were authored
during the earlier SELBU build, when much of the application schema was created
through the Supabase dashboard/manual SQL workflow. They are not a complete
bootstrap sequence for an empty PostgreSQL database, and the live project's
empty migration-history table does not prove that each file was recorded as
applied.

They are intentionally outside `supabase/migrations/` so a fresh Supabase Local
database does not try to replay these incremental changes before its original
application schema exists.

The current reproducible migration chain starts with:

`20261209110000_selbu_market_schema_baseline.sql`

That schema-only baseline must be generated from the linked SELBU MARKET project
using the instructions in `supabase/LOCAL_DATABASE_SETUP.md`. The new
migrations dated 2026-12-09 then apply on top of that baseline.

Do not delete these archived files. Do not move them back into the active
migrations directory unless a deliberate migration-history reconciliation has
been reviewed and tested.
