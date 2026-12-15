import React from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  MessageSquare,
  Mic,
  MicOff,
  PhoneCall,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import type {HomeArkConfigState, HowlVerificationItem} from '../types/homeark';

interface HowlHubViewProps {
  config: HomeArkConfigState;
  isProbing: boolean;
  onProbeHowl: () => void;
  onToggleHowlMicLock: () => void;
  onUpdateVerificationStatus: (id: string, status: HowlVerificationItem['status']) => void;
}

export const HowlHubView: React.FC<HowlHubViewProps> = ({
  config,
  isProbing,
  onProbeHowl,
  onToggleHowlMicLock,
  onUpdateVerificationStatus,
}) => {
  const howlSvc = config.services.find((s) => s.id === 'howl');
  const verifiedCount = config.howlVerification.filter((i) => i.status === 'verified').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs hud-muted-text">
            Shared HomeArk Server · Preserves Existing Household Accounts & Interfaces
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold">Howl Communications Hub</h1>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onProbeHowl}
            disabled={isProbing}
            className="inline-flex items-center gap-2 border hud-border px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/5 disabled:opacity-40 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isProbing ? 'animate-spin' : ''}`} />
            <span>Verify Howl Endpoint</span>
          </button>
          {howlSvc && (
            <a
              href={howlSvc.url}
              target="_blank"
              rel="noopener noreferrer"
              className="datapad-chamfer-sm inline-flex items-center gap-2 border hud-border-strong bg-white/5 px-4 py-2 text-xs font-semibold hud-primary-text hover:bg-white/10 whitespace-nowrap"
            >
              <span>Open Howl Portal</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      </div>

      {/* Top Split: Server Contract Status + Voice/Call Microphone Coordinator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="datapad-panel lg:col-span-7 p-6 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 hud-primary-text" />
                <h2 className="font-display text-lg font-semibold">Howl Server Contract Status</h2>
              </div>
              <span
                className={`font-mono text-xs font-semibold ${
                  howlSvc?.status === 'online'
                    ? 'text-emerald-400'
                    : howlSvc?.status === 'unreachable'
                      ? 'text-amber-400'
                      : 'text-slate-400'
                }`}
              >
                {howlSvc?.status ? howlSvc.status.toUpperCase() : 'UNVERIFIED'}
                {howlSvc?.latencyMs !== null && howlSvc?.latencyMs !== undefined
                  ? ` · ${howlSvc.latencyMs} ms`
                  : ''}
              </span>
            </div>

            <p className="text-xs leading-relaxed text-slate-300">
              HomeArk Command connects directly to your existing Howl server rather than recreating
              messaging or calling infrastructure. Accounts, household membership, attachments,
              presence, and WebRTC signaling stay authoritative on HomeArk.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t hud-border pt-4 text-xs">
              <div>
                <div className="hud-muted-text">Configured Endpoint</div>
                <div className="mt-1 font-mono text-slate-100">{howlSvc?.url}</div>
              </div>
              <div>
                <div className="hud-muted-text">Last Probe Result</div>
                <div className="mt-1 text-slate-200">{howlSvc?.detail}</div>
              </div>
              <div>
                <div className="hud-muted-text">Verified Android Clients</div>
                <div className="mt-1 text-slate-100">Galaxy S26 · Galaxy Tab A8 (HTTPS + Sign-In)</div>
              </div>
              <div>
                <div className="hud-muted-text">Contract Verification Progress</div>
                <div className="mt-1 font-mono text-slate-100">
                  {verifiedCount} / {config.howlVerification.length} capabilities verified
                </div>
              </div>
            </div>
          </div>

          <div className="border-t hud-border pt-3 text-xs hud-muted-text">
            Messaging, attachments, and calling remain explicitly marked Pending until live tests
            succeed on your HomeArk network.
          </div>
        </section>

        {/* Microphone Coordination Panel */}
        <section className="datapad-panel lg:col-span-5 p-6 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <PhoneCall className="h-4 w-4 hud-primary-text" />
                <h2 className="font-display text-lg font-semibold">Voice & Call Mic Coordination</h2>
              </div>
              <span
                className={`font-mono text-xs font-semibold ${
                  config.howlMicLockActive ? 'text-amber-400' : 'text-emerald-400'
                }`}
              >
                {config.howlMicLockActive ? 'HOWL CALL LOCK' : 'SHARED READY'}
              </span>
            </div>

            <p className="text-xs leading-relaxed text-slate-300">
              Prevents microphone contention between Howl voice/video calls and A.R.K. local wake-word
              or Push-to-Talk recognition. Engaging Howl Call Lock immediately suspends A.R.K.
              listening across all HUD modes.
            </p>

            <div className="border hud-border bg-black/30 p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="hud-muted-text">A.R.K. Microphone State</span>
                <span className="font-mono text-slate-100">
                  {config.howlMicLockActive
                    ? 'Suspended for Howl Call'
                    : config.voice.micKillSwitch
                      ? 'Muted by Kill-Switch'
                      : 'Available'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="hud-muted-text">WebRTC Media Isolation</span>
                <span className="font-mono text-slate-300">Direct to :8453</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleHowlMicLock}
            className={`w-full inline-flex items-center justify-center gap-2 border py-2.5 text-xs font-semibold cursor-pointer ${
              config.howlMicLockActive
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                : 'hud-border-strong bg-white/5 hud-primary-text hover:bg-white/10'
            }`}
          >
            {config.howlMicLockActive ? (
              <>
                <MicOff className="h-4 w-4" />
                <span>Release Howl Call Microphone Lock</span>
              </>
            ) : (
              <>
                <Mic className="h-4 w-4" />
                <span>Engage Howl Call Lock (Pause A.R.K. Mic)</span>
              </>
            )}
          </button>
        </section>
      </div>

      {/* Verification Matrix Table */}
      <section className="datapad-panel p-6">
        <div className="pb-4 border-b hud-border">
          <h2 className="font-display text-lg font-semibold">
            Howl Capability Verification Checklist
          </h2>
          <p className="mt-1 text-xs hud-muted-text">
            Update items only after verifying real server responses on your HomeArk network.
          </p>
        </div>

        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead>
              <tr className="border-b hud-border text-xs hud-muted-text">
                <th className="py-3 pr-4 font-medium">Capability</th>
                <th className="py-3 pr-4 font-medium">Device Scope</th>
                <th className="py-3 pr-4 font-medium">Status</th>
                <th className="py-3 pr-4 font-medium">Verification Notes</th>
                <th className="py-3 font-medium text-right">Update</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {config.howlVerification.map((item) => (
                <tr key={item.id} className="hover:bg-white/[0.02]">
                  <td className="py-3 pr-4 font-medium text-slate-100">{item.label}</td>
                  <td className="py-3 pr-4 text-xs hud-muted-text">{item.deviceScope}</td>
                  <td className="py-3 pr-4">
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                        item.status === 'verified'
                          ? 'text-emerald-400'
                          : item.status === 'failed'
                            ? 'text-rose-400'
                            : 'text-amber-400'
                      }`}
                    >
                      {item.status === 'verified' ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : item.status === 'failed' ? (
                        <XCircle className="h-3.5 w-3.5" />
                      ) : (
                        <Clock className="h-3.5 w-3.5" />
                      )}
                      <span className="capitalize">{item.status}</span>
                    </span>
                  </td>
                  <td className="py-3 pr-4 text-xs text-slate-300 max-w-md">{item.notes}</td>
                  <td className="py-3 text-right">
                    <select
                      aria-label={`Set status for ${item.label}`}
                      value={item.status}
                      onChange={(e) =>
                        onUpdateVerificationStatus(
                          item.id,
                          e.target.value as HowlVerificationItem['status']
                        )
                      }
                      className="border hud-border bg-black/50 px-2 py-1 text-xs text-slate-200"
                    >
                      <option value="verified">Verified</option>
                      <option value="pending">Pending</option>
                      <option value="failed">Failed</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
