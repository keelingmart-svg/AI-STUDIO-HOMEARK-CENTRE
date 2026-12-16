import type ReactType from 'react';
import {renderer} from './projection';

export type PersonaId = 'ark' | 'nova';
export type CapturePhase = 'idle' | 'starting' | 'recording' | 'processing';

export interface PresenceProps {
  persona: PersonaId;
  theme: string;
  state: 'idle' | 'listening' | 'thinking' | 'speaking' | 'locked' | 'unavailable';
  audioLevel?: number;
  size?: number;
  showLabel?: boolean;
}

interface ChannelState {
  time: number;
  age: number;
  open: number;
  focus: number;
  phase: CapturePhase;
  level: number;
  busy: boolean;
  failed: boolean;
}

const clamp = (x: number) => Math.min(1, Math.max(0, Number.isFinite(x) ? x : 0));
const listeners = new Set<() => void>();
const channel = (): ChannelState => ({
  time: 0,
  age: 0,
  open: 0,
  focus: 0,
  phase: 'idle',
  level: 0,
  busy: false,
  failed: false,
});
const channels: Record<PersonaId, ChannelState> = {ark: channel(), nova: channel()};

let speaker: PersonaId | null = null;
let amplitude = 0;
let lastLevel = 0;
let amplitudeSyncPending = false;
let howl = false;

function refresh() {
  for (const update of listeners) update();
}

export function requestState(id: PersonaId, busy: boolean, failed = false) {
  Object.assign(channels[id], {busy, failed});
  refresh();
}

export function capture(phase: CapturePhase, db = -60) {
  Object.assign(channels.ark, {
    phase,
    level: phase === 'recording' ? clamp((db + 60) / 48) : 0,
  });
  refresh();
}

export function voice(id: PersonaId | null, value = 0, metered = true) {
  speaker = id;
  amplitude = id && metered ? clamp(value) : 0;
  amplitudeSyncPending = Boolean(id && !metered);
  lastLevel = id && metered ? performance.now() : 0;
  refresh();
}

export function reserve(React: typeof ReactType): boolean {
  const [busy, set] = React.useState(howl);
  React.useEffect(() => {
    const read = () => set(howl);
    listeners.add(read);
    read();
    return () => {
      listeners.delete(read);
    };
  }, []);
  return busy;
}

export function getPresenceSnapshot(id: PersonaId) {
  const c = channels[id];
  return {
    phase: c.phase,
    micLevel: c.level,
    busy: c.busy,
    failed: c.failed,
    speaking: speaker === id,
    speechLevel: speaker === id && performance.now() - lastLevel < 128 ? amplitude : 0,
    amplitudeSyncPending: speaker === id && amplitudeSyncPending,
    howlReserved: howl,
  };
}

if (typeof window !== 'undefined') {
  const webview = (window as unknown as {chrome?: {webview?: EventTarget}}).chrome?.webview;
  webview?.addEventListener('message', (event: Event) => {
    const data = (event as MessageEvent).data;
    if (typeof data?.howlCapture === 'boolean') {
      howl = data.howlCapture;
      if (howl) window.dispatchEvent(new Event('homeark-window-inactive'));
      refresh();
    }
  });
}

export async function readLevels(response: Response, signal: AbortSignal) {
  if (!response.ok) throw Error('Playback failed');
  if (!response.body || response.status === 204) return;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let ok = false;
  try {
    for (;;) {
      const {value, done} = await reader.read();
      if (signal.aborted) return;
      if (done) break;
      buffer += decoder.decode(value, {stream: true});
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        const event = JSON.parse(line) as {level?: number; complete?: boolean};
        if (typeof event.level === 'number' && Number.isFinite(event.level)) {
          voice('ark', event.level, true);
        }
        if (event.complete !== undefined) ok = event.complete === true;
      }
    }
    if (!ok) throw Error('Audio stopped');
  } finally {
    voice(null);
  }
}

export function resolve({persona: id, state, audioLevel = 0}: PresenceProps, now: number) {
  const c = channels[id];
  const ark = id === 'ark';
  const locked = state === 'locked' || state === 'unavailable';
  const listen = ark && !howl && (c.phase === 'recording' || state === 'listening');
  const think = c.busy || state === 'thinking' || (ark && c.phase === 'processing');
  const talk = (speaker === id || state === 'speaking') && !howl;
  const failed = c.failed && !think && !listen && !talk;
  const off = locked || failed;
  const status = locked
    ? state === 'locked'
      ? 'Isolated'
      : 'Unavailable · check access'
    : listen
      ? 'Listening'
      : think
        ? 'Processing'
        : talk
          ? amplitudeSyncPending
            ? 'Speaking · amplitude sync pending'
            : 'Speaking'
          : failed
            ? 'Request failed · retry'
            : ark && howl
              ? 'Howl has the microphone'
              : 'Standby';
  const meteredSpeech = speaker === id && now - lastLevel < 128 ? amplitude : 0;
  return {
    status,
    off,
    listen,
    think,
    talk,
    mic: listen ? (c.phase === 'recording' ? c.level : clamp(audioLevel)) : 0,
    speech: talk && !amplitudeSyncPending ? meteredSpeech : 0,
  };
}

const DATAPAD_PALETTES: Record<string, {primary: [number, number, number]; accent: [number, number, number]}> = {
  data: {
    primary: [6 / 255, 182 / 255, 212 / 255],
    accent: [245 / 255, 158 / 255, 11 / 255],
  },
  imperial: {
    primary: [225 / 255, 29 / 255, 72 / 255],
    accent: [245 / 255, 158 / 255, 11 / 255],
  },
  scout: {
    primary: [16 / 255, 185 / 255, 129 / 255],
    accent: [20 / 255, 184 / 255, 166 / 255],
  },
};

function resolveThemeColors(theme: string, persona: PersonaId): [number[], number[]] {
  const palette = DATAPAD_PALETTES[theme] ?? DATAPAD_PALETTES.data;
  if (persona === 'nova') {
    // Keep N.O.V.A. visually distinct (accent-led diamond) while matching the active Datapad colourway
    return [palette.accent, palette.primary];
  }
  return [palette.primary, palette.accent];
}

function mount(
  canvas: HTMLCanvasElement,
  current: {current: PresenceProps},
  report: (label: string) => void,
  fallback: (v: boolean) => void
) {
  const c = channels[current.current.persona];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let gpu: ReturnType<typeof renderer> | null = null;
  let raf = 0;
  let active = true;
  let prev = 0;
  let last = '';
  let disposed = false;

  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
    prev = 0;
  }

  function schedule() {
    if (!disposed && active && !document.hidden && !raf) {
      raf = requestAnimationFrame(draw);
    }
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const px = Math.round(rect.width * Math.min(2, Math.max(1.5, devicePixelRatio || 1)));
    if (px && px !== canvas.width) canvas.width = canvas.height = px;
    schedule();
  }

  function init() {
    try {
      gpu = renderer(canvas);
      fallback(false);
    } catch {
      gpu = null;
      fallback(true);
    }
    resize();
  }

  function draw(now: number) {
    raf = 0;
    if (!active || document.hidden) return;
    const p = current.current;
    const small = (p.size ?? 180) <= 144;
    const quiet = reduce.matches;
    if (!quiet && prev && now - prev < (small ? 32 : 16)) {
      schedule();
      return;
    }
    const dt = prev ? Math.min(0.08, (now - prev) / 1000) : 0;
    prev = now;
    const s = resolve(p, now);
    if (s.status !== last) {
      last = s.status;
      report(last);
    }
    if (!gpu) return;
    if (!quiet) c.time += dt;
    if (!s.off) c.age = quiet ? 2 : Math.min(2, c.age + dt);
    const smooth = quiet ? 1 : 1 - Math.exp(-dt * 4);
    c.open += (Number(s.listen) - c.open) * smooth;
    c.focus += (Number(s.think) - c.focus) * smooth;
    const colors = resolveThemeColors(p.theme, p.persona);
    gpu.draw(
      [c.time, s.off ? 2 : c.age, c.open, c.focus],
      [quiet ? 0 : s.mic, quiet ? 0 : s.speech, Number(s.off), Number(p.persona === 'nova')],
      colors[0],
      colors[1],
      small,
      s.talk && !s.off
    );
    if (!quiet && !s.off) schedule();
    else prev = 0;
  }

  function visibility() {
    if (document.hidden || !active) stop();
    else schedule();
  }

  function lost(e: Event) {
    e.preventDefault();
    stop();
    gpu = null;
    fallback(true);
  }

  const observe = new IntersectionObserver(([e]) => {
    active = e.isIntersecting;
    visibility();
  });
  const size = new ResizeObserver(resize);
  observe.observe(canvas);
  size.observe(canvas);
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', init);
  document.addEventListener('visibilitychange', visibility);
  reduce.addEventListener('change', schedule);
  listeners.add(schedule);
  init();

  return {
    resize,
    close() {
      disposed = true;
      stop();
      observe.disconnect();
      size.disconnect();
      listeners.delete(schedule);
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', init);
      document.removeEventListener('visibilitychange', visibility);
      reduce.removeEventListener('change', schedule);
      gpu?.close();
    },
  };
}

type JsxRuntimeLike = typeof import('react/jsx-runtime');

export function Presence(p: PresenceProps, R: typeof ReactType, N: JsxRuntimeLike) {
  const ref = R.useRef<HTMLCanvasElement | null>(null);
  const props = R.useRef(p);
  const scene = R.useRef<ReturnType<typeof mount> | null>(null);
  const [label, report] = R.useState(() => resolve(p, performance.now()).status);
  const [fallback, setFallback] = R.useState(false);
  props.current = p;

  R.useEffect(() => {
    if (!ref.current) return;
    scene.current = mount(ref.current, props, report, setFallback);
    return () => {
      scene.current?.close();
    };
  }, [p.persona]);

  R.useEffect(() => {
    scene.current?.resize();
  }, [p.theme, p.size, p.state]);

  const name = p.persona === 'ark' ? 'A.R.K.' : 'N.O.V.A.';
  const showLabel = p.showLabel !== false;
  return N.jsxs('div', {
    style: {width: p.size ?? 180, maxWidth: '100%', textAlign: 'center', position: 'relative'},
    children: [
      N.jsx('canvas', {
        ref,
        role: 'img',
        'aria-label': name + ' · ' + label,
        style: {
          width: '100%',
          height: 'auto',
          aspectRatio: '1',
          display: 'block',
          background: 'transparent',
          visibility: fallback ? 'hidden' : 'visible',
        },
      }),
      fallback &&
        N.jsx('div', {
          style: {
            position: 'absolute',
            inset: '26% 0 auto',
            color: 'var(--hud-primary)',
            fontSize: '1.25rem',
          },
          children: (p.persona === 'ark' ? '⬡ ' : '◇ ') + name,
        }),
      showLabel &&
        N.jsx('div', {
          className: 'font-mono text-xs hud-muted-text',
          role: 'status',
          style: {paddingTop: 4, overflowWrap: 'anywhere'},
          children: label,
        }),
    ],
  });
}
