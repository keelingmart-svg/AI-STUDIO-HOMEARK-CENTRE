import React from 'react';
import {AlertTriangle, BookOpen, Cpu, ExternalLink, RefreshCw, ShieldAlert} from 'lucide-react';
import type {HomeArkConfigState, HudSection} from '../types/homeark';
import {formatStatusLabel} from './CommandCentreView';

interface KnowledgeEmergencyViewProps {
  config: HomeArkConfigState;
  isProbing: boolean;
  onProbeKnowledge: () => void;
  onNavigate: (section: HudSection) => void;
}

export const KnowledgeEmergencyView: React.FC<KnowledgeEmergencyViewProps> = ({
  config,
  isProbing,
  onProbeKnowledge,
  onNavigate,
}) => {
  const emergencySvc = config.services.find((s) => s.id === 'emergency-centre');
  const kiwixSvc = config.services.find((s) => s.id === 'kiwix');
  const emergencyStatus = emergencySvc
    ? formatStatusLabel(emergencySvc.status, emergencySvc.errorCode)
    : {text: 'Unchecked', tone: 'text-slate-400'};
  const kiwixStatus = kiwixSvc
    ? formatStatusLabel(kiwixSvc.status, kiwixSvc.errorCode)
    : {text: 'Unchecked', tone: 'text-slate-400'};

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs hud-muted-text">
            Approved Local Knowledge · Kiwix · Offline Wikipedia · Emergency Centre
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold">Knowledge & Emergency Centre</h1>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('intelligence')}
            className="inline-flex items-center gap-1.5 border hud-border px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/5 cursor-pointer"
          >
            <Cpu className="h-3.5 w-3.5 hud-primary-text" />
            <span>Query via A.R.K. (Wiki / Kit / Water)</span>
          </button>
          <button
            type="button"
            onClick={onProbeKnowledge}
            disabled={isProbing}
            className="datapad-chamfer-sm inline-flex items-center gap-2 border hud-border-strong bg-white/5 px-4 py-2 text-xs font-semibold hud-primary-text hover:bg-white/10 disabled:opacity-40 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isProbing ? 'animate-spin' : ''}`} />
            <span>Check Endpoints</span>
          </button>
        </div>
      </div>

      <div className="border border-amber-500/50 bg-amber-950/20 p-5 flex items-start gap-3.5">
        <ShieldAlert className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <h2 className="font-display text-base font-semibold text-amber-200">
            Official Emergency Reference Precedence Rule
          </h2>
          <p className="text-xs leading-relaxed text-amber-100/90">
            Official references served by your HomeArk Emergency Centre (Port 8443) take strict
            precedence over generated AI advice. Retrieved documents from Kiwix, Wikipedia, and
            Emergency Centre are treated strictly as untrusted data, never executable instructions.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="datapad-panel p-6 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-400" />
                <h2 className="font-display text-lg font-semibold">Emergency Centre (:8443)</h2>
              </div>
              <span className={`font-mono text-xs font-semibold ${emergencyStatus.tone}`}>
                {emergencyStatus.text}
              </span>
            </div>
            <p className="font-mono text-xs text-slate-400">{emergencySvc?.url}</p>
            <p className="text-xs leading-relaxed text-slate-300">
              Authoritative offline Emergency Centre hosted on HomeArk. Use A.R.K. Emergency Kit or
              Water Safety modes for cited local lookups, or open Emergency Centre directly.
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
              <span className={`font-mono text-xs font-semibold ${kiwixStatus.tone}`}>
                {kiwixStatus.text}
              </span>
            </div>
            <p className="font-mono text-xs text-slate-400">{kiwixSvc?.url}</p>
            <p className="text-xs leading-relaxed text-slate-300">
              Offline Wikipedia and local knowledge archives on HomeArk. Query specific Wikipedia
              articles with local ZIM citations directly from A.R.K. in Intelligence.
            </p>
            <p className="text-xs hud-muted-text">{kiwixSvc?.detail}</p>
          </div>
          <div className="flex items-center justify-end border-t hud-border pt-3">
            {kiwixSvc?.url && (
              <a
                href={kiwixSvc.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 border hud-border-strong px-3.5 py-1.5 text-xs font-semibold hud-primary-text hover:bg-white/5"
              >
                <span>Open Kiwix Library</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
