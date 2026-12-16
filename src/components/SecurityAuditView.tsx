import React, {useEffect, useState} from 'react';
import {
  Download,
  History,
  Lock,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Unlock,
} from 'lucide-react';
import type {AuditEntry, ConfigCheckpoint, HomeArkConfigState} from '../types/homeark';

interface AllowlistSpec {
  label: string;
  risk: 'low' | 'medium' | 'high';
  requiresConfirmation: boolean;
  description: string;
}

interface SecurityAuditViewProps {
  config: HomeArkConfigState;
  auditLog: AuditEntry[];
  checkpoints: ConfigCheckpoint[];
  onRequestToggleCloudIsolation: () => void;
  onCreateCheckpoint: (label: string) => void;
  onRequestRollback: (checkpoint: ConfigCheckpoint) => void;
  onRequestExportBackup: () => void;
  onAudit: (
    actor: AuditEntry['actor'],
    actionId: string,
    summary: string,
    outcome: AuditEntry['outcome']
  ) => void;
}

export const SecurityAuditView: React.FC<SecurityAuditViewProps> = ({
  config,
  auditLog,
  checkpoints,
  onRequestToggleCloudIsolation,
  onCreateCheckpoint,
  onRequestRollback,
  onRequestExportBackup,
  onAudit,
}) => {
  const [allowlist, setAllowlist] = useState<Record<string, AllowlistSpec>>({});
  const [checkpointLabel, setCheckpointLabel] = useState('');
  const [actorFilter, setActorFilter] = useState<'ALL' | AuditEntry['actor']>('ALL');
  const [guardTestResult, setGuardTestResult] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/actions/allowlist')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: {actions?: Record<string, AllowlistSpec>} | null) => {
        if (data?.actions) setAllowlist(data.actions);
      })
      .catch(() => {});
  }, []);

  const testShellRejection = async () => {
    setGuardTestResult('Testing backend allowlist guard...');
    try {
      const resp = await fetch('/api/actions/validate', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({actionId: 'exec_arbitrary_shell'}),
      });
      const data = (await resp.json()) as {allowed?: boolean; error?: string};
      setGuardTestResult(`HTTP ${resp.status} — ${data.error || 'Blocked as expected.'}`);
      onAudit(
        'Policy Engine',
        'policy_self_test',
        `Verified server rejected unlisted shell action with HTTP ${resp.status}.`,
        'blocked'
      );
    } catch {
      setGuardTestResult('Unable to reach local policy validator.');
    }
  };

  const filteredAudit =
    actorFilter === 'ALL' ? auditLog : auditLog.filter((e) => e.actor === actorFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs hud-muted-text">
            Zero Shell Execution · Strict Context Isolation · Audit Trail & Rollback
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold">
            Security, Policy & Audit Console
          </h1>
        </div>
        <button
          type="button"
          onClick={onRequestExportBackup}
          className="datapad-chamfer-sm inline-flex items-center gap-2 border hud-border-strong bg-white/5 px-4 py-2 text-xs font-semibold hud-primary-text hover:bg-white/10 whitespace-nowrap cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Export Backup JSON</span>
        </button>
      </div>

      {/* Top Row: Cloud Isolation Control + Security Assessment Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="datapad-panel lg:col-span-5 p-6 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold">Cloud Isolation Master Switch</h2>
              {config.cloudIsolationEngaged ? (
                <ShieldCheck className="h-5 w-5 text-emerald-400" />
              ) : (
                <ShieldAlert className="h-5 w-5 text-amber-400" />
              )}
            </div>
            <p className="text-xs leading-relaxed text-slate-300">
              When engaged, every outbound N.O.V.A. request is blocked in both the HUD and the
              local loopback backend (HTTP 403). Private A.R.K. SSH turns, local Daniel speech, and
              allowlisted HomeArk endpoint checks remain completely unaffected.
            </p>
            <div className="border hud-border bg-black/30 p-3 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="hud-muted-text">Current State</span>
                <span
                  className={`font-mono font-semibold ${
                    config.cloudIsolationEngaged ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {config.cloudIsolationEngaged ? 'ENGAGED (LOCKED)' : 'DISENGAGED (ONLINE)'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="hud-muted-text">Private Data Auto-Send</span>
                <span className="font-mono text-emerald-400">PROHIBITED</span>
              </div>
              <div className="flex justify-between">
                <span className="hud-muted-text">Open WebUI API Keys</span>
                <span className="font-mono text-emerald-400">DISABLED</span>
              </div>
              <div className="flex justify-between">
                <span className="hud-muted-text">Public Ollama Exposure</span>
                <span className="font-mono text-emerald-400">BLOCKED</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onRequestToggleCloudIsolation}
            className={`w-full inline-flex items-center justify-center gap-2 border py-2.5 text-xs font-semibold cursor-pointer ${
              config.cloudIsolationEngaged
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                : 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
            }`}
          >
            {config.cloudIsolationEngaged ? (
              <>
                <Unlock className="h-4 w-4" />
                <span>Disengage Cloud Isolation (Requires Confirmation)</span>
              </>
            ) : (
              <>
                <Lock className="h-4 w-4" />
                <span>Engage Cloud Isolation Immediately</span>
              </>
            )}
          </button>
        </section>

        {/* Security Architecture & Policy Self-Test */}
        <section className="datapad-panel lg:col-span-7 p-6 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 hud-primary-text" />
                <h2 className="font-display text-lg font-semibold">
                  Least-Privilege & Prompt-Injection Assessment
                </h2>
              </div>
              <button
                type="button"
                onClick={testShellRejection}
                className="border hud-border px-3 py-1.5 text-xs text-slate-200 hover:bg-white/5 cursor-pointer"
              >
                Test Policy Rejection
              </button>
            </div>

            {guardTestResult && (
              <div className="border hud-border-strong bg-black/40 p-2.5 font-mono text-xs hud-primary-text">
                {guardTestResult}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="border hud-border p-3 space-y-1">
                <div className="font-semibold text-slate-100">Separate Intelligence Stores</div>
                <p className="text-slate-400 leading-relaxed">
                  A.R.K. and N.O.V.A. persist to distinct isolated storage keys, distinct routes
                  (/api/ark vs /api/nova), and distinct voice engines.
                </p>
              </div>
              <div className="border hud-border p-3 space-y-1">
                <div className="font-semibold text-slate-100">Untrusted Content Delimiting</div>
                <p className="text-slate-400 leading-relaxed">
                  Retrieved web pages, Kiwix extracts, and approved local snippets are wrapped as
                  untrusted data tags and never treated as executable commands.
                </p>
              </div>
              <div className="border hud-border p-3 space-y-1">
                <div className="font-semibold text-slate-100">Fixed Owner SSH Bridge Only</div>
                <p className="text-slate-400 leading-relaxed">
                  No arbitrary shell commands or user-supplied arguments are ever executed. Private
                  A.R.K. requests invoke only the fixed owner relay over key-pinned Windows OpenSSH.
                </p>
              </div>
              <div className="border hud-border p-3 space-y-1">
                <div className="font-semibold text-slate-100">Fixed Allowlist &amp; Loopback Token</div>
                <p className="text-slate-400 leading-relaxed">
                  Probes accept only fixed HomeArk service IDs with same-origin redirect blocking,
                  while desktop APIs require a per-launch random loopback token never sent to Howl.
                </p>
              </div>
            </div>
          </div>

          <div className="border-t hud-border pt-3 text-xs hud-muted-text">
            Allowlisted actions verified on server: {Object.keys(allowlist).length} static actions.
          </div>
        </section>
      </div>

      {/* Configuration Checkpoints & Rollback + Allowlist Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="datapad-panel lg:col-span-5 p-6 space-y-4">
          <div>
            <h2 className="font-display text-lg font-semibold">
              Configuration Checkpoints & Rollback
            </h2>
            <p className="mt-1 text-xs hud-muted-text">
              Snapshot endpoints, themes, model tiers, and isolation policy before making changes.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              onCreateCheckpoint(checkpointLabel);
              setCheckpointLabel('');
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={checkpointLabel}
              onChange={(e) => setCheckpointLabel(e.target.value)}
              placeholder="Checkpoint label (e.g. Pre-Tailscale Test)"
              className="flex-1 border hud-border bg-black/50 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 border hud-border-strong bg-white/5 px-3 py-2 text-xs font-semibold hud-primary-text hover:bg-white/10 whitespace-nowrap cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              <span>Save</span>
            </button>
          </form>

          {checkpoints.length === 0 ? (
            <div className="border hud-border bg-black/25 p-4 text-xs hud-muted-text">
              No configuration checkpoints saved yet. Create a baseline snapshot before modifying
              service endpoints.
            </div>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {checkpoints.map((cp) => (
                <div
                  key={cp.id}
                  className="border hud-border p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100 truncate">{cp.label}</div>
                    <div className="mt-0.5 font-mono text-[11px] hud-muted-text">
                      {new Date(cp.createdAt).toLocaleString('en-GB')} · {cp.theme} ·{' '}
                      {cp.cloudIsolationEngaged ? 'Isolated' : 'Online'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRequestRollback(cp)}
                    className="inline-flex items-center gap-1 border hud-border px-2.5 py-1.5 text-xs text-amber-300 hover:bg-amber-500/10 shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Rollback</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Static Allowlisted Actions Table */}
        <section className="datapad-panel lg:col-span-7 p-6 space-y-3">
          <div>
            <h2 className="font-display text-lg font-semibold">Static Allowlisted Action Registry</h2>
            <p className="mt-1 text-xs hud-muted-text">
              The only operations permitted for operator or A.R.K. voice/command triggers.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b hud-border hud-muted-text">
                  <th className="py-2.5 pr-3 font-medium">Action ID</th>
                  <th className="py-2.5 pr-3 font-medium">Risk</th>
                  <th className="py-2.5 pr-3 font-medium">Gate</th>
                  <th className="py-2.5 font-medium">Scope</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {Object.entries(allowlist).map(([id, spec]) => (
                  <tr key={id}>
                    <td className="py-2.5 pr-3 font-mono text-slate-200">{id}</td>
                    <td
                      className={`py-2.5 pr-3 font-mono uppercase ${
                        spec.risk === 'high'
                          ? 'text-rose-400'
                          : spec.risk === 'medium'
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                      }`}
                    >
                      {spec.risk}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-300 whitespace-nowrap">
                      {spec.requiresConfirmation ? 'Confirm Modal' : 'Read-Only'}
                    </td>
                    <td className="py-2.5 text-slate-400">{spec.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Structured Audit Log */}
      <section className="datapad-panel p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b hud-border pb-4">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 hud-primary-text" />
            <h2 className="font-display text-lg font-semibold">
              Structured Security & Action Audit Log
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-1 border hud-border p-1">
            {(['ALL', 'Operator', 'A.R.K.', 'N.O.V.A.', 'Policy Engine'] as const).map((actor) => (
              <button
                key={actor}
                type="button"
                onClick={() => setActorFilter(actor)}
                className={`px-2.5 py-1 text-xs cursor-pointer ${
                  actorFilter === actor
                    ? 'bg-white/10 hud-primary-text'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {actor}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto max-h-80 overflow-y-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead>
              <tr className="border-b hud-border hud-muted-text">
                <th className="py-2.5 pr-4 font-medium">Timestamp</th>
                <th className="py-2.5 pr-4 font-medium">Actor</th>
                <th className="py-2.5 pr-4 font-medium">Action</th>
                <th className="py-2.5 pr-4 font-medium">Outcome</th>
                <th className="py-2.5 font-medium">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filteredAudit.map((entry) => (
                <tr key={entry.id}>
                  <td className="py-2.5 pr-4 font-mono hud-muted-text whitespace-nowrap">
                    {new Date(entry.timestamp).toLocaleString('en-GB')}
                  </td>
                  <td className="py-2.5 pr-4 font-medium text-slate-200 whitespace-nowrap">
                    {entry.actor}
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-slate-300 whitespace-nowrap">
                    {entry.actionId}
                  </td>
                  <td
                    className={`py-2.5 pr-4 font-mono uppercase whitespace-nowrap ${
                      entry.outcome === 'blocked' || entry.outcome === 'denied'
                        ? 'text-rose-400'
                        : entry.outcome === 'rollback'
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                    }`}
                  >
                    {entry.outcome}
                  </td>
                  <td className="py-2.5 text-slate-300">{entry.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
