interface ParsedDsn {
  endpoint: string;
  publicKey: string;
}

const SENSITIVE_KEY_PATTERN =
  /(condition|allerg|pregnan|childage|email|token|authorization|cookie|secret|password)/i;

export function parseSentryDsn(rawDsn: string | undefined): ParsedDsn | null {
  const trimmed = rawDsn?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const projectId = parsed.pathname.replace(/^\/+/, '');
    const publicKey = parsed.username;
    if (!projectId || !publicKey || (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')) {
      return null;
    }
    return {
      endpoint: `${parsed.protocol}//${parsed.host}/api/${projectId}/store/`,
      publicKey,
    };
  } catch {
    return null;
  }
}

export function sanitizeTelemetryPayload<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeTelemetryPayload(item)) as unknown as T;
  }
  const clean: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      clean[key] = '[Filtered]';
    } else {
      clean[key] = sanitizeTelemetryPayload(val);
    }
  }
  return clean as T;
}

let initialized = false;

export function reportClientError(
  error: unknown,
  context: Record<string, unknown> = {},
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
): void {
  const dsn = parseSentryDsn(import.meta.env.VITE_SENTRY_DSN);
  if (!dsn) return;

  const message =
    error instanceof Error ? error.message : typeof error === 'string' ? error : 'Unknown error';
  const name = error instanceof Error ? error.name : 'Error';

  const payload = sanitizeTelemetryPayload({
    event_id: crypto.randomUUID().replace(/-/g, ''),
    timestamp: new Date().toISOString(),
    platform: 'javascript',
    level: 'error',
    exception: {
      values: [{ type: name, value: message }],
    },
    tags: {
      app: 'truelabel-web',
      ...context,
    },
  });

  void fetchImpl(
    `${dsn.endpoint}?sentry_version=7&sentry_key=${encodeURIComponent(dsn.publicKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    },
  ).catch(() => undefined);
}

export function initMonitoring(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  if (!parseSentryDsn(import.meta.env.VITE_SENTRY_DSN)) {
    return;
  }

  window.addEventListener('error', (event) => {
    reportClientError(event.error ?? event.message, { mechanism: 'window.error' });
  });

  window.addEventListener('unhandledrejection', (event) => {
    reportClientError(event.reason, { mechanism: 'unhandledrejection' });
  });
}
