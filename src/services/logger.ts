const SENSITIVE_KEY_PATTERN =
  /^(apikey|api_key|oauthclientid|token|authtoken|accesstoken|refreshtoken|idtoken|secret|sessionsecret|password|passcode|authorization|cookie|credential|privatekey)$/i;

function sanitizeString(value: string): string {
  return value
    .replace(/AIza[0-9A-Za-z_-]{16,}/g, '[REDACTED_API_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED_TOKEN]')
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[REDACTED_JWT]');
}

export function redactSensitive(input: unknown, depth = 0): unknown {
  if (depth > 5) return '[MAX_DEPTH]';
  if (input === null || input === undefined) return input;
  if (typeof input === 'string') return sanitizeString(input);
  if (typeof input === 'number' || typeof input === 'boolean') return input;
  if (input instanceof Error) {
    return {
      name: input.name,
      message: sanitizeString(input.message),
      stack: input.stack ? sanitizeString(input.stack.split('\n').slice(0, 6).join('\n')) : undefined,
    };
  }
  if (Array.isArray(input)) {
    return input.slice(0, 25).map((item) => redactSensitive(item, depth + 1));
  }
  if (typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactSensitive(v, depth + 1);
      }
    }
    return out;
  }
  return String(input);
}

function getRuntimeMeta(context?: Record<string, unknown>) {
  const viteEnv: Partial<ImportMetaEnv> =
    typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};
  return {
    timestamp: new Date().toISOString(),
    env: viteEnv.MODE ?? 'unknown',
    prod: Boolean(viteEnv.PROD),
    ...(context ? (redactSensitive(context) as Record<string, unknown>) : {}),
  };
}

export function logInfo(scope: string, message: string, context?: Record<string, unknown>): void {
  console.info(`[OBE:${scope}] ${sanitizeString(message)}`, getRuntimeMeta(context));
}

export function logWarn(scope: string, message: string, context?: Record<string, unknown>): void {
  console.warn(`[OBE:${scope}] ${sanitizeString(message)}`, getRuntimeMeta(context));
}

export function logError(
  scope: string,
  message: string,
  error?: unknown,
  context?: Record<string, unknown>
): void {
  console.error(`[OBE:${scope}] ${sanitizeString(message)}`, {
    ...getRuntimeMeta(context),
    error: error !== undefined ? redactSensitive(error) : undefined,
  });
}
