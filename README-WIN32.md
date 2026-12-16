# HomeArk Command v1.4.0 — Windows 11 x64 Desktop Build & Verification

HomeArk Command is a standalone Windows 11 x64 WinForms / WebView2 desktop application backed by a private loopback Node.js service (`127.0.0.1:46321`). No hosted website or browser deployment is used.

## Prerequisites on Windows 11 x64

- **Node.js 20+ (x64)** installed and on `PATH`
- **Microsoft Edge WebView2 Runtime** (pre-installed on Windows 11)
- **.NET Framework 4.x `csc.exe`** (pre-installed on Windows 11 at `%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe`)
- **Windows OpenSSH (`ssh.exe`)** configured with your restricted key at `%USERPROFILE%\.ssh\homeark_ed25519` and known host alias `192.168.1.210` for `mart@100.89.5.69`
- **Tailscale** connected to `homeark.taile81a1e.ts.net` (`100.89.5.69`)
- **HomeArk071 local voice runtime** (optional, auto-discovered under `Documents\Codex\2026-12-12\new-chat\HomeArk071`)

## Build & Smoke Test (One Command)

Open PowerShell in the project root and run:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\build-win32.ps1 -SmokeTest
```

This script:
1. Builds the Vite frontend (`dist/`) and bundles `server.ts` into `dist-desktop/desktop.cjs`.
2. Downloads/caches `Microsoft.Web.WebView2` NuGet libraries (or accepts `-WebView2PackageDir <path>` for offline builds).
3. Compiles the unified `desktop/Host.cs` (primary HUD + embedded `HowlPane`) into `HomeArkCommand.exe` with PerMonitorV2 high-DPI awareness.
4. Packages `HomeArkCommand.exe`, `node.exe`, `desktop.cjs`, `bridge.js`, `meter.py`, `dist/`, WebView2 DLLs, and `THIRD-PARTY-NOTICES.txt` into `release\HomeArkCommand-win32-x64\`.
5. Runs an isolated smoke test on port `47593` without touching your saved `%LOCALAPPDATA%\HomeArkCommandAIStudio` profiles.

## Running HomeArk Command

Launch:

```powershell
.\release\HomeArkCommand-win32-x64\HomeArkCommand.exe
```

Existing WebView2 settings and Howl sign-in sessions stored in `%LOCALAPPDATA%\HomeArkCommandAIStudio` are preserved automatically.

## Security & Privacy Architecture

- **Loopback-only backend**: Binds strictly to `127.0.0.1:46321` with a per-launch random `X-HomeArk-Desktop` header token injected only for `http://127.0.0.1:46321/api/*` (never sent to Howl or external origins).
- **Private A.R.K. SSH bridge**: Uses your existing Windows OpenSSH client with `IdentitiesOnly=yes`, `BatchMode=yes`, `StrictHostKeyChecking=yes`, and fixed remote owner bridge command. Never exposes Ollama port `11434`.
- **Cloud Isolation by default**: N.O.V.A. is locked off (`HTTP 403`) on every boot until explicitly authorised. Optional `GEMINI_API_KEY` is read server-side from environment variables only.
- **Embedded Howl microphone priority**: Howl runs in an isolated WebView2 profile (`HowlWebView`) locked to `https://homeark.taile81a1e.ts.net:8453`, keeps calls alive across tabs, and reserves the microphone over local A.R.K. dictation automatically.

## Local Windows 11 Verification Checklist

After launching `HomeArkCommand.exe` on your Windows PC, verify:
- [ ] Startup connection check reaches Emergency Centre (`:8443`), Cockpit (`:8451`), Open WebUI (`:8452`), and Howl (`:8453`) over Tailscale, and shows honest status for remaining saved defaults.
- [ ] A.R.K. `chat`, `wiki` (with article title), `kit`, and `water` modes stream replies and citations through `mart@100.89.5.69`, and **Stop** aborts immediately.
- [ ] A.R.K. voice defaults to **Daniel** (`autoSpeakReplies` off), Parakeet/Whisper dictation responds with live hologram listening kinematics, and metered Daniel playback drives the hologram in sync with speech.
- [ ] Howl embeds directly in the **Howl** tab, preserves calls across tab switches, and pauses A.R.K. mic capture during calls.
- [ ] `Open H:\` opens Windows Explorer (or shows `"Drive unavailable"` with Retry when disconnected).
- [ ] Settings toggles Windows startup, lists real display DPI scaling (including 130%), launches `British voice trial` if installed, and loads on-demand HomeArk host metrics.
