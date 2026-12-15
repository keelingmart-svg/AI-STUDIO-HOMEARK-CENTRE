# HomeArk Command — Windows 11 Win32 Desktop Build & Operating Manual

## Prerequisites (Windows 11 x64)
- **Node.js 22 LTS** or newer
- **Tailscale** active on your Windows 11 workstation (for `100.89.5.69` / `homeark.taile81a1e.ts.net`) or direct LAN access (`192.168.1.210`)
- Optional mapped network storage drive `H:\`

## Build the Windows 11 Installer (`.exe`)
Open PowerShell in the project folder and run:

```powershell
.\scripts\build-win32.ps1
```

This builds the React HUD (`dist/`), bundles the authenticated local Express integration layer (`dist-server/server.mjs`), and creates the Win32 NSIS installer at:

```text
release\HomeArk-Command-Setup-0.0.0-win32-x64.exe
```

## Run in Local Development (Win32 Window)
1. Terminal 1: `npm run dev`
2. Terminal 2: `npm run electron:dev`

## Security Boundaries
- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`
- Zero arbitrary shell execution in Electron main/preload or Express backend
- External HomeArk service pages open in the isolated default browser with protocol validation (`http:`/`https:` only)
- Cloud Isolation defaults to **Engaged** (all external N.O.V.A. requests blocked until explicitly unlocked)
