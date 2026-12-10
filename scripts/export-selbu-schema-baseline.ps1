# Export a schema-only snapshot from the linked SELBU Supabase project.
# This uses "supabase db dump" (schema-only by default), NOT "supabase db pull".
# It does not export table rows and does not add a migration-history entry.
# Run from the repository root in PowerShell after "supabase link".

$ErrorActionPreference = "Stop"

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
Set-Location $RepoRoot

$SupabaseConfig = Join-Path $RepoRoot "supabase\config.toml"
if (-not (Test-Path $SupabaseConfig)) {
  throw "supabase/config.toml is missing. Run 'supabase init' from the repository root first, then review the generated config."
}

$BaselinePath = Join-Path $RepoRoot "supabase\schema-baseline\selbu-production-schema-only.sql"
$BaselineDirectory = Split-Path $BaselinePath -Parent
New-Item -ItemType Directory -Force -Path $BaselineDirectory | Out-Null

if (Test-Path $BaselinePath) {
  throw "Refusing to overwrite existing baseline: $BaselinePath"
}

$Supabase = Get-Command supabase -ErrorAction SilentlyContinue
if (-not $Supabase) {
  throw "Supabase CLI was not found. Install it and confirm 'supabase --version' works."
}

Write-Host "Target: linked Supabase project (verify it is SELBU MARKET before continuing)." -ForegroundColor Yellow
Write-Host "Export: schema only; no table rows, no auth users, no transaction data."
Write-Host "Output: $BaselinePath"

# IMPORTANT: db dump defaults to schema-only. Do not add --data-only or --role-only.
# This is read-only against the linked database. It does not apply migrations.
& supabase db dump --linked -f $BaselinePath
if ($LASTEXITCODE -ne 0) {
  if (Test-Path $BaselinePath) { Remove-Item $BaselinePath -Force }
  throw "Schema export failed (exit code $LASTEXITCODE). Do not try db pull as a workaround."
}

if (-not (Test-Path $BaselinePath) -or (Get-Item $BaselinePath).Length -lt 100) {
  throw "The schema dump is missing or unexpectedly small. Treat the export as invalid."
}

$Hash = (Get-FileHash -Algorithm SHA256 $BaselinePath).Hash
Write-Host "Schema-only export created." -ForegroundColor Green
Write-Host "SHA256: $Hash"
Write-Host "Next: inspect the SQL for data statements/secrets, then copy it to the integration workspace for migration reconciliation."
Write-Host "Do NOT run db push, db reset --linked, or apply this file to Production."
