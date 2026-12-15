import React from 'react';
import {
  Activity,
  ExternalLink,
  Mic,
  MicOff,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  VolumeX,
} from 'lucide-react';
import type {
  HomeArkConfigState,
  HomeArkService,
  HudSection,
  SystemRuntimeStatus,
} from '../types/homeark';
import {HolographicCore} from './HolographicCore';

interface CommandCentreViewProps {
  config: HomeArkConfigState;
  runtimeStatus: SystemRuntimeStatus | null;
  isProbing: boolean;
  isListening: boolean;
  isSpeaking: boolean;
  audioLevel: number;
  interimTranscript: string;
  onRunProbes: (ids?: string[]) => void;
  onNavigate: (section: HudSection) => void;
  onTogglePushToTalk: () => void;
  onStopSpeaking: () => void;
}

function formatStatusLabel(status: HomeArkService['status']): {text: string; tone: string} {
  switch (status) {
    case 'online':
      return {text: 'Online', tone: 'text-emerald-400'};
    case 'probing':
      return {text: 'Probing', tone: 'text-cyan-300'};
    case 'unreachable':
      return {text: 'Unreachable', tone: 'text-amber-400'};
    case 'blocked':
      return {text: 'Policy Blocked', tone: 'text-rose-400'};
    default:
      return {text: 'Unverified', tone: 'text-slate-400'};
  }
}

export const CommandCentreView: React.FC<CommandCentreViewProps> = ({
  config,
  runtimeStatus,
  isProbing,
  isListening,
  isSpeaking,
  audioLevel,
  interimTranscript,
  onRunProbes,
  onNavigate,
  onTogglePushToTalk,
  onStopSpeaking,
}) => {
  const probeableServices = config.services.filter((s) => s.probeable);
  const onlineCount = probeableServices.filter((s) => s.status === 'online').length;
  const unreachableCount = probeableServices.filter(
    (s) => s.status === 'unreachable' || s.status === 'blocked'
  ).length;
  const unverifiedCount = probeableServices.filter((s) => s.status === 'unverified').length;
  const passedGates = config.verificationGates.filter((g) => g.status === 'passed').length;

  const coreEndpoints = config.services.filter(
    (s) =>
      ['cockpit', 'open-webui', 'howl', 'emergency-centre'].includes(s.id) ||
      (s.probeable && Boolean(s.url))
  );

  const coreState = isListening ? 'listening' : isSpeaking ? 'speaking' : isProbing ? 'thinking' : 'idle';

  return (
    <div className="space-y-6">
      {/* Top Hero Stage: Holographic Presence + Verified Topology */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-stretch">
        <div className="datapad-panel xl:col-span-5 p-6 flex flex-col justify-between gap-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium hud-muted-text">
                Autonomous Resource Keeper · Offline-First Core
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold tracking-tight">
                HomeArk Command Centre
              </h1>
            </div>
            <span className="font-mono text-xs hud-primary-text">
              {config.arkActiveProfile.toUpperCase()}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-6 py-2">
            <HolographicCore
              persona="ark"
              theme={config.theme}
              state={coreState}
              audioLevel={audioLevel}
              size={168}
            />
            <div className="flex-1 space-y-3 text-sm">
              <div className="text-slate-200 leading-relaxed">
                {isListening
                  ? interimTranscript || 'Listening for spoken navigation or A.R.K. directive...'
                  : isSpeaking
                    ? 'A.R.K. voice synthesis active. Click Interrupt or speak to halt.'
                    : 'Standing by. Live telemetry reports verified endpoint probes only—no simulated metrics.'}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onTogglePushToTalk}
                  disabled={config.voice.micKillSwitch || config.howlMicLockActive}
                  className={`datapad-chamfer-sm inline-flex items-center gap-2 border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    isListening
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'hud-border-strong bg-white/5 hud-primary-text hover:bg-white/10'
                  }`}
                >
                  {config.voice.micKillSwitch || config.howlMicLockActive ? (
                    <MicOff className="h-3.5 w-3.5" />
                  ) : (
                    <Mic className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {config.howlMicLockActive
                      ? 'Mic Locked (Howl)'
                      : config.voice.micKillSwitch
                        ? 'Mic Muted'
                        : isListening
                          ? 'Stop Listening'
                          : 'Push to Talk'}
                  </span>
                </button>

                {isSpeaking && (
                  <button
                    type="button"
                    onClick={onStopSpeaking}
                    className="inline-flex items-center gap-1.5 border border-rose-500/50 px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/10 cursor-pointer"
                  >
                    <VolumeX className="h-3.5 w-3.5" />
                    <span>Interrupt</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onNavigate('intelligence')}
                  className="border hud-border px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/5 whitespace-nowrap cursor-pointer"
                >
                  Open Dual AI Deck
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t hud-border pt-3.5 text-xs hud-muted-text">
            <span>
              Voice: {config.voice.wakeWordEnabled ? `Wake "${config.voice.wakePhrase}"` : 'Push-to-Talk'} ·{' '}
              {config.voice.micKillSwitch ? 'Privacy Kill-Switch Active' : 'Mic Armed'}
            </span>
            <span className="font-mono">
              Ollama:{' '}
              {config.ollamaBridgeUrl
                ? config.ollamaBridgeUrl.replace(/^https?:\/\//, '')
                : 'Unconfigured'}
            </span>
          </div>
        </div>

        {/* Right Column: Verified Infrastructure Topology & Cloud Isolation Posture */}
        <div className="datapad-panel xl:col-span-7 p-6 flex flex-col justify-between gap-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium hud-muted-text">
                Verified Infrastructure Topology · Strict No-Simulation Telemetry
              </p>
              <h2 className="mt-1 font-display text-xl font-semibold">
                HomeArk Node & Workstation Link
              </h2>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => onRunProbes()}
                disabled={isProbing}
                className="datapad-chamfer-sm inline-flex items-center gap-2 border hud-border-strong bg-white/5 px-3.5 py-2 text-xs font-semibold hud-primary-text hover:bg-white/10 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isProbing ? 'animate-spin' : ''}`} />
                <span>{isProbing ? 'Probing Endpoints...' : 'Run Live Diagnostics'}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('setup')}
                className="inline-flex items-center gap-1.5 border hud-border px-3 py-2 text-xs font-medium text-slate-300 hover:bg-white/5 whitespace-nowrap cursor-pointer"
              >
                <Sliders className="h-3.5 w-3.5" />
                <span>Setup Wizard</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 border-y hud-border py-4">
            <div>
              <div className="text-xs hud-muted-text">HomeArk LAN Host</div>
              <div className="mt-1 font-mono text-sm font-semibold text-slate-100">
                {config.homeArkLanIp}
              </div>
              <div className="mt-0.5 text-xs hud-muted-text">Ed25519 Restricted SSH</div>
            </div>
            <div>
              <div className="text-xs hud-muted-text">Tailscale Mesh Node</div>
              <div className="mt-1 font-mono text-sm font-semibold text-slate-100">
                {config.tailscaleIp}
              </div>
              <div className="mt-0.5 font-mono text-xs hud-muted-text truncate">
                {config.tailscaleHost}
              </div>
            </div>
            <div>
              <div className="text-xs hud-muted-text">Compute Accelerator</div>
              <div className="mt-1 font-mono text-sm font-semibold text-slate-100">
                {config.gpuHardwareLabel}
              </div>
              <div className="mt-0.5 text-xs hud-muted-text">
                Live GPU telemetry: Awaiting local Cockpit bridge
              </div>
            </div>
            <div>
              <div className="text-xs hud-muted-text">Windows Storage Share</div>
              <div className="mt-1 font-mono text-sm font-semibold text-slate-100">
                Drive {config.windowsStorageDrive}
              </div>
              <div className="mt-0.5 text-xs hud-muted-text">Encrypted HomeArk SMB pool</div>
            </div>
            <div>
              <div className="text-xs hud-muted-text">Integration Runtime</div>
              <div className="mt-1 font-mono text-sm font-semibold text-slate-100">
                {runtimeStatus
                  ? `${runtimeStatus.runtime.platform} · ${runtimeStatus.runtime.nodeVersion}`
                  : 'Inspecting runtime...'}
              </div>
              <div className="mt-0.5 text-xs hud-muted-text">
                {runtimeStatus?.runtime.isWindowsWorkstation
                  ? 'Windows workstation host detected'
                  : 'Cloud preview runtime (private LAN unreachable)'}
              </div>
            </div>
            <div>
              <div className="text-xs hud-muted-text">Cloud Isolation Posture</div>
              <div
                className={`mt-1 flex items-center gap-1.5 text-sm font-semibold ${
                  config.cloudIsolationEngaged ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {config.cloudIsolationEngaged ? (
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                ) : (
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                )}
                <span>{config.cloudIsolationEngaged ? 'Engaged (Local Only)' : 'N.O.V.A. Unlocked'}</span>
              </div>
              <div className="mt-0.5 text-xs hud-muted-text">
                {config.cloudIsolationEngaged
                  ? 'All external AI requests blocked'
                  : 'Transfer preview required for local data'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-300">
            <p className="max-w-2xl leading-relaxed">
              {onlineCount === 0
                ? 'Private LAN (192.168.1.210) and Tailscale (.ts.net) endpoints report Unverified or Unreachable until HomeArk Command is run on your Windows 11 workstation or linked to a reachable HTTPS gateway.'
                : `${onlineCount} of ${probeableServices.length} probeable HomeArk endpoints responded to live verification.`}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('security')}
              className="font-medium hud-primary-text hover:underline whitespace-nowrap cursor-pointer"
            >
              Review Security & Audit Log
            </button>
          </div>
        </div>
      </section>

      {/* Full-Width 4-Column Factual KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="border hud-border hud-surface p-4">
          <div className="text-xs hud-muted-text">Reachable Endpoints</div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl font-semibold text-emerald-400">{onlineCount}</span>
            <span className="font-mono text-xs hud-muted-text">/ {probeableServices.length} probed</span>
          </div>
          <div className="mt-1 text-xs hud-muted-text">Live HTTP verification only</div>
        </div>

        <div className="border hud-border hud-surface p-4">
          <div className="text-xs hud-muted-text">Offline / Unverified</div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl font-semibold text-amber-400">
              {unreachableCount + unverifiedCount}
            </span>
            <span className="font-mono text-xs hud-muted-text">
              ({unreachableCount} offline · {unverifiedCount} idle)
            </span>
          </div>
          <div className="mt-1 text-xs hud-muted-text">Zero simulated fallbacks</div>
        </div>

        <div className="border hud-border hud-surface p-4">
          <div className="text-xs hud-muted-text">N.O.V.A. External Quota</div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl font-semibold text-slate-100">
              {config.novaBudget.requestsToday}
            </span>
            <span className="font-mono text-xs hud-muted-text">
              / {config.novaBudget.dailyRequestLimit} daily cap
            </span>
          </div>
          <div className="mt-1 text-xs hud-muted-text">
            {config.cloudIsolationEngaged ? 'Blocked by Cloud Isolation' : 'Explicitly authorized'}
          </div>
        </div>

        <div className="border hud-border hud-surface p-4">
          <div className="text-xs hud-muted-text">Phase 17 Verification Gates</div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl font-semibold hud-primary-text">{passedGates}</span>
            <span className="font-mono text-xs hud-muted-text">
              / {config.verificationGates.length} passed
            </span>
          </div>
          <div className="mt-1 text-xs hud-muted-text">Strict truth-in-status tracking</div>
        </div>
      </section>

      {/* Core Services Live Probe Matrix */}
      <section className="datapad-panel p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b hud-border">
          <div className="flex items-center gap-2.5">
            <Activity className="h-4 w-4 hud-primary-text" />
            <h2 className="font-display text-lg font-semibold">Core Endpoint Reachability Matrix</h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('services')}
            className="text-xs font-medium hud-primary-text hover:underline cursor-pointer"
          >
            View All {config.services.length} HomeArk Modules
          </button>
        </div>

        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b hud-border text-xs hud-muted-text">
                <th className="py-3 pr-4 font-medium">Service</th>
                <th className="py-3 pr-4 font-medium">Endpoint</th>
                <th className="py-3 pr-4 font-medium">Verified State</th>
                <th className="py-3 pr-4 font-medium text-right">Latency</th>
                <th className="py-3 pr-4 font-medium">Last Probe</th>
                <th className="py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {coreEndpoints.map((svc) => {
                const st = formatStatusLabel(svc.status);
                return (
                  <tr key={svc.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 pr-4">
                      <div className="font-medium text-slate-100">{svc.name}</div>
                      <div className="text-xs hud-muted-text">{svc.localRef}</div>
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs text-slate-300">{svc.url}</td>
                    <td className="py-3 pr-4">
                      <div className={`text-xs font-semibold ${st.tone}`}>
                        {st.text}
                        {svc.httpStatus ? ` (HTTP ${svc.httpStatus})` : ''}
                        {svc.errorCode ? ` · ${svc.errorCode}` : ''}
                      </div>
                      <div className="text-xs hud-muted-text max-w-xs truncate">{svc.detail}</div>
                    </td>
                    <td className="py-3 pr-4 text-right font-mono text-xs text-slate-200">
                      {svc.latencyMs !== null ? `${svc.latencyMs} ms` : '—'}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs hud-muted-text">
                      {svc.checkedAt ? new Date(svc.checkedAt).toLocaleTimeString('en-GB') : 'Not probed'}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onRunProbes([svc.id])}
                          disabled={isProbing}
                          className="border hud-border px-2.5 py-1 text-xs text-slate-200 hover:bg-white/5 disabled:opacity-40 cursor-pointer"
                        >
                          Probe
                        </button>
                        <a
                          href={svc.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 border hud-border px-2.5 py-1 text-xs hud-primary-text hover:bg-white/5"
                        >
                          <span>Open</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
