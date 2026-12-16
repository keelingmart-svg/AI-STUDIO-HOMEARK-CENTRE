import React, {useMemo, useState} from 'react';
import {
  Check,
  ExternalLink,
  HardDrive,
  Lock,
  MessageSquare,
  Pencil,
  RefreshCw,
  Search,
  Shield,
} from 'lucide-react';
import type {HomeArkService, HudSection, ServiceCategory} from '../types/homeark';
import {formatStatusLabel} from './CommandCentreView';

interface ServicesGridViewProps {
  services: HomeArkService[];
  isProbing: boolean;
  onRunProbes: (ids?: string[]) => void;
  onUpdateServiceUrl: (serviceId: string, newUrl: string) => void;
  onNavigate: (section: HudSection) => void;
}

const CATEGORIES: Array<{id: 'all' | ServiceCategory; label: string}> = [
  {id: 'all', label: 'All Modules'},
  {id: 'core', label: 'Core'},
  {id: 'intelligence', label: 'AI'},
  {id: 'communications', label: 'Comms'},
  {id: 'knowledge', label: 'Knowledge'},
  {id: 'storage', label: 'Storage'},
  {id: 'security', label: 'Security'},
  {id: 'operations', label: 'Operations'},
  {id: 'family', label: 'Family'},
];

export const ServicesGridView: React.FC<ServicesGridViewProps> = ({
  services,
  isProbing,
  onRunProbes,
  onUpdateServiceUrl,
  onNavigate,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<'all' | ServiceCategory>('all');
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftUrl, setDraftUrl] = useState('');
  const [driveState, setDriveState] = useState<'idle' | 'unavailable' | 'desktop_required'>('idle');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return services.filter((s) => {
      const catOk = selectedCategory === 'all' || s.category === selectedCategory;
      const textOk =
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.url.toLowerCase().includes(q) ||
        s.localRef.toLowerCase().includes(q);
      return catOk && textOk;
    });
  }, [services, selectedCategory, query]);

  const startEdit = (svc: HomeArkService) => {
    setEditingId(svc.id);
    setDraftUrl(svc.url);
  };

  const commitEdit = (id: string) => {
    onUpdateServiceUrl(id, draftUrl.trim());
    setEditingId(null);
  };

  const openDriveH = async () => {
    if (typeof window === 'undefined' || !window.homearkWin32?.isWin32Desktop) {
      setDriveState('desktop_required');
      return;
    }
    const res = await window.homearkWin32.openDriveH();
    setDriveState(res.ok ? 'idle' : 'unavailable');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs hud-muted-text">
            Fixed HomeArk Service Directory · Server-Side Allowlisted Probing
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold">HomeArk Services</h1>
        </div>
        <button
          type="button"
          onClick={() => onRunProbes()}
          disabled={isProbing}
          className="datapad-chamfer-sm inline-flex items-center gap-2 border hud-border-strong bg-white/5 px-4 py-2 text-xs font-semibold hud-primary-text hover:bg-white/10 disabled:opacity-50 whitespace-nowrap cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isProbing ? 'animate-spin' : ''}`} />
          <span>{isProbing ? 'Checking Endpoints…' : 'Check All Services'}</span>
        </button>
      </div>

      <div className="border hud-border hud-surface-alt p-3.5 flex items-start gap-3 text-xs text-slate-300">
        <Shield className="h-4 w-4 hud-primary-text shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          Reachability checks resolve allowlisted service IDs server-side against your fixed HomeArk
          profile and never follow redirects outside approved origins. Howl opens embedded inside
          the Howl tab.
        </p>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 border hud-border hud-surface p-1">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                selectedCategory === cat.id
                  ? 'bg-white/10 hud-primary-text'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter services or ports…"
            className="w-full border hud-border hud-surface py-2 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map((svc) => {
          const isEditing = editingId === svc.id;
          const st = formatStatusLabel(svc.status, svc.errorCode);
          const isDriveH = svc.id === 'network-storage';
          const isHowl = svc.id === 'howl';

          return (
            <article key={svc.id} className="datapad-panel p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-semibold text-slate-100">
                      {svc.name}
                    </h2>
                    <p className="mt-0.5 text-xs hud-muted-text">
                      {svc.category.charAt(0).toUpperCase() + svc.category.slice(1)} · {svc.localRef}
                    </p>
                  </div>
                  <span className={`font-mono text-xs font-semibold shrink-0 ${st.tone}`}>
                    {st.text}
                    {svc.latencyMs !== null ? ` · ${svc.latencyMs}ms` : ''}
                  </span>
                </div>

                <p className="text-xs leading-relaxed text-slate-300">{svc.description}</p>

                {!isDriveH && svc.embedPolicy !== 'native-local' && (
                  <div className="pt-1">
                    {isEditing ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={draftUrl}
                          onChange={(e) => setDraftUrl(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitEdit(svc.id);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          className="flex-1 border hud-border-strong bg-black/50 px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => commitEdit(svc.id)}
                          className="border hud-border-strong px-2.5 py-1.5 text-xs hud-primary-text hover:bg-white/10 cursor-pointer"
                          aria-label="Save endpoint URL"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2 border-t hud-border pt-2.5">
                        <span className="font-mono text-xs text-slate-400 truncate">
                          {svc.url || 'No URL assigned'}
                        </span>
                        {!isHowl && svc.embedPolicy !== 'vault-restricted' && (
                          <button
                            type="button"
                            onClick={() => startEdit(svc)}
                            className="p-1 text-slate-400 hover:text-slate-100 shrink-0 cursor-pointer"
                            aria-label={`Edit saved URL for ${svc.name}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div className="text-xs hud-muted-text">
                  {isDriveH && driveState === 'unavailable' ? (
                    <span className="text-amber-400">
                      Drive unavailable — verify H:\ is mapped in this Windows account.
                    </span>
                  ) : isDriveH && driveState === 'desktop_required' ? (
                    <span>Requires Windows desktop</span>
                  ) : (
                    <>
                      {svc.detail}
                      {svc.checkedAt && (
                        <span className="font-mono">
                          {' '}
                          · {new Date(svc.checkedAt).toLocaleTimeString('en-GB')}
                        </span>
                      )}
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-t hud-border pt-3">
                {svc.probeable ? (
                  <button
                    type="button"
                    onClick={() => onRunProbes([svc.id])}
                    disabled={isProbing}
                    className="border hud-border px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/5 disabled:opacity-40 cursor-pointer"
                  >
                    Retry Check
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs hud-muted-text">
                    {svc.embedPolicy === 'vault-restricted' ? (
                      <>
                        <Lock className="h-3.5 w-3.5 text-amber-400" />
                        <span>Vault Isolated</span>
                      </>
                    ) : (
                      <>
                        <HardDrive className="h-3.5 w-3.5" />
                        <span>Local OS Scope</span>
                      </>
                    )}
                  </span>
                )}

                {isHowl ? (
                  <button
                    type="button"
                    onClick={() => onNavigate('howl')}
                    className="inline-flex items-center gap-1.5 border hud-border-strong px-3 py-1.5 text-xs font-semibold hud-primary-text hover:bg-white/5 whitespace-nowrap cursor-pointer"
                  >
                    <MessageSquare className="h-3 w-3" />
                    <span>Open Howl Tab</span>
                  </button>
                ) : isDriveH ? (
                  <button
                    type="button"
                    onClick={() => void openDriveH()}
                    className="inline-flex items-center gap-1.5 border hud-border-strong px-3 py-1.5 text-xs font-semibold hud-primary-text hover:bg-white/5 whitespace-nowrap cursor-pointer"
                  >
                    <HardDrive className="h-3 w-3" />
                    <span>{driveState === 'unavailable' ? 'Retry H:\\' : 'Open H:\\'}</span>
                  </button>
                ) : svc.url.startsWith('http') ? (
                  <a
                    href={svc.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 border hud-border-strong px-3 py-1.5 text-xs font-semibold hud-primary-text hover:bg-white/5 whitespace-nowrap"
                  >
                    <span>Open</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ) : (
                  <span className="font-mono text-[11px] hud-muted-text">No direct URL</span>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
