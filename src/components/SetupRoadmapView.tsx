import React, {useEffect, useState} from 'react';
import {
  Activity,
  HardDrive,
  Monitor,
  RefreshCw,
  Save,
  Volume2,
} from 'lucide-react';
import type {
  HomeArkConfigState,
  HostMetricsSnapshot,
  SystemRuntimeStatus,
  VerificationGate,
  Win32DisplayInfo,
} from '../types/homeark';

interface SetupRoadmapViewProps {
  config: HomeArkConfigState;
  runtimeStatus: SystemRuntimeStatus | null;
  isProbing: boolean;
  onUpdateConfig: (updater: (prev: HomeArkConfigState) => HomeArkConfigState) => void;
  onRunProbes: () => void;
  onCreateCheckpoint: (label: string) => void;
  onUpdateGateStatus: (gateId: string, status: VerificationGate['status']) => void;
  onPlayVoiceSample: () => void;
}

export const SetupRoadmapView: React.FC<SetupRoadmapViewProps> = ({
  config,
  runtimeStatus,
  isProbing,
  onUpdateConfig,
  onRunProbes,
  onCreateCheckpoint,
  onPlayVoiceSample,
}) => {
  const [win32Displays, setWin32Displays] = useState<Win32DisplayInfo[]>([]);
  const [win32AutoStart, setWin32AutoStart] = useState(false);
  const [driveMessage, setDriveMessage] = useState<string | null>(null);
  const [voiceTrialMessage, setVoiceTrialMessage] = useState<string | null>(null);
  const [checkpointSaved, setCheckpointSaved] = useState(false);
  const [metrics, setMetrics] = useState<HostMetricsSnapshot | null>(null);
  const [metricsError, setMetricsError] = useState<string | null>(null);
  const [readingMetrics, setReadingMetrics] = useState(false);

  const isWin32Desktop =
    typeof window !== 'undefined' && Boolean(window.homearkWin32?.isWin32Desktop);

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

  const openDriveH = async () => {
    if (!window.homearkWin32?.isWin32Desktop) {
      setDriveMessage('Requires Windows desktop');
      return;
    }
    const res = await window.homearkWin32.openDriveH();
    setDriveMessage(res.ok ? 'Opened H:\\ in Windows Explorer.' : res.error || 'Drive unavailable');
  };

  const openBritishVoiceTrial = async () => {
    if (!window.homearkWin32?.openVoiceComparison) {
      setVoiceTrialMessage('Requires Windows desktop with the 0.7.1 local voice package installed.');
      return;
    }
    const res = await window.homearkWin32.openVoiceComparison();
    setVoiceTrialMessage(
      res.ok ? 'Opened British voice trial.' : res.error || 'Voice trial unavailable on this PC.'
    );
  };

  const readHostMetricsOnDemand = async () => {
    setReadingMetrics(true);
    setMetricsError(null);
    try {
      const resp = await fetch('/api/system/metrics');
      if (!resp.ok) {
        const err = (await resp.json().catch(() => ({}))) as {error?: string};
        setMetricsError(err.error || `HTTP ${resp.status}`);
        return;
      }
      const data = (await resp.json()) as HostMetricsSnapshot;
      setMetrics(data);
    } catch {
      setMetricsError('Could not read HomeArk host metrics.');
    } finally {
      setReadingMetrics(false);
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <p className="text-xs hud-muted-text">
          Windows Desktop Preferences · Voice Defaults · On-Demand Connection Diagnostics
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold">Settings</h1>
      </div>

      {/* Windows Desktop Integration */}
      <section className="datapad-panel p-5 space-y-4">
        <div className="flex items-center justify-between border-b hud-border pb-3">
          <div className="flex items-center gap-2">
            <Monitor className="h-4 w-4 hud-primary-text" />
            <h2 className="font-display text-base font-semibold">Windows 11 Desktop</h2>
          </div>
          <span className="font-mono text-xs hud-muted-text">
            v{runtimeStatus?.version || '1.4.0'} · {isWin32Desktop ? 'Desktop Host' : 'Requires Windows desktop'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <label className="flex items-center justify-between border hud-border p-3 text-slate-200 cursor-pointer">
            <span>Start HomeArk Command on Windows sign-in</span>
            <input
              type="checkbox"
              checked={win32AutoStart}
              disabled={!isWin32Desktop}
              onChange={(e) => void toggleAutoStart(e.target.checked)}
              className="accent-cyan-500 disabled:opacity-40"
            />
          </label>

          <div className="flex items-center justify-between border hud-border p-3 gap-3">
            <div className="min-w-0">
              <div className="text-slate-200">Mapped Network Storage (H:\)</div>
              {driveMessage && <div className="mt-0.5 text-amber-300">{driveMessage}</div>}
            </div>
            <button
              type="button"
              onClick={() => void openDriveH()}
              className="inline-flex items-center gap-1.5 border hud-border-strong px-2.5 py-1 hud-primary-text hover:bg-white/5 shrink-0 cursor-pointer"
            >
              <HardDrive className="h-3.5 w-3.5" />
              <span>{driveMessage === 'Drive unavailable' ? 'Retry' : 'Open H:\\'}</span>
            </button>
          </div>
        </div>

        {win32Displays.length > 0 && (
          <div className="font-mono text-[11px] hud-muted-text">
            Displays:{' '}
            {win32Displays
              .map(
                (d) =>
                  `${d.label} (${d.width}×${d.height} @ ${Math.round(d.scaleFactor * 100)}%${
                    d.primary ? ', Primary' : ''
                  })`
              )
              .join(' · ')}
          </div>
        )}
      </section>

      {/* Voice Defaults & British Voice Trial */}
      <section className="datapad-panel p-5 space-y-4">
        <div className="flex items-center justify-between border-b hud-border pb-3">
          <div className="flex items-center gap-2">
            <Volume2 className="h-4 w-4 hud-primary-text" />
            <h2 className="font-display text-base font-semibold">A.R.K. Local Voice</h2>
          </div>
          <span className="font-mono text-xs hud-muted-text">
            {runtimeStatus?.capabilities.voiceAvailable ? 'HomeArk071 Ready' : 'Requires Windows desktop'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <label className="block hud-muted-text">
            Default British voice
            <select
              value={config.voice.arkVoiceId ?? 24}
              onChange={(e) =>
                onUpdateConfig((prev) => ({
                  ...prev,
                  voice: {...prev.voice, arkVoiceId: Number(e.target.value)},
                }))
              }
              className="mt-1 w-full border hud-border bg-black/50 px-2.5 py-2 text-slate-100"
            >
              <option value={24}>Daniel (Default)</option>
              <option value={25}>Fable</option>
              <option value={26}>George (Kokoro)</option>
              <option value={27}>Lewis</option>
            </select>
          </label>

          <label className="block hud-muted-text">
            Speech recognition
            <select
              value={config.voice.trialRecognizer || 'listen'}
              onChange={(e) =>
                onUpdateConfig((prev) => ({
                  ...prev,
                  voice: {
                    ...prev.voice,
                    trialRecognizer: e.target.value === 'whisper' ? 'whisper' : 'listen',
                  },
                }))
              }
              className="mt-1 w-full border hud-border bg-black/50 px-2.5 py-2 text-slate-100"
            >
              <option value="listen">Parakeet (Primary)</option>
              <option value="whisper">Whisper (Comparison)</option>
            </select>
          </label>

          <label className="block hud-muted-text">
            Wake phrase
            <input
              type="text"
              value={config.voice.wakePhrase}
              onChange={(e) =>
                onUpdateConfig((prev) => ({
                  ...prev,
                  voice: {...prev.voice, wakePhrase: e.target.value},
                }))
              }
              className="mt-1 w-full border hud-border bg-black/50 px-2.5 py-2 font-mono text-slate-100"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={config.voice.autoSpeakReplies}
                onChange={(e) =>
                  onUpdateConfig((prev) => ({
                    ...prev,
                    voice: {...prev.voice, autoSpeakReplies: e.target.checked},
                  }))
                }
                className="accent-cyan-500"
              />
              <span>Auto-speak A.R.K. replies (off by default)</span>
            </label>

            <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={config.voice.micKillSwitch}
                onChange={(e) =>
                  onUpdateConfig((prev) => ({
                    ...prev,
                    voice: {...prev.voice, micKillSwitch: e.target.checked},
                  }))
                }
                className="accent-rose-500"
              />
              <span>Microphone privacy kill-switch</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onPlayVoiceSample}
              className="border hud-border px-3 py-1.5 text-slate-200 hover:bg-white/5 cursor-pointer"
            >
              Play voice sample
            </button>
            <button
              type="button"
              onClick={() => void openBritishVoiceTrial()}
              className="border hud-border-strong px-3 py-1.5 hud-primary-text hover:bg-white/5 cursor-pointer"
            >
              British voice trial
            </button>
          </div>
        </div>
        {voiceTrialMessage && <p className="text-xs hud-muted-text">{voiceTrialMessage}</p>}
      </section>

      {/* Restore Checkpoint */}
      <section className="datapad-panel p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold">Configuration Restore Point</h2>
          <p className="text-xs hud-muted-text">
            Save a snapshot of your theme, voice, and saved routes. Rollback is available in Security.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {checkpointSaved && <span className="text-xs text-emerald-400">Checkpoint saved</span>}
          <button
            type="button"
            onClick={() => {
              onCreateCheckpoint('Settings Snapshot');
              setCheckpointSaved(true);
            }}
            className="datapad-chamfer-sm inline-flex items-center gap-2 border hud-border-strong bg-white/5 px-4 py-2 text-xs font-semibold hud-primary-text hover:bg-white/10 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            <span>Save Checkpoint</span>
          </button>
        </div>
      </section>

      {/* Collapsed Technical Connection & Diagnostics Section (Section 1 & 4) */}
      <details className="datapad-panel p-5 space-y-4">
        <summary className="cursor-pointer font-display text-sm font-semibold tracking-wide text-slate-200">
          Connection & Troubleshooting Diagnostics
        </summary>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t hud-border pt-4 text-xs font-mono">
          <div>
            <span className="hud-muted-text">HomeArk LAN: </span>
            <span className="text-slate-100">{config.homeArkLanIp}</span>
          </div>
          <div>
            <span className="hud-muted-text">Tailscale: </span>
            <span className="text-slate-100">
              {config.tailscaleIp} · {config.tailscaleHost}
            </span>
          </div>
          <div>
            <span className="hud-muted-text">SSH Account: </span>
            <span className="text-slate-100">mart@100.89.5.69 (HostKeyAlias 192.168.1.210)</span>
          </div>
          <div>
            <span className="hud-muted-text">Local Key Path: </span>
            <span className="text-slate-100">%USERPROFILE%\.ssh\homeark_ed25519</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1 text-xs">
          <button
            type="button"
            onClick={onRunProbes}
            disabled={isProbing}
            className="inline-flex items-center gap-1.5 border hud-border-strong bg-white/5 px-3 py-1.5 hud-primary-text hover:bg-white/10 disabled:opacity-40 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isProbing ? 'animate-spin' : ''}`} />
            <span>{isProbing ? 'Checking Services…' : 'Re-Check All Services'}</span>
          </button>

          <button
            type="button"
            onClick={() => void readHostMetricsOnDemand()}
            disabled={readingMetrics}
            className="inline-flex items-center gap-1.5 border hud-border px-3 py-1.5 text-slate-200 hover:bg-white/5 disabled:opacity-40 cursor-pointer"
          >
            <Activity className="h-3.5 w-3.5 hud-primary-text" />
            <span>{readingMetrics ? 'Reading HomeArk via SSH…' : 'Read Host Metrics (SSH)'}</span>
          </button>
        </div>

        {metricsError && <p className="text-xs text-amber-400">{metricsError}</p>}

        {metrics && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border hud-border bg-black/40 p-3 font-mono text-xs">
            <div>
              <div className="hud-muted-text">CPU</div>
              <div className="text-slate-100 font-semibold">{metrics.cpu}%</div>
            </div>
            <div>
              <div className="hud-muted-text">GPU (T2000)</div>
              <div className="text-slate-100 font-semibold">
                {metrics.gpu !== null ? `${metrics.gpu}%` : 'Unavailable'}
              </div>
            </div>
            <div>
              <div className="hud-muted-text">RAM</div>
              <div className="text-slate-100 font-semibold">{metrics.ram}%</div>
            </div>
            <div>
              <div className="hud-muted-text">Disk /</div>
              <div className="text-slate-100 font-semibold">{metrics.disk}%</div>
            </div>
            <div className="col-span-full text-[11px] hud-muted-text">
              Checked at {new Date(metrics.checkedAt).toLocaleTimeString('en-GB')}
            </div>
          </div>
        )}
      </details>
    </div>
  );
};
