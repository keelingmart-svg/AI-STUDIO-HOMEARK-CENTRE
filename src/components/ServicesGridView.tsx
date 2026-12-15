import React, {useMemo, useState} from 'react';
import {
  Check,
  ExternalLink,
  HardDrive,
  Lock,
  Pencil,
  RefreshCw,
  Search,
  Shield,
} from 'lucide-react';
import type {HomeArkService, ServiceCategory} from '../types/homeark';

interface ServicesGridViewProps {
  services: HomeArkService[];
  isProbing: boolean;
  onRunProbes: (ids?: string[]) => void;
  onUpdateServiceUrl: (serviceId: string, newUrl: string) => void;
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
}) => {
  const [selectedCategory, setSelectedCategory] = useState<'all' | ServiceCategory>('all');
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftUrl, setDraftUrl] = useState('');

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
    if (draftUrl.trim()) {
      onUpdateServiceUrl(id, draftUrl.trim());
    }
    setEditingId(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs hud-muted-text">
            Isolated Service Integration · Existing Interfaces Preserved
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold">
            HomeArk Services & Infrastructure Modules
          </h1>
        </div>
        <button
          type="button"
          onClick={() => onRunProbes()}
          disabled={isProbing}
          className="datapad-chamfer-sm inline-flex items-center gap-2 border hud-border-strong bg-white/5 px-4 py-2 text-xs font-semibold hud-primary-text hover:bg-white/10 disabled:opacity-50 whitespace-nowrap cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isProbing ? 'animate-spin' : ''}`} />
          <span>{isProbing ? 'Verifying All...' : 'Verify All Reachable Endpoints'}</span>
        </button>
      </div>

      {/* Isolation Policy Notice */}
      <div className="border hud-border hud-surface-alt p-4 flex items-start gap-3 text-xs text-slate-300">
        <Shield className="h-4 w-4 hud-primary-text shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="text-slate-100">Service Page Isolation:</strong> External HomeArk web
          interfaces (Cockpit, Open WebUI, Portainer, AdGuard, Immich, Financial Recovery Vault)
          launch in isolated browser contexts with{' '}
          <span className="font-mono text-slate-200">noopener,noreferrer</span> so embedded or third-party
          pages cannot access privileged HUD actions, voice controls, or AI history stores.
        </p>
      </div>

      {/* Filter & Search Toolbar */}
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
            placeholder="Filter modules or ports..."
            className="w-full border hud-border hud-surface py-2 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
          />
        </div>
      </div>

      {/* 16 Module Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map((svc) => {
          const isEditing = editingId === svc.id;
          const statusTone =
            svc.status === 'online'
              ? 'text-emerald-400'
              : svc.status === 'unreachable'
                ? 'text-amber-400'
                : svc.status === 'blocked'
                  ? 'text-rose-400'
                  : 'text-slate-400';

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
                  <span className={`font-mono text-xs font-semibold shrink-0 ${statusTone}`}>
                    {svc.status === 'online'
                      ? `Online${svc.latencyMs !== null ? ` · ${svc.latencyMs}ms` : ''}`
                      : svc.status === 'probing'
                        ? 'Probing'
                        : svc.status === 'unreachable'
                          ? 'Unreachable'
                          : svc.status === 'blocked'
                            ? 'Blocked'
                            : 'Unverified'}
                  </span>
                </div>

                <p className="text-xs leading-relaxed text-slate-300">{svc.description}</p>

                {/* Editable Endpoint Bar */}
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
                        {svc.url || 'Unconfigured — click edit to set verified URL'}
                      </span>
                      <button
                        type="button"
                        onClick={() => startEdit(svc)}
                        className="p-1 text-slate-400 hover:text-slate-100 shrink-0 cursor-pointer"
                        aria-label={`Edit URL for ${svc.name}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="text-xs hud-muted-text">
                  {svc.detail}
                  {svc.checkedAt && (
                    <span className="font-mono">
                      {' '}
                      · {new Date(svc.checkedAt).toLocaleTimeString('en-GB')}
                    </span>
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
                    Verify Live
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs hud-muted-text">
                    {svc.embedPolicy === 'vault-restricted' ? (
                      <>
                        <Lock className="h-3.5 w-3.5 text-amber-400" />
                        <span>Vault Isolated</span>
                      </>
                    ) : svc.embedPolicy === 'native-local' ? (
                      <>
                        <HardDrive className="h-3.5 w-3.5" />
                        <span>Local OS Scope</span>
                      </>
                    ) : (
                      <span>Awaiting URL</span>
                    )}
                  </span>
                )}

                {svc.url.startsWith('http') ? (
                  <a
                    href={svc.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 border hud-border-strong px-3 py-1.5 text-xs font-semibold hud-primary-text hover:bg-white/5 whitespace-nowrap"
                  >
                    <span>
                      {svc.embedPolicy === 'vault-restricted' ? 'Open Secure Vault' : 'Launch Isolated'}
                    </span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                ) : svc.embedPolicy === 'native-local' ? (
                  typeof window !== 'undefined' && window.homearkWin32?.isWin32Desktop ? (
                    <button
                      type="button"
                      onClick={() => window.homearkWin32?.openDriveH()}
                      className="inline-flex items-center gap-1.5 border hud-border-strong px-3 py-1.5 text-xs font-semibold hud-primary-text hover:bg-white/5 whitespace-nowrap cursor-pointer"
                    >
                      <HardDrive className="h-3 w-3" />
                      <span>Open H:\ in Explorer</span>
                    </button>
                  ) : (
                    <span className="font-mono text-xs hud-primary-text">Win32 → Explorer H:\</span>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={() => startEdit(svc)}
                    className="border hud-border px-3 py-1.5 text-xs hud-primary-text hover:bg-white/5 cursor-pointer"
                  >
                    Set Endpoint
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
