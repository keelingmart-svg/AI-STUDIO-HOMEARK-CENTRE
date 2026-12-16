import {useCallback, useEffect, useRef, useState} from 'react';
import {createInitialConfig, DEFAULT_SERVICES} from '../data/homearkDefaults';
import type {
  AuditEntry,
  ChatMessage,
  ConfigCheckpoint,
  HomeArkConfigState,
  HomeArkService,
  ProbeProgressState,
  ProbeStatus,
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

    // Preserve existing service IDs and user overrides, while filling newly supplied saved defaults
    const mergedServices: HomeArkService[] = DEFAULT_SERVICES.map((def) => {
      const existing = saved.services?.find((s) => s.id === def.id);
      if (!existing) return def;
      const effectiveUrl = existing.url || def.url;
      return {
        ...def,
        url: effectiveUrl,
        probeable: def.probeable,
      };
    });

    const budget = saved.novaBudget
      ? saved.novaBudget.lastResetDate === today
        ? saved.novaBudget
        : {...saved.novaBudget, requestsToday: 0, estimatedCharsToday: 0, lastResetDate: today}
      : base.novaBudget;

    return {
      ...base,
      ...saved,
      // Keep strict Cloud Isolation ON by default across cold launches
      cloudIsolationEngaged: true,
      novaExplicitlyAuthorized: false,
      arkProfiles: {...base.arkProfiles, ...(saved.arkProfiles || {})},
      voice: {
        ...base.voice,
        ...(saved.voice || {}),
        arkVoiceId:
          typeof saved.voice?.arkVoiceId === 'number' &&
          [24, 25, 26, 27].includes(saved.voice.arkVoiceId)
            ? saved.voice.arkVoiceId
            : 24,
        trialRecognizer: saved.voice?.trialRecognizer === 'whisper' ? 'whisper' : 'listen',
      },
      novaBudget: budget,
      services: mergedServices,
      howlVerification: saved.howlVerification || base.howlVerification,
      verificationGates: base.verificationGates.map((g) => {
        const hit = saved.verificationGates?.find((sg) => sg.id === g.id);
        return hit ? {...g, status: hit.status} : g;
      }),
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
        summary: 'HomeArk Command initialized with Cloud Isolation ENGAGED and live probe startup.',
        outcome: 'allowed',
      },
    ])
  );
  const [checkpoints, setCheckpoints] = useState<ConfigCheckpoint[]>(() =>
    readJson<ConfigCheckpoint[]>(CHECKPOINTS_KEY, [])
  );
  const [runtimeStatus, setRuntimeStatus] = useState<SystemRuntimeStatus | null>(null);
  const [isProbing, setIsProbing] = useState(false);
  const [probeProgress, setProbeProgress] = useState<ProbeProgressState>({
    running: false,
    total: 0,
    completed: 0,
    lastCheckedAt: null,
    lastError: null,
  });

  const probeAbortRef = useRef<AbortController | null>(null);
  const servicesRef = useRef(config.services);
  servicesRef.current = config.services;

  // Sync Datapad theme attribute onto <html>
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', config.theme);
  }, [config.theme]);

  // Persist isolated stores (preserving previous settings)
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

  const cancelProbes = useCallback(() => {
    if (probeAbortRef.current) {
      probeAbortRef.current.abort();
      probeAbortRef.current = null;
    }
  }, []);

  // Run genuine live probes against fixed server-side allowlisted service IDs with cancellation
  const runLiveProbes = useCallback(
    async (serviceIds?: string[], actor: AuditEntry['actor'] = 'Operator') => {
      probeAbortRef.current?.abort();
      const controller = new AbortController();
      probeAbortRef.current = controller;

      const currentServices = servicesRef.current;
      const targets = currentServices.filter(
        (s) => s.probeable && (!serviceIds || serviceIds.includes(s.id))
      );

      if (targets.length === 0) {
        setIsProbing(false);
        return [];
      }

      setIsProbing(true);
      setProbeProgress({
        running: true,
        total: targets.length,
        completed: 0,
        lastCheckedAt: null,
        lastError: null,
      });

      setConfig((prev) => ({
        ...prev,
        services: prev.services.map((s) =>
          targets.some((t) => t.id === s.id)
            ? {...s, status: 'probing', detail: 'Checking endpoint...'}
            : s
        ),
      }));

      try {
        const resp = await fetch('/api/probe', {
          method: 'POST',
          signal: controller.signal,
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            ids: targets.map((t) => t.id),
            timeoutMs: 4000,
          }),
        });

        if (!resp.ok) {
          throw new Error(`Probe endpoint returned HTTP ${resp.status}`);
        }

        const payload = (await resp.json()) as {
          checkedAt: string;
          isDesktopRuntime?: boolean;
          results: Array<{
            id: string;
            status: ProbeStatus;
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
        const requiresDesktop = payload.results.every(
          (r) => r.errorCode === 'REQUIRES_WINDOWS_DESKTOP'
        );

        setProbeProgress({
          running: false,
          total: targets.length,
          completed: payload.results.length,
          lastCheckedAt: payload.checkedAt,
          lastError: requiresDesktop ? 'Requires Windows desktop' : null,
        });

        appendAudit({
          actor,
          actionId: 'run_diagnostics',
          summary: requiresDesktop
            ? `Startup/manual check: ${payload.results.length} private HomeArk route(s) require Windows desktop.`
            : `Checked ${payload.results.length} HomeArk endpoint(s): ${onlineCount} reachable, ${
                payload.results.length - onlineCount
              } offline/attention.`,
          outcome: 'allowed',
        });

        setIsProbing(false);
        return payload.results;
      } catch (err: unknown) {
        const aborted = controller.signal.aborted;
        const msg = aborted
          ? 'Connection check cancelled.'
          : err instanceof Error
            ? err.message
            : 'Probe request failed';
        setConfig((prev) => ({
          ...prev,
          services: prev.services.map((s) =>
            targets.some((t) => t.id === s.id)
              ? {
                  ...s,
                  status: aborted ? 'unverified' : 'unreachable',
                  checkedAt: new Date().toISOString(),
                  errorCode: aborted ? 'CANCELLED' : 'BRIDGE_ERROR',
                  detail: msg,
                }
              : s
          ),
        }));
        setProbeProgress((prev) => ({
          ...prev,
          running: false,
          lastCheckedAt: new Date().toISOString(),
          lastError: msg,
        }));
        if (!aborted) {
          appendAudit({
            actor,
            actionId: 'run_diagnostics',
            summary: `Live check failed: ${msg}`,
            outcome: 'denied',
          });
        }
        setIsProbing(false);
        return [];
      } finally {
        if (probeAbortRef.current === controller) {
          probeAbortRef.current = null;
        }
      }
    },
    [appendAudit]
  );

  // Automatic startup runtime check + connection verification (Section 3 & 4)
  useEffect(() => {
    let active = true;
    const startupController = new AbortController();

    fetch('/api/system/status', {signal: startupController.signal})
      .then((r) => (r.ok ? r.json() : null))
      .then((data: SystemRuntimeStatus | null) => {
        if (active && data) {
          setRuntimeStatus(data);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) {
          void runLiveProbes(undefined, 'Policy Engine');
        }
      });

    return () => {
      active = false;
      startupController.abort();
      probeAbortRef.current?.abort();
    };
  }, [runLiveProbes]);

  const createCheckpoint = useCallback(
    (label: string) => {
      const snap: ConfigCheckpoint = {
        id: `chk-${Date.now()}`,
        label: label.trim() || `Checkpoint ${new Date().toLocaleTimeString('en-GB')}`,
        createdAt: new Date().toISOString(),
        theme: config.theme,
        cloudIsolationEngaged: config.cloudIsolationEngaged,
        arkVoiceId: config.voice.arkVoiceId ?? 24,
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
        cloudIsolationEngaged: target.cloudIsolationEngaged,
        novaExplicitlyAuthorized: target.cloudIsolationEngaged
          ? false
          : prev.novaExplicitlyAuthorized,
        voice: {...prev.voice, arkVoiceId: target.arkVoiceId ?? 24},
        services: prev.services.map((s) => ({
          ...s,
          url: target.serviceUrls[s.id] ?? s.url,
          status: 'unverified',
          detail: 'Restored from checkpoint — awaiting fresh check.',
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
      schemaVersion: 'homeark-command-v1.4',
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
              status: 'unverified',
              httpStatus: null,
              latencyMs: null,
              checkedAt: null,
              errorCode: trimmed ? null : 'NO_URL_ASSIGNED',
              detail: trimmed
                ? 'Saved override updated (server-side checks resolve allowlisted profile).'
                : 'No URL assigned.',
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
    probeProgress,
    runLiveProbes,
    cancelProbes,
    updateServiceUrl,
  };
}
