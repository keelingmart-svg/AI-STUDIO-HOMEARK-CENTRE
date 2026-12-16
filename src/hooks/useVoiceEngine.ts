import {useCallback, useEffect, useRef, useState} from 'react';
import {capture, readLevels, voice as setPresenceVoice} from '../hologram/presence';
import type {VoiceConfig} from '../types/homeark';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: Event & {error?: string}) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface UseVoiceEngineOptions {
  voiceConfig: VoiceConfig;
  howlMicLockActive: boolean;
  onTranscriptCommand: (transcript: string, triggeredByWakeWord: boolean) => void;
}

export function useVoiceEngine({
  voiceConfig,
  howlMicLockActive,
  onTranscriptCommand,
}: UseVoiceEngineOptions) {
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [localVoiceAvailable, setLocalVoiceAvailable] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [sttSupported, setSttSupported] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const localPlayAbortRef = useRef<AbortController | null>(null);
  const wakeModeRef = useRef(false);
  const onCommandRef = useRef(onTranscriptCommand);

  useEffect(() => {
    onCommandRef.current = onTranscriptCommand;
  }, [onTranscriptCommand]);

  // Query local HomeArk071 speech worker availability
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/voice/status', {signal: controller.signal})
      .then((r) => (r.ok ? r.json() : {available: false}))
      .then((data: {available?: boolean}) => {
        if (!controller.signal.aborted) setLocalVoiceAvailable(data.available === true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLocalVoiceAvailable(false);
      });
    return () => controller.abort();
  }, []);

  // Discover system speech synthesis voices (preferring Daniel en-GB for A.R.K. fallback)
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      if (list.length > 0) setAvailableVoices(list);
    };
    loadVoices();
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
    };
  }, []);

  // Check browser SpeechRecognition availability (never opens secondary getUserMedia stream)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const w = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    setSttSupported(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
  }, []);

  const stopSpeaking = useCallback(() => {
    if (localPlayAbortRef.current) {
      localPlayAbortRef.current.abort();
      localPlayAbortRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setPresenceVoice(null);
    setIsSpeaking(false);
  }, []);

  const stopListening = useCallback(() => {
    wakeModeRef.current = false;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop race
      }
      recognitionRef.current = null;
    }
    capture('idle', -60);
    setIsListening(false);
    setInterimTranscript('');
  }, []);

  // Immediately suspend listening on Escape, window deactivate, mic kill-switch, or Howl lock
  useEffect(() => {
    if (voiceConfig.micKillSwitch || howlMicLockActive) {
      if (isListening) stopListening();
    }
  }, [voiceConfig.micKillSwitch, howlMicLockActive, isListening, stopListening]);

  useEffect(() => {
    const onInactive = () => {
      stopListening();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        stopListening();
        stopSpeaking();
      }
    };
    window.addEventListener('homeark-window-inactive', onInactive);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('homeark-window-inactive', onInactive);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [stopListening, stopSpeaking]);

  const startListening = useCallback(
    (wakeWordMode = false) => {
      setVoiceError(null);
      if (voiceConfig.micKillSwitch) {
        setVoiceError('Microphone privacy kill-switch is engaged.');
        return;
      }
      if (howlMicLockActive) {
        setVoiceError('Howl has the microphone.');
        return;
      }

      const w = window as unknown as {
        SpeechRecognition?: SpeechRecognitionCtor;
        webkitSpeechRecognition?: SpeechRecognitionCtor;
      };
      const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
      if (!Ctor) {
        setVoiceError(
          localVoiceAvailable
            ? 'Use the local Parakeet/Whisper Talk control in A.R.K. voice.'
            : 'Requires Windows desktop local voice runtime or browser speech recognition.'
        );
        return;
      }

      // Interrupt ongoing speech immediately when operator starts speaking
      stopSpeaking();

      const recognition = new Ctor();
      recognition.continuous = wakeWordMode;
      recognition.interimResults = true;
      recognition.lang = 'en-GB';
      wakeModeRef.current = wakeWordMode;

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let interim = '';
        let finalText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const r = event.results[i];
          if (r.isFinal) {
            finalText += r[0].transcript;
          } else {
            interim += r[0].transcript;
          }
        }
        setInterimTranscript(interim.trim());

        if (finalText.trim()) {
          const clean = finalText.trim();
          if (wakeModeRef.current) {
            const wake = voiceConfig.wakePhrase.toLowerCase().trim() || 'hey ark';
            const lower = clean.toLowerCase();
            if (lower.includes(wake) || lower.startsWith('ark ')) {
              const stripped = lower.includes(wake)
                ? clean.slice(lower.indexOf(wake) + wake.length).replace(/^[,.\s]+/, '')
                : clean.slice(4).trim();
              onCommandRef.current(stripped || clean, true);
            }
          } else {
            onCommandRef.current(clean, false);
            stopListening();
          }
        }
      };

      recognition.onerror = (ev) => {
        if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
          setVoiceError(`Speech recognition error: ${ev.error || 'unknown'}`);
        }
      };

      recognition.onend = () => {
        if (wakeModeRef.current && !voiceConfig.micKillSwitch && !howlMicLockActive) {
          try {
            recognition.start();
          } catch {
            capture('idle', -60);
            setIsListening(false);
          }
        } else {
          capture('idle', -60);
          setIsListening(false);
        }
      };

      try {
        recognitionRef.current = recognition;
        recognition.start();
        setIsListening(true);
        capture('recording', -36);
      } catch {
        capture('idle', -60);
        setVoiceError('Unable to initialize microphone recognition.');
      }
    },
    [
      voiceConfig.micKillSwitch,
      voiceConfig.wakePhrase,
      howlMicLockActive,
      localVoiceAvailable,
      stopSpeaking,
      stopListening,
    ]
  );

  // Genuine metered local speech playback for A.R.K. via /api/voice/play + meter.py
  const playLocalArkSpeech = useCallback(
    async (text: string) => {
      const cleaned = text.replace(/[#*_`]/g, '').trim().slice(0, 1200);
      if (!cleaned) return;
      stopSpeaking();
      setPlaybackError(null);

      const controller = new AbortController();
      localPlayAbortRef.current = controller;
      setIsSpeaking(true);
      // Start with steady halo until meter.py emits the first real output level
      setPresenceVoice('ark', 0, false);

      try {
        const response = await fetch('/api/voice/play', {
          method: 'POST',
          signal: controller.signal,
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            voice: voiceConfig.arkVoiceId ?? 24,
            text: cleaned,
          }),
        });
        await readLevels(response, controller.signal);
      } catch (err: unknown) {
        if (!controller.signal.aborted) {
          setPlaybackError(err instanceof Error ? err.message : 'Local voice playback failed.');
        }
      } finally {
        setPresenceVoice(null);
        if (localPlayAbortRef.current === controller) {
          localPlayAbortRef.current = null;
        }
        setIsSpeaking(false);
      }
    },
    [voiceConfig.arkVoiceId, stopSpeaking]
  );

  const speak = useCallback(
    (text: string, persona: 'ark' | 'nova') => {
      const cleaned = text.replace(/[#*_`]/g, '').trim().slice(0, 1200);
      if (!cleaned) return;

      // Primary A.R.K. path: genuine local HomeArk071 metered speech (Daniel 24 default)
      if (persona === 'ark' && localVoiceAvailable) {
        void playLocalArkSpeech(cleaned);
        return;
      }

      // Fallback / N.O.V.A. Web Speech Synthesis: uses restrained steady halo (no fake waves!)
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      stopSpeaking();

      const utterance = new SpeechSynthesisUtterance(cleaned);
      utterance.rate = voiceConfig.speechRate || 1.0;

      const preferredUri =
        persona === 'ark' ? voiceConfig.preferredArkVoiceUri : voiceConfig.preferredNovaVoiceUri;
      const voices = window.speechSynthesis.getVoices();

      let chosen: SpeechSynthesisVoice | undefined;
      if (preferredUri) {
        chosen = voices.find((v) => v.voiceURI === preferredUri);
      }
      if (!chosen && persona === 'ark') {
        // Daniel (en-GB) default
        chosen =
          voices.find((v) => /daniel/i.test(v.name) && v.lang.toLowerCase().startsWith('en')) ||
          voices.find((v) => v.lang === 'en-GB' && /george|ryan|male|uk/i.test(v.name)) ||
          voices.find((v) => v.lang === 'en-GB') ||
          voices.find((v) => v.lang.startsWith('en'));
        utterance.pitch = 0.96;
      } else if (!chosen && persona === 'nova') {
        chosen =
          voices.find(
            (v) =>
              v.lang.startsWith('en') &&
              v.voiceURI !== voiceConfig.preferredArkVoiceUri &&
              /samantha|aria|jenny|sonia|female|us/i.test(v.name)
          ) ||
          voices.find((v) => v.lang === 'en-US') ||
          voices.find((v) => v.lang.startsWith('en'));
        utterance.pitch = 1.06;
      }

      if (chosen) utterance.voice = chosen;

      utterance.onstart = () => {
        setIsSpeaking(true);
        // Only start/end events exist here -> restrained steady halo, amplitude sync pending
        setPresenceVoice(persona, 0, false);
      };
      utterance.onend = () => {
        setPresenceVoice(null);
        setIsSpeaking(false);
      };
      utterance.onerror = () => {
        setPresenceVoice(null);
        setIsSpeaking(false);
      };
      window.speechSynthesis.speak(utterance);
    },
    [localVoiceAvailable, playLocalArkSpeech, stopSpeaking, voiceConfig]
  );

  const playLocalSample = useCallback(() => {
    speak('HomeArk Command online. Daniel voice active and ready.', 'ark');
  }, [speak]);

  useEffect(() => {
    return () => {
      stopListening();
      stopSpeaking();
    };
  }, [stopListening, stopSpeaking]);

  return {
    availableVoices,
    localVoiceAvailable,
    sttSupported,
    isListening,
    isSpeaking,
    interimTranscript,
    voiceError,
    playbackError,
    audioLevel: 0,
    startListening,
    stopListening,
    speak,
    playLocalSample,
    stopSpeaking,
  };
}
