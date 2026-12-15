import React, {useEffect, useState} from 'react';
import {
  CheckCircle2,
  Circle,
  ClipboardCheck,
  Compass,
  Layers,
  RefreshCw,
  Save,
  Wrench,
} from 'lucide-react';
import {ENGINEERING_COMPARISON, MASTER_ROADMAP} from '../data/homearkDefaults';
import type {HomeArkConfigState, VerificationGate, Win32DisplayInfo} from '../types/homeark';
import {Win32DesktopButton} from './Win32DesktopButton';

interface SetupRoadmapViewProps {
  config: HomeArkConfigState;
  isProbing: boolean;
  onUpdateConfig: (updater: (prev: HomeArkConfigState) => HomeArkConfigState) => void;
  onRunProbes: () => void;
  onCreateCheckpoint: (label: string) => void;
  onUpdateGateStatus: (gateId: string, status: VerificationGate['status']) => void;
}

const ARCHITECTURE_DIAGRAM = `┌─────────────────────────────────────────────────────────────────────────┐
│               WINDOWS 11 WORKSTATION (WIN32 ELECTRON APP)               │
│  [NSIS x64 Installer]  [System Tray]  [Always-On-Top Overlay]  [H:\\]   │
│  [Datapad Themes: Data / Imperial / Scout]   [High-DPI Multi-Monitor]   │
├──────────────────────────────┬──────────────────────────────────────────┤
│   A.R.K. (LOCAL CONTEXT)     │     N.O.V.A. (ISOLATED ONLINE CONTEXT)   │
│   • Isolated History Store   │     • Cloud Isolation Switch (ON by def) │
│   • Assistant/Reason/Expert  │     • Explicit Transfer Preview Gate     │
│   • British Voice + PTT/Wake │     • Configurable Daily Budget Cap      │
│   • Emergency Precedence     │     • Separate Voice & Research History  │
└──────────────┬───────────────┴─────────────────────┬────────────────────┘
               │ Local LAN / Tailscale               │ Gated HTTPS Only
               ▼                                     ▼
┌────────────────────────────────────────┐   ┌────────────────────────────┐
│   HOMEARK PRIVATE NODE (192.168.1.210) │   │   EXTERNAL AI (GEMINI 4)   │
│   Tailscale: 100.89.5.69 (.ts.net)     │   │   store: false (0-day)     │
│   • Quadro T2000 + Ollama (Private)    │   │   Google Search Grounding  │
│   • Cockpit :8451 · Open WebUI :8452   │   │   Zero Private Access      │
│   • Howl :8453 · Emergency :8443       │   └────────────────────────────┘
│   • Kiwix · Immich · AdGuard · Restic  │
│   • Shared Windows Drive H: · Vault    │
└────────────────────────────────────────┘`;

export const SetupRoadmapView: React.FC<SetupRoadmapViewProps> = ({
  config,
  isProbing,
  onUpdateConfig,
  onRunProbes,
  onCreateCheckpoint,
  onUpdateGateStatus,
}) => {
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3 | 4>(1);
  const [checkpointSavedBanner, setCheckpointSavedBanner] = useState(false);
  const [win32Displays, setWin32Displays] = useState<Win32DisplayInfo[]>([]);
  const [win32AutoStart, setWin32AutoStart] = useState(false);

  const isWin32Desktop = typeof window !== 'undefined' && Boolean(window.homearkWin32?.isWin32Desktop);

  useEffect(() => {
    if (!isWin32Desktop || !window.homearkWin32) return;
    window.homearkWin32.getDisplays().then(setWin32Displays).catch(() => {});
    window.homearkWin32
      .getAutoStart()
      .then((res) => setWin32AutoStart(res.openAtLogin))
      .catch(() => {});
  }, [isWin32Desktop]);

  const toggleAutoStart = async (next: boolean) => {
    if (!window.homearkWin32) return;
    const res = await window.homearkWin32.setAutoStart(next);
    setWin32AutoStart(res.openAtLogin);
  };

  const probeable = config.services.filter((s) => s.probeable);
  const onlineCount = probeable.filter((s) => s.status === 'online').length;
  const passedCount = config.verificationGates.filter((g) => g.status === 'passed').length;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs hud-muted-text">
          Nontechnical Workstation Wizard · Architecture Reference · Pre-Phase-17 Handover
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold">
          Setup Wizard, Architecture & Master Roadmap
        </h1>
      </div>

      {/* 4-Step Guided Setup Wizard */}
      <section className="datapad-panel p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b hud-border pb-4">
          <div className="flex items-center gap-2">
            <Wrench className="h-4 w-4 hud-primary-text" />
            <h2 className="font-display text-lg font-semibold">
              Windows 11 Win32 Installation & Bridge Wizard
            </h2>
          </div>
          <div className="flex items-center gap-1 border hud-border p-1">
            {([1, 2, 3, 4] as const).map((step) => (
              <button
                key={step}
                type="button"
                onClick={() => setWizardStep(step)}
                className={`px-3 py-1 font-mono text-xs cursor-pointer ${
                  wizardStep === step
                    ? 'bg-white/10 hud-primary-text font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Step {step}
              </button>
            ))}
          </div>
        </div>

        {wizardStep === 1 && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 space-y-3 text-sm text-slate-300">
              <h3 className="font-display text-base font-semibold text-slate-100">
                1. Build & Install HomeArk Command Win32 App (Windows 11 x64)
              </h3>
              <p className="text-xs leading-relaxed">
                HomeArk Command packages as a standalone Win32 x64 desktop application with an NSIS
                installer (<span className="font-mono text-slate-100">HomeArk-Command-Setup-*.exe</span>),
                frameless Datapad window, Windows system tray, always-on-top Desktop Overlay mode,
                multi-monitor DPI support, and direct <span className="font-mono text-slate-100">H:\</span>{' '}
                Explorer integration.
              </p>
              <ol className="list-decimal pl-5 space-y-1.5 text-xs text-slate-200">
                <li>Ensure Node.js 22+ and Tailscale (100.89.5.69) are active on Windows 11.</li>
                <li>
                  Run <span className="font-mono hud-primary-text">.\scripts\build-win32.ps1</span>{' '}
                  in PowerShell to generate the Windows installer in{' '}
                  <span className="font-mono">release\</span>.
                </li>
                <li>
                  Run the installer to create Start Menu & Desktop shortcuts and start the embedded
                  local integration layer on <span className="font-mono">127.0.0.1:3000</span>.
                </li>
              </ol>

              {isWin32Desktop && (
                <div className="border hud-border bg-black/30 p-3.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-emerald-400">
                      Running inside Native Win32 Desktop Shell
                    </span>
                    <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={win32AutoStart}
                        onChange={(e) => toggleAutoStart(e.target.checked)}
                        className="accent-cyan-500"
                      />
                      <span>Start on Windows 11 Login</span>
                    </label>
                  </div>
                  {win32Displays.length > 0 && (
                    <div className="font-mono text-[11px] hud-muted-text">
                      Detected Monitors:{' '}
                      {win32Displays
                        .map(
                          (d) =>
                            `${d.label} (${d.width}x${d.height} @ ${Math.round(d.scaleFactor * 100)}% DPI${
                              d.primary ? ', Primary' : ''
                            })`
                        )
                        .join(' · ')}
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="lg:col-span-4 flex flex-col items-start lg:items-end gap-3">
              {!isWin32Desktop && <Win32DesktopButton />}
              <button
                type="button"
                onClick={() => setWizardStep(2)}
                className="border hud-border px-4 py-2 text-xs font-medium text-slate-200 hover:bg-white/5 cursor-pointer"
              >
                Continue to Step 2
              </button>
            </div>
          </div>
        )}

        {wizardStep === 2 && (
          <div className="space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-100">
              2. Configure Local Ollama, Model Profiles & Offline Speech Bridges
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block hud-muted-text mb-1">Private Ollama Bridge URL</label>
                <input
                  type="text"
                  value={config.ollamaBridgeUrl}
                  onChange={(e) =>
                    onUpdateConfig((prev) => ({...prev, ollamaBridgeUrl: e.target.value}))
                  }
                  className="w-full border hud-border bg-black/50 px-3 py-2 font-mono text-slate-100"
                />
              </div>
              <div>
                <label className="block hud-muted-text mb-1">HomeArk LAN IP</label>
                <input
                  type="text"
                  value={config.homeArkLanIp}
                  onChange={(e) =>
                    onUpdateConfig((prev) => ({...prev, homeArkLanIp: e.target.value}))
                  }
                  className="w-full border hud-border bg-black/50 px-3 py-2 font-mono text-slate-100"
                />
              </div>
              <div>
                <label className="block hud-muted-text mb-1">Tailscale Hostname</label>
                <input
                  type="text"
                  value={config.tailscaleHost}
                  onChange={(e) =>
                    onUpdateConfig((prev) => ({...prev, tailscaleHost: e.target.value}))
                  }
                  className="w-full border hud-border bg-black/50 px-3 py-2 font-mono text-slate-100"
                />
              </div>
              <div>
                <label className="block hud-muted-text mb-1">A.R.K. Assistant Model</label>
                <input
                  type="text"
                  value={config.arkProfiles.assistantModel}
                  onChange={(e) =>
                    onUpdateConfig((prev) => ({
                      ...prev,
                      arkProfiles: {...prev.arkProfiles, assistantModel: e.target.value},
                    }))
                  }
                  className="w-full border hud-border bg-black/50 px-3 py-2 font-mono text-slate-100"
                />
              </div>
              <div>
                <label className="block hud-muted-text mb-1">A.R.K. Reasoning Model</label>
                <input
                  type="text"
                  value={config.arkProfiles.reasoningModel}
                  onChange={(e) =>
                    onUpdateConfig((prev) => ({
                      ...prev,
                      arkProfiles: {...prev.arkProfiles, reasoningModel: e.target.value},
                    }))
                  }
                  className="w-full border hud-border bg-black/50 px-3 py-2 font-mono text-slate-100"
                />
              </div>
              <div>
                <label className="block hud-muted-text mb-1">A.R.K. Expert Model</label>
                <input
                  type="text"
                  value={config.arkProfiles.expertModel}
                  onChange={(e) =>
                    onUpdateConfig((prev) => ({
                      ...prev,
                      arkProfiles: {...prev.arkProfiles, expertModel: e.target.value},
                    }))
                  }
                  className="w-full border hud-border bg-black/50 px-3 py-2 font-mono text-slate-100"
                />
              </div>
              <div>
                <label className="block hud-muted-text mb-1">Local Whisper.cpp Bridge URL</label>
                <input
                  type="text"
                  value={config.voice.whisperBridgeUrl}
                  onChange={(e) =>
                    onUpdateConfig((prev) => ({
                      ...prev,
                      voice: {...prev.voice, whisperBridgeUrl: e.target.value},
                    }))
                  }
                  className="w-full border hud-border bg-black/50 px-3 py-2 font-mono text-slate-100"
                />
              </div>
              <div>
                <label className="block hud-muted-text mb-1">Local Piper TTS Bridge URL</label>
                <input
                  type="text"
                  value={config.voice.piperBridgeUrl}
                  onChange={(e) =>
                    onUpdateConfig((prev) => ({
                      ...prev,
                      voice: {...prev.voice, piperBridgeUrl: e.target.value},
                    }))
                  }
                  className="w-full border hud-border bg-black/50 px-3 py-2 font-mono text-slate-100"
                />
              </div>
              <div>
                <label className="block hud-muted-text mb-1">Wake-Word Phrase</label>
                <input
                  type="text"
                  value={config.voice.wakePhrase}
                  onChange={(e) =>
                    onUpdateConfig((prev) => ({
                      ...prev,
                      voice: {...prev.voice, wakePhrase: e.target.value},
                    }))
                  }
                  className="w-full border hud-border bg-black/50 px-3 py-2 font-mono text-slate-100"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setWizardStep(1)}
                className="border hud-border px-4 py-2 text-xs text-slate-300 hover:bg-white/5 cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => setWizardStep(3)}
                className="datapad-chamfer-sm border hud-border-strong bg-white/5 px-4 py-2 text-xs font-semibold hud-primary-text hover:bg-white/10 cursor-pointer"
              >
                Continue to Step 3
              </button>
            </div>
          </div>
        )}

        {wizardStep === 3 && (
          <div className="space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-100">
              3. Verify Real Connectivity Against Your HomeArk Services
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Execute a live probe across your configured endpoints. When viewing inside a remote
              cloud preview, private LAN/Tailscale services will honestly report Unreachable until
              hosted on your workstation or connected via an approved gateway.
            </p>
            <div className="flex flex-wrap items-center gap-4 border hud-border bg-black/30 p-4">
              <button
                type="button"
                onClick={onRunProbes}
                disabled={isProbing}
                className="datapad-chamfer-sm inline-flex items-center gap-2 border hud-border-strong bg-white/5 px-4 py-2 text-xs font-semibold hud-primary-text hover:bg-white/10 disabled:opacity-40 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isProbing ? 'animate-spin' : ''}`} />
                <span>{isProbing ? 'Running Live Probes...' : 'Run Live Verification'}</span>
              </button>
              <div className="font-mono text-xs text-slate-200">
                Reachable: <span className="text-emerald-400">{onlineCount}</span> /{' '}
                {probeable.length} probeable endpoints
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setWizardStep(2)}
                className="border hud-border px-4 py-2 text-xs text-slate-300 hover:bg-white/5 cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => setWizardStep(4)}
                className="datapad-chamfer-sm border hud-border-strong bg-white/5 px-4 py-2 text-xs font-semibold hud-primary-text hover:bg-white/10 cursor-pointer"
              >
                Continue to Step 4
              </button>
            </div>
          </div>
        )}

        {wizardStep === 4 && (
          <div className="space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-100">
              4. Save Baseline Rollback Checkpoint
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Create a durable local checkpoint of your current endpoints, Datapad theme, model
              tiers, and Cloud Isolation posture so you can revert instantaneously at any time.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  onCreateCheckpoint('Wizard Baseline Checkpoint');
                  onUpdateConfig((prev) => ({...prev, setupCompleted: true}));
                  setCheckpointSavedBanner(true);
                }}
                className="datapad-chamfer-sm inline-flex items-center gap-2 border hud-border-strong bg-white/10 px-4 py-2 text-xs font-semibold hud-primary-text hover:bg-white/15 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Save Baseline Checkpoint & Complete Wizard</span>
              </button>
              {checkpointSavedBanner && (
                <span className="text-xs text-emerald-400">
                  Baseline checkpoint archived in Security & Audit Console.
                </span>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Architecture Diagram & Engineering Approach Comparison */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="datapad-panel xl:col-span-6 p-6 space-y-3">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 hud-primary-text" />
            <h2 className="font-display text-lg font-semibold">System Architecture Diagram</h2>
          </div>
          <pre className="overflow-x-auto border hud-border bg-black/50 p-4 font-mono text-[11px] leading-relaxed text-slate-200">
            {ARCHITECTURE_DIAGRAM}
          </pre>
        </section>

        <section className="datapad-panel xl:col-span-6 p-6 space-y-3">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 hud-primary-text" />
            <h2 className="font-display text-lg font-semibold">
              Windows 11 Desktop Packaging Comparison (Electron vs Tauri vs Native Win32)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b hud-border hud-muted-text">
                  <th className="py-2 pr-3 font-medium">Approach</th>
                  <th className="py-2 pr-3 font-medium">Footprint</th>
                  <th className="py-2 pr-3 font-medium">Offline & Speech</th>
                  <th className="py-2 font-medium">Security & Reuse</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {ENGINEERING_COMPARISON.map((row) => (
                  <tr key={row.approach}>
                    <td className="py-2.5 pr-3 font-medium text-slate-100">{row.approach}</td>
                    <td className="py-2.5 pr-3 text-slate-300">{row.footprint}</td>
                    <td className="py-2.5 pr-3 text-slate-300">{row.offlineSupport}</td>
                    <td className="py-2.5 text-slate-400">{row.securityModel}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Master HomeArk Roadmap (Pre-Phase 17 Placement) */}
      <section className="datapad-panel p-6 space-y-4">
        <div>
          <h2 className="font-display text-lg font-semibold">
            Master HomeArk Roadmap (HomeArk Command Sequenced Before Phase 17 Handover)
          </h2>
          <p className="mt-1 text-xs hud-muted-text">
            Preserves continuity with existing HomeArk infrastructure and Datapad milestones.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          {MASTER_ROADMAP.map((item) => (
            <div key={item.id} className="border hud-border p-4 space-y-2 flex flex-col justify-between">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-semibold hud-primary-text">{item.phase}</span>
                  <span
                    className={`font-mono text-[11px] uppercase ${
                      item.status === 'completed'
                        ? 'text-emerald-400'
                        : item.status === 'in_progress'
                          ? 'text-amber-400'
                          : 'text-slate-400'
                    }`}
                  >
                    {item.status.replace('_', ' ')}
                  </span>
                </div>
                <h3 className="font-display text-sm font-semibold text-slate-100">{item.title}</h3>
                <p className="text-xs leading-relaxed text-slate-400">{item.summary}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 12 Verification Gates Checklist */}
      <section className="datapad-panel p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b hud-border pb-4">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="h-4 w-4 hud-primary-text" />
            <h2 className="font-display text-lg font-semibold">
              Pre-Phase-17 Verification Gates ({passedCount} / {config.verificationGates.length} Passed)
            </h2>
          </div>
          <span className="text-xs hud-muted-text">
            Untested integrations remain explicitly marked Unverified.
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {config.verificationGates.map((gate) => (
            <div
              key={gate.id}
              className="border hud-border p-3.5 flex items-start justify-between gap-3"
            >
              <div className="flex items-start gap-2.5">
                {gate.status === 'passed' ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <Circle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="text-xs font-semibold text-slate-100">{gate.title}</div>
                  <p className="mt-0.5 text-xs text-slate-400 leading-relaxed">{gate.evidence}</p>
                </div>
              </div>
              <select
                aria-label={`Verification status for ${gate.title}`}
                value={gate.status}
                onChange={(e) =>
                  onUpdateGateStatus(gate.id, e.target.value as VerificationGate['status'])
                }
                className="border hud-border bg-black/50 px-2 py-1 text-xs text-slate-200 shrink-0"
              >
                <option value="unverified">Unverified</option>
                <option value="passed">Passed</option>
                <option value="blocked">Blocked</option>
              </select>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
