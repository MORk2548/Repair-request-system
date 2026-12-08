# Backs up the cloud database (roles, schema, data) and the ticket photos into <Destination>\<yyyy-MM-dd>, then
# deletes sets older than -KeepWeeks from that folder only. Needs the Supabase CLI signed in and linked to the
# project (README, ขึ้นระบบจริง). The files hold every user and ticket: keep them off this repo.
param(
  [Parameter(Mandatory)] [string] $Destination,
  [int] $KeepWeeks = 8
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
Set-Location $repo

$d = Join-Path $Destination (Get-Date -Format yyyy-MM-dd)
New-Item -ItemType Directory -Force $d | Out-Null

# a native command's failure does not stop PowerShell 5.1, so each exit code is checked
function Invoke-Step([string] $name, [scriptblock] $run) {
  & $run
  if ($LASTEXITCODE -ne 0) { throw "backup step failed: $name (exit $LASTEXITCODE)" }
}

Invoke-Step 'roles' { corepack pnpm exec supabase db dump --remote -f "$d\roles.sql" --role-only }
Invoke-Step 'schema' { corepack pnpm exec supabase db dump --remote -f "$d\schema.sql" }
Invoke-Step 'data' { corepack pnpm exec supabase db dump --remote -f "$d\data.sql" --data-only --use-copy }
# storage cp refuses a destination with a drive letter (C:\...), so it runs inside $d with a relative one
Push-Location $d
try {
  Invoke-Step 'photos' { & "$repo\node_modules\.bin\supabase.cmd" storage cp -r ss:///ticket-photos ticket-photos --remote --experimental --workdir $repo }
} finally { Pop-Location }

# only dated sets this script made, so nothing else in the folder is touched
$cutoff = (Get-Date).AddDays(-7 * $KeepWeeks)
Get-ChildItem $Destination -Directory |
  Where-Object { $_.Name -match '^\d{4}-\d{2}-\d{2}$' -and [datetime]::ParseExact($_.Name, 'yyyy-MM-dd', $null) -lt $cutoff } |
  Remove-Item -Recurse -Force

Write-Output "backup saved to $d"
