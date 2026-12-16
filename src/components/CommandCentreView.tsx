import React, {useState} from 'react';
import {
  Activity,
  ChevronRight,
  ExternalLink,
  HardDrive,
  Mic,
  MicOff,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  VolumeX,
  XCircle,
} from 'lucide-react';
import {reserve} from '../hologram/presence';
import type {
  AuditEntry,
  HomeArkConfigState,
  HomeArkService,
  HudSection,
  ProbeProgressState,
  SystemRuntimeStatus,
  VoiceConfig,
} from '../types/homeark';
import {ArkVoiceControls} from './ArkVoiceControls';
import {HolographicCore} from './HolographicCore';

interface CommandCentreViewProps {
  config: HomeArkConfigState;
  runtimeStatus: SystemRuntimeStatus | null;
  auditLog: AuditEntry[];
  isProbing: boolean;
  probeProgress: ProbeProgressState;
  isListening: boolean;
  isSpeaking: boolean;
  audioLevel: number;
  interimTranscript: string;
  playbackError: string | null;
  onRunProbes: (ids?: string[]) => void;
  onCancelProbes: () => void;
  onNavigate: (section: HudSection) => void;
  onTogglePushToTalk: () => void;
  onStopSpeaking: () => void;
  onUpdateVoiceConfig: (change: Partial<VoiceConfig>) => void;
  onPlayVoiceSample: () => void;
  onSendQuickDraft: (text: string) => void;
}

const VOICE_NAMES: Record<number, string> = {
  24: 'Daniel',
  25: 'Fable',
  26: 'George',
  27: 'Lewis',
};

export function formatStatusLabel(status: HomeArkService['status'], errorCode?: string | null): {
  text: string;
  tone: string;
  barClass: string;
} {
  if (errorCode === 'REQUIRES_WINDOWS_DESKTOP') {
    return {text: 'Requires Windows desktop', tone: 'text-slate-300', barClass: 'bg-slate-600'};
  }
  switch (status) {
    case 'online':
      return {text: 'Reachable', tone: 'text-emerald-400', barClass: 'bg-emerald-400'};
    case 'probing':
      return {text: 'Checking…', tone: 'text-cyan-300', barClass: 'bg-cyan-400 animate-pulse'};
    case 'auth_required':
      return {text: 'Sign-in required', tone: 'text-amber-300', barClass: 'bg-amber-400'};
    case 'timeout':
      return {text: 'Timeout', tone: 'text-amber-400', barClass: 'bg-amber-500'};
    case 'tls_error':
      return {text: 'TLS failure', tone: 'text-rose-400', barClass: 'bg-rose-500'};
    case 'server_error':
      return {text: 'Server error', tone: 'text-rose-400', barClass: 'bg-rose-500'};
    case 'unreachable':
      return {text: 'Unreachable', tone: 'text-amber-400', barClass: 'bg-amber-500'};
    case 'blocked':
      return {text: 'Policy blocked', tone: 'text-rose-400', barClass: 'bg-rose-500'};
    default:
      return {text: 'Unchecked', tone: 'text-slate-400', barClass: 'bg-slate-600'};
  }
}

export const CommandCentreView: React.FC<CommandCentreViewProps> = ({
  config,
  runtimeStatus,
  auditLog,
  isProbing,
  probeProgress,
  isListening,
  isSpeaking,
  audioLevel,
  interimTranscript,
  playbackError,
  onRunProbes,
  onCancelProbes,
  onNavigate,
  onTogglePushToTalk,
  onStopSpeaking,
  onUpdateVoiceConfig,
  onPlayVoiceSample,
  onSendQuickDraft,
}) => {
  const howlMicBusy = reserve(React);
  const micReservedByHowl = howlMicBusy || config.howlMicLockActive;
  const [driveStatus, setDriveStatus] = useState<'idle' | 'unavailable' | 'desktop_required'>('idle');
  const [driveError, setDriveError] = useState<string | null>(null);

  const isDesktop = Boolean(
    runtimeStatus?.runtime.isDesktopMode ||
      (typeof window !== 'undefined' && window.homearkWin32?.isWin32Desktop)
  );

  const probeableServices = config.services.filter((s) => s.probeable);
  const onlineCount = probeableServices.filter((s) => s.status === 'online').length;
  const attentionCount = probeableServices.filter((s) =>
    ['unreachable', 'timeout', 'tls_error', 'server_error', 'auth_required', 'blocked'].includes(
      s.status
    )
  ).length;

  const coreFour = config.services.filter((s) =>
    ['emergency-centre', 'cockpit', 'open-webui', 'howl'].includes(s.id)
  );

  // Never animate A.R.K. as thinking when checking services (Section 1)
  const coreState = isListening ? 'listening' : isSpeaking ? 'speaking' : 'idle';
  const activeVoiceName = VOICE_NAMES[config.voice.arkVoiceId ?? 24] || 'Daniel';

  const handleOpenDriveH = async () => {
    if (typeof window === 'undefined' || !window.homearkWin32?.isWin32Desktop) {
      setDriveStatus('desktop_required');
      setDriveError('Requires Windows desktop');
      return;
    }
    const res = await window.homearkWin32.openDriveH();
    if (res.ok) {
      setDriveStatus('idle');
      setDriveError(null);
    } else {
      setDriveStatus('unavailable');
      setDriveError(res.error || 'Drive unavailable');
    }
  };

  return (
    <div className="space-y-4">
      {/* Main 3-Column Cinematic HUD Stage (Screenshot Layout + Datapad Colourways) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* LEFT WING: System Status, Core Modules, & Voice/Bridge Diagnostics */}
        <div className="xl:col-span-4 flex flex-col gap-4 min-w-0">
          {/* Panel L1: SYSTEM STATUS & CORE MODULES */}
          <section className="datapad-panel p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b hud-border pb-3">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-widest hud-muted-text">
                  System Status · Genuine Live Probes
                </p>
                <h1 className="mt-0.5 font-display text-lg font-bold tracking-wide">
                  HomeArk Command Centre
                </h1>
              </div>
              <div className="flex items-center gap-1.5">
                {isProbing ? (
                  <button
                    type="button"
                    onClick={onCancelProbes}
                    className="inline-flex items-center gap-1 border border-amber-500/50 px-2.5 py-1 text-[11px] font-medium text-amber-300 hover:bg-amber-500/10 cursor-pointer"
                  >
                    <XCircle className="h-3 w-3" />
                    <span>Cancel</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onRunProbes()}
                    className="inline-flex items-center gap-1.5 border hud-border-strong bg-white/5 px-2.5 py-1 text-[11px] font-semibold hud-primary-text hover:bg-white/10 cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Retry</span>
                  </button>
                )}
              </div>
            </div>

            {/* Verified Reachable Ratio & Startup Progress */}
            <div className="flex items-end justify-between gap-4">
              <div>
                <div className="flex items-baseline gap-1.5">
                  <span className="font-mono text-3xl font-bold hud-primary-text">
                    {onlineCount}
                  </span>
                  <span className="font-mono text-sm hud-muted-text">
                    / {probeableServices.length}
                  </span>
                </div>
                <div className="mt-0.5 font-mono text-[11px] uppercase tracking-wider text-slate-300">
                  {isProbing
                    ? `Checking ${probeProgress.total} endpoints…`
                    : !isDesktop
                      ? 'Requires Windows desktop'
                      : onlineCount === probeableServices.length && probeableServices.length > 0
                        ? 'All Reachable'
                        : `${attentionCount} offline / attention`}
                </div>
              </div>
              <div className="text-right font-mono text-[11px] hud-muted-text">
                <div>Last Checked</div>
                <div className="text-slate-200">
                  {probeProgress.lastCheckedAt
                    ? new Date(probeProgress.lastCheckedAt).toLocaleTimeString('en-GB')
                    : isProbing
                      ? 'In progress'
                      : 'Pending'}
                </div>
              </div>
            </div>

            {/* Core 4 Verified HomeArk Services List */}
            <div className="space-y-2.5 border-t hud-border pt-3">
              <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider hud-muted-text">
                <span>Core Modules</span>
                <button
                  type="button"
                  onClick={() => onNavigate('services')}
                  className="hud-primary-text hover:underline cursor-pointer"
                >
                  All {config.services.length} →
                </button>
              </div>
              {coreFour.map((svc) => {
                const st = formatStatusLabel(svc.status, svc.errorCode);
                return (
                  <div key={svc.id} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-100 truncate">{svc.name}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`font-mono text-[11px] font-semibold ${st.tone}`}>
                          {st.text}
                          {svc.latencyMs !== null ? ` · ${svc.latencyMs}ms` : ''}
                        </span>
                        {svc.id === 'howl' ? (
                          <button
                            type="button"
                            onClick={() => onNavigate('howl')}
                            className="border hud-border px-1.5 py-0.5 font-mono text-[10px] hud-primary-text hover:bg-white/5 cursor-pointer"
                          >
                            Open
                          </button>
                        ) : (
                          <a
                            href={svc.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="border hud-border px-1.5 py-0.5 font-mono text-[10px] hud-primary-text hover:bg-white/5 inline-flex items-center gap-0.5"
                          >
                            <span>Open</span>
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        )}
                      </div>
                    </div>
                    <div className="h-1 w-full bg-white/5 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${st.barClass}`}
                        style={{
                          width:
                            svc.status === 'online'
                              ? '100%'
                              : svc.status === 'probing'
                                ? '55%'
                                : svc.status === 'auth_required'
                                  ? '65%'
                                  : '18%',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Panel L2: CORE ENDPOINT REACHABILITY MATRIX (Compact Live Table) */}
          <section className="datapad-panel p-5 space-y-3 flex-1">
            <div className="flex items-center justify-between gap-2 border-b hud-border pb-2.5">
              <div className="flex items-center gap-2">
                <Activity className="h-3.5 w-3.5 hud-primary-text" />
                <h2 className="font-display text-sm font-semibold uppercase tracking-wider">
                  Core Endpoint Reachability Matrix
                </h2>
              </div>
              <span className="font-mono text-[10px] hud-muted-text">
                {probeableServices.length} Routes
              </span>
            </div>

            <div className="max-h-56 overflow-y-auto pr-1 divide-y divide-slate-800/70 text-xs">
              {probeableServices.map((svc) => {
                const st = formatStatusLabel(svc.status, svc.errorCode);
                return (
                  <div
                    key={svc.id}
                    className="py-2 flex items-center justify-between gap-2 hover:bg-white/[0.02]"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-100 truncate">{svc.name}</div>
                      <div className={`font-mono text-[10px] truncate ${st.tone}`}>
                        {st.text}
                        {svc.httpStatus ? ` (HTTP ${svc.httpStatus})` : ''}
                        {svc.checkedAt
                          ? ` · ${new Date(svc.checkedAt).toLocaleTimeString('en-GB')}`
                          : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onRunProbes([svc.id])}
                        disabled={isProbing}
                        className="border hud-border px-2 py-0.5 text-[10px] text-slate-200 hover:bg-white/5 disabled:opacity-40 cursor-pointer"
                      >
                        Retry
                      </button>
                      {svc.id === 'howl' ? (
                        <button
                          type="button"
                          onClick={() => onNavigate('howl')}
                          className="border hud-border px-2 py-0.5 text-[10px] hud-primary-text hover:bg-white/5 cursor-pointer"
                        >
                          Tab
                        </button>
                      ) : (
                        <a
                          href={svc.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="border hud-border px-2 py-0.5 text-[10px] hud-primary-text hover:bg-white/5"
                        >
                          Open
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Panel L3: A.R.K. VOICE & BRIDGE DIAGNOSTICS */}
          <section className="datapad-panel p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-semibold uppercase tracking-wider">
                A.R.K. Core Diagnostics
              </h2>
              <span className="font-mono text-[11px] hud-primary-text">
                {runtimeStatus?.capabilities.ownerBridgeAvailable
                  ? 'SSH READY'
                  : isDesktop
                    ? 'CHECK SSH'
                    : 'DESKTOP REQ'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs border-y hud-border py-2.5">
              <div>
                <div className="text-[10px] uppercase hud-muted-text">Private Bridge</div>
                <div className="mt-0.5 font-mono text-slate-100">
                  {runtimeStatus?.capabilities.ownerBridgeAvailable
                    ? 'Ed25519 Relay'
                    : 'Requires Windows desktop'}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase hud-muted-text">Voice Synthesis</div>
                <div className="mt-0.5 font-mono text-slate-100">
                  {activeVoiceName} ({config.voice.arkVoiceId ?? 24}) · en-GB
                </div>
              </div>
            </div>

            <ArkVoiceControls
              voice={config.voice}
              blocked={config.voice.micKillSwitch || micReservedByHowl}
              speaking={isSpeaking}
              playbackError={playbackError}
              onChange={onUpdateVoiceConfig}
              onDraft={onSendQuickDraft}
              onSample={onPlayVoiceSample}
              onStopAudio={onStopSpeaking}
            />
          </section>
        </div>

        {/* CENTER STAGE: FULL CINEMATIC SPEECH-REACTIVE HOLOGRAPHIC PROJECTOR */}
        <section className="xl:col-span-4 flex flex-col items-center justify-between py-2 relative min-h-[540px]">
          {/* Top Stage Telemetry Header */}
          <div className="w-full flex items-center justify-between text-[11px] font-mono uppercase tracking-widest hud-muted-text px-2">
            <span>A.R.K. · OFFLINE CORE</span>
            <span className="hud-primary-text">
              {micReservedByHowl
                ? 'HOWL MIC PRIORITY'
                : isListening
                  ? 'VOICE INPUT // LIVE'
                  : isSpeaking
                    ? 'SPEECH OUTPUT // LIVE'
                    : 'PROJECTION // READY'}
            </span>
          </div>

          {/* Central Hologram with Flanking Precision Callouts (Screenshot 1 Signature) */}
          <div className="relative flex flex-col items-center justify-center my-auto w-full py-3">
            {/* Flanking Callout — Left */}
            <div className="hidden 2xl:block absolute left-0 top-1/2 -translate-y-10 pointer-events-none">
              <div className="font-mono text-[10px] uppercase tracking-wider hud-primary-text">
                VOICE // {activeVoiceName}
              </div>
              <div className="mt-1 h-px w-20 bg-gradient-to-r from-current to-transparent opacity-50 hud-primary-text" />
              <div className="mt-1 font-mono text-[10px] hud-muted-text">
                {config.voice.micKillSwitch
                  ? 'MIC MUTED'
                  : micReservedByHowl
                    ? 'HOWL ACTIVE'
                    : 'LOCAL ONLY'}
              </div>
            </div>

            {/* Flanking Callout — Right */}
            <div className="hidden 2xl:block absolute right-0 top-1/2 -translate-y-10 text-right pointer-events-none">
              <div
                className={`font-mono text-[10px] uppercase tracking-wider ${
                  config.cloudIsolationEngaged ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {config.cloudIsolationEngaged ? 'CLOUD ISOLATED' : 'N.O.V.A. OPEN'}
              </div>
              <div className="mt-1 ml-auto h-px w-20 bg-gradient-to-l from-current to-transparent opacity-50 hud-primary-text" />
              <div className="mt-1 font-mono text-[10px] hud-muted-text">
                {config.homeArkLanIp}
              </div>
            </div>

            {/* Cinematic WebGL2 Holographic Core + Pedestal (transparent, no dark backdrop box) */}
            <div className="relative flex items-center justify-center">
              <HolographicCore
                persona="ark"
                theme={config.theme}
                state={coreState}
                audioLevel={audioLevel}
                size={344}
              />
            </div>

            {/* Live Speech / Standby Readout */}
            <div className="mt-4 max-w-md text-center px-3">
              <p className="text-xs leading-relaxed text-slate-200">
                {micReservedByHowl
                  ? 'Howl has the microphone. A.R.K. capture is paused until the call ends.'
                  : isListening
                    ? interimTranscript || 'Listening for spoken command or A.R.K. directive…'
                    : isSpeaking
                      ? 'A.R.K. speaking. Press Interrupt or Escape to halt immediately.'
                      : 'Standing by. Live speech input and metered AI voice output drive the projector core.'}
              </p>
            </div>
          </div>

          {/* Center Docked Interactive Command Controls */}
          <div className="w-full datapad-panel p-3.5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onTogglePushToTalk}
              disabled={config.voice.micKillSwitch || micReservedByHowl}
              className={`datapad-chamfer-sm inline-flex items-center gap-2 border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                isListening
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                  : 'hud-border-strong bg-white/5 hud-primary-text hover:bg-white/10'
              }`}
            >
              {config.voice.micKillSwitch || micReservedByHowl ? (
                <MicOff className="h-3.5 w-3.5" />
              ) : (
                <Mic className="h-3.5 w-3.5" />
              )}
              <span>
                {micReservedByHowl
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
              Open Intelligence
            </button>

            <button
              type="button"
              onClick={() => onRunProbes()}
              disabled={isProbing}
              className="border hud-border px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/5 disabled:opacity-45 whitespace-nowrap cursor-pointer"
            >
              {isProbing ? 'Checking…' : 'Check Services'}
            </button>
          </div>
        </section>

        {/* RIGHT WING: Node & Workstation Link, Security Matrix, & Live System Logs */}
        <div className="xl:col-span-4 flex flex-col gap-4 min-w-0">
          {/* Panel R1: HOMEARK NODE & WORKSTATION LINK */}
          <section className="datapad-panel p-5 space-y-3.5">
            <div className="flex items-start justify-between gap-2 border-b hud-border pb-2.5">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-widest hud-muted-text">
                  Private Connection Profile
                </p>
                <h2 className="mt-0.5 font-display text-base font-semibold">
                  HomeArk Node & Workstation Link
                </h2>
              </div>
              <span className="font-mono text-[10px] hud-primary-text">
                {isDesktop ? 'WIN32 HOST' : 'PREVIEW'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-[10px] uppercase hud-muted-text">HomeArk LAN Host</div>
                <div className="mt-0.5 font-mono font-semibold text-slate-100">
                  {config.homeArkLanIp}
                </div>
                <div className="text-[11px] hud-muted-text">Ed25519 Restricted SSH</div>
              </div>
              <div>
                <div className="text-[10px] uppercase hud-muted-text">Tailscale Mesh Node</div>
                <div className="mt-0.5 font-mono font-semibold text-slate-100">
                  {config.tailscaleIp}
                </div>
                <div className="font-mono text-[10px] hud-muted-text truncate">
                  {config.tailscaleHost}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase hud-muted-text">Compute Accelerator</div>
                <div className="mt-0.5 font-mono font-semibold text-slate-100">
                  {config.gpuHardwareLabel}
                </div>
                <div className="text-[11px] hud-muted-text">On-demand SSH check in Settings</div>
              </div>
              <div>
                <div className="text-[10px] uppercase hud-muted-text">Integration Runtime</div>
                <div className="mt-0.5 font-mono font-semibold text-slate-100">
                  {runtimeStatus
                    ? `${runtimeStatus.runtime.platform} · ${runtimeStatus.runtime.nodeVersion}`
                    : 'Inspecting…'}
                </div>
                <div className="text-[11px] hud-muted-text">
                  {isDesktop ? 'Windows desktop active' : 'Requires Windows desktop'}
                </div>
              </div>
            </div>

            {/* Existing H:\ Drive Native Action */}
            <div className="border-t hud-border pt-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-100">
                  <HardDrive className="h-3.5 w-3.5 hud-primary-text shrink-0" />
                  <span>Windows Storage Share ({config.windowsStorageDrive})</span>
                </div>
                {driveStatus !== 'idle' && (
                  <p className="mt-0.5 font-mono text-[11px] text-amber-400">
                    {driveStatus === 'unavailable' ? 'Drive unavailable' : driveError}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={handleOpenDriveH}
                className="border hud-border-strong bg-white/5 px-2.5 py-1 text-xs font-medium hud-primary-text hover:bg-white/10 shrink-0 cursor-pointer"
              >
                {driveStatus === 'unavailable' ? 'Retry H:\\' : 'Open H:\\'}
              </button>
            </div>
          </section>

          {/* Panel R2: SECURITY MATRIX & CLOUD ISOLATION */}
          <section className="datapad-panel p-5 space-y-3">
            <div className="flex items-center justify-between border-b hud-border pb-2.5">
              <h2 className="font-display text-sm font-semibold uppercase tracking-wider">
                Security Matrix
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('security')}
                className="font-mono text-[11px] hud-primary-text hover:underline cursor-pointer"
              >
                Controls →
              </button>
            </div>

            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center border hud-border-strong bg-black/40">
                {config.cloudIsolationEngaged ? (
                  <ShieldCheck className="h-7 w-7 text-emerald-400" />
                ) : (
                  <ShieldAlert className="h-7 w-7 text-amber-400" />
                )}
              </div>
              <div className="flex-1 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                <div>
                  <div className="text-[10px] uppercase hud-muted-text">Cloud Isolation</div>
                  <div
                    className={`font-mono font-semibold ${
                      config.cloudIsolationEngaged ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {config.cloudIsolationEngaged ? 'ENGAGED' : 'UNLOCKED'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase hud-muted-text">N.O.V.A. Quota</div>
                  <div className="font-mono font-semibold text-slate-100">
                    {config.novaBudget.requestsToday} / {config.novaBudget.dailyRequestLimit}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase hud-muted-text">SSH Policy</div>
                  <div className="font-mono text-slate-200">Strict known_hosts</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase hud-muted-text">Shell Access</div>
                  <div className="font-mono text-emerald-400">DISABLED</div>
                </div>
              </div>
            </div>
          </section>

          {/* Panel R3: SYSTEM LOGS (Genuine Live Audit Stream) */}
          <section className="datapad-panel p-5 space-y-3 flex-1 flex flex-col justify-between">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between border-b hud-border pb-2.5">
                <div className="flex items-center gap-2">
                  <Terminal className="h-3.5 w-3.5 hud-primary-text" />
                  <h2 className="font-display text-sm font-semibold uppercase tracking-wider">
                    System Logs
                  </h2>
                </div>
                <span className="font-mono text-[10px] hud-muted-text">
                  {auditLog.length} events
                </span>
              </div>

              <div className="space-y-1.5 font-mono text-[11px] max-h-40 overflow-y-auto pr-1">
                {auditLog.slice(0, 7).map((entry) => (
                  <div key={entry.id} className="grid grid-cols-[58px_72px_1fr] gap-2 leading-snug">
                    <span className="hud-muted-text">
                      {new Date(entry.timestamp).toLocaleTimeString('en-GB', {hour12: false})}
                    </span>
                    <span className="hud-primary-text truncate">{entry.actor.toUpperCase()}</span>
                    <span className="text-slate-200 truncate" title={entry.summary}>
                      {entry.summary}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('security')}
              className="mt-2 inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-wider hud-primary-text hover:underline cursor-pointer self-start"
            >
              <span>View All Logs</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </section>
        </div>
      </div>
    </div>
  );
};
