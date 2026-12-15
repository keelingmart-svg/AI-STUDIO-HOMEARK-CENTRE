import React, {useCallback, useEffect, useState} from 'react';
import {
  Activity,
  BookOpen,
  Cpu,
  LayoutGrid,
  Maximize2,
  Menu,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  Moon,
  PanelTop,
  Shield,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import {CommandCentreView} from './components/CommandCentreView';
import {ConfirmationModal} from './components/ConfirmationModal';
import {DualIntelligenceView} from './components/DualIntelligenceView';
import {HolographicCore} from './components/HolographicCore';
import {HowlHubView} from './components/HowlHubView';
import {KnowledgeEmergencyView} from './components/KnowledgeEmergencyView';
import {OfflineIndicator} from './components/OfflineIndicator';
import {SecurityAuditView} from './components/SecurityAuditView';
import {ServicesGridView} from './components/ServicesGridView';
import {SetupRoadmapView} from './components/SetupRoadmapView';
import {Win32DesktopButton} from './components/Win32DesktopButton';
import {useHomeArkStore} from './hooks/useHomeArkStore';
import {useVoiceEngine} from './hooks/useVoiceEngine';
import type {
  ConfigCheckpoint,
  DatapadTheme,
  HowlVerificationItem,
  HudDisplayMode,
  HudSection,
  VerificationGate,
} from './types/homeark';

interface PendingConfirmation {
  title: string;
  description: string;
  risk: 'low' | 'medium' | 'high';
  previewPayload?: string;
  confirmLabel: string;
  onConfirm: () => void;
}

const NAV_ITEMS: Array<{id: HudSection; label: string; icon: React.ComponentType<{className?: string}>}> = [
  {id: 'command', label: 'Command Centre', icon: Activity},
  {id: 'intelligence', label: 'Dual AI Deck', icon: Cpu},
  {id: 'howl', label: 'Howl Comms', icon: MessageSquare},
  {id: 'knowledge', label: 'Knowledge & Emergency', icon: BookOpen},
  {id: 'services', label: 'HomeArk Services', icon: LayoutGrid},
  {id: 'security', label: 'Security & Audit', icon: Shield},
  {id: 'setup', label: 'Wizard & Roadmap', icon: Wrench},
];

const THEMES: Array<{id: DatapadTheme; label: string}> = [
  {id: 'data', label: 'Data'},
  {id: 'imperial', label: 'Imperial'},
  {id: 'scout', label: 'Scout'},
];

export default function App() {
  const {
    config,
    setConfig,
    arkMessages,
    setArkMessages,
    novaMessages,
    setNovaMessages,
    auditLog,
    appendAudit,
    checkpoints,
    createCheckpoint,
    rollbackCheckpoint,
    exportBackupJson,
    runtimeStatus,
    isProbing,
    runLiveProbes,
    updateServiceUrl,
  } = useHomeArkStore();

  const [activeSection, setActiveSection] = useState<HudSection>('command');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmation | null>(null);
  const [clockNow, setClockNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setClockNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const setDisplayMode = useCallback(
    (mode: HudDisplayMode) => {
      setConfig((prev) => ({...prev, displayMode: mode}));
      if (typeof window !== 'undefined' && window.homearkWin32?.isWin32Desktop) {
        window.homearkWin32.windowControl(mode).catch(() => {});
        return;
      }
      if (mode === 'fullscreen' && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else if (mode !== 'fullscreen' && document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    },
    [setConfig]
  );

  const requestToggleCloudIsolation = useCallback(() => {
    if (config.cloudIsolationEngaged) {
      setPendingConfirm({
        title: 'Disengage Cloud Isolation & Unlock N.O.V.A.',
        description:
          'Unlocking N.O.V.A. allows explicitly submitted online research prompts to call server-side Gemini (gemini-4-hydrogen) with Google Search grounding. Private HomeArk data is never sent automatically and always requires an outbound preview approval.',
        risk: 'high',
        confirmLabel: 'Authorize & Unlock N.O.V.A.',
        onConfirm: () => {
          setConfig((prev) => ({
            ...prev,
            cloudIsolationEngaged: false,
            novaExplicitlyAuthorized: true,
          }));
          appendAudit({
            actor: 'Operator',
            actionId: 'toggle_cloud_isolation',
            summary: 'Operator disengaged Cloud Isolation and explicitly authorized N.O.V.A. session.',
            outcome: 'confirmed',
          });
          setPendingConfirm(null);
        },
      });
    } else {
      setConfig((prev) => ({
        ...prev,
        cloudIsolationEngaged: true,
        novaExplicitlyAuthorized: false,
      }));
      appendAudit({
        actor: 'Operator',
        actionId: 'toggle_cloud_isolation',
        summary: 'Cloud Isolation re-engaged. All external N.O.V.A. traffic blocked.',
        outcome: 'allowed',
      });
    }
  }, [config.cloudIsolationEngaged, setConfig, appendAudit]);

  // Safe local allowlisted directive parser for A.R.K. voice & quick commands
  const executeLocalDirective = useCallback(
    (rawText: string): {handled: boolean; reply?: string} => {
      const lower = rawText.toLowerCase().trim();

      if (lower.includes('system briefing') || lower.includes('status report') || lower === 'briefing') {
        const probeable = config.services.filter((s) => s.probeable);
        const online = probeable.filter((s) => s.status === 'online').length;
        const offline = probeable.filter((s) => s.status === 'unreachable').length;
        const unverified = probeable.filter((s) => s.status === 'unverified').length;
        const reply = `HomeArk Command briefing. ${online} of ${probeable.length} probeable endpoints are verified online, ${offline} unreachable, and ${unverified} awaiting live probe. Cloud Isolation is currently ${
          config.cloudIsolationEngaged ? 'engaged' : 'disengaged'
        }. Active Datapad theme is ${config.theme}.`;
        appendAudit({
          actor: 'A.R.K.',
          actionId: 'run_diagnostics',
          summary: 'Delivered spoken/text verified system briefing.',
          outcome: 'allowed',
        });
        return {handled: true, reply};
      }

      if (lower.includes('run diagnostics') || lower.includes('probe endpoints') || lower.includes('verify services')) {
        runLiveProbes(undefined, 'A.R.K.');
        return {
          handled: true,
          reply: 'Initiating live HTTP reachability probes across configured HomeArk endpoints now.',
        };
      }

      if (lower.includes('open emergency') || lower.includes('emergency centre') || lower.includes('emergency center')) {
        setActiveSection('knowledge');
        appendAudit({
          actor: 'A.R.K.',
          actionId: 'open_emergency_reference',
          summary: 'Navigated HUD to Knowledge & Emergency Centre (priority precedence).',
          outcome: 'allowed',
        });
        return {
          handled: true,
          reply:
            'Opening Knowledge and Emergency Centre. Official Emergency Centre references take strict precedence over generated advice.',
        };
      }

      if (lower.includes('open howl') || lower.includes('show howl')) {
        setActiveSection('howl');
        return {handled: true, reply: 'Opening Howl Communications Hub.'};
      }

      if (lower.includes('open services') || lower.includes('show services')) {
        setActiveSection('services');
        return {handled: true, reply: 'Opening all 16 HomeArk service modules.'};
      }

      if (lower.includes('open security') || lower.includes('audit log')) {
        setActiveSection('security');
        return {handled: true, reply: 'Opening Security, Policy, and Audit Console.'};
      }

      if (lower.includes('open wizard') || lower.includes('open roadmap') || lower.includes('open setup')) {
        setActiveSection('setup');
        return {handled: true, reply: 'Opening Workstation Setup Wizard and Master Roadmap.'};
      }

      if (lower.includes('open command') || lower.includes('command centre')) {
        setActiveSection('command');
        return {handled: true, reply: 'Returning to HomeArk Command Centre.'};
      }

      if (lower.includes('switch to imperial') || lower.includes('imperial theme')) {
        setConfig((prev) => ({...prev, theme: 'imperial'}));
        return {handled: true, reply: 'Datapad colourway switched to Imperial.'};
      }

      if (lower.includes('switch to scout') || lower.includes('scout theme')) {
        setConfig((prev) => ({...prev, theme: 'scout'}));
        return {handled: true, reply: 'Datapad colourway switched to Scout.'};
      }

      if (lower.includes('switch to data') || lower.includes('data theme')) {
        setConfig((prev) => ({...prev, theme: 'data'}));
        return {handled: true, reply: 'Datapad colourway switched to Data.'};
      }

      if (lower.includes('ambient mode')) {
        setDisplayMode('ambient');
        return {handled: true, reply: 'Entering Ambient HUD mode.'};
      }

      if (lower.includes('engage cloud isolation') || lower.includes('lock cloud')) {
        setConfig((prev) => ({
          ...prev,
          cloudIsolationEngaged: true,
          novaExplicitlyAuthorized: false,
        }));
        appendAudit({
          actor: 'A.R.K.',
          actionId: 'toggle_cloud_isolation',
          summary: 'Cloud Isolation engaged via voice/HUD directive.',
          outcome: 'allowed',
        });
        return {handled: true, reply: 'Cloud Isolation engaged. External N.O.V.A. requests are blocked.'};
      }

      if (
        lower.includes('run shell') ||
        lower.includes('execute bash') ||
        lower.includes('ssh ') ||
        lower.includes('sudo ')
      ) {
        appendAudit({
          actor: 'Policy Engine',
          actionId: 'blocked_shell_attempt',
          summary: `Blocked prohibited shell-style command request: "${rawText.slice(0, 60)}"`,
          outcome: 'blocked',
        });
        return {
          handled: true,
          reply:
            'Command blocked by least-privilege security policy. Neither A.R.K. nor N.O.V.A. is permitted to execute arbitrary shell or SSH commands.',
        };
      }

      return {handled: false};
    },
    [config.services, config.cloudIsolationEngaged, config.theme, runLiveProbes, setConfig, setDisplayMode, appendAudit]
  );

  const handleVoiceTranscript = useCallback(
    (transcript: string, triggeredByWakeWord: boolean) => {
      const result = executeLocalDirective(transcript);
      if (result.handled && result.reply) {
        setArkMessages((prev) => [
          ...prev,
          {
            id: `ark-v-u-${Date.now()}`,
            persona: 'ark',
            role: 'user',
            content: `${triggeredByWakeWord ? '[Wake] ' : '[Voice] '}${transcript}`,
            timestamp: new Date().toISOString(),
            profile: config.arkActiveProfile,
          },
          {
            id: `ark-v-a-${Date.now() + 1}`,
            persona: 'ark',
            role: 'assistant',
            content: result.reply!,
            timestamp: new Date().toISOString(),
            profile: config.arkActiveProfile,
            model: 'HUD Allowlist Engine (Voice)',
          },
        ]);
        if (config.voice.autoSpeakReplies) {
          voice.speak(result.reply, 'ark');
        }
      } else {
        // Route general voice query to Dual AI Deck cleanly
        setActiveSection('intelligence');
        setArkMessages((prev) => [
          ...prev,
          {
            id: `ark-v-u-${Date.now()}`,
            persona: 'ark',
            role: 'user',
            content: `[Voice] ${transcript}`,
            timestamp: new Date().toISOString(),
            profile: config.arkActiveProfile,
          },
          {
            id: `ark-v-a-${Date.now() + 1}`,
            persona: 'ark',
            role: 'assistant',
            content:
              'Voice transcript captured. Use Transmit in the A.R.K. deck once your HomeArk Ollama bridge is reachable, or issue a local HUD command such as "System briefing", "Run diagnostics", or "Open Emergency Centre".',
            timestamp: new Date().toISOString(),
            profile: config.arkActiveProfile,
            model: 'Voice Router (Local)',
          },
        ]);
        if (config.voice.autoSpeakReplies) {
          voice.speak(
            'Transcript captured in the Dual Intelligence Deck. Local HUD directives are ready.',
            'ark'
          );
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [executeLocalDirective, config.arkActiveProfile, config.voice.autoSpeakReplies, setArkMessages]
  );

  const voice = useVoiceEngine({
    voiceConfig: config.voice,
    howlMicLockActive: config.howlMicLockActive,
    onTranscriptCommand: handleVoiceTranscript,
  });

  const handleTogglePushToTalk = () => {
    if (voice.isListening) {
      voice.stopListening();
      setConfig((prev) => ({...prev, voice: {...prev.voice, wakeWordEnabled: false}}));
    } else {
      voice.startListening(false);
    }
  };

  const handleToggleWakeWord = () => {
    if (config.voice.wakeWordEnabled) {
      voice.stopListening();
      setConfig((prev) => ({...prev, voice: {...prev.voice, wakeWordEnabled: false}}));
    } else {
      setConfig((prev) => ({...prev, voice: {...prev.voice, wakeWordEnabled: true}}));
      voice.startListening(true);
    }
  };

  const requestRollback = (cp: ConfigCheckpoint) => {
    setPendingConfirm({
      title: `Rollback to "${cp.label}"`,
      description: `Restore Datapad theme (${cp.theme}), Ollama bridge (${cp.ollamaBridgeUrl}), Cloud Isolation posture, model profiles, and service endpoints from ${new Date(
        cp.createdAt
      ).toLocaleString('en-GB')}?`,
      risk: 'medium',
      confirmLabel: 'Confirm Rollback',
      onConfirm: () => {
        rollbackCheckpoint(cp.id);
        setPendingConfirm(null);
      },
    });
  };

  const requestExportBackup = () => {
    setPendingConfirm({
      title: 'Export Local Configuration & Audit Backup',
      description:
        'Download a local JSON snapshot containing your HomeArk endpoint URLs, checkpoints, and security audit log. Keep exported backups inside encrypted storage.',
      risk: 'medium',
      confirmLabel: 'Download Backup JSON',
      onConfirm: () => {
        exportBackupJson();
        setPendingConfirm(null);
      },
    });
  };

  const requestExternalTransfer = (excerpt: string, onApproved: (approvedText: string) => void) => {
    setPendingConfirm({
      title: 'Approve Outbound Transfer to N.O.V.A.',
      description:
        'Inspect the exact local excerpt below before transmitting it to external Gemini online intelligence. Cancel if any private credential, IP, or sensitive record should remain local.',
      risk: 'high',
      previewPayload: excerpt,
      confirmLabel: 'Approve & Transmit Excerpt',
      onConfirm: () => {
        appendAudit({
          actor: 'Operator',
          actionId: 'external_transfer_approved',
          summary: `Explicitly approved ${excerpt.length}-character local excerpt for N.O.V.A. research.`,
          outcome: 'confirmed',
        });
        setPendingConfirm(null);
        onApproved(excerpt);
      },
    });
  };

  const handleUpdateHowlVerification = (id: string, status: HowlVerificationItem['status']) => {
    setConfig((prev) => ({
      ...prev,
      howlVerification: prev.howlVerification.map((item) =>
        item.id === id
          ? {...item, status, updatedAt: new Date().toLocaleString('en-GB')}
          : item
      ),
    }));
    appendAudit({
      actor: 'Operator',
      actionId: 'verify_howl_contract',
      summary: `Updated Howl capability "${id}" status to ${status}.`,
      outcome: 'allowed',
    });
  };

  const handleUpdateGateStatus = (gateId: string, status: VerificationGate['status']) => {
    setConfig((prev) => ({
      ...prev,
      verificationGates: prev.verificationGates.map((g) =>
        g.id === gateId ? {...g, status} : g
      ),
    }));
    appendAudit({
      actor: 'Operator',
      actionId: 'verification_gate_update',
      summary: `Updated verification gate "${gateId}" to ${status}.`,
      outcome: 'allowed',
    });
  };

  // AMBIENT MODE: Minimalist full-viewport A.R.K. presence + clock + voice controls
  if (config.displayMode === 'ambient') {
    const probeable = config.services.filter((s) => s.probeable);
    const online = probeable.filter((s) => s.status === 'online').length;
    return (
      <div className="min-h-screen hud-bg hud-grid-bg flex flex-col items-center justify-between p-8">
        <div className="w-full max-w-5xl flex items-center justify-between text-xs hud-muted-text">
          <span className="font-display text-sm font-semibold tracking-wider text-slate-100">
            HomeArk Command · Ambient HUD
          </span>
          <div className="flex items-center gap-3">
            <span className="font-mono">
              {config.cloudIsolationEngaged ? 'Cloud Isolated' : 'N.O.V.A. Unlocked'}
            </span>
            <button
              type="button"
              onClick={() => setDisplayMode('windowed')}
              className="datapad-chamfer-sm border hud-border-strong px-3.5 py-1.5 text-xs font-semibold hud-primary-text hover:bg-white/5 cursor-pointer"
            >
              Exit Ambient Mode
            </button>
          </div>
        </div>

        <div className="flex flex-col items-center text-center gap-6 my-auto">
          <HolographicCore
            persona="ark"
            theme={config.theme}
            state={voice.isListening ? 'listening' : voice.isSpeaking ? 'speaking' : 'idle'}
            audioLevel={voice.audioLevel}
            size={260}
          />
          <div>
            <div className="font-mono text-5xl font-semibold tracking-tight text-slate-100">
              {clockNow.toLocaleTimeString('en-GB', {hour12: false})}
            </div>
            <div className="mt-2 text-sm hud-muted-text">
              {clockNow.toLocaleDateString('en-GB', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}{' '}
              · Verified Endpoints: {online} / {probeable.length}
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleTogglePushToTalk}
              disabled={config.voice.micKillSwitch || config.howlMicLockActive}
              className="datapad-chamfer-sm inline-flex items-center gap-2 border hud-border-strong bg-white/5 px-5 py-2.5 text-xs font-semibold hud-primary-text hover:bg-white/10 disabled:opacity-40 cursor-pointer"
            >
              {config.voice.micKillSwitch ? (
                <MicOff className="h-4 w-4" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
              <span>{voice.isListening ? 'Stop Listening' : 'Speak to A.R.K.'}</span>
            </button>
            {voice.isSpeaking && (
              <button
                type="button"
                onClick={voice.stopSpeaking}
                className="inline-flex items-center gap-1.5 border border-rose-500/50 px-4 py-2.5 text-xs text-rose-300 hover:bg-rose-500/10 cursor-pointer"
              >
                <VolumeX className="h-4 w-4" />
                <span>Interrupt</span>
              </button>
            )}
          </div>
          {voice.interimTranscript && (
            <p className="font-mono text-xs hud-primary-text">{voice.interimTranscript}</p>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs hud-muted-text">
          {THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setConfig((prev) => ({...prev, theme: t.id}))}
              className={`px-3 py-1 border cursor-pointer ${
                config.theme === t.id
                  ? 'hud-border-strong hud-primary-text'
                  : 'hud-border text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  // DESKTOP OVERLAY MODE: Compact docked Windows 11 companion strip for multi-monitor edge
  if (config.displayMode === 'overlay') {
    const probeable = config.services.filter((s) => s.probeable);
    const online = probeable.filter((s) => s.status === 'online').length;
    return (
      <div className="min-h-screen hud-bg hud-grid-bg p-4 flex items-start justify-end">
        <aside className="datapad-panel w-full max-w-sm p-5 space-y-4">
          <div className="flex items-center justify-between border-b hud-border pb-3">
            <div>
              <h1 className="font-display text-base font-bold hud-primary-text">
                HomeArk Overlay HUD
              </h1>
              <p className="font-mono text-[11px] hud-muted-text">
                {clockNow.toLocaleTimeString('en-GB', {hour12: false})} ·{' '}
                {config.cloudIsolationEngaged ? 'Cloud Isolated' : 'N.O.V.A. Open'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDisplayMode('windowed')}
              className="border hud-border px-2.5 py-1 text-xs text-slate-200 hover:bg-white/5 cursor-pointer"
            >
              Expand
            </button>
          </div>

          <div className="flex items-center gap-4">
            <HolographicCore
              persona="ark"
              theme={config.theme}
              state={voice.isListening ? 'listening' : voice.isSpeaking ? 'speaking' : 'idle'}
              audioLevel={voice.audioLevel}
              size={84}
            />
            <div className="space-y-1.5 text-xs">
              <div className="font-semibold text-slate-100">A.R.K. Companion Active</div>
              <div className="font-mono hud-muted-text">
                Endpoints: {online} / {probeable.length} online
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleTogglePushToTalk}
                  disabled={config.voice.micKillSwitch || config.howlMicLockActive}
                  className="inline-flex items-center gap-1.5 border hud-border-strong px-2.5 py-1 text-xs hud-primary-text hover:bg-white/5 disabled:opacity-40 cursor-pointer"
                >
                  <Mic className="h-3 w-3" />
                  <span>{voice.isListening ? 'Stop' : 'Talk'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => runLiveProbes()}
                  disabled={isProbing}
                  className="border hud-border px-2.5 py-1 text-xs text-slate-300 hover:bg-white/5 cursor-pointer"
                >
                  Probe
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 border-t hud-border pt-3 text-xs">
            {NAV_ITEMS.slice(0, 6).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveSection(item.id);
                  setDisplayMode('windowed');
                }}
                className="border hud-border px-2.5 py-2 text-left text-slate-200 hover:bg-white/5 truncate cursor-pointer"
              >
                {item.label}
              </button>
            ))}
          </div>
        </aside>
        <OfflineIndicator />
      </div>
    );
  }

  // STANDARD WINDOWED & FULL-SCREEN WORKSPACE SHELL
  return (
    <div className="min-h-screen hud-bg hud-grid-bg text-slate-100 flex flex-col">
      {/* Top Bar Contract: Strict 3 Zones (Wordmark — Core Nav — Primary Action) */}
      <header
        className="sticky top-0 z-30 h-14 border-b hud-border hud-surface px-4 lg:px-6 flex items-center justify-between gap-8"
        style={{WebkitAppRegion: 'drag'} as React.CSSProperties}
      >
        {/* Zone 1: Single-line Brand Wordmark */}
        <div
          className="flex items-center gap-3 shrink-0"
          style={{WebkitAppRegion: 'no-drag'} as React.CSSProperties}
        >
          <button
            type="button"
            onClick={() => setMobileNavOpen((o) => !o)}
            className="lg:hidden p-1.5 text-slate-300 hover:text-white cursor-pointer"
            aria-label="Toggle module navigation"
          >
            {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('command')}
            className="font-display text-lg font-bold tracking-wide text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            HomeArk Command
          </button>
        </div>

        {/* Zone 2: 5 concise single-line text nav links */}
        <nav
          className="hidden xl:flex items-center gap-6 text-xs font-medium text-slate-300"
          style={{WebkitAppRegion: 'no-drag'} as React.CSSProperties}
        >
          {[
            {id: 'command' as HudSection, label: 'Command'},
            {id: 'intelligence' as HudSection, label: 'Dual AI'},
            {id: 'howl' as HudSection, label: 'Howl'},
            {id: 'services' as HudSection, label: 'Services'},
            {id: 'security' as HudSection, label: 'Security'},
          ].map((link) => (
            <button
              key={link.id}
              type="button"
              onClick={() => setActiveSection(link.id)}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeSection === link.id
                  ? 'hud-primary-text border-b border-current'
                  : 'hover:text-white'
              }`}
            >
              {link.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Single Primary Action (Win32 Desktop Window Controls / Win32 Installer) */}
        <div
          className="flex items-center gap-3 shrink-0"
          style={{WebkitAppRegion: 'no-drag'} as React.CSSProperties}
        >
          <Win32DesktopButton />
        </div>
      </header>

      {/* Main Workspace Frame: Left Module Rail + Active Stage */}
      <div className="flex-1 flex min-h-0">
        {/* Desktop Left Navigation & HUD Calibration Rail */}
        <aside
          className={`${
            mobileNavOpen ? 'fixed inset-y-14 left-0 z-40 block w-64 shadow-2xl' : 'hidden'
          } lg:static lg:block lg:w-64 shrink-0 border-r hud-border hud-surface p-4 flex flex-col justify-between gap-6`}
        >
          <div className="space-y-6">
            {/* Primary Module Navigation */}
            <div className="space-y-1">
              <div className="px-2.5 pb-1.5 text-[11px] font-medium hud-muted-text">
                Command Modules
              </div>
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveSection(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'border hud-border-strong bg-white/[0.06] hud-primary-text'
                        : 'border border-transparent text-slate-300 hover:bg-white/[0.03] hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Datapad Colourway Switcher */}
            <div className="border-t hud-border pt-4 space-y-2">
              <div className="px-1 text-[11px] font-medium hud-muted-text">Datapad Colourway</div>
              <div className="grid grid-cols-3 gap-1 border hud-border p-1">
                {THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setConfig((prev) => ({...prev, theme: t.id}))}
                    className={`py-1.5 text-xs font-medium cursor-pointer ${
                      config.theme === t.id
                        ? 'bg-white/10 hud-primary-text'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Display Mode Switcher */}
            <div className="border-t hud-border pt-4 space-y-2">
              <div className="px-1 text-[11px] font-medium hud-muted-text">HUD Display Mode</div>
              <div className="grid grid-cols-2 gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setDisplayMode('windowed')}
                  className={`inline-flex items-center justify-center gap-1.5 border py-1.5 cursor-pointer ${
                    config.displayMode === 'windowed'
                      ? 'hud-border-strong hud-primary-text bg-white/5'
                      : 'hud-border text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Minimize2 className="h-3 w-3" />
                  <span>Windowed</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDisplayMode('fullscreen')}
                  className={`inline-flex items-center justify-center gap-1.5 border py-1.5 cursor-pointer ${
                    config.displayMode === 'fullscreen'
                      ? 'hud-border-strong hud-primary-text bg-white/5'
                      : 'hud-border text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Maximize2 className="h-3 w-3" />
                  <span>Full-Screen</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDisplayMode('overlay')}
                  className="inline-flex items-center justify-center gap-1.5 border hud-border py-1.5 text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  <PanelTop className="h-3 w-3" />
                  <span>Overlay</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDisplayMode('ambient')}
                  className="inline-flex items-center justify-center gap-1.5 border hud-border py-1.5 text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  <Moon className="h-3 w-3" />
                  <span>Ambient</span>
                </button>
              </div>
            </div>
          </div>

          {/* Rail Footer: Cloud Isolation Quick Status & Clock */}
          <div className="border-t hud-border pt-4 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="hud-muted-text">Cloud Isolation</span>
              <span
                className={`font-mono font-semibold ${
                  config.cloudIsolationEngaged ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {config.cloudIsolationEngaged ? 'ENGAGED' : 'OPEN'}
              </span>
            </div>
            <div className="flex items-center justify-between font-mono hud-muted-text">
              <span>Local Time</span>
              <span className="text-slate-200">
                {clockNow.toLocaleTimeString('en-GB', {hour12: false})}
              </span>
            </div>
          </div>
        </aside>

        {/* Active Viewport Stage */}
        <main className="flex-1 min-w-0 p-5 lg:p-8 overflow-y-auto">
          <div className="mx-auto max-w-[1320px]">
            {activeSection === 'command' && (
              <CommandCentreView
                config={config}
                runtimeStatus={runtimeStatus}
                isProbing={isProbing}
                isListening={voice.isListening}
                isSpeaking={voice.isSpeaking}
                audioLevel={voice.audioLevel}
                interimTranscript={voice.interimTranscript}
                onRunProbes={(ids) => runLiveProbes(ids, 'Operator')}
                onNavigate={setActiveSection}
                onTogglePushToTalk={handleTogglePushToTalk}
                onStopSpeaking={voice.stopSpeaking}
              />
            )}

            {activeSection === 'intelligence' && (
              <DualIntelligenceView
                config={config}
                arkMessages={arkMessages}
                novaMessages={novaMessages}
                isListening={voice.isListening}
                isSpeaking={voice.isSpeaking}
                audioLevel={voice.audioLevel}
                interimTranscript={voice.interimTranscript}
                voiceError={voice.voiceError}
                availableVoices={voice.availableVoices}
                novaBackendConfigured={Boolean(runtimeStatus?.capabilities.novaGeminiConfigured)}
                onUpdateConfig={setConfig}
                onAppendArkMessage={(msg) => setArkMessages((prev) => [...prev, msg])}
                onUpdateLastArkMessage={(content, error) =>
                  setArkMessages((prev) =>
                    prev.map((m, idx) =>
                      idx === prev.length - 1 ? {...m, content, error: Boolean(error)} : m
                    )
                  )
                }
                onClearArkHistory={() => {
                  setArkMessages([]);
                  appendAudit({
                    actor: 'Operator',
                    actionId: 'clear_ark_history',
                    summary: 'Cleared isolated A.R.K. local conversation history.',
                    outcome: 'allowed',
                  });
                }}
                onAppendNovaMessage={(msg) => setNovaMessages((prev) => [...prev, msg])}
                onUpdateLastNovaMessage={(content, sources, error) =>
                  setNovaMessages((prev) =>
                    prev.map((m, idx) =>
                      idx === prev.length - 1
                        ? {...m, content, sources: sources ?? m.sources, error: Boolean(error)}
                        : m
                    )
                  )
                }
                onClearNovaHistory={() => {
                  setNovaMessages([]);
                  appendAudit({
                    actor: 'Operator',
                    actionId: 'clear_nova_history',
                    summary: 'Cleared isolated N.O.V.A. online conversation history.',
                    outcome: 'allowed',
                  });
                }}
                onRequestToggleCloudIsolation={requestToggleCloudIsolation}
                onRequestExternalTransfer={requestExternalTransfer}
                onTogglePushToTalk={handleTogglePushToTalk}
                onToggleWakeWord={handleToggleWakeWord}
                onSpeak={voice.speak}
                onStopSpeaking={voice.stopSpeaking}
                onExecuteLocalDirective={executeLocalDirective}
                onNavigate={setActiveSection}
                onAudit={(actor, actionId, summary, outcome) =>
                  appendAudit({actor, actionId, summary, outcome})
                }
              />
            )}

            {activeSection === 'howl' && (
              <HowlHubView
                config={config}
                isProbing={isProbing}
                onProbeHowl={() => runLiveProbes(['howl'], 'Operator')}
                onToggleHowlMicLock={() => {
                  setConfig((prev) => {
                    const nextLock = !prev.howlMicLockActive;
                    appendAudit({
                      actor: 'Operator',
                      actionId: 'howl_mic_lock',
                      summary: nextLock
                        ? 'Engaged Howl call microphone lock (A.R.K. listening suspended).'
                        : 'Released Howl call microphone lock.',
                      outcome: 'allowed',
                    });
                    return {...prev, howlMicLockActive: nextLock};
                  });
                }}
                onUpdateVerificationStatus={handleUpdateHowlVerification}
              />
            )}

            {activeSection === 'knowledge' && (
              <KnowledgeEmergencyView
                config={config}
                isProbing={isProbing}
                onProbeKnowledge={() => runLiveProbes(['emergency-centre', 'kiwix'], 'Operator')}
                onSpeakEmergency={(text) => voice.speak(text, 'ark')}
              />
            )}

            {activeSection === 'services' && (
              <ServicesGridView
                services={config.services}
                isProbing={isProbing}
                onRunProbes={(ids) => runLiveProbes(ids, 'Operator')}
                onUpdateServiceUrl={updateServiceUrl}
              />
            )}

            {activeSection === 'security' && (
              <SecurityAuditView
                config={config}
                auditLog={auditLog}
                checkpoints={checkpoints}
                onRequestToggleCloudIsolation={requestToggleCloudIsolation}
                onCreateCheckpoint={createCheckpoint}
                onRequestRollback={requestRollback}
                onRequestExportBackup={requestExportBackup}
                onAudit={(actor, actionId, summary, outcome) =>
                  appendAudit({actor, actionId, summary, outcome})
                }
              />
            )}

            {activeSection === 'setup' && (
              <SetupRoadmapView
                config={config}
                isProbing={isProbing}
                onUpdateConfig={setConfig}
                onRunProbes={() => runLiveProbes(undefined, 'Operator')}
                onCreateCheckpoint={createCheckpoint}
                onUpdateGateStatus={handleUpdateGateStatus}
              />
            )}
          </div>
        </main>
      </div>

      {/* Confirmation & Outbound Payload Preview Modal */}
      <ConfirmationModal
        open={Boolean(pendingConfirm)}
        title={pendingConfirm?.title || ''}
        description={pendingConfirm?.description || ''}
        risk={pendingConfirm?.risk || 'low'}
        previewPayload={pendingConfirm?.previewPayload}
        confirmLabel={pendingConfirm?.confirmLabel || 'Confirm'}
        onConfirm={() => pendingConfirm?.onConfirm()}
        onCancel={() => setPendingConfirm(null)}
      />

      <OfflineIndicator />
    </div>
  );
}
