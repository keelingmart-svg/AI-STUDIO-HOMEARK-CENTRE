export interface FixedServiceTarget {
  id: string;
  name: string;
  url: string;
  origin: string;
}

export type DetailedProbeStatus =
  | 'unverified'
  | 'probing'
  | 'online'
  | 'auth_required'
  | 'server_error'
  | 'timeout'
  | 'tls_error'
  | 'unreachable'
  | 'blocked';

export interface ServiceProbeResult {
  id: string;
  url: string;
  status: DetailedProbeStatus;
  httpStatus: number | null;
  latencyMs: number | null;
  checkedAt: string;
  errorCode: string | null;
  detail: string;
}

export const HOWL_ORIGIN = 'https://homeark.taile81a1e.ts.net:8453';
export const HOWL_AUTH_STATUS_URL = `${HOWL_ORIGIN}/api/auth/status`;

// Server-side fixed allowlisted HomeArk service directory (Section 4)
// Service IDs are resolved strictly server-side against this fixed profile.
export const FIXED_SERVICE_PROFILE: Record<string, FixedServiceTarget> = {
  'homeark-node': {
    id: 'homeark-node',
    name: 'HomeArk Primary Host',
    url: 'https://homeark.taile81a1e.ts.net:8451',
    origin: 'https://homeark.taile81a1e.ts.net:8451',
  },
  'emergency-centre': {
    id: 'emergency-centre',
    name: 'Emergency Centre',
    url: 'https://homeark.taile81a1e.ts.net:8443',
    origin: 'https://homeark.taile81a1e.ts.net:8443',
  },
  cockpit: {
    id: 'cockpit',
    name: 'Cockpit',
    url: 'https://homeark.taile81a1e.ts.net:8451',
    origin: 'https://homeark.taile81a1e.ts.net:8451',
  },
  'open-webui': {
    id: 'open-webui',
    name: 'Open WebUI',
    url: 'https://homeark.taile81a1e.ts.net:8452',
    origin: 'https://homeark.taile81a1e.ts.net:8452',
  },
  howl: {
    id: 'howl',
    name: 'Howl Communications',
    url: HOWL_ORIGIN,
    origin: HOWL_ORIGIN,
  },
  kiwix: {
    id: 'kiwix',
    name: 'Kiwix & Knowledge Centre',
    url: 'https://homeark.taile81a1e.ts.net',
    origin: 'https://homeark.taile81a1e.ts.net',
  },
  homepage: {
    id: 'homepage',
    name: 'Homepage',
    url: 'https://homeark.taile81a1e.ts.net:8444',
    origin: 'https://homeark.taile81a1e.ts.net:8444',
  },
  'uptime-kuma': {
    id: 'uptime-kuma',
    name: 'Uptime Kuma',
    url: 'https://homeark.taile81a1e.ts.net:8445',
    origin: 'https://homeark.taile81a1e.ts.net:8445',
  },
  ntfy: {
    id: 'ntfy',
    name: 'ntfy Notifications',
    url: 'https://homeark.taile81a1e.ts.net:8446',
    origin: 'https://homeark.taile81a1e.ts.net:8446',
  },
  immich: {
    id: 'immich',
    name: 'Immich & Media',
    url: 'https://homeark.taile81a1e.ts.net:8447',
    origin: 'https://homeark.taile81a1e.ts.net:8447',
  },
  adguard: {
    id: 'adguard',
    name: 'AdGuard Home',
    url: 'https://homeark.taile81a1e.ts.net:8448',
    origin: 'https://homeark.taile81a1e.ts.net:8448',
  },
  syncthing: {
    id: 'syncthing',
    name: 'Syncthing',
    url: 'https://homeark.taile81a1e.ts.net:8449',
    origin: 'https://homeark.taile81a1e.ts.net:8449',
  },
  portainer: {
    id: 'portainer',
    name: 'Portainer',
    url: 'https://homeark.taile81a1e.ts.net:8450',
    origin: 'https://homeark.taile81a1e.ts.net:8450',
  },
};

const TLS_ERROR_CODES = new Set([
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'CERT_HAS_EXPIRED',
  'CERT_NOT_YET_VALID',
  'ERR_TLS_CERT_ALTNAME_INVALID',
  'ERR_SSL_WRONG_VERSION_NUMBER',
  'ERR_SSL_PROTOCOL_ERROR',
  'UNABLE_TO_GET_ISSUER_CERT',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
]);

function isTlsError(code: string, message: string): boolean {
  if (TLS_ERROR_CODES.has(code)) return true;
  if (code.startsWith('ERR_TLS_') || code.startsWith('ERR_SSL_') || code.includes('CERT')) return true;
  return /certificate|tls|ssl|handshake/i.test(message);
}

export async function probeAllowlistedService(
  serviceId: string,
  options: {isDesktopRuntime: boolean; timeoutMs?: number; signal?: AbortSignal}
): Promise<ServiceProbeResult> {
  const checkedAt = new Date().toISOString();
  const target = FIXED_SERVICE_PROFILE[serviceId];
  if (!target) {
    return {
      id: serviceId,
      url: '',
      status: 'blocked',
      httpStatus: null,
      latencyMs: null,
      checkedAt,
      errorCode: 'NOT_ALLOWLISTED',
      detail: 'Service ID is not in the fixed HomeArk probe profile.',
    };
  }

  // AI Studio cloud preview cannot establish private Windows Tailscale/LAN connections
  if (!options.isDesktopRuntime) {
    return {
      id: target.id,
      url: target.url,
      status: 'unreachable',
      httpStatus: null,
      latencyMs: null,
      checkedAt,
      errorCode: 'REQUIRES_WINDOWS_DESKTOP',
      detail: 'Requires Windows desktop',
    };
  }

  const timeoutMs = Math.min(Math.max(Number(options.timeoutMs) || 4000, 1000), 8000);
  const controller = new AbortController();
  const onParentAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onParentAbort, {once: true});
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = performance.now();

  try {
    let resp = await fetch(target.url, {
      method: 'HEAD',
      redirect: 'manual',
      signal: controller.signal,
    });

    if (resp.status === 405 || resp.status === 501) {
      resp = await fetch(target.url, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
      });
      await resp.body?.cancel().catch(() => {});
    }

    const latencyMs = Math.round(performance.now() - started);
    clearTimeout(timer);

    // Do not follow redirects outside the approved origin
    if (resp.status >= 300 && resp.status < 400) {
      const location = resp.headers.get('location');
      if (location) {
        try {
          const resolved = new URL(location, target.url);
          if (resolved.origin !== target.origin) {
            return {
              id: target.id,
              url: target.url,
              status: 'blocked',
              httpStatus: resp.status,
              latencyMs,
              checkedAt,
              errorCode: 'EXTERNAL_REDIRECT_BLOCKED',
              detail: `Blocked redirect outside approved origin (${resolved.origin}).`,
            };
          }
        } catch {
          return {
            id: target.id,
            url: target.url,
            status: 'blocked',
            httpStatus: resp.status,
            latencyMs,
            checkedAt,
            errorCode: 'INVALID_REDIRECT',
            detail: 'Invalid redirect header from endpoint.',
          };
        }
      }
      return {
        id: target.id,
        url: target.url,
        status: 'online',
        httpStatus: resp.status,
        latencyMs,
        checkedAt,
        errorCode: null,
        detail: `Reachable (HTTP ${resp.status} same-origin redirect, ${latencyMs} ms)`,
      };
    }

    if (resp.status === 401 || resp.status === 403) {
      return {
        id: target.id,
        url: target.url,
        status: 'auth_required',
        httpStatus: resp.status,
        latencyMs,
        checkedAt,
        errorCode: `HTTP_${resp.status}`,
        detail: `Sign-in required (HTTP ${resp.status} in ${latencyMs} ms)`,
      };
    }

    if (resp.status >= 500) {
      return {
        id: target.id,
        url: target.url,
        status: 'server_error',
        httpStatus: resp.status,
        latencyMs,
        checkedAt,
        errorCode: `HTTP_${resp.status}`,
        detail: `Server error (HTTP ${resp.status} in ${latencyMs} ms)`,
      };
    }

    return {
      id: target.id,
      url: target.url,
      status: 'online',
      httpStatus: resp.status,
      latencyMs,
      checkedAt,
      errorCode: null,
      detail: `Reachable (HTTP ${resp.status} in ${latencyMs} ms)`,
    };
  } catch (err: unknown) {
    clearTimeout(timer);
    const errorObj = err as {
      name?: string;
      code?: string;
      message?: string;
      cause?: {code?: string; message?: string};
    };
    const code =
      errorObj?.name === 'AbortError'
        ? options.signal?.aborted
          ? 'CANCELLED'
          : 'ETIMEDOUT'
        : errorObj?.cause?.code || errorObj?.code || errorObj?.name || 'UNREACHABLE';
    const rawMsg = errorObj?.cause?.message || errorObj?.message || '';

    if (code === 'ETIMEDOUT') {
      return {
        id: target.id,
        url: target.url,
        status: 'timeout',
        httpStatus: null,
        latencyMs: null,
        checkedAt,
        errorCode: 'ETIMEDOUT',
        detail: `Timed out after ${timeoutMs} ms. Check Tailscale or service status.`,
      };
    }

    if (isTlsError(code, rawMsg)) {
      return {
        id: target.id,
        url: target.url,
        status: 'tls_error',
        httpStatus: null,
        latencyMs: null,
        checkedAt,
        errorCode: code,
        detail: `TLS verification failed (${code}). Strict certificate validation is enforced.`,
      };
    }

    return {
      id: target.id,
      url: target.url,
      status: 'unreachable',
      httpStatus: null,
      latencyMs: null,
      checkedAt,
      errorCode: code,
      detail:
        code === 'CANCELLED'
          ? 'Connection check cancelled.'
          : `Unreachable (${code}). Check Tailscale connection.`,
    };
  } finally {
    options.signal?.removeEventListener('abort', onParentAbort);
  }
}

// Bounded concurrency runner (max 4 in-flight probes at once)
export async function probeServicesBounded(
  ids: string[],
  options: {isDesktopRuntime: boolean; timeoutMs?: number; signal?: AbortSignal; concurrency?: number}
): Promise<ServiceProbeResult[]> {
  const uniqueIds = Array.from(new Set(ids)).slice(0, 24);
  const concurrency = Math.max(1, Math.min(options.concurrency ?? 4, 6));
  const results = new Array<ServiceProbeResult>(uniqueIds.length);
  let cursor = 0;

  async function worker() {
    while (cursor < uniqueIds.length) {
      if (options.signal?.aborted) return;
      const idx = cursor++;
      results[idx] = await probeAllowlistedService(uniqueIds[idx], options);
    }
  }

  await Promise.all(Array.from({length: Math.min(concurrency, uniqueIds.length)}, () => worker()));
  return results.filter(Boolean);
}
