# Detect and provision portable FFmpeg (ffmpeg/ffprobe) into runtime\ffmpeg.
# A missing toolchain does NOT block startup.
$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'

$Root = Split-Path $PSScriptRoot -Parent
$FfmpegDir = Join-Path $Root 'runtime\ffmpeg'
$BinDir = Join-Path $FfmpegDir 'bin'

function Test-Tool($name) {
  # 1) Project portable bin directory
  $local = Join-Path $BinDir "$name.exe"
  if (Test-Path $local) { return $local }
  # 2) Absolute path configured in .env
  $envFile = Join-Path $Root '.env'
  if (Test-Path $envFile) {
    $key = if ($name -eq 'ffmpeg') { 'FFMPEG_PATH' } else { 'FFPROBE_PATH' }
    $line = Get-Content $envFile -ErrorAction SilentlyContinue | Where-Object { $_ -match "^\s*$key\s*=" } | Select-Object -First 1
    if ($line) {
      $val = ($line -split '=', 2)[1].Trim().Trim('"')
      if ($val -and (Test-Path $val)) { return $val }
    }
  }
  # 3) System PATH
  $cmd = Get-Command $name -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  return $null
}

$ff = Test-Tool 'ffmpeg'
$fp = Test-Tool 'ffprobe'
if ($ff -and $fp) {
  Write-Host "[ffmpeg] Toolchain ready: ffmpeg=$ff ffprobe=$fp"
  exit 0
}

# Neither found: download a portable build into runtime\ffmpeg
$mirrors = @(
  'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip',
  'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip'
)

$tmpZip = Join-Path $env:TEMP 'lan-video-ffmpeg.zip'
$tmpExt = Join-Path $env:TEMP 'lan-video-ffmpeg-ext'
$downloaded = $false

foreach ($url in $mirrors) {
  Write-Host "[ffmpeg] Downloading portable FFmpeg: $url"
  try {
    if (Test-Path $tmpZip) { Remove-Item $tmpZip -Force }
    Invoke-WebRequest -Uri $url -OutFile $tmpZip -TimeoutSec 600
    if ((Get-Item $tmpZip).Length -gt 20MB) { $downloaded = $true; break }
  } catch {
    Write-Host "[ffmpeg] Mirror failed: $($_.Exception.Message)"
  }
}

if (-not $downloaded) {
  Write-Warning "[ffmpeg] Download failed. Video posters/duration/resolution will be unavailable; images still work. Install FFmpeg manually and set FFMPEG_PATH/FFPROBE_PATH in .env."
  exit 0
}

if (Test-Path $tmpExt) { Remove-Item $tmpExt -Recurse -Force }
Expand-Archive -Path $tmpZip -DestinationPath $tmpExt -Force

New-Item -ItemType Directory -Force -Path $BinDir | Out-Null
$ffExe = Get-ChildItem $tmpExt -Recurse -Filter 'ffmpeg.exe' | Select-Object -First 1
if ($ffExe) {
  Copy-Item (Join-Path $ffExe.DirectoryName '*') $BinDir -Recurse -Force
}

Remove-Item $tmpZip -Force -ErrorAction SilentlyContinue
Remove-Item $tmpExt -Recurse -Force -ErrorAction SilentlyContinue

if ((Test-Path (Join-Path $BinDir 'ffmpeg.exe')) -and (Test-Path (Join-Path $BinDir 'ffprobe.exe'))) {
  Write-Host "[ffmpeg] Portable FFmpeg ready at $BinDir"
} else {
  Write-Warning "[ffmpeg] ffmpeg.exe/ffprobe.exe not found after extraction. Video posters/duration will be unavailable."
}
