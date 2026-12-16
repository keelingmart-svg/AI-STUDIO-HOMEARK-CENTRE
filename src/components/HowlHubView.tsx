import React, {useEffect, useState} from 'react';
import {Mic, MicOff, RefreshCw, ShieldCheck} from 'lucide-react';
import {reserve} from '../hologram/presence';
import type {HomeArkConfigState, HowlVerificationItem} from '../types/homeark';

interface HowlHubViewProps {
  config: HomeArkConfigState;
  isProbing: boolean;
  onProbeHowl: () => void;
  onToggleHowlMicLock: () => void;
  onUpdateVerificationStatus: (id: string, status: HowlVerificationItem['status']) => void;
}

type HowlPaneStatus = 'connecting' | 'connected' | 'offline' | 'unavailable';

const STATUS_MESSAGES: Record<HowlPaneStatus, string> = {
  connecting: 'Connecting to Howl…',
  connected: 'Howl connected (separate persistent WebView2 session)',
  offline: 'Could not reach Howl. Check that Tailscale is connected, then reconnect.',
  unavailable: 'Requires Windows desktop. Howl embeds inside the Windows 11 desktop application.',
};

interface WebViewHost {
  postMessage: (msg: unknown) => void;
  addEventListener: (type: string, listener: (ev: {data?: Record<string, unknown>}) => void) => void;
  removeEventListener: (
    type: string,
    listener: (ev: {data?: Record<string, unknown>}) => void
  ) => void;
}

function getWebViewHost(): WebViewHost | undefined {
  return (window as unknown as {chrome?: {webview?: WebViewHost}}).chrome?.webview;
}

function reportHowlLayout(reconnect = false) {
  const host = getWebViewHost();
  const slot = document.querySelector('[data-howl-slot]');
  if (!host) return;
  if (!slot) {
    host.postMessage({howlPanel: 'layout', visible: false});
    return;
  }
  const box = slot.getBoundingClientRect();
  const left = Math.max(0, box.left);
  const top = Math.max(0, box.top);
  const right = Math.min(window.innerWidth, box.right);
  const bottom = Math.min(window.innerHeight, box.bottom);
  host.postMessage({
    howlPanel: reconnect ? 'reconnect' : 'layout',
    visible: right - left >= 48 && bottom - top >= 48,
    left,
    top,
    right,
    bottom,
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
  });
}

interface HowlAuthCheckResult {
  reachable: boolean;
  authenticated: boolean | null;
  httpStatus: number | null;
  checkedAt: string;
  detail: string;
}

export const HowlHubView: React.FC<HowlHubViewProps> = ({
  config,
  onToggleHowlMicLock,
}) => {
  const howlMicBusy = reserve(React);
  const [status, setStatus] = useState<HowlPaneStatus>(() =>
    typeof window !== 'undefined' && getWebViewHost() ? 'connecting' : 'unavailable'
  );
  const [checkingAuth, setCheckingAuth] = useState(false);
  const [authStatus, setAuthStatus] = useState<HowlAuthCheckResult | null>(null);

  useEffect(() => {
    const host = getWebViewHost();
    if (!host) {
      setStatus('unavailable');
      return;
    }

    const slot = document.querySelector('[data-howl-slot]');
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => reportHowlLayout(false));
    };

    const onStatus = ({data}: {data?: Record<string, unknown>}) => {
      const state = data?.homearkHowlState;
      if (typeof state === 'string' && Object.prototype.hasOwnProperty.call(STATUS_MESSAGES, state)) {
        setStatus(state as HowlPaneStatus);
      }
    };

    host.addEventListener('message', onStatus);
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('homeark-howl-host-ready', schedule);
    const observer = new ResizeObserver(schedule);
    if (slot) observer.observe(slot);
    schedule();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      host.removeEventListener('message', onStatus);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('homeark-howl-host-ready', schedule);
      // Hides WebView2 pane cleanly without closing active voice/video calls
      host.postMessage({howlPanel: 'layout', visible: false});
    };
  }, []);

  const checkHowlSignInEndpoint = async () => {
    setCheckingAuth(true);
    try {
      const resp = await fetch('/api/howl/auth-status');
      const data = (await resp.json()) as HowlAuthCheckResult;
      setAuthStatus(data);
    } catch {
      setAuthStatus({
        reachable: false,
        authenticated: null,
        httpStatus: null,
        checkedAt: new Date().toISOString(),
        detail: 'Could not check Howl sign-in endpoint.',
      });
    } finally {
      setCheckingAuth(false);
    }
  };

  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs hud-muted-text">
            Embedded Restricted WebView2 · Same-Origin https://homeark.taile81a1e.ts.net:8453
          </p>
          <h1 className="mt-0.5 font-display text-2xl font-bold">Howl</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void checkHowlSignInEndpoint()}
            disabled={checkingAuth}
            className="inline-flex items-center gap-1.5 border hud-border px-3 py-1.5 text-xs text-slate-200 hover:bg-white/5 disabled:opacity-40 cursor-pointer"
          >
            <ShieldCheck className="h-3.5 w-3.5 hud-primary-text" />
            <span>{checkingAuth ? 'Checking…' : 'Check Howl sign-in endpoint'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleHowlMicLock}
            className={`inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-medium cursor-pointer ${
              howlMicBusy || config.howlMicLockActive
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                : 'hud-border text-slate-200 hover:bg-white/5'
            }`}
          >
            {howlMicBusy || config.howlMicLockActive ? (
              <MicOff className="h-3.5 w-3.5" />
            ) : (
              <Mic className="h-3.5 w-3.5" />
            )}
            <span>
              {howlMicBusy
                ? 'Howl Call Active (Mic Priority)'
                : config.howlMicLockActive
                  ? 'Release Manual Mic Lock'
                  : 'Pause A.R.K. Mic'}
            </span>
          </button>

          <button
            type="button"
            className="datapad-chamfer-sm inline-flex items-center gap-1.5 border hud-border-strong bg-white/5 px-3 py-1.5 text-xs font-semibold hud-primary-text hover:bg-white/10 disabled:opacity-40 cursor-pointer"
            disabled={status === 'connecting' || status === 'unavailable'}
            onClick={() => {
              setStatus('connecting');
              reportHowlLayout(true);
            }}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${status === 'connecting' ? 'animate-spin' : ''}`} />
            <span>Reconnect</span>
          </button>
        </div>
      </header>

      {/* Distinct Connection vs Sign-In Status Readout */}
      <div className="flex flex-wrap items-center justify-between gap-3 border hud-border hud-surface px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-mono uppercase hud-muted-text">Connection:</span>
          <span
            role="status"
            className={`font-medium ${
              status === 'connected'
                ? 'text-emerald-400'
                : status === 'offline'
                  ? 'text-amber-400'
                  : 'text-slate-200'
            }`}
          >
            {STATUS_MESSAGES[status]}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono uppercase hud-muted-text">Sign-in check:</span>
          <span className="text-slate-300">
            {authStatus
              ? `${authStatus.detail}${
                  authStatus.checkedAt
                    ? ` (${new Date(authStatus.checkedAt).toLocaleTimeString('en-GB')})`
                    : ''
                }`
              : 'Not checked (sign in using Howl below)'}
          </span>
        </div>
      </div>

      {/* Native Embedded HowlPane WebView2 Slot (No iframe, no mock conversations) */}
      <div
        data-howl-slot
        className="datapad-panel w-full flex items-center justify-center p-6 text-center"
        style={{height: 'max(420px, calc(100dvh - 235px))'}}
      >
        {status === 'connecting' && (
          <div className="space-y-2 max-w-md">
            <p className="font-display text-base font-semibold hud-primary-text">
              Opening your household Howl client inside HomeArk Command…
            </p>
            <p className="text-xs hud-muted-text">
              Active voice and video calls remain live when switching tabs and automatically hold
              microphone priority over A.R.K.
            </p>
          </div>
        )}
        {status === 'offline' && (
          <div className="space-y-3 max-w-md">
            <p className="font-display text-base font-semibold text-amber-300">
              Could not reach Howl (:8453)
            </p>
            <p className="text-xs text-slate-300">
              Verify that Tailscale is connected on Windows 11, then press Reconnect.
            </p>
            <button
              type="button"
              onClick={() => {
                setStatus('connecting');
                reportHowlLayout(true);
              }}
              className="datapad-chamfer-sm border hud-border-strong bg-white/5 px-4 py-2 text-xs font-semibold hud-primary-text hover:bg-white/10 cursor-pointer"
            >
              Reconnect Howl
            </button>
          </div>
        )}
        {status === 'unavailable' && (
          <div className="space-y-2 max-w-md">
            <p className="font-display text-base font-semibold text-slate-100">
              Requires Windows desktop
            </p>
            <p className="text-xs leading-relaxed hud-muted-text">
              In the Windows 11 desktop application, your live Howl client (messaging, attachments,
              voice calls, and video calls) embeds directly inside this panel using a separate
              persistent WebView2 profile with strict same-origin isolation.
            </p>
          </div>
        )}
      </div>
    </section>
  );
};
