<#
.SYNOPSIS
  Automated Windows 11 x64 build script for HomeArk Command v1.4.0.
  Builds the React frontend (dist/), bundles desktop.cjs, resolves Microsoft.Web.WebView2,
  compiles the unified C# WinForms/WebView2 host (HomeArkCommand.exe), and packages a
  self-contained release directory under release\HomeArkCommand-win32-x64\.

.PARAMETER OutputDir
  Target release folder. Defaults to .\release\HomeArkCommand-win32-x64.

.PARAMETER WebView2PackageDir
  Optional path to an already-extracted Microsoft.Web.WebView2 NuGet folder (offline build).
  If omitted, the script caches the official NuGet package under .build-cache\webview2.

.PARAMETER SmokeTest
  If supplied, runs HomeArkCommand.exe in automated smoke-test mode (port 47593) after build
  and verifies the PASS report without modifying %LOCALAPPDATA%\HomeArkCommandAIStudio.
#>
[CmdletBinding()]
param(
  [string]$OutputDir = "",
  [string]$WebView2PackageDir = "",
  [switch]$SmokeTest
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
if ([string]::IsNullOrWhiteSpace($OutputDir)) {
  $OutputDir = Join-Path $RepoRoot "release\HomeArkCommand-win32-x64"
}
$CacheDir = Join-Path $RepoRoot ".build-cache"
$WebView2Version = "1.0.2903.40"

Write-Host "=== HomeArk Command v1.4.0 — Windows 11 x64 Build ===" -ForegroundColor Cyan
Write-Host "Repository : $RepoRoot"
Write-Host "Output Dir : $OutputDir"

# 1. Verify prerequisites (Node.js x64 + .NET Framework 4.x csc.exe)
$NodeExe = (Get-Command node.exe -ErrorAction Stop).Source
$NpmCmd = (Get-Command npm.cmd -ErrorAction Stop).Source
$CscExe = Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $CscExe)) {
  throw "64-bit .NET Framework compiler not found at $CscExe."
}
Write-Host "[1/6] Verified Node.js ($NodeExe) and csc.exe ($CscExe)." -ForegroundColor Green

# 2. Install dependencies (if needed) and build frontend + desktop server bundle
Push-Location $RepoRoot
try {
  if (-not (Test-Path (Join-Path $RepoRoot "node_modules"))) {
    Write-Host "[2/6] Installing npm dependencies..." -ForegroundColor Yellow
    & $NpmCmd ci
    if ($LASTEXITCODE -ne 0) { & $NpmCmd install }
    if ($LASTEXITCODE -ne 0) { throw "npm install failed." }
  } else {
    Write-Host "[2/6] Using existing node_modules." -ForegroundColor Green
  }

  Write-Host "[3/6] Building Vite frontend (dist/) and Node desktop bundle (dist-desktop/desktop.cjs)..." -ForegroundColor Yellow
  & $NpmCmd run build
  if ($LASTEXITCODE -ne 0) { throw "Vite frontend build failed." }

  & $NpmCmd run build:desktop
  if ($LASTEXITCODE -ne 0) { throw "esbuild desktop.cjs bundle failed." }
} finally {
  Pop-Location
}

# 3. Resolve Microsoft.Web.WebView2 SDK assemblies + x64 WebView2Loader.dll
if ([string]::IsNullOrWhiteSpace($WebView2PackageDir)) {
  $WebView2PackageDir = Join-Path $CacheDir "Microsoft.Web.WebView2.$WebView2Version"
  if (-not (Test-Path (Join-Path $WebView2PackageDir "lib\net462\Microsoft.Web.WebView2.WinForms.dll"))) {
    Write-Host "[4/6] Downloading Microsoft.Web.WebView2 $WebView2Version from NuGet..." -ForegroundColor Yellow
    New-Item -ItemType Directory -Force -Path $CacheDir | Out-Null
    $NupkgPath = Join-Path $CacheDir "Microsoft.Web.WebView2.$WebView2Version.nupkg"
    $NugetUrl = "https://www.nuget.org/api/v2/package/Microsoft.Web.WebView2/$WebView2Version"
    Invoke-WebRequest -Uri $NugetUrl -OutFile $NupkgPath -UseBasicParsing
    if (Test-Path $WebView2PackageDir) { Remove-Item -Recurse -Force $WebView2PackageDir }
    Expand-Archive -Path $NupkgPath -DestinationPath $WebView2PackageDir -Force
  } else {
    Write-Host "[4/6] Using cached Microsoft.Web.WebView2 $WebView2Version." -ForegroundColor Green
  }
} else {
  Write-Host "[4/6] Using supplied WebView2 package at $WebView2PackageDir." -ForegroundColor Green
}

$WvCoreDll = Join-Path $WebView2PackageDir "lib\net462\Microsoft.Web.WebView2.Core.dll"
$WvWinFormsDll = Join-Path $WebView2PackageDir "lib\net462\Microsoft.Web.WebView2.WinForms.dll"
if (-not (Test-Path $WvCoreDll)) {
  $WvCoreDll = Join-Path $WebView2PackageDir "lib\net45\Microsoft.Web.WebView2.Core.dll"
  $WvWinFormsDll = Join-Path $WebView2PackageDir "lib\net45\Microsoft.Web.WebView2.WinForms.dll"
}
$WvLoaderDll = Join-Path $WebView2PackageDir "runtimes\win-x64\native\WebView2Loader.dll"

foreach ($required in @($WvCoreDll, $WvWinFormsDll, $WvLoaderDll)) {
  if (-not (Test-Path $required)) {
    throw "Required WebView2 file missing: $required"
  }
}

# 4. Stage release directory (never touches %LOCALAPPDATA%\HomeArkCommandAIStudio)
Write-Host "[5/6] Staging standalone release directory and compiling HomeArkCommand.exe..." -ForegroundColor Yellow
if (Test-Path $OutputDir) {
  Remove-Item -Recurse -Force $OutputDir
}
New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null

Copy-Item -Path $NodeExe -Destination (Join-Path $OutputDir "node.exe") -Force
Copy-Item -Path (Join-Path $RepoRoot "dist-desktop\desktop.cjs") -Destination (Join-Path $OutputDir "desktop.cjs") -Force
Copy-Item -Path (Join-Path $RepoRoot "desktop\bridge.js") -Destination (Join-Path $OutputDir "bridge.js") -Force
Copy-Item -Path (Join-Path $RepoRoot "desktop\meter.py") -Destination (Join-Path $OutputDir "meter.py") -Force
Copy-Item -Path (Join-Path $RepoRoot "desktop\THIRD-PARTY-NOTICES.txt") -Destination (Join-Path $OutputDir "THIRD-PARTY-NOTICES.txt") -Force
Copy-Item -Path (Join-Path $RepoRoot "dist") -Destination (Join-Path $OutputDir "dist") -Recurse -Force
Copy-Item -Path $WvCoreDll -Destination (Join-Path $OutputDir "Microsoft.Web.WebView2.Core.dll") -Force
Copy-Item -Path $WvWinFormsDll -Destination (Join-Path $OutputDir "Microsoft.Web.WebView2.WinForms.dll") -Force
Copy-Item -Path $WvLoaderDll -Destination (Join-Path $OutputDir "WebView2Loader.dll") -Force

$HostCs = Join-Path $RepoRoot "desktop\Host.cs"
$Manifest = Join-Path $RepoRoot "desktop\app.manifest"
$OutExe = Join-Path $OutputDir "HomeArkCommand.exe"

$CscArgs = @(
  "/nologo",
  "/target:winexe",
  "/platform:x64",
  "/optimize+",
  "/win32manifest:$Manifest",
  "/out:$OutExe",
  "/reference:System.dll",
  "/reference:System.Core.dll",
  "/reference:System.Drawing.dll",
  "/reference:System.Net.Http.dll",
  "/reference:System.Web.Extensions.dll",
  "/reference:System.Windows.Forms.dll",
  "/reference:$WvCoreDll",
  "/reference:$WvWinFormsDll",
  $HostCs
)

& $CscExe @CscArgs
if ($LASTEXITCODE -ne 0) {
  throw "C# compilation of HomeArkCommand.exe failed."
}

Write-Host "[6/6] Build complete: $OutExe" -ForegroundColor Green
Write-Host "User data and Howl sessions are preserved in %LOCALAPPDATA%\HomeArkCommandAIStudio."

# 5. Optional automated smoke test
if ($SmokeTest) {
  Write-Host "Running automated packaged smoke test (port 47593)..." -ForegroundColor Cyan
  $SmokeDir = Join-Path $CacheDir "smoke-run"
  if (Test-Path $SmokeDir) { Remove-Item -Recurse -Force $SmokeDir }
  New-Item -ItemType Directory -Force -Path $SmokeDir | Out-Null
  $SmokeReport = Join-Path $SmokeDir "smoke-result.txt"

  $env:HOMEARK_DESKTOP_SMOKE_FILE = $SmokeReport
  try {
    $proc = Start-Process -FilePath $OutExe -WorkingDirectory $OutputDir -PassThru
    $exited = $proc.WaitForExit(45000)
    if (-not $exited) {
      $proc.Kill()
      throw "Smoke test timed out after 45 seconds."
    }
  } finally {
    Remove-Item Env:\HOMEARK_DESKTOP_SMOKE_FILE -ErrorAction SilentlyContinue
  }

  if (-not (Test-Path $SmokeReport)) {
    throw "Smoke test exited without writing $SmokeReport."
  }
  $Content = Get-Content -Path $SmokeReport -Raw
  Write-Host $Content
  if (-not $Content.StartsWith("PASS")) {
    throw "Smoke test failed. See output above."
  }
  Write-Host "Smoke test PASSED." -ForegroundColor Green
}
