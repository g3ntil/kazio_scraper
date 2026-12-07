param([string]$NodePath = 'node.exe')

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
$logDirectory = Join-Path (Get-Location) 'output'
New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
$logFile = Join-Path $logDirectory 'daily-digest.log'
Add-Content -LiteralPath $logFile -Value "`n$(Get-Date -Format o) Windows scheduled run"
$ErrorActionPreference = 'Continue'
& $NodePath scripts/daily-digest.mjs --scheduled >> $logFile 2>&1
exit $LASTEXITCODE
