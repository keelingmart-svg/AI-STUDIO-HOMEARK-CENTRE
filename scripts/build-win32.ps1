<#
.SYNOPSIS
  Builds the HomeArk Command Win32 x64 Windows 11 Installer (.exe)
.DESCRIPTION
  Installs dependencies (including Win32 Electron and electron-builder),
  compiles the React HUD and local Express integration layer, and produces
  the NSIS installer in .\release\HomeArk-Command-Setup-*.exe.
#>

$ErrorActionPreference = "Stop"

Write-Host "=== HomeArk Command — Win32 x64 Build Pipeline ===" -ForegroundColor Cyan

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error "Node.js 22+ is required. Install from https://nodejs.org/ and re-run."
  exit 1
}

Write-Host "[1/4] Installing application dependencies..."
npm install

Write-Host "[2/4] Ensuring Win32 Electron & electron-builder tooling..."
npm install -D electron electron-builder

Write-Host "[3/4] Building HUD frontend and local integration server..."
npm run build
npm run build:server

Write-Host "[4/4] Packaging Windows 11 Win32 NSIS Installer (.exe)..."
npx electron-builder --win --x64 --config electron-builder.yml

Write-Host ""
Write-Host "Build complete. Installer located in .\release\" -ForegroundColor Green
