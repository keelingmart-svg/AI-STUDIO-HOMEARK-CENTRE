import {useCallback, useEffect, useState} from 'react';
import {createInitialConfig, DEFAULT_SERVICES} from '../data/homearkDefaults';
import type {
  AuditEntry,
  ChatMessage,
  ConfigCheckpoint,
  HomeArkConfigState,
  HomeArkService,
  SystemRuntimeStatus,
} from '../types/homeark';

// Strictly isolated persistence keys — A.R.K. and N.O.V.A. contexts never share storage
const CONFIG_KEY = 'homeark_config_v1';
const ARK_HISTORY_KEY = 'homeark_ark_history_v1';
const NOVA_HISTORY_KEY = 'homeark_nova_history_v1';
const AUDIT_KEY = 'homeark_audit_log_v1';
const CHECKPOINTS_KEY = 'homeark_checkpoints_v1';

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function useHomeArkStore() {
  const [config, setConfig] = useState<HomeArkConfigState>(() => {
    const base = createInitialConfig();
    const saved = readJson<Partial<HomeArkConfigState> | null>(CONFIG_KEY, null);
    if (!saved) return base;
    const today = new Date().toISOString().slice(0, 10);
    const mergedServices: HomeArkService[] = DEFAULT_SERVICES.map((def) => {
      const existing = saved.services?.find((s) => s.id === def.id);
      return existing
        ? {
            ...def,
            url: existing.url || def.url,
          }
        : def;
    });
    const budget = saved.novaBudget
      ? saved.novaBudget.lastResetDate === today
        ? saved.novaBudget
        : {...saved.novaBudget, requestsToday: 0, estimatedCharsToday: 0, lastResetDate: today}
      : base.novaBudget;

    return {
      ...base,
      ...saved,
      arkProfiles: {...base.arkProfiles, ...(saved.arkProfiles || {})},
      voice: {...base.voice, ...(saved.voice || {})},
      novaBudget: budget,
      services: mergedServices,
      howlVerification: saved.howlVerification || base.howlVerification,
      verificationGates: saved.verificationGates || base.verificationGates,
    };
  });

  const [arkMessages, setArkMessages] = useState<ChatMessage[]>(() =>
    readJson<ChatMessage[]>(ARK_HISTORY_KEY, [])
  );
  const [novaMessages, setNovaMessages] = useState<ChatMessage[]>(() =>
    readJson<ChatMessage[]>(NOVA_HISTORY_KEY, [])
  );
  const [auditLog, setAuditLog] = useState<AuditEntry[]>(() =>
    readJson<AuditEntry[]>(AUDIT_KEY, [
      {
        id: 'audit-init',
        timestamp: new Date().toISOString(),
        actor: 'Policy Engine',
        actionId: 'boot_policy',
        summary: 'HomeArk Command initialized with Cloud Isolation ENGAGED and zero simulated telemetry.',
        outcome: 'allowed',
      },
    ])
  );
  const [checkpoints, setCheckpoints] = useState<ConfigCheckpoint[]>(() =>
    readJson<ConfigCheckpoint[]>(CHECKPOINTS_KEY, [])
  );
  const [runtimeStatus, setRuntimeStatus] = useState<SystemRuntimeStatus | null>(null);
  const [isProbing, setIsProbing] = useState(false);

  // Sync Datapad theme attribute onto <html>
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', config.theme);
  }, [config.theme]);

  // Persist isolated stores
  useEffect(() => {
    try {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage quota errors
    }
  }, [config]);

  useEffect(() => {
    try {
      localStorage.setItem(ARK_HISTORY_KEY, JSON.stringify(arkMessages.slice(-80)));
    } catch {
      // Ignore storage quota errors
    }
  }, [arkMessages]);

  useEffect(() => {
    try {
      localStorage.setItem(NOVA_HISTORY_KEY, JSON.stringify(novaMessages.slice(-80)));
    } catch {
      // Ignore storage quota errors
    }
  }, [novaMessages]);

  useEffect(() => {
    try {
      localStorage.setItem(AUDIT_KEY, JSON.stringify(auditLog.slice(0, 200)));
    } catch {
      // Ignore storage quota errors
    }
  }, [auditLog]);

  useEffect(() => {
    try {
      localStorage.setItem(CHECKPOINTS_KEY, JSON.stringify(checkpoints.slice(0, 25)));
    } catch {
      // Ignore storage quota errors
    }
  }, [checkpoints]);

  // Fetch factual runtime status from Express local integration layer
  useEffect(() => {
    let active = true;
    fetch('/api/system/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: SystemRuntimeStatus | null) => {
        if (active && data) setRuntimeStatus(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const appendAudit = useCallback(
    (entry: Omit<AuditEntry, 'id' | 'timestamp'>) => {
      const next: AuditEntry = {
        ...entry,
        id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
      };
      setAuditLog((prev) => [next, ...prev].slice(0, 200));
    },
    []
  );

  // Run genuine live probes against configured probeable HomeArk endpoints
  const runLiveProbes = useCallback(
    async (serviceIds?: string[], actor: AuditEntry['actor'] = 'Operator') => {
      setIsProbing(true);
      const targets = config.services.filter(
        (s) => s.probeable && (!serviceIds || serviceIds.includes(s.id))
      );

      if (targets.length === 0) {
        setIsProbing(false);
        return [];
      }

      setConfig((prev) => ({
        ...prev,
        services: prev.services.map((s) =>
          targets.some((t) => t.id === s.id) ? {...s, status: 'probing', detail: 'Probing endpoint...'} : s
        ),
      }));

      try {
        const resp = await fetch('/api/probe', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            targets: targets.map((t) => ({id: t.id, url: t.url, timeoutMs: 2500})),
          }),
        });

        if (!resp.ok) {
          throw new Error(`Probe proxy returned HTTP ${resp.status}`);
        }

        const payload = (await resp.json()) as {
          results: Array<{
            id: string;
            status: 'online' | 'unreachable' | 'blocked';
            httpStatus: number | null;
            latencyMs: number | null;
            checkedAt: string;
            errorCode: string | null;
            detail: string;
          }>;
        };

        const map = new Map(payload.results.map((r) => [r.id, r]));
        setConfig((prev) => ({
          ...prev,
          services: prev.services.map((s) => {
            const hit = map.get(s.id);
            if (!hit) return s;
            return {
              ...s,
              status: hit.status,
              httpStatus: hit.httpStatus,
              latencyMs: hit.latencyMs,
              checkedAt: hit.checkedAt,
              errorCode: hit.errorCode,
              detail: hit.detail,
            };
          }),
        }));

        const onlineCount = payload.results.filter((r) => r.status === 'online').length;
        appendAudit({
          actor,
          actionId: 'run_diagnostics',
          summary: `Probed ${payload.results.length} HomeArk endpoint(s): ${onlineCount} reachable, ${
            payload.results.length - onlineCount
          } unreachable/blocked.`,
          outcome: 'allowed',
        });

        setIsProbing(false);
        return payload.results;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Probe request failed';
        setConfig((prev) => ({
          ...prev,
          services: prev.services.map((s) =>
            targets.some((t) => t.id === s.id)
              ? {
                  ...s,
                  status: 'unreachable',
                  checkedAt: new Date().toISOString(),
                  errorCode: 'BRIDGE_ERROR',
                  detail: msg,
                }
              : s
          ),
        }));
        appendAudit({
          actor,
          actionId: 'run_diagnostics',
          summary: `Live probe failed: ${msg}`,
          outcome: 'denied',
        });
        setIsProbing(false);
        return [];
      }
    },
    [config.services, appendAudit]
  );

  const createCheckpoint = useCallback(
    (label: string) => {
      const snap: ConfigCheckpoint = {
        id: `chk-${Date.now()}`,
        label: label.trim() || `Checkpoint ${new Date().toLocaleTimeString('en-GB')}`,
        createdAt: new Date().toISOString(),
        theme: config.theme,
        ollamaBridgeUrl: config.ollamaBridgeUrl,
        cloudIsolationEngaged: config.cloudIsolationEngaged,
        arkProfiles: {...config.arkProfiles},
        serviceUrls: Object.fromEntries(config.services.map((s) => [s.id, s.url])),
      };
      setCheckpoints((prev) => [snap, ...prev].slice(0, 25));
      appendAudit({
        actor: 'Operator',
        actionId: 'create_checkpoint',
        summary: `Saved configuration checkpoint "${snap.label}".`,
        outcome: 'allowed',
      });
      return snap;
    },
    [config, appendAudit]
  );

  const rollbackCheckpoint = useCallback(
    (checkpointId: string) => {
      const target = checkpoints.find((c) => c.id === checkpointId);
      if (!target) return false;
      setConfig((prev) => ({
        ...prev,
        theme: target.theme,
        ollamaBridgeUrl: target.ollamaBridgeUrl,
        cloudIsolationEngaged: target.cloudIsolationEngaged,
        novaExplicitlyAuthorized: target.cloudIsolationEngaged ? false : prev.novaExplicitlyAuthorized,
        arkProfiles: {...target.arkProfiles},
        services: prev.services.map((s) => ({
          ...s,
          url: target.serviceUrls[s.id] || s.url,
          status: 'unverified',
          detail: 'Endpoint restored from checkpoint — awaiting fresh probe.',
        })),
      }));
      appendAudit({
        actor: 'Operator',
        actionId: 'rollback_checkpoint',
        summary: `Rolled back configuration to checkpoint "${target.label}".`,
        outcome: 'rollback',
        target: target.id,
      });
      return true;
    },
    [checkpoints, appendAudit]
  );

  const exportBackupJson = useCallback(() => {
    const payload = {
      schemaVersion: 'homeark-command-v1',
      exportedAt: new Date().toISOString(),
      config,
      checkpoints,
      auditLog,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `homeark-command-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    appendAudit({
      actor: 'Operator',
      actionId: 'export_config_backup',
      summary: 'Exported local JSON backup of configuration, checkpoints, and audit log.',
      outcome: 'confirmed',
    });
  }, [config, checkpoints, auditLog, appendAudit]);

  const updateServiceUrl = useCallback((serviceId: string, newUrl: string) => {
    const trimmed = newUrl.trim();
    setConfig((prev) => ({
      ...prev,
      services: prev.services.map((s) =>
        s.id === serviceId
          ? {
              ...s,
              url: trimmed,
              probeable:
                s.embedPolicy !== 'vault-restricted' &&
                s.embedPolicy !== 'native-local' &&
                /^https?:\/\//i.test(trimmed),
              localRef: trimmed ? 'Operator Configured Endpoint' : 'Endpoint Not Yet Configured',
              status: 'unverified',
              httpStatus: null,
              latencyMs: null,
              checkedAt: null,
              errorCode: trimmed ? null : 'ENDPOINT_UNCONFIGURED',
              detail: trimmed
                ? 'Endpoint updated — click Verify Live to probe.'
                : 'Enter your verified HomeArk URL before probing.',
            }
          : s
      ),
    }));
  }, []);

  return {
    config,
    setConfig,
    arkMessages,
    setArkMessages,
    novaMessages,
    setNovaMessages,
    auditLog,
    appendAudit,
    checkpoints,
    createCheckpoint,
    rollbackCheckpoint,
    exportBackupJson,
    runtimeStatus,
    isProbing,
    runLiveProbes,
    updateServiceUrl,
  };
}
