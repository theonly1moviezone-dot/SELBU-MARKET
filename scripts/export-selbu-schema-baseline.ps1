# Export a schema-only snapshot from the linked SELBU Supabase project.
# Uses the project's Supabase CLI through npm exec; no global CLI install required.
# The output path matches the baseline expected by GitHub Actions.
# Does NOT export table rows and does NOT write to remote migration history.
# Run from the repository root in PowerShell after confirming the linked project.

$ErrorActionPreference = "Stop"

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
Set-Location $RepoRoot

$SupabaseConfig = Join-Path $RepoRoot "supabase\config.toml"
if (-not (Test-Path $SupabaseConfig)) {
  throw "supabase/config.toml is missing. This script expects an initialized Supabase project."
}

$BaselinePath = Join-Path $RepoRoot "supabase\migrations\20261209110000_selbu_market_schema_baseline.sql"

if (Test-Path $BaselinePath) {
  throw "Refusing to overwrite existing baseline: $BaselinePath"
}

$Npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $Npm) {
  throw "npm.cmd was not found. Add the Node.js installation folder to PATH, then reopen PowerShell."
}

Write-Host "Confirm the linked project is SELBU MARKET (ecnpqfythyiynptxjjuz)." -ForegroundColor Yellow
Write-Host "Export: public schema only; no table rows or transaction data."
Write-Host "Output: $BaselinePath"

# Supabase CLI db dump is schema-only by default. Restrict the snapshot to
# the public application schema used by the migration replay workflow.
# Unlike db pull, this does not add a baseline to remote migration history.
& npm.cmd exec supabase -- db dump --linked --schema public -f $BaselinePath
if ($LASTEXITCODE -ne 0) {
  if (Test-Path $BaselinePath) { Remove-Item $BaselinePath -Force }
  throw "Schema export failed (exit code $LASTEXITCODE). Do not use db pull as a workaround."
}

if (-not (Test-Path $BaselinePath) -or (Get-Item $BaselinePath).Length -lt 100) {
  throw "The schema dump is missing or unexpectedly small. Treat the export as invalid."
}

$Hash = (Get-FileHash -Algorithm SHA256 $BaselinePath).Hash
Write-Host "Schema-only export created." -ForegroundColor Green
Write-Host "SHA256: $Hash"
Write-Host "Keep this file private until reviewed; schema SQL may expose internal function and policy definitions."
Write-Host "Do NOT run db push, db reset --linked, or apply this file to Production."
