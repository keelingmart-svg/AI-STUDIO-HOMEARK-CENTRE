import React, {useEffect, useRef, useState} from 'react';
import {
  AlertTriangle,
  BookOpen,
  Droplets,
  ExternalLink,
  Globe,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  Radio,
  Send,
  ShieldAlert,
  ShieldCheck,
  Square,
  Trash2,
  Unlock,
  Upload,
  VolumeX,
} from 'lucide-react';
import {requestState, reserve} from '../hologram/presence';
import type {
  ArkOwnerMode,
  ChatMessage,
  CitationSource,
  HomeArkConfigState,
  HudSection,
} from '../types/homeark';
import {ArkVoiceControls} from './ArkVoiceControls';
import {HolographicCore} from './HolographicCore';

interface DualIntelligenceViewProps {
  config: HomeArkConfigState;
  arkMessages: ChatMessage[];
  novaMessages: ChatMessage[];
  initialDraft: string;
  onConsumeInitialDraft: () => void;
  isListening: boolean;
  isSpeaking: boolean;
  audioLevel: number;
  interimTranscript: string;
  voiceError: string | null;
  playbackError: string | null;
  availableVoices: SpeechSynthesisVoice[];
  novaBackendConfigured: boolean;
  ownerBridgeAvailable: boolean;
  onUpdateConfig: (updater: (prev: HomeArkConfigState) => HomeArkConfigState) => void;
  onAppendArkMessage: (msg: ChatMessage) => void;
  onUpdateLastArkMessage: (patch: Partial<ChatMessage>) => void;
  onClearArkHistory: () => void;
  onAppendNovaMessage: (msg: ChatMessage) => void;
  onUpdateLastNovaMessage: (content: string, sources?: CitationSource[], error?: boolean) => void;
  onClearNovaHistory: () => void;
  onRequestToggleCloudIsolation: () => void;
  onRequestExternalTransfer: (excerpt: string, onApproved: (approvedText: string) => void) => void;
  onTogglePushToTalk: () => void;
  onToggleWakeWord: () => void;
  onSpeak: (text: string, persona: 'ark' | 'nova') => void;
  onPlayVoiceSample: () => void;
  onStopSpeaking: () => void;
  onExecuteLocalDirective: (text: string) => {handled: boolean; reply?: string};
  onNavigate: (section: HudSection) => void;
  onAudit: (
    actor: 'Operator' | 'A.R.K.' | 'N.O.V.A.' | 'Policy Engine',
    actionId: string,
    summary: string,
    outcome: 'allowed' | 'confirmed' | 'denied' | 'blocked'
  ) => void;
}

const ARK_MODES: Array<{
  id: ArkOwnerMode;
  label: string;
  icon: React.ComponentType<{className?: string}>;
  hint: string;
}> = [
  {id: 'chat', label: 'Private Chat', icon: MessageSquare, hint: 'Private HomeArk SSH assistant'},
  {id: 'wiki', label: 'Wikipedia', icon: BookOpen, hint: 'Local Kiwix Wikipedia article'},
  {id: 'kit', label: 'Emergency Kit', icon: AlertTriangle, hint: 'Local Emergency Centre kit guide'},
  {id: 'water', label: 'Water Safety', icon: Droplets, hint: 'Local Emergency Centre water guide'},
];

export const DualIntelligenceView: React.FC<DualIntelligenceViewProps> = ({
  config,
  arkMessages,
  novaMessages,
  initialDraft,
  onConsumeInitialDraft,
  isListening,
  isSpeaking,
  audioLevel,
  interimTranscript,
  voiceError,
  playbackError,
  availableVoices,
  novaBackendConfigured,
  ownerBridgeAvailable,
  onUpdateConfig,
  onAppendArkMessage,
  onUpdateLastArkMessage,
  onClearArkHistory,
  onAppendNovaMessage,
  onUpdateLastNovaMessage,
  onClearNovaHistory,
  onRequestToggleCloudIsolation,
  onRequestExternalTransfer,
  onTogglePushToTalk,
  onToggleWakeWord,
  onSpeak,
  onPlayVoiceSample,
  onStopSpeaking,
  onExecuteLocalDirective,
  onNavigate,
  onAudit,
}) => {
  const howlMicBusy = reserve(React);
  const micBlocked = config.voice.micKillSwitch || config.howlMicLockActive || howlMicBusy;

  const [activePersona, setActivePersona] = useState<'ark' | 'nova'>('ark');
  const [arkMode, setArkMode] = useState<ArkOwnerMode>('chat');
  const [wikiTitle, setWikiTitle] = useState('');
  const [arkInput, setArkInput] = useState('');
  const [novaInput, setNovaInput] = useState('');
  const [arkStreaming, setArkStreaming] = useState(false);
  const [novaStreaming, setNovaStreaming] = useState(false);
  const [stagedLocalExcerpt, setStagedLocalExcerpt] = useState('');

  const arkAbortRef = useRef<AbortController | null>(null);
  const novaAbortRef = useRef<AbortController | null>(null);
  const arkScrollRef = useRef<HTMLDivElement | null>(null);
  const novaScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialDraft) {
      setArkInput(initialDraft);
      setActivePersona('ark');
      onConsumeInitialDraft();
    }
  }, [initialDraft, onConsumeInitialDraft]);

  useEffect(() => {
    arkScrollRef.current?.scrollTo({top: arkScrollRef.current.scrollHeight, behavior: 'smooth'});
  }, [arkMessages]);

  useEffect(() => {
    novaScrollRef.current?.scrollTo({top: novaScrollRef.current.scrollHeight, behavior: 'smooth'});
  }, [novaMessages]);

  useEffect(() => {
    return () => {
      arkAbortRef.current?.abort();
      novaAbortRef.current?.abort();
    };
  }, []);

  const stopArkTurn = () => {
    arkAbortRef.current?.abort();
    arkAbortRef.current = null;
  };

  const stopNovaTurn = () => {
    novaAbortRef.current?.abort();
    novaAbortRef.current = null;
  };

  // Build valid 0, 2, or 4 string history pairs for ownerBridge.ts chat mode
  const buildOwnerHistory = (): string[] => {
    if (arkMode !== 'chat') return [];
    const pairs: Array<[string, string]> = [];
    for (let i = 0; i < arkMessages.length - 1; i++) {
      const u = arkMessages[i];
      const a = arkMessages[i + 1];
      if (u.role === 'user' && a.role === 'assistant' && !a.error && u.content.trim() && a.content.trim()) {
        pairs.push([u.content.slice(0, 650), a.content.slice(0, 650)]);
        i++;
      }
    }
    const recent = pairs.slice(-2);
    return recent.flat();
  };

  const sendArkMessage = async (rawText?: string) => {
    const text = (rawText ?? arkInput).trim();
    if (!text || arkStreaming) return;
    if (arkMode === 'wiki' && wikiTitle.trim().length < 2) {
      onAppendArkMessage({
        id: `ark-err-${Date.now()}`,
        persona: 'ark',
        role: 'assistant',
        content: 'Enter a Wikipedia article title (at least 2 characters) before sending in Wikipedia mode.',
        timestamp: new Date().toISOString(),
        mode: arkMode,
        error: true,
      });
      return;
    }

    setArkInput('');

    const userMsg: ChatMessage = {
      id: `ark-u-${Date.now()}`,
      persona: 'ark',
      role: 'user',
      content: arkMode === 'wiki' ? `[Wikipedia: ${wikiTitle.trim()}] ${text}` : text,
      timestamp: new Date().toISOString(),
      mode: arkMode,
    };
    onAppendArkMessage(userMsg);

    // 1. Check safe offline allowlisted HUD directives in chat mode
    if (arkMode === 'chat') {
      const directive = onExecuteLocalDirective(text);
      if (directive.handled && directive.reply) {
        onAppendArkMessage({
          id: `ark-a-${Date.now() + 1}`,
          persona: 'ark',
          role: 'assistant',
          content: directive.reply,
          timestamp: new Date().toISOString(),
          mode: 'chat',
          model: 'HUD Allowlist Engine (Local)',
        });
        if (config.voice.autoSpeakReplies) {
          onSpeak(directive.reply, 'ark');
        }
        return;
      }
    }

    // 2. Primary private A.R.K. route via Windows SSH owner bridge (/api/ark/owner-turn)
    const controller = new AbortController();
    arkAbortRef.current = controller;
    setArkStreaming(true);
    requestState('ark', true, false);

    onAppendArkMessage({
      id: `ark-a-${Date.now() + 1}`,
      persona: 'ark',
      role: 'assistant',
      content: '',
      timestamp: new Date().toISOString(),
      mode: arkMode,
      model: 'HomeArk SSH Owner Bridge',
      emergencyPrecedence: arkMode === 'kit' || arkMode === 'water',
    });

    const history = buildOwnerHistory();
    let assembled = '';
    let sourceTitle: string | undefined;
    let sourceLocalId: string | undefined;
    let receivedDone = false;
    let failed = false;

    try {
      const resp = await fetch('/api/ark/owner-turn', {
        method: 'POST',
        signal: controller.signal,
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          mode: arkMode,
          title: arkMode === 'wiki' ? wikiTitle.trim() : '',
          text: text.slice(0, 900),
          history,
        }),
      });

      if (!resp.ok || !resp.body) {
        const errPayload = (await resp.json().catch(() => ({}))) as {error?: string};
        failed = true;
        onUpdateLastArkMessage({
          content:
            errPayload.error ||
            'The private A.R.K. connection did not respond. Check Tailscale and your existing SSH access, or open Open WebUI.',
          error: true,
        });
        onAudit('A.R.K.', 'owner_bridge_turn', `A.R.K. ${arkMode} turn failed (HTTP ${resp.status}).`, 'denied');
        return;
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';

      while (true) {
        const {done, value} = await reader.read();
        if (done) break;
        buf += decoder.decode(value, {stream: true});
        const events = buf.split('\n\n');
        buf = events.pop() ?? '';
        for (const ev of events) {
          const line = ev.replace(/^data:\s*/, '').trim();
          if (!line) continue;
          const parsed = JSON.parse(line) as {
            type?: string;
            text?: string;
            title?: string;
            localId?: string;
            error?: string;
          };
          if (parsed.type === 'source' && parsed.title && parsed.localId) {
            sourceTitle = parsed.title;
            sourceLocalId = parsed.localId;
            onUpdateLastArkMessage({sourceTitle, sourceLocalId});
          } else if (parsed.type === 'delta' && parsed.text) {
            assembled += parsed.text;
            onUpdateLastArkMessage({content: assembled, sourceTitle, sourceLocalId, error: false});
          } else if (parsed.type === 'done') {
            receivedDone = true;
          } else if (parsed.type === 'error') {
            failed = true;
            onUpdateLastArkMessage({
              content:
                assembled
                  ? `${assembled}\n\n[Interrupted: ${parsed.error || 'Connection error'}]`
                  : parsed.error || 'Private A.R.K. stream returned an error.',
              sourceTitle,
              sourceLocalId,
              error: true,
            });
          }
        }
      }

      if (!failed && !receivedDone) {
        failed = true;
        onUpdateLastArkMessage({
          content: assembled
            ? `${assembled}\n\n[Incomplete reply — stream ended before completion.]`
            : 'Incomplete reply from private A.R.K. bridge. Retry when connected.',
          sourceTitle,
          sourceLocalId,
          error: true,
        });
      }

      if (!failed && receivedDone) {
        onAudit(
          'A.R.K.',
          'owner_bridge_turn',
          `Completed private A.R.K. ${arkMode} turn${sourceLocalId ? ` (${sourceLocalId})` : ''}.`,
          'allowed'
        );
        if (config.voice.autoSpeakReplies && assembled.trim()) {
          onSpeak(assembled, 'ark');
        }
      }
    } catch {
      if (controller.signal.aborted) {
        onUpdateLastArkMessage({
          content: assembled ? `${assembled}\n\n[Stopped by operator]` : 'Stopped by operator.',
          sourceTitle,
          sourceLocalId,
          error: false,
        });
      } else {
        failed = true;
        onUpdateLastArkMessage({
          content:
            'The private A.R.K. connection did not finish. Check Tailscale and your existing SSH access, or open Open WebUI.',
          error: true,
        });
      }
    } finally {
      arkAbortRef.current = null;
      setArkStreaming(false);
      requestState('ark', false, failed);
    }
  };

  const executeNovaTransmission = async (promptText: string, approvedExcerpt: string) => {
    const controller = new AbortController();
    novaAbortRef.current = controller;
    setNovaStreaming(true);
    requestState('nova', true, false);
    setNovaInput('');
    setStagedLocalExcerpt('');

    onAppendNovaMessage({
      id: `nova-u-${Date.now()}`,
      persona: 'nova',
      role: 'user',
      content: promptText,
      timestamp: new Date().toISOString(),
      approvedTransferSummary: approvedExcerpt
        ? `Explicitly approved ${approvedExcerpt.length}-char excerpt attached`
        : undefined,
    });

    onAppendNovaMessage({
      id: `nova-a-${Date.now() + 1}`,
      persona: 'nova',
      role: 'assistant',
      content: '',
      timestamp: new Date().toISOString(),
      model: 'gemini-4-hydrogen',
    });

    let failed = false;
    try {
      const resp = await fetch('/api/nova/chat', {
        method: 'POST',
        signal: controller.signal,
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          cloudIsolationEngaged: config.cloudIsolationEngaged,
          explicitlyAuthorized: config.novaExplicitlyAuthorized,
          useWebSearch: config.novaBudget.webSearchEnabled,
          prompt: promptText,
          approvedLocalExcerpt: approvedExcerpt,
          history: novaMessages.slice(-8).map((m) => ({role: m.role, content: m.content})),
        }),
      });

      if (!resp.ok || !resp.body) {
        const errPayload = (await resp.json().catch(() => ({}))) as {error?: string};
        failed = true;
        onUpdateLastNovaMessage(
          `N.O.V.A. Request Blocked/Failed: ${errPayload.error || `HTTP ${resp.status}`}`,
          undefined,
          true
        );
        onAudit(
          'N.O.V.A.',
          'nova_query',
          `Online query failed or blocked (${errPayload.error || resp.status}).`,
          'blocked'
        );
        return;
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let assembled = '';
      let finalSources: CitationSource[] = [];

      while (true) {
        const {done, value} = await reader.read();
        if (done) break;
        buf += decoder.decode(value, {stream: true});
        const events = buf.split('\n\n');
        buf = events.pop() ?? '';
        for (const ev of events) {
          const line = ev.replace(/^data:\s*/, '').trim();
          if (!line) continue;
          try {
            const parsed = JSON.parse(line) as {
              type: string;
              text?: string;
              sources?: CitationSource[];
              error?: string;
            };
            if (parsed.type === 'delta' && parsed.text) {
              assembled += parsed.text;
              onUpdateLastNovaMessage(assembled, finalSources, false);
            } else if (parsed.type === 'done') {
              finalSources = parsed.sources || [];
              onUpdateLastNovaMessage(assembled, finalSources, false);
            } else if (parsed.type === 'error') {
              failed = true;
              onUpdateLastNovaMessage(parsed.error || 'Online stream error.', undefined, true);
            }
          } catch {
            // Skip malformed chunk
          }
        }
      }

      if (!failed) {
        onUpdateConfig((prev) => ({
          ...prev,
          novaBudget: {
            ...prev.novaBudget,
            requestsToday: prev.novaBudget.requestsToday + 1,
            estimatedCharsToday:
              prev.novaBudget.estimatedCharsToday + promptText.length + assembled.length,
          },
        }));

        onAudit(
          'N.O.V.A.',
          'nova_query',
          `Completed online research query${approvedExcerpt ? ' (with operator-approved excerpt)' : ''}.`,
          'confirmed'
        );

        if (config.voice.autoSpeakReplies && assembled.trim()) {
          onSpeak(assembled, 'nova');
        }
      }
    } catch {
      if (!controller.signal.aborted) {
        failed = true;
        onUpdateLastNovaMessage('Unable to reach server N.O.V.A. gateway.', undefined, true);
      }
    } finally {
      novaAbortRef.current = null;
      setNovaStreaming(false);
      requestState('nova', false, failed);
    }
  };

  const handleNovaSend = () => {
    const promptText = novaInput.trim();
    if (!promptText || novaStreaming) return;
    if (config.cloudIsolationEngaged || !config.novaExplicitlyAuthorized) return;
    if (config.novaBudget.requestsToday >= config.novaBudget.dailyRequestLimit) {
      onAppendNovaMessage({
        id: `nova-cap-${Date.now()}`,
        persona: 'nova',
        role: 'system',
        content: `Daily N.O.V.A. cost-control cap (${config.novaBudget.dailyRequestLimit} requests) reached.`,
        timestamp: new Date().toISOString(),
        error: true,
      });
      return;
    }

    if (stagedLocalExcerpt.trim()) {
      onRequestExternalTransfer(stagedLocalExcerpt.trim(), (approvedText) => {
        void executeNovaTransmission(promptText, approvedText);
      });
    } else {
      void executeNovaTransmission(promptText, '');
    }
  };

  const stageDiagnosticSummaryForTransfer = () => {
    const summary = config.services
      .filter((s) => s.probeable)
      .map(
        (s) =>
          `${s.name}: ${s.status.toUpperCase()}${s.httpStatus ? ` (HTTP ${s.httpStatus})` : ''}`
      )
      .join('\n');
    setStagedLocalExcerpt(
      `[REDACTED STATUS SUMMARY — Verify no private hostnames, IPs, or secrets before approval]\n${summary}`
    );
  };

  const britishVoices = availableVoices.filter((v) => v.lang.toLowerCase().startsWith('en-gb'));
  const otherEnglishVoices = availableVoices.filter(
    (v) => v.lang.toLowerCase().startsWith('en') && !v.lang.toLowerCase().startsWith('en-gb')
  );

  const arkCoreState = isListening
    ? 'listening'
    : arkStreaming
      ? 'thinking'
      : isSpeaking && activePersona === 'ark'
        ? 'speaking'
        : 'idle';

  const novaCoreState = config.cloudIsolationEngaged
    ? 'locked'
    : novaStreaming
      ? 'thinking'
      : isSpeaking && activePersona === 'nova'
        ? 'speaking'
        : 'idle';

  return (
    <div className="space-y-5">
      {/* Header & Isolated Persona Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs hud-muted-text">
            Isolated Context Stores · Private SSH Owner Bridge & Separate Authorised Cloud AI
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold">Dual Intelligence Command Deck</h1>
        </div>

        <div className="flex items-center gap-2 border hud-border hud-surface p-1">
          <button
            type="button"
            onClick={() => setActivePersona('ark')}
            className={`px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activePersona === 'ark'
                ? 'bg-white/10 hud-primary-text'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            A.R.K. · Private Local
          </button>
          <button
            type="button"
            onClick={() => setActivePersona('nova')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activePersona === 'nova'
                ? 'bg-indigo-500/20 text-indigo-300'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            {config.cloudIsolationEngaged ? (
              <Lock className="h-3.5 w-3.5 text-amber-400" />
            ) : (
              <Globe className="h-3.5 w-3.5 text-indigo-400" />
            )}
            <span>N.O.V.A. · Online Research</span>
          </button>
        </div>
      </div>

      {activePersona === 'ark' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left Column: Larger A.R.K. Cinematic Hologram + Owner Modes + Local Voice */}
          <aside className="datapad-panel lg:col-span-4 p-5 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display text-lg font-semibold hud-primary-text">A.R.K.</h2>
                  <p className="text-xs hud-muted-text">Autonomous Resource Keeper · SSH Owner Bridge</p>
                </div>
                <span className="font-mono text-[11px] text-emerald-400">
                  {ownerBridgeAvailable ? 'SSH READY' : 'LOCAL ONLY'}
                </span>
              </div>

              <div className="flex justify-center py-1">
                <HolographicCore
                  persona="ark"
                  theme={config.theme}
                  state={arkCoreState}
                  audioLevel={audioLevel}
                  size={232}
                />
              </div>

              {/* A.R.K. Private Assistant Modes (chat, wiki, kit, water) */}
              <div className="space-y-2 border-t hud-border pt-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="hud-muted-text">HomeArk Bridge Mode</span>
                  <span className="font-mono text-[11px] text-slate-300">
                    {ownerBridgeAvailable ? 'mart@100.89.5.69' : 'Requires Windows desktop'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {ARK_MODES.map((m) => {
                    const Icon = m.icon;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setArkMode(m.id)}
                        className={`inline-flex items-center justify-center gap-1.5 border py-1.5 px-2 text-xs font-medium cursor-pointer ${
                          arkMode === m.id
                            ? 'hud-border-strong bg-white/10 hud-primary-text'
                            : 'hud-border text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>
                {arkMode === 'wiki' && (
                  <div className="pt-1">
                    <label className="block text-xs hud-muted-text mb-1">
                      Wikipedia article title (required)
                    </label>
                    <input
                      type="text"
                      value={wikiTitle}
                      maxLength={100}
                      onChange={(e) => setWikiTitle(e.target.value)}
                      placeholder="e.g. Water purification"
                      className="w-full border hud-border bg-black/50 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {/* Microphone Privacy & Browser Push-to-Talk / Wake Controls */}
              <div className="space-y-2.5 border-t hud-border pt-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-200">Microphone Privacy</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        voice: {...prev.voice, micKillSwitch: !prev.voice.micKillSwitch},
                      }))
                    }
                    className={`font-mono text-xs font-semibold cursor-pointer ${
                      config.voice.micKillSwitch ? 'text-rose-400' : 'text-emerald-400'
                    }`}
                  >
                    {config.voice.micKillSwitch ? 'MIC MUTED' : 'MIC ARMED'}
                  </button>
                </div>

                {(howlMicBusy || config.howlMicLockActive) && (
                  <div className="border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-200">
                    Howl has the microphone. A.R.K. capture is paused until the call ends.
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onTogglePushToTalk}
                    disabled={micBlocked}
                    className={`inline-flex items-center justify-center gap-1.5 border py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-40 ${
                      isListening && !config.voice.wakeWordEnabled
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'hud-border-strong hud-primary-text hover:bg-white/5'
                    }`}
                  >
                    {micBlocked ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                    <span>{isListening ? 'Stop Mic' : 'Push to Talk'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onToggleWakeWord}
                    disabled={micBlocked}
                    className={`inline-flex items-center justify-center gap-1.5 border py-1.5 text-xs font-medium cursor-pointer disabled:opacity-40 ${
                      config.voice.wakeWordEnabled
                        ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                        : 'hud-border text-slate-300 hover:bg-white/5'
                    }`}
                  >
                    <Radio className="h-3.5 w-3.5" />
                    <span>{config.voice.wakeWordEnabled ? 'Wake On' : 'Wake Word'}</span>
                  </button>
                </div>

                {voiceError && <p className="text-xs text-amber-400">{voiceError}</p>}
              </div>

              {/* Supplied Local Voice Controls (Parakeet / Whisper / Daniel 24 / Metered Playback) */}
              <ArkVoiceControls
                voice={config.voice}
                blocked={micBlocked}
                speaking={isSpeaking}
                playbackError={playbackError}
                defaultOpen
                onChange={(change) =>
                  onUpdateConfig((prev) => ({...prev, voice: {...prev.voice, ...change}}))
                }
                onDraft={(draft) => setArkInput(draft)}
                onSample={onPlayVoiceSample}
                onStopAudio={onStopSpeaking}
              />
            </div>

            <div className="border-t hud-border pt-3 text-xs hud-muted-text flex items-center justify-between">
              <span>Zero external AI traffic</span>
              <button
                type="button"
                onClick={onClearArkHistory}
                className="inline-flex items-center gap-1 text-slate-400 hover:text-rose-400 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear A.R.K. Log</span>
              </button>
            </div>
          </aside>

          {/* Right Column: A.R.K. Isolated Private Conversation Thread */}
          <section className="datapad-panel lg:col-span-8 flex flex-col min-h-[620px] max-h-[780px]">
            <div className="border-b hud-border px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs">
                <ShieldCheck className="h-4 w-4 hud-primary-text shrink-0" />
                <span className="text-slate-200 font-medium">
                  Isolated A.R.K. Context · {arkMessages.length} turn(s)
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('knowledge')}
                className="inline-flex items-center gap-1.5 border border-amber-500/40 px-2.5 py-1 text-xs text-amber-200 hover:bg-amber-500/10 cursor-pointer"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>Emergency Centre (:8443) Takes Precedence</span>
              </button>
            </div>

            <div ref={arkScrollRef} className="flex-1 overflow-y-auto p-5 space-y-4">
              {arkMessages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-4">
                  <p className="font-display text-lg font-semibold text-slate-100">
                    A.R.K. Private Assistant Ready
                  </p>
                  <p className="text-xs leading-relaxed hud-muted-text">
                    Connects directly over your existing Windows Ed25519 SSH owner bridge—no model
                    picker, Ollama port exposure, or cloud key required. Local failures never fail
                    over to N.O.V.A.
                  </p>
                  <div className="flex flex-wrap justify-center gap-2 pt-2">
                    {[
                      'Reply with ready',
                      'System briefing',
                      'Run diagnostics',
                      'Open emergency centre',
                    ].map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void sendArkMessage(prompt)}
                        className="border hud-border px-3 py-1.5 text-xs text-slate-200 hover:bg-white/5 cursor-pointer"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                arkMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[85%] border p-4 text-sm leading-relaxed ${
                        msg.role === 'user'
                          ? 'hud-border-strong bg-white/[0.04] text-slate-100'
                          : msg.error
                            ? 'border-amber-500/40 bg-amber-950/20 text-amber-100'
                            : 'hud-border hud-surface-alt text-slate-200'
                      }`}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-4 text-xs hud-muted-text">
                        <span className="font-mono font-medium">
                          {msg.role === 'user' ? 'Operator' : 'A.R.K.'}
                          {msg.mode ? ` · ${msg.mode.toUpperCase()}` : ''}
                        </span>
                        <span className="font-mono">
                          {new Date(msg.timestamp).toLocaleTimeString('en-GB')}
                        </span>
                      </div>

                      {msg.sourceTitle && msg.sourceLocalId && (
                        <div className="mb-2 border hud-border-strong bg-black/40 px-2.5 py-1.5 text-xs flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium hud-primary-text">
                            Source: {msg.sourceTitle}
                          </span>
                          <span className="font-mono text-[11px] hud-muted-text">
                            {msg.sourceLocalId}
                          </span>
                        </div>
                      )}

                      {msg.emergencyPrecedence && (
                        <div className="mb-2 border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs text-amber-200">
                          Official Emergency Centre Reference Takes Precedence
                        </div>
                      )}

                      <div className="whitespace-pre-wrap">{msg.content || '…'}</div>

                      {msg.role === 'assistant' && !msg.error && msg.content.trim() && (
                        <div className="mt-2.5 flex justify-end">
                          <button
                            type="button"
                            onClick={() => onSpeak(msg.content, 'ark')}
                            disabled={isSpeaking}
                            className="border hud-border px-2 py-0.5 font-mono text-[10px] text-slate-300 hover:bg-white/5 disabled:opacity-40 cursor-pointer"
                          >
                            Read aloud
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Composer */}
            <div className="border-t hud-border p-4">
              {interimTranscript && (
                <div className="mb-2 font-mono text-xs hud-primary-text">
                  Live transcript: {interimTranscript}
                </div>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendArkMessage();
                }}
                className="flex items-center gap-2.5"
              >
                <input
                  type="text"
                  value={arkInput}
                  maxLength={900}
                  onChange={(e) => setArkInput(e.target.value)}
                  placeholder={
                    arkMode === 'wiki'
                      ? 'Ask a question about the Wikipedia article above…'
                      : 'Review dictated draft or type a private A.R.K. message…'
                  }
                  className="flex-1 border hud-border bg-black/50 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                {arkStreaming ? (
                  <button
                    type="button"
                    onClick={stopArkTurn}
                    className="inline-flex items-center gap-1.5 border border-rose-500/60 bg-rose-500/15 px-4 py-2.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                  >
                    <Square className="h-3.5 w-3.5" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!arkInput.trim()}
                    className="datapad-chamfer-sm inline-flex items-center gap-2 border hud-border-strong bg-white/10 px-4 py-2.5 text-xs font-semibold hud-primary-text hover:bg-white/15 disabled:opacity-40 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Send</span>
                  </button>
                )}
              </form>
            </div>
          </section>
        </div>
      ) : (
        /* N.O.V.A. ISOLATED ONLINE WORKSPACE */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <aside className="datapad-panel lg:col-span-4 p-5 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display text-lg font-semibold text-indigo-300">N.O.V.A.</h2>
                  <p className="text-xs hud-muted-text">Networked Online Virtual Assistant</p>
                </div>
                <span
                  className={`font-mono text-xs font-semibold ${
                    config.cloudIsolationEngaged ? 'text-amber-400' : 'text-indigo-300'
                  }`}
                >
                  {config.cloudIsolationEngaged ? 'ISOLATED' : 'ONLINE READY'}
                </span>
              </div>

              <div className="flex justify-center py-1">
                <HolographicCore
                  persona="nova"
                  theme={config.theme}
                  state={novaCoreState}
                  audioLevel={audioLevel}
                  size={232}
                />
              </div>

              {/* Cloud Isolation Switch */}
              <div className="border hud-border bg-black/30 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-200">Cloud Isolation Switch</span>
                  {config.cloudIsolationEngaged ? (
                    <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  ) : (
                    <ShieldAlert className="h-4 w-4 text-amber-400" />
                  )}
                </div>
                <p className="text-xs leading-relaxed hud-muted-text">
                  {config.cloudIsolationEngaged
                    ? 'External AI requests are blocked by default. A.R.K. continues operating locally.'
                    : 'Online research unlocked. No private HomeArk data leaves without explicit preview approval.'}
                </p>
                <button
                  type="button"
                  onClick={onRequestToggleCloudIsolation}
                  className={`w-full inline-flex items-center justify-center gap-2 border py-2 text-xs font-semibold cursor-pointer ${
                    config.cloudIsolationEngaged
                      ? 'border-indigo-400/50 bg-indigo-500/15 text-indigo-200 hover:bg-indigo-500/25'
                      : 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                  }`}
                >
                  {config.cloudIsolationEngaged ? (
                    <>
                      <Unlock className="h-3.5 w-3.5" />
                      <span>Disengage Cloud Isolation</span>
                    </>
                  ) : (
                    <>
                      <Lock className="h-3.5 w-3.5" />
                      <span>Re-Engage Cloud Isolation</span>
                    </>
                  )}
                </button>
              </div>

              {/* Cost Controls & Grounding */}
              <div className="space-y-3 border-t hud-border pt-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="hud-muted-text">Daily Request Cap</span>
                  <span className="font-mono text-slate-200">
                    {config.novaBudget.requestsToday} / {config.novaBudget.dailyRequestLimit}
                  </span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={100}
                  step={5}
                  value={config.novaBudget.dailyRequestLimit}
                  onChange={(e) =>
                    onUpdateConfig((prev) => ({
                      ...prev,
                      novaBudget: {
                        ...prev.novaBudget,
                        dailyRequestLimit: Number(e.target.value),
                      },
                    }))
                  }
                  className="w-full accent-indigo-400"
                />
                <label className="flex items-center justify-between text-slate-300 cursor-pointer">
                  <span>Google Search Web Grounding</span>
                  <input
                    type="checkbox"
                    checked={config.novaBudget.webSearchEnabled}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        novaBudget: {
                          ...prev.novaBudget,
                          webSearchEnabled: e.target.checked,
                        },
                      }))
                    }
                    className="accent-indigo-400"
                  />
                </label>

                <div>
                  <label className="block hud-muted-text mb-1">N.O.V.A. Distinct Voice</label>
                  <select
                    value={config.voice.preferredNovaVoiceUri}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        voice: {...prev.voice, preferredNovaVoiceUri: e.target.value},
                      }))
                    }
                    className="w-full border hud-border bg-black/50 px-2.5 py-1.5 text-xs text-slate-200"
                  >
                    <option value="">Automatic Distinct Online Voice</option>
                    {otherEnglishVoices.slice(0, 14).map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                    {britishVoices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </select>
                </div>

                {isSpeaking && (
                  <button
                    type="button"
                    onClick={onStopSpeaking}
                    className="inline-flex items-center gap-1.5 text-rose-400 hover:underline cursor-pointer"
                  >
                    <VolumeX className="h-3.5 w-3.5" />
                    <span>Interrupt speech</span>
                  </button>
                )}
              </div>
            </div>

            <div className="border-t hud-border pt-3 text-xs hud-muted-text flex items-center justify-between">
              <span>{novaBackendConfigured ? 'Server Configured' : 'Unconfigured on Host'}</span>
              <button
                type="button"
                onClick={onClearNovaHistory}
                className="inline-flex items-center gap-1 text-slate-400 hover:text-rose-400 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear N.O.V.A. Log</span>
              </button>
            </div>
          </aside>

          <section className="datapad-panel lg:col-span-8 flex flex-col min-h-[620px] max-h-[780px]">
            <div className="border-b hud-border px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs">
                <Globe className="h-4 w-4 text-indigo-400 shrink-0" />
                <span className="text-slate-200 font-medium">
                  Isolated N.O.V.A. Research Thread · Zero Private HomeArk Access
                </span>
              </div>
              <button
                type="button"
                onClick={stageDiagnosticSummaryForTransfer}
                disabled={config.cloudIsolationEngaged}
                className="inline-flex items-center gap-1.5 border hud-border px-2.5 py-1 text-xs text-indigo-300 hover:bg-indigo-500/10 disabled:opacity-40 cursor-pointer"
              >
                <Upload className="h-3 w-3" />
                <span>Stage Redacted Excerpt</span>
              </button>
            </div>

            <div ref={novaScrollRef} className="flex-1 overflow-y-auto p-5 space-y-4">
              {config.cloudIsolationEngaged ? (
                <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-4">
                  <Lock className="h-10 w-10 text-amber-400" />
                  <h3 className="font-display text-lg font-semibold text-slate-100">
                    Cloud Isolation Engaged
                  </h3>
                  <p className="text-xs leading-relaxed text-slate-300">
                    N.O.V.A. online intelligence is disabled by default so private HomeArk context,
                    A.R.K. history, audio, and Howl messages never leave your workstation.
                  </p>
                  <button
                    type="button"
                    onClick={onRequestToggleCloudIsolation}
                    className="datapad-chamfer-sm border border-indigo-400/50 bg-indigo-500/15 px-4 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25 cursor-pointer"
                  >
                    Authorize & Unlock N.O.V.A.
                  </button>
                </div>
              ) : novaMessages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-4">
                  <p className="font-display text-lg font-semibold text-indigo-200">
                    N.O.V.A. Online Research Ready
                  </p>
                  <p className="text-xs leading-relaxed hud-muted-text">
                    Ask external research questions with live web citations. Private data is never
                    transmitted unless you stage and explicitly approve an excerpt preview.
                  </p>
                </div>
              ) : (
                novaMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[85%] border p-4 text-sm leading-relaxed ${
                        msg.role === 'user'
                          ? 'border-indigo-400/40 bg-indigo-500/10 text-slate-100'
                          : msg.error
                            ? 'border-rose-500/40 bg-rose-950/20 text-rose-200'
                            : 'hud-border hud-surface-alt text-slate-200'
                      }`}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-4 text-xs hud-muted-text">
                        <span className="font-mono font-medium">
                          {msg.role === 'user' ? 'Operator' : 'N.O.V.A.'}
                        </span>
                        <span className="font-mono">
                          {new Date(msg.timestamp).toLocaleTimeString('en-GB')}
                        </span>
                      </div>
                      {msg.approvedTransferSummary && (
                        <div className="mb-2 border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs text-amber-200">
                          {msg.approvedTransferSummary}
                        </div>
                      )}
                      <div className="whitespace-pre-wrap">{msg.content || '…'}</div>
                      {msg.sources && msg.sources.length > 0 && (
                        <div className="mt-3 border-t hud-border pt-2.5 space-y-1">
                          <div className="text-xs font-medium text-indigo-300">Web Citations</div>
                          <div className="flex flex-wrap gap-x-4 gap-y-1">
                            {msg.sources.map((src) => (
                              <a
                                key={src.url}
                                href={src.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs text-indigo-300 hover:underline"
                              >
                                <span className="truncate max-w-[240px]">
                                  {src.title || src.url}
                                </span>
                                <ExternalLink className="h-3 w-3 shrink-0" />
                              </a>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {stagedLocalExcerpt && !config.cloudIsolationEngaged && (
              <div className="border-t border-amber-500/40 bg-amber-950/20 px-4 py-3 space-y-2">
                <div className="flex items-center justify-between text-xs text-amber-300">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Staged Excerpt — Review & Redact Before Approval Gate
                  </span>
                  <button
                    type="button"
                    onClick={() => setStagedLocalExcerpt('')}
                    className="text-slate-400 hover:text-white cursor-pointer"
                  >
                    Discard
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={stagedLocalExcerpt}
                  onChange={(e) => setStagedLocalExcerpt(e.target.value)}
                  className="w-full border border-amber-500/30 bg-black/50 p-2 font-mono text-xs text-slate-200 focus:outline-none"
                />
              </div>
            )}

            <div className="border-t hud-border p-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleNovaSend();
                }}
                className="flex items-center gap-2.5"
              >
                <input
                  type="text"
                  value={novaInput}
                  onChange={(e) => setNovaInput(e.target.value)}
                  disabled={config.cloudIsolationEngaged}
                  placeholder={
                    config.cloudIsolationEngaged
                      ? 'Disengage Cloud Isolation to query N.O.V.A.'
                      : 'Ask N.O.V.A. for live web research…'
                  }
                  className="flex-1 border hud-border bg-black/50 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none disabled:opacity-45"
                />
                {novaStreaming ? (
                  <button
                    type="button"
                    onClick={stopNovaTurn}
                    className="inline-flex items-center gap-1.5 border border-rose-500/60 bg-rose-500/15 px-4 py-2.5 text-xs font-semibold text-rose-200 cursor-pointer"
                  >
                    <Square className="h-3.5 w-3.5" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={config.cloudIsolationEngaged || !novaInput.trim()}
                    className="datapad-chamfer-sm inline-flex items-center gap-2 border border-indigo-400/50 bg-indigo-500/15 px-4 py-2.5 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25 disabled:opacity-40 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{stagedLocalExcerpt ? 'Review & Send' : 'Query Web'}</span>
                  </button>
                )}
              </form>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
