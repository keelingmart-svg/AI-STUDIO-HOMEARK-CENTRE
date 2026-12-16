import {useEffect, useRef, useState} from 'react';
import {capture as setPresenceCapture} from '../hologram/presence';
import type {VoiceConfig} from '../types/homeark';

interface Props {
  voice: VoiceConfig;
  blocked: boolean;
  speaking: boolean;
  playbackError: string | null;
  defaultOpen?: boolean;
  onChange: (change: Partial<VoiceConfig>) => void;
  onDraft: (text: string) => void;
  onSample: () => void;
  onStopAudio: () => void;
}

type Phase = 'idle' | 'starting' | 'recording' | 'processing';
type CaptureMode = 'listen' | 'whisper' | 'check';

export function ArkVoiceControls({
  voice,
  blocked,
  speaking,
  playbackError,
  defaultOpen = false,
  onChange,
  onDraft,
  onSample,
  onStopAudio,
}: Props) {
  const [available, setAvailable] = useState<boolean>();
  const [phase, setPhase] = useState<Phase>('idle');
  const [device, setDevice] = useState('');
  const [level, setLevel] = useState<number>();
  const [status, setStatus] = useState('');
  const [parakeet, setParakeet] = useState('');
  const [whisper, setWhisper] = useState('');
  const request = useRef<AbortController | null>(null);
  const engine = voice.trialRecognizer || 'listen';

  useEffect(() => {
    const check = new AbortController();
    fetch('/api/voice/status', {signal: check.signal})
      .then((result) => result.json())
      .then((result: {available?: boolean}) => setAvailable(result.available === true))
      .catch(() => {
        if (!check.signal.aborted) setAvailable(false);
      });
    const cancel = () => request.current?.abort();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') cancel();
    };
    window.addEventListener('homeark-window-inactive', cancel);
    window.addEventListener('keydown', onKey);
    return () => {
      check.abort();
      cancel();
      setPresenceCapture('idle', -60);
      window.removeEventListener('homeark-window-inactive', cancel);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    if (blocked) request.current?.abort();
  }, [blocked]);

  async function captureSpeech(mode: CaptureMode) {
    if (request.current || blocked || speaking) return;
    const controller = new AbortController();
    request.current = controller;
    setDevice('');
    setLevel(undefined);
    setParakeet('');
    setWhisper('');
    setPhase('starting');
    setPresenceCapture('starting', -60);
    setStatus('Wait for Listening before speaking.');
    let draft = '';
    let compared = false;
    let completed = false;
    let currentDb = -60;

    try {
      const response = await fetch('/api/voice/record', {
        method: 'POST',
        signal: controller.signal,
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({engine: mode}),
      });
      if (!response.ok || !response.body) {
        const error = (await response.json().catch(() => ({}))) as {error?: string};
        throw new Error(error.error || 'Could not start the local microphone capture.');
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const {done, value} = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, {stream: true});
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.trim()) continue;
          const frame = JSON.parse(line) as {complete?: boolean; message?: string};
          if (frame.complete !== undefined) {
            completed = frame.complete === true;
            continue;
          }
          const message = typeof frame.message === 'string' ? frame.message : '';
          if (message === 'listening') {
            setPhase('recording');
            setPresenceCapture('recording', currentDb);
            setStatus('Listening. Press Done to finish.');
          }
          if (message === 'playing') {
            setPhase('processing');
            setPresenceCapture('processing', -60);
            setStatus('Playing back your test phrase.');
          }
          if (message === 'processing') {
            setPhase('processing');
            setPresenceCapture('processing', -60);
            setStatus('Transcribing locally…');
          }
          if (message.startsWith('name:')) setDevice(message.slice(5));
          if (message.startsWith('level:')) {
            const db = Number(message.slice(6));
            if (Number.isFinite(db)) {
              currentDb = db;
              setLevel(db);
              setPresenceCapture('recording', db);
            }
          }
          if (message.startsWith('issue:')) setStatus(message.slice(6));
          if (message.startsWith('draft:')) draft = message.slice(6).trim();
          if (message.startsWith('first:')) setParakeet(message.slice(6));
          if (message.startsWith('other:')) {
            setWhisper(message.slice(6));
            compared = true;
          }
        }
      }
      if (!completed) {
        throw new Error('The local voice worker could not finish. Check the selected Windows microphone.');
      }
      if (draft) {
        onDraft(draft);
        setStatus('Check the draft before sending.');
      }
      if (mode === 'check' && compared) setStatus('Microphone comparison finished.');
    } catch (error) {
      setStatus(
        controller.signal.aborted
          ? 'Stopped. Microphone off.'
          : error instanceof Error
            ? error.message
            : 'Voice capture failed.'
      );
    } finally {
      request.current = null;
      setPhase('idle');
      setPresenceCapture('idle', -60);
    }
  }

  async function done() {
    try {
      const response = await fetch('/api/voice/done', {method: 'POST'});
      if (response.ok) {
        setPhase('processing');
        setPresenceCapture('processing', -60);
      }
    } catch {
      setStatus('Could not finish the recording. Press Stop and try again.');
    }
  }

  return (
    <details open={defaultOpen} className="space-y-3 border-t hud-border pt-3.5">
      <summary className="cursor-pointer text-xs font-semibold tracking-wide text-slate-200">
        A.R.K. voice (Local · Daniel default)
      </summary>
      {available === false && (
        <p className="text-xs hud-muted-text">
          Local HomeArk071 voice runtime requires Windows desktop. Text chat remains fully usable.
        </p>
      )}
      {available && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-xs hud-muted-text">
              Voice
              <select
                className="mt-1 block w-full border hud-border bg-black/50 px-2 py-1.5 text-xs text-slate-100"
                value={voice.arkVoiceId ?? 24}
                disabled={speaking || phase !== 'idle'}
                onChange={(event) => onChange({arkVoiceId: Number(event.target.value)})}
              >
                <option value={24}>Daniel</option>
                <option value={25}>Fable</option>
                <option value={26}>George (Kokoro)</option>
                <option value={27}>Lewis</option>
              </select>
            </label>
            <label className="block text-xs hud-muted-text">
              Recognition trial
              <select
                className="mt-1 block w-full border hud-border bg-black/50 px-2 py-1.5 text-xs text-slate-100"
                value={engine}
                disabled={phase !== 'idle'}
                onChange={(event) =>
                  onChange({
                    trialRecognizer: event.target.value === 'whisper' ? 'whisper' : 'listen',
                  })
                }
              >
                <option value="listen">Parakeet</option>
                <option value="whisper">Whisper</option>
              </select>
            </label>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={voice.autoSpeakReplies}
              onChange={(event) => {
                onChange({autoSpeakReplies: event.target.checked});
                if (!event.target.checked) onStopAudio();
              }}
              className="accent-cyan-500"
            />
            <span>Read A.R.K. replies aloud</span>
          </label>
          <div className="flex flex-wrap gap-2 text-xs">
            <button
              type="button"
              disabled={blocked || speaking || phase !== 'idle'}
              onClick={() => captureSpeech(engine)}
              className="border hud-border-strong bg-white/5 px-2.5 py-1 font-medium hud-primary-text hover:bg-white/10 disabled:opacity-40 cursor-pointer"
            >
              Talk
            </button>
            <button
              type="button"
              disabled={blocked || speaking || phase !== 'idle'}
              onClick={() => captureSpeech('check')}
              className="border hud-border px-2.5 py-1 text-slate-200 hover:bg-white/5 disabled:opacity-40 cursor-pointer"
            >
              Mic test + play
            </button>
            <button
              type="button"
              disabled={speaking || phase !== 'idle'}
              onClick={onSample}
              className="border hud-border px-2.5 py-1 text-slate-200 hover:bg-white/5 disabled:opacity-40 cursor-pointer"
            >
              Play voice sample
            </button>
            {phase === 'recording' && (
              <button
                type="button"
                onClick={done}
                className="border hud-border-strong bg-white/10 px-2.5 py-1 font-semibold hud-primary-text cursor-pointer"
              >
                Done
              </button>
            )}
            {(speaking || phase !== 'idle') && (
              <button
                type="button"
                onClick={() => {
                  request.current?.abort();
                  onStopAudio();
                }}
                className="border border-rose-500/50 px-2.5 py-1 text-rose-300 hover:bg-rose-500/10 cursor-pointer"
              >
                Stop
              </button>
            )}
          </div>
          {(device || level !== undefined) && (
            <p className="font-mono text-xs hud-muted-text">
              {device} {level === undefined ? '' : `${level} dBFS`}
            </p>
          )}
          {(playbackError || status) && (
            <p role="status" className="text-xs hud-muted-text">
              {playbackError || status}
            </p>
          )}
          {(parakeet || whisper) && (
            <div className="space-y-1 break-words text-xs text-slate-300">
              <p>Parakeet · {parakeet || 'No transcript yet'}</p>
              <p>Whisper · {whisper || 'No transcript yet'}</p>
            </div>
          )}
        </>
      )}
    </details>
  );
}
