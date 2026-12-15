import React, {useEffect, useRef, useState} from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Globe,
  Lock,
  Mic,
  MicOff,
  Radio,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {EMERGENCY_REFERENCE_DOCS} from '../data/homearkDefaults';
import type {
  ArkProfile,
  ChatMessage,
  CitationSource,
  HomeArkConfigState,
  HudSection,
} from '../types/homeark';
import {HolographicCore} from './HolographicCore';

interface DualIntelligenceViewProps {
  config: HomeArkConfigState;
  arkMessages: ChatMessage[];
  novaMessages: ChatMessage[];
  isListening: boolean;
  isSpeaking: boolean;
  audioLevel: number;
  interimTranscript: string;
  voiceError: string | null;
  availableVoices: SpeechSynthesisVoice[];
  novaBackendConfigured: boolean;
  onUpdateConfig: (updater: (prev: HomeArkConfigState) => HomeArkConfigState) => void;
  onAppendArkMessage: (msg: ChatMessage) => void;
  onUpdateLastArkMessage: (content: string, error?: boolean) => void;
  onClearArkHistory: () => void;
  onAppendNovaMessage: (msg: ChatMessage) => void;
  onUpdateLastNovaMessage: (content: string, sources?: CitationSource[], error?: boolean) => void;
  onClearNovaHistory: () => void;
  onRequestToggleCloudIsolation: () => void;
  onRequestExternalTransfer: (excerpt: string, onApproved: (approvedText: string) => void) => void;
  onTogglePushToTalk: () => void;
  onToggleWakeWord: () => void;
  onSpeak: (text: string, persona: 'ark' | 'nova') => void;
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

export const DualIntelligenceView: React.FC<DualIntelligenceViewProps> = ({
  config,
  arkMessages,
  novaMessages,
  isListening,
  isSpeaking,
  audioLevel,
  interimTranscript,
  voiceError,
  availableVoices,
  novaBackendConfigured,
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
  onStopSpeaking,
  onExecuteLocalDirective,
  onNavigate,
  onAudit,
}) => {
  const [activePersona, setActivePersona] = useState<'ark' | 'nova'>('ark');
  const [arkInput, setArkInput] = useState('');
  const [novaInput, setNovaInput] = useState('');
  const [arkStreaming, setArkStreaming] = useState(false);
  const [novaStreaming, setNovaStreaming] = useState(false);

  // Ollama model discovery state
  const [ollamaModels, setOllamaModels] = useState<string[]>([]);
  const [ollamaStatus, setOllamaStatus] = useState<string>('Not queried yet');
  const [checkingOllama, setCheckingOllama] = useState(false);

  // Emergency Centre priority reference attach for A.R.K.
  const [selectedEmergencyId, setSelectedEmergencyId] = useState<string>('');

  // Staged local excerpt awaiting explicit operator transfer approval for N.O.V.A.
  const [stagedLocalExcerpt, setStagedLocalExcerpt] = useState<string>('');

  const arkScrollRef = useRef<HTMLDivElement | null>(null);
  const novaScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    arkScrollRef.current?.scrollTo({top: arkScrollRef.current.scrollHeight, behavior: 'smooth'});
  }, [arkMessages]);

  useEffect(() => {
    novaScrollRef.current?.scrollTo({top: novaScrollRef.current.scrollHeight, behavior: 'smooth'});
  }, [novaMessages]);

  const activeArkModel =
    config.arkActiveProfile === 'reasoning'
      ? config.arkProfiles.reasoningModel
      : config.arkActiveProfile === 'expert'
        ? config.arkProfiles.expertModel
        : config.arkProfiles.assistantModel;

  const queryLocalOllamaModels = async () => {
    if (!config.ollamaBridgeUrl.trim()) {
      setOllamaStatus('Configure your local Ollama bridge URL in Setup Wizard first.');
      return;
    }
    setCheckingOllama(true);
    setOllamaStatus('Querying local Ollama bridge...');
    try {
      const resp = await fetch('/api/ark/models', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({ollamaBaseUrl: config.ollamaBridgeUrl}),
      });
      const data = (await resp.json()) as {
        reachable?: boolean;
        models?: Array<{name: string}>;
        message?: string;
        errorCode?: string;
      };
      if (data.reachable && Array.isArray(data.models)) {
        const names = data.models.map((m) => m.name);
        setOllamaModels(names);
        setOllamaStatus(`Connected · ${names.length} local model(s) verified`);
        onAudit('A.R.K.', 'refresh_ollama_models', `Discovered ${names.length} local Ollama models.`, 'allowed');
      } else {
        setOllamaModels([]);
        setOllamaStatus(data.message || `Unreachable (${data.errorCode || 'OFFLINE'})`);
        onAudit(
          'A.R.K.',
          'refresh_ollama_models',
          `Local Ollama bridge unreachable (${data.errorCode || 'OFFLINE'}).`,
          'denied'
        );
      }
    } catch {
      setOllamaStatus('Bridge request failed.');
    } finally {
      setCheckingOllama(false);
    }
  };

  const sendArkMessage = async (rawText?: string) => {
    const text = (rawText ?? arkInput).trim();
    if (!text || arkStreaming) return;
    setArkInput('');

    const emergencyDoc = EMERGENCY_REFERENCE_DOCS.find((d) => d.id === selectedEmergencyId);
    const userMsg: ChatMessage = {
      id: `ark-u-${Date.now()}`,
      persona: 'ark',
      role: 'user',
      content: text,
      timestamp: new Date().toISOString(),
      profile: config.arkActiveProfile,
    };
    onAppendArkMessage(userMsg);

    // 1. Check safe offline allowlisted HUD directives first (works even with Ollama offline)
    const directive = onExecuteLocalDirective(text);
    if (directive.handled && directive.reply) {
      const replyMsg: ChatMessage = {
        id: `ark-a-${Date.now()}`,
        persona: 'ark',
        role: 'assistant',
        content: directive.reply,
        timestamp: new Date().toISOString(),
        profile: config.arkActiveProfile,
        model: 'HUD Allowlist Engine (Local)',
      };
      onAppendArkMessage(replyMsg);
      if (config.voice.autoSpeakReplies) {
        onSpeak(directive.reply, 'ark');
      }
      return;
    }

    if (!config.ollamaBridgeUrl.trim() || !activeArkModel.trim()) {
      const unconfiguredNote =
        'A.R.K. local Ollama bridge or model name is not configured yet. Set your private HomeArk Ollama URL and installed model name in Setup Wizard (or use Query Ollama on your LAN/Tailscale workstation).';
      onAppendArkMessage({
        id: `ark-a-${Date.now() + 1}`,
        persona: 'ark',
        role: 'assistant',
        content: unconfiguredNote,
        timestamp: new Date().toISOString(),
        profile: config.arkActiveProfile,
        error: true,
      });
      return;
    }

    // 2. Stream via local HomeArk Ollama bridge (never routed externally)
    setArkStreaming(true);
    const placeholder: ChatMessage = {
      id: `ark-a-${Date.now() + 1}`,
      persona: 'ark',
      role: 'assistant',
      content: emergencyDoc
        ? `[Official Emergency Centre Reference ${emergencyDoc.code} takes precedence over generated advice]\n\n`
        : '',
      timestamp: new Date().toISOString(),
      profile: config.arkActiveProfile,
      model: activeArkModel,
      emergencyPrecedence: Boolean(emergencyDoc),
    };
    onAppendArkMessage(placeholder);

    const emergencyContext = emergencyDoc
      ? `${emergencyDoc.code} — ${emergencyDoc.title}\nSource: ${emergencyDoc.source}\nSteps:\n${emergencyDoc.steps
          .map((s, i) => `${i + 1}. ${s}`)
          .join('\n')}`
      : '';

    try {
      const resp = await fetch('/api/ark/chat', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          ollamaBaseUrl: config.ollamaBridgeUrl,
          model: activeArkModel,
          profile: config.arkActiveProfile,
          emergencyContext,
          messages: [
            ...arkMessages.slice(-12).map((m) => ({role: m.role, content: m.content})),
            {role: 'user', content: text},
          ],
        }),
      });

      if (!resp.ok || !resp.body) {
        const errPayload = (await resp.json().catch(() => ({}))) as {error?: string; detail?: string};
        const offlineNote = [
          emergencyDoc
            ? `OFFICIAL EMERGENCY REFERENCE (${emergencyDoc.code} — ${emergencyDoc.title}):\n${emergencyDoc.steps
                .map((s, i) => `${i + 1}. ${s}`)
                .join('\n')}\n\n`
            : '',
          `A.R.K. Local Bridge Unavailable: ${errPayload.error || `HTTP ${resp.status}`}.`,
          errPayload.detail ||
            'Connect HomeArk Command on your LAN/Tailscale Windows 11 workstation or update the Ollama Bridge URL in Setup Wizard. Offline HUD directives (e.g., "system briefing", "run diagnostics", "open emergency", "switch to imperial") remain active.',
        ]
          .filter(Boolean)
          .join('\n');
        onUpdateLastArkMessage(offlineNote, true);
        if (config.voice.autoSpeakReplies) {
          onSpeak(
            emergencyDoc
              ? `Priority emergency reference ${emergencyDoc.title}. Local Ollama bridge is currently unreachable.`
              : 'Local Ollama bridge is currently unreachable. Please check your HomeArk network connection.',
            'ark'
          );
        }
        return;
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let assembled = placeholder.content;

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
            const parsed = JSON.parse(line) as {type: string; text?: string};
            if (parsed.type === 'delta' && parsed.text) {
              assembled += parsed.text;
              onUpdateLastArkMessage(assembled, false);
            }
          } catch {
            // Skip malformed chunks
          }
        }
      }

      if (config.voice.autoSpeakReplies && assembled.trim()) {
        onSpeak(assembled, 'ark');
      }
    } catch {
      onUpdateLastArkMessage(
        'A.R.K. could not reach the local integration layer. Verify the server is running.',
        true
      );
    } finally {
      setArkStreaming(false);
    }
  };

  const executeNovaTransmission = async (promptText: string, approvedExcerpt: string) => {
    setNovaStreaming(true);
    setNovaInput('');
    setStagedLocalExcerpt('');

    const userMsg: ChatMessage = {
      id: `nova-u-${Date.now()}`,
      persona: 'nova',
      role: 'user',
      content: promptText,
      timestamp: new Date().toISOString(),
      approvedTransferSummary: approvedExcerpt
        ? `Explicitly approved ${approvedExcerpt.length}-char local excerpt attached`
        : undefined,
    };
    onAppendNovaMessage(userMsg);

    const placeholder: ChatMessage = {
      id: `nova-a-${Date.now() + 1}`,
      persona: 'nova',
      role: 'assistant',
      content: '',
      timestamp: new Date().toISOString(),
      model: 'gemini-4-hydrogen',
    };
    onAppendNovaMessage(placeholder);

    try {
      const resp = await fetch('/api/nova/chat', {
        method: 'POST',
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
              onUpdateLastNovaMessage(parsed.error || 'Online stream error.', undefined, true);
            }
          } catch {
            // Skip malformed chunk
          }
        }
      }

      // Increment N.O.V.A. budget usage counter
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
    } catch {
      onUpdateLastNovaMessage('Unable to reach server N.O.V.A. gateway.', undefined, true);
    } finally {
      setNovaStreaming(false);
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
        content: `Daily N.O.V.A. cost-control cap (${config.novaBudget.dailyRequestLimit} requests) reached. Adjust the budget ceiling in Security & Policy if additional online queries are approved.`,
        timestamp: new Date().toISOString(),
        error: true,
      });
      return;
    }

    if (stagedLocalExcerpt.trim()) {
      onRequestExternalTransfer(stagedLocalExcerpt.trim(), (approvedText) => {
        executeNovaTransmission(promptText, approvedText);
      });
    } else {
      executeNovaTransmission(promptText, '');
    }
  };

  const stageDiagnosticSummaryForTransfer = () => {
    const summary = config.services
      .filter((s) => s.probeable)
      .map(
        (s) =>
          `${s.name}: ${s.status.toUpperCase()}${s.httpStatus ? ` (HTTP ${s.httpStatus})` : ''}${
            s.errorCode ? ` [${s.errorCode}]` : ''
          }`
      )
      .join('\n');
    setStagedLocalExcerpt(
      `[REDACTED DIAGNOSTIC SNAPSHOT — Verify no private hostnames/secrets before approval]\n${summary}`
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
    <div className="space-y-6">
      {/* Header & Isolated Persona Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs hud-muted-text">
            Isolated Context Stores · Separate Credentials, Voices & Permissions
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
            A.R.K. · Local Offline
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

      {/* Main Split Console: Left Core/Voice/Controls + Right Isolated Conversation Thread */}
      {activePersona === 'ark' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left Column: A.R.K. Core, Model Profiles & Local Voice Controls */}
          <aside className="datapad-panel lg:col-span-4 p-5 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display text-lg font-semibold hud-primary-text">A.R.K.</h2>
                  <p className="text-xs hud-muted-text">Autonomous Resource Keeper · Offline Core</p>
                </div>
                <span className="font-mono text-xs text-emerald-400">LOCAL ONLY</span>
              </div>

              <div className="flex justify-center py-2">
                <HolographicCore
                  persona="ark"
                  theme={config.theme}
                  state={arkCoreState}
                  audioLevel={audioLevel}
                  size={172}
                />
              </div>

              {/* Capability Tiers: Assistant / Reasoning / Expert */}
              <div className="space-y-2 border-t hud-border pt-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="hud-muted-text">HomeArk Capability Tier</span>
                  <span className="font-mono text-slate-200">{activeArkModel}</span>
                </div>
                <div className="grid grid-cols-3 gap-1 border hud-border p-1">
                  {(['assistant', 'reasoning', 'expert'] as ArkProfile[]).map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      onClick={() =>
                        onUpdateConfig((prev) => ({...prev, arkActiveProfile: tier}))
                      }
                      className={`py-1.5 text-xs font-medium capitalize cursor-pointer ${
                        config.arkActiveProfile === tier
                          ? 'bg-white/10 hud-primary-text'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {tier}
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-xs hud-muted-text truncate">{ollamaStatus}</span>
                  <button
                    type="button"
                    onClick={queryLocalOllamaModels}
                    disabled={checkingOllama}
                    className="inline-flex items-center gap-1 border hud-border px-2.5 py-1 text-xs text-slate-200 hover:bg-white/5 shrink-0 cursor-pointer"
                  >
                    <RefreshCw className={`h-3 w-3 ${checkingOllama ? 'animate-spin' : ''}`} />
                    <span>Query Ollama</span>
                  </button>
                </div>
                {ollamaModels.length > 0 && (
                  <select
                    value={activeArkModel}
                    onChange={(e) => {
                      const val = e.target.value;
                      onUpdateConfig((prev) => ({
                        ...prev,
                        arkProfiles: {
                          ...prev.arkProfiles,
                          [prev.arkActiveProfile === 'reasoning'
                            ? 'reasoningModel'
                            : prev.arkActiveProfile === 'expert'
                              ? 'expertModel'
                              : 'assistantModel']: val,
                        },
                      }));
                    }}
                    className="w-full border hud-border bg-black/50 px-2.5 py-1.5 font-mono text-xs text-slate-100"
                  >
                    {ollamaModels.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Voice Controls & British Voice Selector */}
              <div className="space-y-3 border-t hud-border pt-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-200">Interactive Voice Engine</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        voice: {...prev.voice, micKillSwitch: !prev.voice.micKillSwitch},
                      }))
                    }
                    className={`text-xs font-medium cursor-pointer ${
                      config.voice.micKillSwitch ? 'text-rose-400' : 'text-emerald-400'
                    }`}
                  >
                    {config.voice.micKillSwitch ? 'Mic Killed' : 'Mic Armed'}
                  </button>
                </div>

                {config.howlMicLockActive && (
                  <div className="border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-200">
                    Howl call microphone lock active. A.R.K. listening is suspended until call ends.
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onTogglePushToTalk}
                    disabled={config.voice.micKillSwitch || config.howlMicLockActive}
                    className={`inline-flex items-center justify-center gap-1.5 border py-2 text-xs font-semibold cursor-pointer disabled:opacity-40 ${
                      isListening && !config.voice.wakeWordEnabled
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'hud-border-strong hud-primary-text hover:bg-white/5'
                    }`}
                  >
                    {config.voice.micKillSwitch ? (
                      <MicOff className="h-3.5 w-3.5" />
                    ) : (
                      <Mic className="h-3.5 w-3.5" />
                    )}
                    <span>{isListening ? 'Stop Mic' : 'Push to Talk'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleWakeWord}
                    disabled={config.voice.micKillSwitch || config.howlMicLockActive}
                    className={`inline-flex items-center justify-center gap-1.5 border py-2 text-xs font-medium cursor-pointer disabled:opacity-40 ${
                      config.voice.wakeWordEnabled
                        ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                        : 'hud-border text-slate-300 hover:bg-white/5'
                    }`}
                  >
                    <Radio className="h-3.5 w-3.5" />
                    <span>{config.voice.wakeWordEnabled ? 'Wake Active' : 'Wake Word'}</span>
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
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
                    <span>Speak replies</span>
                  </label>

                  {isSpeaking ? (
                    <button
                      type="button"
                      onClick={onStopSpeaking}
                      className="inline-flex items-center gap-1 text-rose-400 hover:underline cursor-pointer"
                    >
                      <VolumeX className="h-3.5 w-3.5" />
                      <span>Interrupt</span>
                    </button>
                  ) : (
                    <span className="hud-muted-text inline-flex items-center gap-1">
                      <Volume2 className="h-3.5 w-3.5" />
                      <span>en-GB British</span>
                    </span>
                  )}
                </div>

                <div>
                  <label className="block text-xs hud-muted-text mb-1">
                    A.R.K. Voice (British en-GB Preferred)
                  </label>
                  <select
                    value={config.voice.preferredArkVoiceUri}
                    onChange={(e) =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        voice: {...prev.voice, preferredArkVoiceUri: e.target.value},
                      }))
                    }
                    className="w-full border hud-border bg-black/50 px-2.5 py-1.5 text-xs text-slate-200"
                  >
                    <option value="">Automatic British English (en-GB)</option>
                    {britishVoices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                    {otherEnglishVoices.slice(0, 12).map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </select>
                </div>

                {voiceError && (
                  <p className="text-xs text-amber-400 leading-relaxed">{voiceError}</p>
                )}
              </div>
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

          {/* Right Column: A.R.K. Isolated Conversation Workspace */}
          <section className="datapad-panel lg:col-span-8 flex flex-col min-h-[600px] max-h-[740px]">
            {/* Top Context Bar: Emergency Precedence Attachment */}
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

            {/* Transcript Viewport */}
            <div ref={arkScrollRef} className="flex-1 overflow-y-auto p-5 space-y-4">
              {arkMessages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-4">
                  <p className="font-display text-lg font-semibold text-slate-100">
                    A.R.K. Standing By on Private Local Store
                  </p>
                  <p className="text-xs leading-relaxed hud-muted-text">
                    Conversations here remain strictly local and never transmit to external cloud
                    providers. Try an offline HUD command or link your HomeArk Ollama bridge to
                    converse with local models.
                  </p>
                  <div className="flex flex-wrap justify-center gap-2 pt-2">
                    {[
                      'System briefing',
                      'Run diagnostics',
                      'Open emergency centre',
                      'Switch to imperial theme',
                    ].map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => sendArkMessage(prompt)}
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
                          {msg.model ? ` · ${msg.model}` : ''}
                        </span>
                        <span className="font-mono">
                          {new Date(msg.timestamp).toLocaleTimeString('en-GB')}
                        </span>
                      </div>
                      {msg.emergencyPrecedence && (
                        <div className="mb-2 border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs text-amber-200">
                          Official Emergency Centre Reference Takes Precedence
                        </div>
                      )}
                      <div className="whitespace-pre-wrap">{msg.content || '...'}</div>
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
                  sendArkMessage();
                }}
                className="flex items-center gap-2.5"
              >
                <input
                  type="text"
                  value={arkInput}
                  onChange={(e) => setArkInput(e.target.value)}
                  placeholder="Speak or type an A.R.K. local directive or HomeArk query..."
                  className="flex-1 border hud-border bg-black/50 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!arkInput.trim() || arkStreaming}
                  className="datapad-chamfer-sm inline-flex items-center gap-2 border hud-border-strong bg-white/10 px-4 py-2.5 text-xs font-semibold hud-primary-text hover:bg-white/15 disabled:opacity-40 cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{arkStreaming ? 'Streaming' : 'Transmit'}</span>
                </button>
              </form>
            </div>
          </section>
        </div>
      ) : (
        /* N.O.V.A. ISOLATED ONLINE WORKSPACE */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left Column: N.O.V.A. Core, Cloud Isolation Lock & Cost Controls */}
          <aside className="datapad-panel lg:col-span-4 p-5 flex flex-col justify-between gap-5">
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

              <div className="flex justify-center py-2">
                <HolographicCore
                  persona="nova"
                  theme={config.theme}
                  state={novaCoreState}
                  audioLevel={audioLevel}
                  size={172}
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
                    ? 'External AI requests are strictly disabled. A.R.K. continues operating locally without interruption.'
                    : 'Online Gemini research unlocked. No private HomeArk data is sent without explicit preview & approval.'}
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

              {/* Cost Controls & Grounding Options */}
              <div className="space-y-3 border-t hud-border pt-4 text-xs">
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
                <div className="flex items-center justify-between hud-muted-text">
                  <span>Prompt retention</span>
                  <span className="font-mono text-slate-300">store: false (0 days)</span>
                </div>
                <label className="flex items-center justify-between text-slate-300 cursor-pointer pt-1">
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

                <div className="pt-1">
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
              </div>
            </div>

            <div className="border-t hud-border pt-3 text-xs hud-muted-text flex items-center justify-between">
              <span>{novaBackendConfigured ? 'Server Gemini Ready' : 'Server Key Unset'}</span>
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

          {/* Right Column: N.O.V.A. Isolated Transcript & Explicit Transfer Gate */}
          <section className="datapad-panel lg:col-span-8 flex flex-col min-h-[600px] max-h-[740px]">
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
                <span>Stage Diagnostic Excerpt</span>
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
                    N.O.V.A. online intelligence is disabled by default so private HomeArk context
                    never leaves your environment automatically. Disengage Cloud Isolation on the
                    left to authorize internet research with Google Search citations.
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
                    Ask current-events, software documentation, or troubleshooting questions backed
                    by live web citations. Private HomeArk details are never included unless you
                    explicitly stage and approve an outbound payload preview.
                  </p>
                  <div className="flex flex-wrap justify-center gap-2 pt-2">
                    {[
                      'Latest NVIDIA Quadro T2000 Linux driver support status',
                      'Compare Whisper.cpp and Piper TTS latency on Windows 11',
                      'Best practices for Restic backup verification schedules',
                    ].map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setNovaInput(q)}
                        className="border hud-border px-3 py-1.5 text-xs text-indigo-200 hover:bg-indigo-500/10 cursor-pointer"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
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
                          {msg.model ? ` · ${msg.model}` : ''}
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
                      <div className="whitespace-pre-wrap">{msg.content || '...'}</div>

                      {msg.sources && msg.sources.length > 0 && (
                        <div className="mt-3 border-t hud-border pt-2.5 space-y-1">
                          <div className="text-xs font-medium text-indigo-300">
                            Verified Web Citations
                          </div>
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

            {/* Staged Local Transfer Preview Editor */}
            {stagedLocalExcerpt && !config.cloudIsolationEngaged && (
              <div className="border-t border-amber-500/40 bg-amber-950/20 px-4 py-3 space-y-2">
                <div className="flex items-center justify-between text-xs text-amber-300">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Staged Local Context — Review & Redact Before Approval Gate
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

            {/* Composer */}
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
                      : 'Ask N.O.V.A. for live web research or external documentation...'
                  }
                  className="flex-1 border hud-border bg-black/50 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none disabled:opacity-45"
                />
                <button
                  type="submit"
                  disabled={config.cloudIsolationEngaged || !novaInput.trim() || novaStreaming}
                  className="datapad-chamfer-sm inline-flex items-center gap-2 border border-indigo-400/50 bg-indigo-500/15 px-4 py-2.5 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25 disabled:opacity-40 cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>
                    {novaStreaming
                      ? 'Researching'
                      : stagedLocalExcerpt
                        ? 'Review & Send'
                        : 'Query Web'}
                  </span>
                </button>
              </form>
              <div className="mt-2 flex items-center justify-between text-xs hud-muted-text">
                <span>Never sends private HomeArk credentials or vault records.</span>
                <button
                  type="button"
                  onClick={() => onNavigate('security')}
                  className="text-indigo-300 hover:underline cursor-pointer"
                >
                  Audit Transfer Policy
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
