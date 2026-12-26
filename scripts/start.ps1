# Docker and Kubernetes: Zero to Hero - launcher for Windows.
#
# Normally started through start.bat (double-click) or:
#   start.bat              start the course (downloads or updates it first) and open it
#   start.bat stop         stop it (your progress and files are kept)
#   start.bat update       fetch the newest version and restart
#   start.bat status       is it running?
#   start.bat logs         show the lab's own log (for troubleshooting)
#   start.bat build        build the lab from this folder's source instead of downloading it
#   start.bat reset        delete your progress, files and everything inside the lab
#   start.bat uninstall    remove the course from this computer completely
#
# The only thing you need installed is Docker Desktop. Everything else lives
# inside one container, "the lab", which never touches your own Docker or files.
#
# This file is plain ASCII on purpose: Windows PowerShell 5.1 misreads other
# characters in scripts saved without a byte-order mark.
param(
  [string]$Command = 'start',
  [switch]$SelfTest
)

# Native commands such as docker write progress to stderr. With 'Stop',
# Windows PowerShell 5.1 would treat that as a fatal error, so exit codes are
# checked by hand instead.
$ErrorActionPreference = 'Continue'

$Image = if ($env:ZTH_IMAGE) { $env:ZTH_IMAGE } else { 'ghcr.io/ayoubighissou99/docker-k8s-zero-to-hero:latest' }
$Name = 'zero-to-hero'
$HomeVolume = 'zero-to-hero-home'      # your files and progress
$EngineVolume = 'zero-to-hero-engine'  # images and containers created inside the lab
$Port = if ($env:ZTH_PORT) { [int]$env:ZTH_PORT } else { 4600 }
$Root = Split-Path -Parent $PSScriptRoot

function Say([string]$Text) { Write-Host $Text }
function Step([string]$Text) { Write-Host "==> $Text" -ForegroundColor White }
function Ok([string]$Text) { Write-Host " ok  $Text" -ForegroundColor Green }
function Warn([string]$Text) { Write-Host "  !  $Text" -ForegroundColor Yellow }
function Die([string]$Text) {
  Write-Host ''
  Write-Host "  x  $Text" -ForegroundColor Red
  Write-Host ''
  exit 1
}

# Run docker, hide its output, and report whether it succeeded.
function Test-Docker {
  $null = & docker @args 2>&1
  return ($LASTEXITCODE -eq 0)
}

# Run docker and return its output as one string ('' on failure).
function Get-Docker {
  $out = & docker @args 2>&1 | Out-String
  if ($LASTEXITCODE -ne 0) { return '' }
  return $out.Trim()
}

function Assert-Docker {
  if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    Say ''
    Say 'Docker is not installed yet. It is the one thing this course needs.'
    Say ''
    Say '  Install Docker Desktop for Windows:'
    Say '  https://docs.docker.com/desktop/setup/install/windows-install/'
    Say ''
    Say 'Then start this again.'
    exit 1
  }
  if (-not (Test-Docker info)) {
    $desktop = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
    if (Test-Path $desktop) {
      Step 'Starting Docker Desktop...'
      Start-Process -FilePath $desktop | Out-Null
      for ($i = 0; $i -lt 90; $i++) {
        if (Test-Docker info) { break }
        Start-Sleep -Seconds 2
      }
    }
    if (-not (Test-Docker info)) {
      Die 'Docker is installed but not running. Start Docker Desktop, wait until it says it is running, then start this again.'
    }
  }
  $os = Get-Docker info --format '{{.OSType}}'
  if ($os -eq 'windows') {
    Die 'Docker Desktop is in "Windows containers" mode. Right-click its icon in the system tray, choose "Switch to Linux containers", then start this again.'
  }
}

function Test-Running { return ((Get-Docker inspect -f '{{.State.Running}}' $Name) -eq 'true') }
function Test-Exists { return (Test-Docker inspect $Name) }

function Get-PublishedPort {
  # "docker port" prints for example 127.0.0.1:4600
  $line = (Get-Docker port $Name '4600/tcp') -split "`n" | Select-Object -First 1
  if ($line -and ($line -match ':(\d+)\s*$')) { return [int]$Matches[1] }
  return $Port
}
function Get-Url { return "http://localhost:$(Get-PublishedPort)" }

function Build-Image {
  Step 'Building the lab from source...'
  & docker build -t $Image $Root
  if ($LASTEXITCODE -ne 0) { Die 'The build failed. See the messages above.' }
  Ok 'Built.'
}

function Get-Image {
  Step 'Getting the newest version of the course...'
  & docker pull $Image
  if ($LASTEXITCODE -eq 0) {
    Ok 'Up to date.'
    return
  }
  # Why did it fail? A broken login helper needs a different answer than "offline".
  $why = & docker pull $Image 2>&1 | Out-String
  if ($why -match 'credential') {
    Die 'Docker cannot run its saved-login helper. Open the file .docker\config.json in your user folder, delete the line that starts with "credsStore", and start this again.'
  }
  if (Test-Docker image inspect $Image) {
    Warn 'Could not check for updates (offline?). Using the version already on this computer.'
    return
  }
  if (Test-Path (Join-Path $Root 'Dockerfile')) {
    Warn 'Could not download the ready-made lab. Building it from the source in this folder instead (about 5 minutes, once).'
    Build-Image
  } else {
    Die "Could not download the lab image ($Image). Check your internet connection and try again."
  }
}

function Start-Lab {
  $null = Test-Docker rm -f $Name
  # ZTH_UNLOCK_ALL=1 opens every level without passing exams (teachers, reviewers).
  $extra = @()
  if ($env:ZTH_UNLOCK_ALL -eq '1') { $extra = @('-e', 'ZTH_UNLOCK_ALL=1') }
  for ($try = 0; $try -lt 10; $try++) {
    $p = $Port + $try
    $out = & docker run -d --name $Name --hostname lab --privileged `
      -p "127.0.0.1:${p}:4600" `
      -v "${HomeVolume}:/home/learner" -v "${EngineVolume}:/var/lib/docker" `
      @extra $Image 2>&1 | Out-String
    if ($LASTEXITCODE -eq 0) {
      if ($try -gt 0) { Warn "Port $Port was busy, so the course uses port $p." }
      return
    }
    $null = Test-Docker rm -f $Name
    if ($out -notmatch 'port is already allocated|address already in use|Ports are not available') {
      Die "Could not start the lab: $out"
    }
  }
  Die "Ports $Port to $($Port + 9) are all in use. Choose another one: set ZTH_PORT=5000 and start again."
}

function Wait-Lab {
  Step 'Starting the lab...'
  for ($i = 0; $i -lt 120; $i++) {
    if (-not (Test-Running)) {
      Say ''
      & docker logs --tail 15 $Name
      Die 'The lab stopped while starting. The lines above say why.'
    }
    try {
      $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 -Uri "$(Get-Url)/api/health"
      if ($r.Content -match '"engine":"ready"') {
        Ok 'The lab is ready.'
        return
      }
    } catch {
      # not answering yet
    }
    Start-Sleep -Seconds 1
  }
  Die 'The lab did not become ready in two minutes. Run "start.bat logs" to see what it is doing.'
}

function Open-Window {
  if ($env:ZTH_NO_OPEN -eq '1') { return }
  $url = Get-Url
  # Prefer a dedicated app-style window (no tabs or address bar).
  $roots = @(${env:ProgramFiles(x86)}, $env:ProgramFiles, $env:LOCALAPPDATA) | Where-Object { $_ }
  $browsers = @('Microsoft\Edge\Application\msedge.exe', 'Google\Chrome\Application\chrome.exe')
  foreach ($browser in $browsers) {
    foreach ($folder in $roots) {
      $exe = Join-Path $folder $browser
      if (Test-Path $exe) {
        Start-Process -FilePath $exe -ArgumentList "--app=$url", '--window-size=1500,950' | Out-Null
        return
      }
    }
  }
  Start-Process $url | Out-Null
}

function Show-MemoryHint {
  $mem = Get-Docker info --format '{{.MemTotal}}'
  $bytes = 0
  if ([int64]::TryParse($mem, [ref]$bytes) -and ($bytes -gt 0) -and ($bytes -lt 3500000000)) {
    Warn "Docker has only $([math]::Round($bytes / 1GB, 1)) GB of memory. The Docker levels are fine; the Kubernetes levels want about 4 GB."
    Say '      (Docker Desktop -> Settings -> Resources, or the .wslconfig file when Docker uses WSL 2.)'
  }
}

function Show-Banner {
  Say ''
  Say '  Docker & Kubernetes: Zero to Hero is running.'
  Say ''
  Say "  Open:   $(Get-Url)"
  Say '  Stop:   stop.bat     (your progress and files are kept)'
  Say ''
}

function Invoke-Start {
  Assert-Docker
  if (Test-Running) {
    Ok 'The course is already running.'
  } else {
    Get-Image
    Start-Lab
    Wait-Lab
    Show-MemoryHint
  }
  Show-Banner
  Open-Window
}

function Invoke-Stop {
  Assert-Docker
  if (Test-Exists) {
    Step 'Stopping the lab...'
    $null = Test-Docker stop -t 30 $Name
    $null = Test-Docker rm $Name
    Ok 'Stopped. Your progress and files are kept for next time.'
  } else {
    Ok 'The course is not running.'
  }
}

function Confirm-Action([string]$Question) {
  if ($env:ZTH_YES -eq '1') { return $true }
  $answer = Read-Host "$Question [y/N]"
  if ($answer -match '^(y|yes)$') { return $true }
  Say 'Nothing was changed.'
  return $false
}

if ($SelfTest) {
  # Used by automated tests: proves the script parses and its helpers load.
  Say "self-test ok: image=$Image port=$Port root=$Root"
  exit 0
}

switch ($Command.ToLower()) {
  'start' { Invoke-Start }
  'stop' { Invoke-Stop }
  'restart' { Invoke-Stop; Invoke-Start }
  'update' { Invoke-Stop; Invoke-Start }
  'build' { Assert-Docker; Build-Image; Invoke-Stop; Start-Lab; Wait-Lab; Show-Banner; Open-Window }
  'status' { Assert-Docker; if (Test-Running) { Say "running at $(Get-Url)" } else { Say 'not running' } }
  'open' { Assert-Docker; if (Test-Running) { Open-Window; Say (Get-Url) } else { Die 'The course is not running. Start it with start.bat' } }
  'logs' {
    Assert-Docker
    & docker logs --tail 80 $Name
    Say '--- Docker engine inside the lab ---'
    & docker exec $Name tail -n 30 /var/log/dockerd.log
  }
  'reset' {
    Assert-Docker
    if (Confirm-Action 'This deletes your course progress, your files and everything inside the lab. Continue?') {
      Invoke-Stop
      $null = Test-Docker volume rm $HomeVolume $EngineVolume
      Ok 'Reset. Start again to begin from scratch.'
    }
  }
  'uninstall' {
    Assert-Docker
    if (Confirm-Action 'This removes the course, your progress and your files from this computer. Continue?') {
      Invoke-Stop
      $null = Test-Docker volume rm $HomeVolume $EngineVolume
      $null = Test-Docker rmi $Image
      Ok 'Removed. You can delete this folder too.'
    }
  }
  default { Die "Unknown command '$Command'. Use: start, stop, update, status, logs, build, reset or uninstall." }
}
