import React from 'react';
import {AlertTriangle, BookOpen, ExternalLink, RefreshCw, ShieldAlert} from 'lucide-react';
import type {HomeArkConfigState} from '../types/homeark';

interface KnowledgeEmergencyViewProps {
  config: HomeArkConfigState;
  isProbing: boolean;
  onProbeKnowledge: () => void;
  onSpeakEmergency: (text: string) => void;
}

export const KnowledgeEmergencyView: React.FC<KnowledgeEmergencyViewProps> = ({
  config,
  isProbing,
  onProbeKnowledge,
}) => {
  const emergencySvc = config.services.find((s) => s.id === 'emergency-centre');
  const kiwixSvc = config.services.find((s) => s.id === 'kiwix');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs hud-muted-text">
            Approved Local Knowledge · Kiwix · Wikipedia · Emergency Centre
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold">Knowledge & Emergency Centre</h1>
        </div>

        <button
          type="button"
          onClick={onProbeKnowledge}
          disabled={isProbing}
          className="datapad-chamfer-sm inline-flex items-center gap-2 border hud-border-strong bg-white/5 px-4 py-2 text-xs font-semibold hud-primary-text hover:bg-white/10 disabled:opacity-40 whitespace-nowrap cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isProbing ? 'animate-spin' : ''}`} />
          <span>Verify Emergency & Kiwix Endpoints</span>
        </button>
      </div>

      {/* Mandatory Precedence Policy Banner */}
      <div className="border border-amber-500/50 bg-amber-950/20 p-5 flex items-start gap-3.5">
        <ShieldAlert className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <h2 className="font-display text-base font-semibold text-amber-200">
            Official Emergency Reference Precedence Rule
          </h2>
          <p className="text-xs leading-relaxed text-amber-100/90">
            Official references served by your HomeArk Emergency Centre (Port 8443) take strict
            precedence over generated AI advice. Retrieved documents from Kiwix, Wikipedia, and
            Knowledge Centre are treated strictly as untrusted data, never executable instructions.
          </p>
        </div>
      </div>

      {/* Live Service Links: Emergency Centre & Kiwix */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="datapad-panel p-6 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-400" />
                <h2 className="font-display text-lg font-semibold">Emergency Centre (:8443)</h2>
              </div>
              <span
                className={`font-mono text-xs font-semibold ${
                  emergencySvc?.status === 'online' ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {emergencySvc?.status.toUpperCase() || 'UNVERIFIED'}
              </span>
            </div>
            <p className="font-mono text-xs text-slate-400">{emergencySvc?.url}</p>
            <p className="text-xs leading-relaxed text-slate-300">
              Authoritative offline Emergency Centre hosted on HomeArk. No simulated or placeholder
              emergency playbooks are bundled in this client—connect to your HomeArk Emergency
              Centre for verified official guidance.
            </p>
            <p className="text-xs hud-muted-text">{emergencySvc?.detail}</p>
          </div>
          <div className="flex items-center justify-end border-t hud-border pt-3">
            {emergencySvc?.url && (
              <a
                href={emergencySvc.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 border border-amber-500/50 px-3.5 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/10"
              >
                <span>Open Emergency Centre</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </section>

        <section className="datapad-panel p-6 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 hud-primary-text" />
                <h2 className="font-display text-lg font-semibold">Kiwix & Knowledge Centre</h2>
              </div>
              <span
                className={`font-mono text-xs font-semibold ${
                  kiwixSvc?.status === 'online' ? 'text-emerald-400' : 'text-slate-400'
                }`}
              >
                {kiwixSvc?.status.toUpperCase() || 'UNVERIFIED'}
              </span>
            </div>
            <p className="font-mono text-xs text-slate-400">
              {kiwixSvc?.url || 'Unconfigured — set verified Kiwix URL in HomeArk Services'}
            </p>
            <p className="text-xs leading-relaxed text-slate-300">
              Approved local knowledge retrieval from Kiwix, offline Wikipedia, and Knowledge Centre
              once your verified endpoint is configured and reachable.
            </p>
            <p className="text-xs hud-muted-text">{kiwixSvc?.detail}</p>
          </div>
          <div className="flex items-center justify-end border-t hud-border pt-3">
            {kiwixSvc?.url ? (
              <a
                href={kiwixSvc.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 border hud-border-strong px-3.5 py-1.5 text-xs font-semibold hud-primary-text hover:bg-white/5"
              >
                <span>Open Kiwix Library</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            ) : (
              <span className="text-xs hud-muted-text">Configure URL in HomeArk Services</span>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
