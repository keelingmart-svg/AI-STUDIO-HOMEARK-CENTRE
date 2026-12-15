import {useCallback, useEffect, useRef, useState} from 'react';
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
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);
  const [sttSupported, setSttSupported] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const wakeModeRef = useRef(false);
  const onCommandRef = useRef(onTranscriptCommand);

  useEffect(() => {
    onCommandRef.current = onTranscriptCommand;
  }, [onTranscriptCommand]);

  // Discover system speech synthesis voices (preferring British en-GB for A.R.K.)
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

  // Check browser SpeechRecognition availability
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const w = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    setSttSupported(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
  }, []);

  const stopAudioMeter = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  const startAudioMeter = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      mediaStreamRef.current = stream;
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length / 255;
        setAudioLevel(Math.min(1, avg * 2.4));
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      // Microphone visualization is optional if denied; recognition handler will surface permission errors
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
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
    stopAudioMeter();
    setIsListening(false);
    setInterimTranscript('');
  }, [stopAudioMeter]);

  // Immediately suspend listening if mic kill-switch or Howl call lock activates
  useEffect(() => {
    if (voiceConfig.micKillSwitch || howlMicLockActive) {
      if (isListening) {
        stopListening();
      }
    }
  }, [voiceConfig.micKillSwitch, howlMicLockActive, isListening, stopListening]);

  const startListening = useCallback(
    (wakeWordMode = false) => {
      setVoiceError(null);
      if (voiceConfig.micKillSwitch) {
        setVoiceError('Microphone privacy kill-switch is engaged.');
        return;
      }
      if (howlMicLockActive) {
        setVoiceError('Microphone is reserved by an active Howl voice/video call.');
        return;
      }

      const w = window as unknown as {
        SpeechRecognition?: SpeechRecognitionCtor;
        webkitSpeechRecognition?: SpeechRecognitionCtor;
      };
      const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
      if (!Ctor) {
        setVoiceError(
          'Browser SpeechRecognition unavailable. Configure local Whisper.cpp bridge in Settings.'
        );
        return;
      }

      // Interrupt ongoing TTS immediately when operator speaks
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
            setIsListening(false);
            stopAudioMeter();
          }
        } else {
          setIsListening(false);
          stopAudioMeter();
        }
      };

      try {
        recognitionRef.current = recognition;
        recognition.start();
        setIsListening(true);
        startAudioMeter();
      } catch {
        setVoiceError('Unable to initialize microphone recognition.');
      }
    },
    [
      voiceConfig.micKillSwitch,
      voiceConfig.wakePhrase,
      howlMicLockActive,
      stopSpeaking,
      stopListening,
      startAudioMeter,
      stopAudioMeter,
    ]
  );

  const speak = useCallback(
    (text: string, persona: 'ark' | 'nova') => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      if (!text.trim()) return;

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text.replace(/[#*_`]/g, '').slice(0, 1200));
      utterance.rate = voiceConfig.speechRate || 1.0;

      const preferredUri =
        persona === 'ark' ? voiceConfig.preferredArkVoiceUri : voiceConfig.preferredNovaVoiceUri;
      const voices = window.speechSynthesis.getVoices();

      let chosen: SpeechSynthesisVoice | undefined;
      if (preferredUri) {
        chosen = voices.find((v) => v.voiceURI === preferredUri);
      }
      if (!chosen && persona === 'ark') {
        // Distinct calm British voice default for A.R.K.
        chosen =
          voices.find((v) => v.lang === 'en-GB' && /george|daniel|ryan|male|uk/i.test(v.name)) ||
          voices.find((v) => v.lang === 'en-GB') ||
          voices.find((v) => v.lang.startsWith('en'));
        utterance.pitch = 0.94;
      } else if (!chosen && persona === 'nova') {
        // Distinct crisp voice for N.O.V.A.
        chosen =
          voices.find(
            (v) =>
              v.lang.startsWith('en') &&
              v.voiceURI !== voiceConfig.preferredArkVoiceUri &&
              /samantha|aria|jenny|sonia|female|us/i.test(v.name)
          ) ||
          voices.find((v) => v.lang === 'en-US') ||
          voices.find((v) => v.lang.startsWith('en'));
        utterance.pitch = 1.08;
      }

      if (chosen) utterance.voice = chosen;

      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);
      window.speechSynthesis.speak(utterance);
    },
    [voiceConfig]
  );

  useEffect(() => {
    return () => {
      stopListening();
      stopSpeaking();
    };
  }, [stopListening, stopSpeaking]);

  return {
    availableVoices,
    sttSupported,
    isListening,
    isSpeaking,
    interimTranscript,
    voiceError,
    audioLevel,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
  };
}
