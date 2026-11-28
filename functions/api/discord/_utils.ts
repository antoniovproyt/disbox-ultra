// Estos proxies los consume el propio servidor/local app: no hay CORS `*`.
// Emitir comodín permitiría a cualquier web uso usar los webhooks configurados.
const JSON_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
};

export function json(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS, ...extraHeaders },
  });
}

export function optionsResponse(): Response {
  // Sin orígenes configurados, no se emiten cabeceras CORS (ni comodín).
  return new Response(null, { status: 204 });
}

export function sanitizeWebhookUrl(rawUrl: string): string {
  return (rawUrl || '')
    .trim()
    .replace(/^['"`\s]+|['"`\s]+$/g, '')
    // Un query/hash pegado rompía las rutas derivadas del webhook.
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '');
}

const DISCORD_WEBHOOK_HOSTS = new Set([
  'discord.com',
  'discordapp.com',
  'canary.discord.com',
  'ptb.discord.com',
]);

export function isValidDiscordWebhook(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return false;
    if (!DISCORD_WEBHOOK_HOSTS.has(parsed.hostname.toLowerCase())) return false;
    return /^\/api\/webhooks\/\d{15,22}\/[A-Za-z0-9_-]{1,200}$/.test(parsed.pathname);
  } catch {
    return false;
  }
}

export function isAllowedDiscordHost(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    // Solo HTTPS: el servidor local aplica la misma regla.
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) return false;
    // Igual que el proxy local: solo hosts de CDN, no el dominio principal.
    return [
      'cdn.discordapp.com',
      'media.discordapp.net',
      'cdn.discord.com',
    ].includes(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/* Si el JSON de 429 se lee bien pero no trae retry_after, el header se ignoraba
 * y se reintentaba a los 1,5 s. El servidor local aplica la misma regla. */
function retryDelayMs(response: Response, data?: { retry_after?: unknown }): number {
  const bodyValue = data?.retry_after;
  if (typeof bodyValue === 'number' && Number.isFinite(bodyValue) && bodyValue > 0) {
    return Math.min(Math.ceil(bodyValue * 1000) + 200, 15000);
  }
  const headerVal = response.headers.get('retry-after');
  if (headerVal) {
    const seconds = Number(headerVal);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(Math.ceil(seconds * 1000) + 200, 15000);
    }
    const dateMs = Date.parse(headerVal);
    if (Number.isFinite(dateMs)) {
      return Math.min(Math.max(0, dateMs - Date.now()) + 200, 15000);
    }
  }
  return 1500;
}

/* retry_after expuesto al cliente: nunca negativo, Infinity ni null por JSON. */
export function clientRetryAfterMs(value: unknown, fallback = 2000): number {
  const ms = (typeof value === 'number' ? value : NaN) * 1000;
  return Number.isFinite(ms) && ms >= 0 && ms <= 24 * 60 * 60 * 1000
    ? Math.ceil(ms)
    : fallback;
}

// POST/PATCH no son idempotentes: un 5xx o un error de red puede significar
// que Discord ya creó/editó el mensaje. Reintentarlos duplicaría la acción.
const IDEMPOTENT_METHODS = new Set(['GET', 'HEAD', 'DELETE', 'OPTIONS']);

export async function fetchDiscordWithRetry(
  url: string,
  initFactory: () => RequestInit,
  maxAttempts = 4
): Promise<Response> {
  let lastResponse: Response | null = null;
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const init = initFactory();
    const mayRetrySafely = IDEMPOTENT_METHODS.has(String(init.method || 'GET').toUpperCase());

    try {
      // Sin timeout una conexión colgada bloquea el worker para siempre.
      const res = await fetch(url, {
        ...init,
        signal: init.signal ?? AbortSignal.timeout(20000),
      });
      lastResponse = res;

      if (res.status === 429) {
        let body: { retry_after?: unknown } | undefined;
        try {
          body = await res.clone().json() as { retry_after?: unknown };
        } catch { /* body no JSON: se usa el header */ }
        if (attempt < maxAttempts) {
          await sleep(retryDelayMs(res, body));
          continue;
        }
      }

      if (res.status >= 500 && res.status < 600 && attempt < maxAttempts && mayRetrySafely) {
        await sleep(500 * Math.pow(2, attempt - 1));
        continue;
      }

      return res;
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts && mayRetrySafely) {
        await sleep(500 * Math.pow(2, attempt - 1));
        continue;
      }
      break;
    }
  }

  if (lastResponse) return lastResponse;
  throw lastError instanceof Error ? lastError : new Error('Error de red comunicando con Discord.');
}

export async function parseJsonSafe(response: Response): Promise<Record<string, unknown>> {
  try {
    return (await response.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}
