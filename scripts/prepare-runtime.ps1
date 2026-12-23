# 首次运行自动下载并解压便携 Node 运行时到 runtime\node
# 仅依赖 PowerShell，不要求目标机器预装 Node。
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$Root = Split-Path $PSScriptRoot -Parent
$Version = '22.23.4'
$NodeDir = Join-Path $Root 'runtime\node'
$ZipName = "node-v$Version-win-x64.zip"
$Inner = "node-v$Version-win-x64"

$nodeExe = Join-Path $NodeDir 'node.exe'
if (Test-Path $nodeExe) {
  Write-Host "[runtime] Node already present: $NodeDir"
  exit 0
}

$mirrors = @(
  "https://registry.npmmirror.com/-/binary/node/v$Version/$ZipName",
  "https://nodejs.org/dist/v$Version/$ZipName"
)

$tmpZip = Join-Path $env:TEMP 'lan-video-node.zip'
$tmpExt = Join-Path $env:TEMP 'lan-video-node-ext'
$downloaded = $false

foreach ($url in $mirrors) {
  Write-Host "[runtime] Downloading Node $Version from $url"
  try {
    if (Test-Path $tmpZip) { Remove-Item $tmpZip -Force }
    Invoke-WebRequest -Uri $url -OutFile $tmpZip -TimeoutSec 300
    if ((Get-Item $tmpZip).Length -gt 10MB) { $downloaded = $true; break }
  } catch {
    Write-Host "[runtime] Mirror failed: $($_.Exception.Message)"
  }
}

if (-not $downloaded) {
  Write-Error "[runtime] Failed to download Node.js. Please check the network and retry."
  exit 1
}

if (Test-Path $tmpExt) { Remove-Item $tmpExt -Recurse -Force }
Expand-Archive -Path $tmpZip -DestinationPath $tmpExt -Force

New-Item -ItemType Directory -Force -Path $NodeDir | Out-Null
$src = Join-Path $tmpExt $Inner
Copy-Item -Path (Join-Path $src '*') -Destination $NodeDir -Recurse -Force

Remove-Item $tmpZip -Force -ErrorAction SilentlyContinue
Remove-Item $tmpExt -Recurse -Force -ErrorAction SilentlyContinue

if (-not (Test-Path $nodeExe)) {
  Write-Error '[runtime] node.exe missing after extraction.'
  exit 1
}

& $nodeExe -v
Write-Host "[runtime] Ready at $NodeDir"
