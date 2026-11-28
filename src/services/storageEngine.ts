import { calculateSha256 } from '../utils/crypto';
import { getChunkData, removeChunkData, storeChunkData } from '../utils/chunkStorage';
import {
  DiscordChannel,
  DiscordServer,
  DisboxFile,
  FileChunk,
  StorageStrategyConfig,
  UploadProgress,
} from '../types/disbox';

export function sanitizeWebhookUrl(url?: string): string {
  return (url || '').trim().replace(/^['"`\s]+|['"`\s]+$/g, '').replace(/\/+$/, '');
}

async function parseJsonResponse<T>(res: Response, contextLabel: string): Promise<T> {
  const rawText = await res.text();
  if (!rawText || !rawText.trim()) {
    throw new Error(`${contextLabel}: respuesta vacía del servidor (HTTP ${res.status}).`);
  }
  try {
    return JSON.parse(rawText) as T;
  } catch {
    const trimmed = rawText.trimStart();
    if (trimmed.startsWith('<')) {
      throw new Error(
        `${contextLabel}: el servidor o proxy devolvió HTML (HTTP ${res.status}) en lugar de JSON. Si usas particiones de 20-24 MB, prueba bajar el tamaño a 8 MB o 4 MB.`
      );
    }
    throw new Error(
      `${contextLabel}: respuesta no válida (HTTP ${res.status}): ${trimmed.slice(0, 140)}`
    );
  }
}

export function isRealDiscordWebhookUrl(url?: string): boolean {
  const clean = sanitizeWebhookUrl(url);
  if (!clean) return false;
  if (clean.includes('simulated') || clean.includes('example')) return false;
  return (
    clean.startsWith('https://discord.com/api/webhooks/') ||
    clean.startsWith('https://discordapp.com/api/webhooks/') ||
    clean.startsWith('https://canary.discord.com/api/webhooks/') ||
    clean.startsWith('https://ptb.discord.com/api/webhooks/')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Añade un timeout a cada petición sin perder una señal de cancelación previa.
 * AbortSignal.timeout se usa cuando está disponible; si el llamador ya trae
 * signal, se reenvía su aborto (incluido el motivo) al controller combinado.
 */
function withRequestTimeout(
  existing?: AbortSignal | null,
  timeoutMs = 90_000
): { signal: AbortSignal; cleanup: () => void } {
  const timeoutSignal =
    typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(timeoutMs)
      : null;

  if (!existing) {
    if (timeoutSignal) return { signal: timeoutSignal, cleanup: () => undefined };
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(new DOMException('Tiempo de espera agotado', 'TimeoutError')),
      timeoutMs
    );
    return { signal: controller.signal, cleanup: () => clearTimeout(timer) };
  }

  const controller = new AbortController();
  const onExistingAbort = () => controller.abort(existing.reason);
  if (existing.aborted) {
    controller.abort(existing.reason);
  } else {
    existing.addEventListener('abort', onExistingAbort, { once: true });
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  let onTimeoutAbort: (() => void) | undefined;
  if (timeoutSignal) {
    onTimeoutAbort = () => controller.abort(timeoutSignal.reason);
    if (timeoutSignal.aborted) {
      onTimeoutAbort();
    } else {
      timeoutSignal.addEventListener('abort', onTimeoutAbort, { once: true });
    }
  } else {
    timer = setTimeout(
      () => controller.abort(new DOMException('Tiempo de espera agotado', 'TimeoutError')),
      timeoutMs
    );
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      existing.removeEventListener('abort', onExistingAbort);
      if (timeoutSignal && onTimeoutAbort) {
        timeoutSignal.removeEventListener('abort', onTimeoutAbort);
      }
      if (timer) clearTimeout(timer);
    },
  };
}

/** Solo los errores de tamaño real justifican bajar el tamaño de partición. */
function isSizeLimitMessage(message: string): boolean {
  return /413\b|payload too large|request entity too large|too large|file too large|size limit|límite de (?:tamaño|archivo|partición)|supera el límite/i.test(
    message
  );
}

class ChunkSizeDownshiftError extends Error {
  constructor(public readonly nextChunkMb: number) {
    super(`Reintentando con particiones de ${nextChunkMb} MB por límite de tamaño.`);
  }
}

/**
 * Serialized queue for Discord webhook calls to prevent rate-limit bursts (HTTP 429).
 * El cooldown se guarda por webhook: un 429 en un canal no debe frenar a los demás.
 */
class DiscordRateLimitQueue {
  private chain: Promise<unknown> = Promise.resolve();
  private cooldownUntilByWebhook = new Map<string, number>();

  private keyFor(webhookUrl?: string): string {
    return sanitizeWebhookUrl(webhookUrl) || 'default';
  }

  enqueue<T>(task: () => Promise<T>, webhookUrl?: string): Promise<T> {
    const key = this.keyFor(webhookUrl);
    // Esperar el cooldown ANTES de entrar en la cadena: si la espera ocurriera
    // dentro, un webhook rate-limitado bloquearía también a todos los demás.
    const waitForCooldown = async (): Promise<void> => {
      const cooldownUntil = this.cooldownUntilByWebhook.get(key) || 0;
      const waitMs = cooldownUntil - Date.now();
      if (waitMs > 0) {
        await sleep(waitMs);
      } else if (this.cooldownUntilByWebhook.size > 100) {
        // Evitar que el mapa crezca sin límite con webhooks ya olvidados.
        for (const [storedKey, until] of this.cooldownUntilByWebhook) {
          if (until <= Date.now()) this.cooldownUntilByWebhook.delete(storedKey);
        }
      }
    };
    const queued = this.chain.then(async () => {
      // Small safety spacing between consecutive Discord API calls
      await sleep(220);
      return task();
    });
    const run = waitForCooldown().then(() => queued);

    this.chain = queued.catch(() => undefined);
    return run;
  }

  setCooldown(ms: number, webhookUrl?: string) {
    const key = this.keyFor(webhookUrl);
    const target = Date.now() + ms;
    const current = this.cooldownUntilByWebhook.get(key) || 0;
    if (target > current) {
      this.cooldownUntilByWebhook.set(key, target);
    }
  }
}

export interface WebhookRateLimitEvent {
  webhookUrl: string;
  retryAfterMs: number;
  occurredAt: number;
}

type RateLimitListener = (event: WebhookRateLimitEvent) => void;
const rateLimitListeners = new Set<RateLimitListener>();

export function subscribeWebhookRateLimits(listener: RateLimitListener): () => void {
  rateLimitListeners.add(listener);
  return () => {
    rateLimitListeners.delete(listener);
  };
}

export function emitWebhookRateLimit(webhookUrl: string, retryAfterMs: number) {
  const clean = sanitizeWebhookUrl(webhookUrl);
  if (!clean) return;
  const event: WebhookRateLimitEvent = {
    webhookUrl: clean,
    retryAfterMs,
    occurredAt: Date.now(),
  };
  rateLimitListeners.forEach(listener => {
    try {
      listener(event);
    } catch {
      // ignore listener error
    }
  });
}

export const discordQueue = new DiscordRateLimitQueue();

/** True si la petición puede reenviarse sin duplicar efectos en Discord. */
function getIdempotencyKey(init: RequestInit): { name: string; value: string } | null {
  const headers = init.headers;
  if (headers) {
    const read = (name: string): string | undefined => {
      if (typeof Headers !== 'undefined' && headers instanceof Headers) {
        return headers.get(name) || undefined;
      }
      if (Array.isArray(headers)) {
        return headers.find(([key]) => key.toLowerCase() === name)?.[1];
      }
      return Object.entries(headers as Record<string, string>).find(
        ([key]) => key.toLowerCase() === name
      )?.[1];
    };
    for (const name of ['idempotency-key', 'x-idempotency-key']) {
      const value = read(name);
      if (value) return { name, value };
    }
  }
  if (typeof init.body === 'string') {
    try {
      const body = JSON.parse(init.body) as { idempotencyKey?: unknown };
      if (typeof body?.idempotencyKey === 'string' && body.idempotencyKey) {
        return { name: 'idempotency-key', value: body.idempotencyKey };
      }
    } catch {
      // Cuerpo no JSON (p. ej. FormData serializado): sin clave de idempotencia.
    }
  }
  return null;
}

/** Respeta el retry_after real de Discord (segundos o milisegundos), sin cortarlo a 15s. */
async function readRetryAfterMs(res: Response): Promise<number> {
  let retryAfterMs = 2000;
  try {
    const json = (await res.clone().json()) as {
      retry_after?: number;
      retry_after_ms?: number;
      retryAfterMs?: number;
    };
    if (typeof json?.retry_after === 'number' && Number.isFinite(json.retry_after)) {
      retryAfterMs = Math.ceil(json.retry_after * 1000) + 300;
    } else if (typeof json?.retry_after_ms === 'number' && Number.isFinite(json.retry_after_ms)) {
      retryAfterMs = Math.ceil(json.retry_after_ms) + 300;
    } else if (typeof json?.retryAfterMs === 'number' && Number.isFinite(json.retryAfterMs)) {
      retryAfterMs = Math.ceil(json.retryAfterMs) + 300;
    }
  } catch {
    // Sin cuerpo JSON: usar la cabecera o el valor por defecto.
  }
  if (retryAfterMs === 2000) {
    const header = res.headers.get('retry-after');
    if (header) {
      const seconds = Number(header);
      const parsed = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - Date.now();
      if (Number.isFinite(parsed) && parsed > 0) retryAfterMs = Math.ceil(parsed) + 300;
    }
  }
  return Math.max(300, retryAfterMs);
}

async function describeHttpError(res: Response, method: string): Promise<Error> {
  let detail = '';
  try {
    const text = (await res.clone().text()).replace(/\s+/g, ' ').trim().slice(0, 160);
    if (text) detail = `: ${text}`;
  } catch {
    // Cuerpo ilegible: basta con el código HTTP.
  }
  return new Error(`Solicitud ${method} rechazada por Discord (HTTP ${res.status})${detail}.`);
}

export async function fetchWithDiscordRetry(
  url: string,
  initFactory: () => RequestInit,
  options?: {
    maxAttempts?: number;
    webhookUrl?: string;
    onRetry?: (attempt: number, waitMs: number, reason: string) => void;
    useQueue?: boolean;
    /** Timeout por tentativa (ms). Por defecto 90s para admitir particiones grandes. */
    timeoutMs?: number;
    /** Si es true, una respuesta !ok se considera fallo y se lanza un error. */
    requireOk?: boolean;
  }
): Promise<Response> {
  const maxAttempts = Math.max(1, options?.maxAttempts ?? 4);
  // Misma clave para setCooldown y para el enqueue (keyFor la sanea en ambos casos).
  const queueKey = options?.webhookUrl || url;

  // Cada tentativa se encola por separado. Si se encolara el bucle completo, un
  // `sleep(retryAfterMs)` de un 429 mantendría ocupada la cola global y frenaría
  // también a los demás webhooks, aunque el cooldown sea por webhook.
  const performFetch = (init: RequestInit): Promise<Response> => {
    const execute = async (): Promise<Response> => {
      const timed = withRequestTimeout(init.signal, options?.timeoutMs);
      try {
        return await fetch(url, { ...init, signal: timed.signal });
      } finally {
        timed.cleanup();
      }
    };
    return options?.useQueue === false ? execute() : discordQueue.enqueue(execute, queueKey);
  };

  const runRequest = async (): Promise<Response> => {
    let lastErr: unknown = null;
    let lastRes: Response | null = null;
    let method = 'GET';
    let idempotencyKey: { name: string; value: string } | null = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      let init: RequestInit;
      try {
        init = initFactory();
        method = String(init.method || 'GET').toUpperCase();
        const currentKey = getIdempotencyKey(init);
        if (currentKey) {
          idempotencyKey = currentKey;
        } else if (idempotencyKey && attempt > 1) {
          // Reutilizar la clave de la primera tentativa aunque el factory la regenere.
          const headers = new Headers(init.headers);
          headers.set(idempotencyKey.name, idempotencyKey.value);
          init = { ...init, headers };
        }
      } catch (err) {
        lastErr = err;
        break;
      }

      // POST/PATCH sin clave de idempotencia NO se reenvían ante error de red o 5xx:
      // la petición pudo haberse ejecutado en Discord y duplicaría el mensaje.
      const safeToRepeat =
        method === 'GET' ||
        method === 'HEAD' ||
        method === 'DELETE' ||
        method === 'OPTIONS' ||
        Boolean(idempotencyKey);

      let res: Response | null = null;
      try {
        res = await performFetch(init);
        lastRes = res;

        if (res.status === 429) {
          const retryAfterMs = await readRetryAfterMs(res);
          discordQueue.setCooldown(retryAfterMs, queueKey);
          if (options?.webhookUrl) {
            emitWebhookRateLimit(options.webhookUrl, retryAfterMs);
          }
          if (attempt < maxAttempts) {
            options?.onRetry?.(attempt, retryAfterMs, 'Límite de velocidad Discord (429)');
            // Discord confirmó que no procesó la petición: esperar el tiempo exacto.
            await sleep(retryAfterMs);
            continue;
          }
          break;
        }

        if (res.status >= 500 && res.status < 600 && attempt < maxAttempts && safeToRepeat) {
          const backoffMs = 800 * Math.pow(2, attempt - 1);
          options?.onRetry?.(attempt, backoffMs, `Error temporal HTTP ${res.status}`);
          await sleep(backoffMs);
          continue;
        }
      } catch (err) {
        lastErr = err;
        if (attempt < maxAttempts && safeToRepeat) {
          const backoffMs = 800 * Math.pow(2, attempt - 1);
          options?.onRetry?.(attempt, backoffMs, 'Error de red temporal');
          await sleep(backoffMs);
          continue;
        }
        break;
      }

      if (options?.requireOk && res && !res.ok) break;
      return res as Response;
    }

    if (options?.requireOk && lastRes && !lastRes.ok) {
      throw await describeHttpError(lastRes, method);
    }
    if (lastRes) return lastRes;
    throw lastErr instanceof Error
      ? lastErr
      : new Error('Fallo de conexión con Discord tras varios reintentos.');
  };

  return runRequest();
}

/**
 * Checks whether a Discord CDN attachment URL (?ex=<hex_seconds>) is expired or about to expire
 */
export function isDiscordCdnUrlExpired(url?: string): boolean {
  if (!url || !url.startsWith('http')) return false;
  try {
    const parsed = new URL(url);
    const exHex = parsed.searchParams.get('ex');
    if (!exHex) return false;
    const expiresAtMs = parseInt(exHex, 16) * 1000;
    if (Number.isNaN(expiresAtMs)) return false;
    // Renew if expired or within 2 minutes of expiry
    return Date.now() >= expiresAtMs - 120_000;
  } catch {
    return false;
  }
}

export class StorageEngine {
  /**
   * Clave de caché canónica. Incluye archivo, mensaje y posición: sin el fileId
   * todas las particiones 0 de todos los archivos colisionaban en `disbox_chunk__0`.
   */
  private static chunkCacheKey(
    chunk: Pick<FileChunk, 'chunkIndex' | 'discordMessageId' | 'fileId' | 'serverId' | 'channelId'>
  ): string {
    const owner = chunk.fileId || [chunk.serverId, chunk.channelId].filter(Boolean).join('_') || 'unknown';
    const message = chunk.discordMessageId || 'local';
    return `disbox_chunk_${owner}_${message}_${chunk.chunkIndex}`;
  }

  /**
   * Test a Discord Webhook URL strictly via backend Express proxy
   */
  static async testWebhook(webhookUrl: string): Promise<{
    ok: boolean;
    latencyMs: number;
    channelName?: string;
    guildId?: string;
    channelId?: string;
    rateLimited?: boolean;
    retryAfterMs?: number;
    rateLimitRemaining?: number;
    rateLimitLimit?: number;
    error?: string;
  }> {
    const cleanUrl = sanitizeWebhookUrl(webhookUrl);
    if (!cleanUrl) {
      return { ok: false, latencyMs: 0, error: 'URL de Webhook requerida.' };
    }

    // Un webhook real puede contener "example" o "simulated" en su token: primero
    // se comprueba el formato real para no devolver un falso "Canal Sandbox".
    if (!isRealDiscordWebhookUrl(cleanUrl)) {
      if (
        cleanUrl.startsWith('simulated://') ||
        cleanUrl.includes('example') ||
        cleanUrl.includes('simulated')
      ) {
        return { ok: true, latencyMs: 18, channelName: 'Canal Sandbox', rateLimited: false };
      }
      return {
        ok: false,
        latencyMs: 0,
        error: 'URL no válida. Debe ser https://discord.com/api/webhooks/{id}/{token}',
      };
    }

    const start = performance.now();
    try {
      const res = await fetch(`/api/discord/ping?url=${encodeURIComponent(cleanUrl)}`);
      const latencyMs = Math.round(performance.now() - start);
      const data = await res.json().catch(() => ({})) as {
        ok?: boolean;
        latencyMs?: number;
        name?: string;
        guild_id?: string;
        channel_id?: string;
        rateLimited?: boolean;
        retryAfterMs?: number;
        rateLimitRemaining?: number;
        rateLimitLimit?: number;
        error?: string;
      };

      const isRateLimited = Boolean(data.rateLimited || res.status === 429);
      if (isRateLimited) {
        const retryAfterMs = data.retryAfterMs || 2000;
        // El ping también debe respetar el cooldown: si no, la siguiente subida
        // inmediata vuelve a golpear el mismo webhook rate-limitado.
        discordQueue.setCooldown(retryAfterMs, cleanUrl);
        emitWebhookRateLimit(cleanUrl, retryAfterMs);
      }

      if (res.ok && data.ok) {
        return {
          ok: true,
          latencyMs: data.latencyMs || latencyMs,
          channelName: data.name ? `#${data.name}` : 'Webhook Discord',
          guildId: data.guild_id || undefined,
          channelId: data.channel_id || undefined,
          rateLimited: false,
          rateLimitRemaining: data.rateLimitRemaining,
          rateLimitLimit: data.rateLimitLimit,
        };
      }

      return {
        ok: false,
        latencyMs: data.latencyMs || latencyMs,
        rateLimited: isRateLimited,
        retryAfterMs: data.retryAfterMs,
        rateLimitRemaining: data.rateLimitRemaining,
        rateLimitLimit: data.rateLimitLimit,
        error: data.error || `Discord devolvió HTTP ${res.status} al verificar el Webhook.`,
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Math.round(performance.now() - start),
        error: err instanceof Error ? err.message : 'No se pudo conectar con el servidor proxy de Discord.',
      };
    }
  }

  /**
   * Select target channel: Real Discord Webhooks take absolute priority over demo nodes.
   */
  static selectChannelForChunk(
    chunkIndex: number,
    _fileName: string,
    mimeType: string,
    servers: DiscordServer[],
    strategy: StorageStrategyConfig
  ): { server: DiscordServer; channel: DiscordChannel } {
    const realServers = servers.filter(s =>
      s.channels.some(c => !c.isSimulated && isRealDiscordWebhookUrl(c.webhookUrl))
    );

    const activeServerPool =
      realServers.length > 0 ? realServers : servers.filter(s => s.channels.length > 0);

    if (activeServerPool.length === 0) {
      throw new Error('No hay servidores configurados con canales de almacenamiento.');
    }

    if (strategy.mode === 'single_server' && strategy.preferredServerId) {
      const preferred = activeServerPool.find(s => s.id === strategy.preferredServerId);
      const configured = servers.find(s => s.id === strategy.preferredServerId);
      if (preferred) {
        const usableChannels =
          realServers.length > 0
            ? preferred.channels.filter(c => !c.isSimulated && isRealDiscordWebhookUrl(c.webhookUrl))
            : preferred.channels;
        if (usableChannels.length > 0) {
          return {
            server: preferred,
            channel: usableChannels[chunkIndex % usableChannels.length],
          };
        }
      }
      // Elegir "un solo servidor" y subir a otro distinto rompe la estrategia
      // elegida y deja las particiones fuera del canal esperado.
      if (configured) {
        throw new Error(
          `El servidor "${configured.name || configured.id}" no tiene canales utilizables para la estrategia de servidor único.`
        );
      }
    }

    if (strategy.mode === 'category_routing') {
      const targetCategory =
        mimeType.startsWith('image/') || mimeType.startsWith('video/') || mimeType.startsWith('audio/')
          ? 'media'
          : mimeType.includes('zip') || mimeType.includes('gzip') || mimeType.includes('rar')
          ? 'archives'
          : 'documents';

      const matchingChannels: { server: DiscordServer; channel: DiscordChannel }[] = [];
      for (const srv of activeServerPool) {
        for (const chn of srv.channels) {
          if (realServers.length > 0 && (chn.isSimulated || !isRealDiscordWebhookUrl(chn.webhookUrl))) continue;
          if (chn.category === targetCategory) {
            matchingChannels.push({ server: srv, channel: chn });
          }
        }
      }
      if (matchingChannels.length > 0) {
        return matchingChannels[chunkIndex % matchingChannels.length];
      }
    }

    const allChannels: { server: DiscordServer; channel: DiscordChannel }[] = [];
    for (const server of activeServerPool) {
      for (const channel of server.channels) {
        if (realServers.length > 0 && (channel.isSimulated || !isRealDiscordWebhookUrl(channel.webhookUrl))) {
          continue;
        }
        allChannels.push({ server, channel });
      }
    }

    if (allChannels.length === 0) {
      const fallbackServer = activeServerPool[0];
      return { server: fallbackServer, channel: fallbackServer.channels[0] };
    }

    return allChannels[chunkIndex % allChannels.length];
  }

  /**
   * Copias adicionales para `mirror_redundancy`: cada partición se sube también a
   * canales distintos del primario (redundancyFactor = número total de copias).
   */
  static selectMirrorChannelsForChunk(
    chunkIndex: number,
    primary: { server: DiscordServer; channel: DiscordChannel },
    servers: DiscordServer[],
    strategy: StorageStrategyConfig
  ): Array<{ server: DiscordServer; channel: DiscordChannel }> {
    if (strategy.mode !== 'mirror_redundancy') return [];
    const totalCopies = Math.max(2, Math.floor(strategy.redundancyFactor || 2));
    const mirrorCount = totalCopies - 1;
    if (mirrorCount <= 0) return [];

    const realServers = servers.filter(s =>
      s.channels.some(c => !c.isSimulated && isRealDiscordWebhookUrl(c.webhookUrl))
    );
    const pool = realServers.length > 0 ? realServers : servers.filter(s => s.channels.length > 0);

    const seen = new Set<string>([`${primary.server.id}:${primary.channel.id}`]);
    const candidates: Array<{ server: DiscordServer; channel: DiscordChannel }> = [];
    for (const server of pool) {
      for (const channel of server.channels) {
        if (realServers.length > 0 && (channel.isSimulated || !isRealDiscordWebhookUrl(channel.webhookUrl))) {
          continue;
        }
        const key = `${server.id}:${channel.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        candidates.push({ server, channel });
      }
    }

    if (candidates.length === 0) {
      console.warn('mirror_redundancy: solo hay un canal disponible; no se puede duplicar la partición.');
      return [];
    }

    // Repetir el mismo canal como "espejo" no aporta redundancia y publica
    // mensajes duplicados con el mismo nombre de partición.
    const usableMirrorCount = Math.min(mirrorCount, candidates.length);
    if (usableMirrorCount < mirrorCount) {
      console.warn(
        `mirror_redundancy: se pidieron ${totalCopies} copias pero solo hay ${candidates.length} canales distintos; se reducen las copias.`
      );
    }
    const mirrors: Array<{ server: DiscordServer; channel: DiscordChannel }> = [];
    for (let i = 0; i < usableMirrorCount; i++) {
      mirrors.push(candidates[(chunkIndex + i) % candidates.length]);
    }
    return mirrors;
  }

  /**
   * Rollback any chunks already uploaded to Discord/IndexedDB if an upload fails midway
   */
  static async rollbackUploadedChunks(chunks: FileChunk[]): Promise<void> {
    for (const chunk of chunks) {
      if (chunk.discordMessageId && chunk.webhookUrl && isRealDiscordWebhookUrl(chunk.webhookUrl)) {
        try {
          await fetchWithDiscordRetry(
            '/api/discord/message',
            () => ({
              method: 'DELETE',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                webhookUrl: chunk.webhookUrl,
                messageId: chunk.discordMessageId,
              }),
            }),
            { maxAttempts: 2, webhookUrl: chunk.webhookUrl, requireOk: true }
          );
        } catch (err) {
          // Best effort cleanup, pero avisar: un HTTP 4xx/5xx no es una eliminación exitosa.
          console.warn(`No se pudo revertir la partición ${chunk.discordMessageId}:`, err);
        }
      }
      if (chunk.simulatedDataKey) {
        await removeChunkData(chunk.simulatedDataKey).catch(() => undefined);
      }
      await removeChunkData(this.chunkCacheKey(chunk)).catch(() => undefined);
    }
  }

  /**
   * Strict upload: splits file into chunks, confirms every chunk in Discord (no fake fallback),
   * and executes onBeforeCommit (for writing Discord text record + index) with full rollback on error.
   */
  static async uploadFile(
    file: File,
    folderId: string | null,
    servers: DiscordServer[],
    strategy: StorageStrategyConfig,
    options: {
      chunkSizeMb: number;
      /** Permite detener una copia en curso antes de subir la siguiente parte. */
      signal?: AbortSignal;
      /** Bytes ya leídos para calcular el hash: se suben estos mismos bytes. */
      preloadedBuffer?: ArrayBuffer;
      onProgress?: (progress: UploadProgress) => void;
      onBeforeCommit?: (file: DisboxFile) => Promise<DisboxFile>;
      /** Se llama si falla el commit: el llamador puede borrar ficha/índice creados por onBeforeCommit. */
      onRollback?: (file: DisboxFile | null, error: unknown) => void | Promise<void>;
      /** Se llama tras el commit con los contadores ya aplicados a copias locales de los servidores. */
      onAfterCommit?: (file: DisboxFile, servers: DiscordServer[]) => void | Promise<void>;
    }
  ): Promise<DisboxFile> {
    const fileId = 'file_' + Math.random().toString(36).substring(2, 11) + '_' + Date.now();
    const effectiveChunkMb = Math.max(1, options.chunkSizeMb || 8);
    const chunkSize = effectiveChunkMb * 1024 * 1024;

    const rawBuffer = options.preloadedBuffer ?? (await file.arrayBuffer());
    const totalBytes = rawBuffer.byteLength;
    const totalChunks = Math.max(1, Math.ceil(totalBytes / chunkSize));
    const chunks: FileChunk[] = [];
    const mirrorChunks: FileChunk[] = [];
    // Todas las copias confirmadas (primarias y espejos), para un rollback completo.
    const uploadedCopies: FileChunk[] = [];
    const channelStats = new Map<string, { chunks: number; bytes: number }>();
    const statsKey = (serverId: string, channelId: string) => `${serverId}::${channelId}`;

    // Copias locales: jamás mutamos los objetos de servidor/canal compartidos con el estado de la app.
    const localServers = servers.map(server => ({
      ...server,
      channels: server.channels.map(channel => ({ ...channel })),
    }));

    const startTime = performance.now();
    const abortIfRequested = () => {
      if (options.signal?.aborted) {
        throw new DOMException(
          String(options.signal.reason || 'Copia de seguridad cancelada.'),
          'AbortError'
        );
      }
    };
    let uploadedBytesCumulative = 0;
    let baseFile: DisboxFile | null = null;

    const uploadCopy = async (
      target: { server: DiscordServer; channel: DiscordChannel },
      isMirror: boolean,
      i: number,
      startByte: number,
      endByte: number,
      chunkBuffer: ArrayBuffer,
      chunkSizeActual: number,
      chunkHash: string
    ): Promise<FileChunk> => {
      abortIfRequested();
      const { server, channel } = target;
      const channelLabel = `${server.name} > #${channel.name}${isMirror ? ' (espejo)' : ''}`;
      const chunkKey = `disbox_chunk_${fileId}_${i}_${isMirror ? 'mirror' : 'primary'}`;
      const cleanWebhookUrl = sanitizeWebhookUrl(channel.webhookUrl);
      const isRealWebhook = !channel.isSimulated && isRealDiscordWebhookUrl(cleanWebhookUrl);

      let discordAttachmentUrl = '';
      let discordMessageId = '';

      if (isRealWebhook) {
        const safeFilename = `disbox_chunk_${i + 1}_of_${totalChunks}${isMirror ? '_mirror' : ''}.bin`;
        const chunkBlob = new Blob([chunkBuffer], { type: 'application/octet-stream' });

        const res = await fetchWithDiscordRetry(
          '/api/discord/webhook',
          () => {
            const serverFormData = new FormData();
            serverFormData.append('file', chunkBlob, safeFilename);
            serverFormData.append('webhookUrl', cleanWebhookUrl);
            serverFormData.append(
              'content',
              `📦 **Disbox Partición** [${i + 1}/${totalChunks}]${isMirror ? ' (espejo)' : ''}\n` +
                `• **Archivo:** \`${file.name}\` · **Tamaño:** ${(chunkSizeActual / (1024 * 1024)).toFixed(2)} MB\n` +
                `• **SHA-256:** \`${chunkHash.substring(0, 16)}\` · **ID:** \`${fileId}\``
            );
            return {
              method: 'POST',
              body: serverFormData,
            };
          },
          {
            maxAttempts: 4,
            webhookUrl: cleanWebhookUrl,
            onRetry: (attempt, waitMs, reason) => {
              options.onProgress?.({
                fileId,
                fileName: file.name,
                totalBytes,
                uploadedBytes: uploadedBytesCumulative,
                percent: totalBytes === 0 ? 50 : Math.round((uploadedBytesCumulative / totalBytes) * 85) + 5,
                currentChunkIndex: i + 1,
                totalChunks,
                speedBps: uploadedBytesCumulative / Math.max(0.1, (performance.now() - startTime) / 1000),
                status: 'retrying',
                retryInfo: `${reason} · Reintento ${attempt}/4 (${Math.ceil(waitMs / 1000)}s)...`,
                targetChannelName: channelLabel,
              });
            },
          }
        );

        // Auto-downshift sólo ante un límite de tamaño real (HTTP 413 / error de límite).
        const canDownshift = !isMirror && i === 0 && chunks.length === 0 && effectiveChunkMb > 4;
        const nextChunkMb = effectiveChunkMb > 8 ? 8 : 4;
        if (canDownshift && res.status === 413) {
          throw new ChunkSizeDownshiftError(nextChunkMb);
        }

        if (!res.ok) {
          let errMessage = `Discord rechazó la partición ${i + 1}/${totalChunks} (HTTP ${res.status}).`;
          try {
            const errBody = await parseJsonResponse<{ error?: string; message?: string }>(
              res,
              `Partición ${i + 1}/${totalChunks}`
            );
            errMessage = errBody.error || errBody.message || errMessage;
          } catch (parseErr) {
            if (parseErr instanceof Error) {
              errMessage = parseErr.message;
            }
          }
          if (res.status === 413 && !errMessage.includes('8 MB')) {
            errMessage = `La partición (${(chunkSizeActual / (1024 * 1024)).toFixed(1)} MB) supera el límite de 10 MB en servidores Discord gratuitos. Selecciona 8 MB o 4 MB.`;
          }
          throw new Error(errMessage);
        }

        let data: {
          id?: string;
          attachments?: Array<{ url?: string; size?: number }>;
        };
        try {
          data = await parseJsonResponse<{
            id?: string;
            attachments?: Array<{ url?: string; size?: number }>;
          }>(res, `Confirmación partición ${i + 1}/${totalChunks}`);
        } catch (parseErr) {
          const detail = parseErr instanceof Error ? parseErr.message : String(parseErr);
          if (canDownshift && isSizeLimitMessage(detail)) {
            throw new ChunkSizeDownshiftError(nextChunkMb);
          }
          throw parseErr;
        }

        if (!data.id || !data.attachments?.[0]?.url) {
          throw new Error(
            `Discord no confirmó el ID o adjunto de la partición ${i + 1}/${totalChunks}. Subida abortada por seguridad.`
          );
        }

        discordMessageId = data.id;
        discordAttachmentUrl = data.attachments[0].url;
      } else {
        // Simulated Sandbox mode only
        discordAttachmentUrl = `local-node://${server.id}/${channel.id}/${chunkKey}`;
        discordMessageId = 'msg_' + Math.random().toString(36).substring(2, 12);
      }

      // La caché IndexedDB es opcional: un fallo no debe destruir una partición ya confirmada.
      try {
        await storeChunkData(chunkKey, chunkBuffer);
        const canonicalKey = this.chunkCacheKey({
          chunkIndex: i,
          fileId,
          discordMessageId,
          serverId: server.id,
          channelId: channel.id,
        });
        if (canonicalKey !== chunkKey) {
          await storeChunkData(canonicalKey, chunkBuffer);
        }
      } catch (cacheErr) {
        console.warn(`No se pudo cachear localmente la partición ${i + 1} (la subida continúa):`, cacheErr);
      }

      if (!isMirror) uploadedBytesCumulative += chunkSizeActual;
      const key = statsKey(server.id, channel.id);
      const stats = channelStats.get(key) || { chunks: 0, bytes: 0 };
      stats.chunks += 1;
      stats.bytes += chunkSizeActual;
      channelStats.set(key, stats);

      const built: FileChunk = {
        fileId,
        chunkIndex: i,
        totalChunks,
        byteStart: startByte,
        byteEnd: endByte,
        sizeBytes: chunkSizeActual,
        hashSha256: chunkHash,
        serverId: server.id,
        serverName: server.name,
        channelId: channel.id,
        channelName: channel.name,
        discordMessageId,
        discordAttachmentUrl,
        webhookUrl: cleanWebhookUrl,
        simulatedDataKey: chunkKey,
        status: 'stored',
      };
      uploadedCopies.push(built);
      return built;
    };

    try {
      for (let i = 0; i < totalChunks; i++) {
        abortIfRequested();
        const startByte = i * chunkSize;
        const endByte = totalBytes === 0 ? 0 : Math.min(startByte + chunkSize, totalBytes);
        const chunkBuffer = rawBuffer.slice(startByte, endByte);
        const chunkSizeActual = chunkBuffer.byteLength;
        const chunkHash = await calculateSha256(chunkBuffer);

        const primaryTarget = this.selectChannelForChunk(
          i,
          file.name,
          file.type,
          localServers,
          strategy
        );

        options.onProgress?.({
          fileId,
          fileName: file.name,
          totalBytes,
          uploadedBytes: uploadedBytesCumulative,
          percent: totalBytes === 0 ? 50 : Math.round((uploadedBytesCumulative / totalBytes) * 85) + 5,
          currentChunkIndex: i + 1,
          totalChunks,
          speedBps: uploadedBytesCumulative / Math.max(0.1, (performance.now() - startTime) / 1000),
          status: 'uploading',
          targetChannelName: `${primaryTarget.server.name} > #${primaryTarget.channel.name}`,
        });

        chunks.push(
          await uploadCopy(primaryTarget, false, i, startByte, endByte, chunkBuffer, chunkSizeActual, chunkHash)
        );

        // mirror_redundancy: misma partición en canales distintos (copia real, no simulada).
        const mirrorTargets = this.selectMirrorChannelsForChunk(i, primaryTarget, localServers, strategy);
        for (const mirrorTarget of mirrorTargets) {
          mirrorChunks.push(
            await uploadCopy(mirrorTarget, true, i, startByte, endByte, chunkBuffer, chunkSizeActual, chunkHash)
          );
        }
      }

      // Las etiquetas solo las añade el usuario a mano; antes se creaba una
      // automáticamente con la extensión y llenaba la barra lateral.
      baseFile = {
        id: fileId,
        name: file.name,
        // El tamaño declarado por el File puede quedar obsoleto (p. ej. un
        // archivo de Electron que cambia entre el listado y la lectura). El
        // manifiesto debe describir los bytes realmente subidos.
        size: totalBytes,
        mimeType: file.type || 'application/octet-stream',
        extension: file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase() : '',
        folderId,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        isEncrypted: false,
        chunks,
        ...(mirrorChunks.length > 0 ? { mirrorChunks } : {}),
        tags: [],
      };

      abortIfRequested();
      let disboxFile = baseFile;
      if (options.onBeforeCommit) {
        options.onProgress?.({
          fileId,
          fileName: file.name,
          totalBytes,
          uploadedBytes: totalBytes,
          percent: 94,
          currentChunkIndex: totalChunks,
          totalChunks,
          speedBps: totalBytes / Math.max(0.1, (performance.now() - startTime) / 1000),
          status: 'syncing_metadata',
          targetChannelName: 'Guardando ficha e índice en mensajes de texto de Discord...',
        });
        disboxFile = await options.onBeforeCommit(disboxFile);
      }

      options.onProgress?.({
        fileId,
        fileName: file.name,
        totalBytes,
        uploadedBytes: totalBytes,
        percent: 100,
        currentChunkIndex: totalChunks,
        totalChunks,
        speedBps: totalBytes / Math.max(0.1, (performance.now() - startTime) / 1000),
        status: 'completed',
      });

      // Contadores acumulados localmente y aplicados sólo tras el commit, en copias nuevas.
      const updatedServers = localServers.map(server => ({
        ...server,
        channels: server.channels.map(channel => {
          const stats = channelStats.get(statsKey(server.id, channel.id));
          return stats
            ? {
                ...channel,
                totalChunksStored: (channel.totalChunksStored || 0) + stats.chunks,
                totalBytesStored: (channel.totalBytesStored || 0) + stats.bytes,
              }
            : { ...channel };
        }),
      }));
      if (options.onAfterCommit) {
        try {
          await options.onAfterCommit(disboxFile, updatedServers);
        } catch (callbackErr) {
          console.warn('onAfterCommit falló tras confirmar la subida:', callbackErr);
        }
      }

      return disboxFile;
    } catch (err) {
      // Sólo se genera antes de confirmar ninguna copia (primera partición).
      if (err instanceof ChunkSizeDownshiftError) {
        options.onProgress?.({
          fileId,
          fileName: file.name,
          totalBytes,
          uploadedBytes: 0,
          percent: 5,
          currentChunkIndex: 1,
          totalChunks: Math.max(1, Math.ceil(totalBytes / (err.nextChunkMb * 1024 * 1024))),
          speedBps: 0,
          status: 'retrying',
          retryInfo: `Ajustando partición a ${err.nextChunkMb} MB por límite del servidor...`,
        });
        return this.uploadFile(file, folderId, servers, strategy, {
          ...options,
          chunkSizeMb: err.nextChunkMb,
        });
      }

      // Strict Anti-Loss Rollback: remove any already-uploaded chunks from Discord & IndexedDB
      if (uploadedCopies.length > 0) {
        await this.rollbackUploadedChunks(uploadedCopies);
      }
      if (options.onRollback) {
        try {
          await options.onRollback(baseFile, err);
        } catch (callbackErr) {
          console.warn('onRollback falló durante la limpieza de metadatos:', callbackErr);
        }
      }
      throw err;
    }
  }

  /**
   * Fetch fresh Discord CDN attachment URL using webhookUrl + discordMessageId
   */
  static async refreshChunkAttachmentUrl(chunk: FileChunk): Promise<string | null> {
    if (!chunk.discordMessageId || !chunk.webhookUrl || !isRealDiscordWebhookUrl(chunk.webhookUrl)) {
      return null;
    }

    try {
      const res = await fetchWithDiscordRetry(
        `/api/discord/message?webhookUrl=${encodeURIComponent(sanitizeWebhookUrl(chunk.webhookUrl))}&messageId=${encodeURIComponent(chunk.discordMessageId)}`,
        () => ({ method: 'GET' }),
        { maxAttempts: 3, webhookUrl: chunk.webhookUrl }
      );
      if (!res.ok) return null;
      const data = await parseJsonResponse<{ attachments?: Array<{ url?: string }> }>(
        res,
        'Renovación de enlace CDN'
      );
      return data.attachments?.[0]?.url || null;
    } catch {
      return null;
    }
  }

  /** Una entrada de caché solo es reutilizable si coincide con tamaño y hash declarados. */
  private static async cachedChunkMatches(chunk: FileChunk, data: ArrayBuffer): Promise<boolean> {
    if (data.byteLength !== chunk.sizeBytes) return false;
    const expected = (chunk.hashSha256 || '').trim();
    if (!/^[a-fA-F0-9]{64}$/.test(expected)) return false;
    const actual = await calculateSha256(data);
    return actual === expected.toLowerCase();
  }

  /**
   * Fetch chunk data from local IndexedDB cache or Discord CDN via Express proxy,
   * automatically renewing expired Discord CDN links via messageId.
   */
  static async fetchChunkData(
    chunk: FileChunk,
    onUrlRefreshed?: (chunkIndex: number, freshUrl: string) => void
  ): Promise<ArrayBuffer> {
    // 1. Try local IndexedDB cache first (instant).
    // Clave canónica con archivo/mensaje/posición; la clave legacy con messageId
    // se mantiene como candidata para no perder cachés escritas por versiones anteriores.
    const cacheKeys = new Set<string>(
      [
        chunk.simulatedDataKey,
        this.chunkCacheKey(chunk),
        chunk.discordMessageId ? `disbox_chunk_${chunk.discordMessageId}_${chunk.chunkIndex}` : null,
      ].filter((key): key is string => Boolean(key))
    );
    for (const key of cacheKeys) {
      const localData = await getChunkData(key).catch(() => null);
      if (!localData) continue;
      if (await this.cachedChunkMatches(chunk, localData)) return localData;
      // Caché truncada o de otro archivo: se descarta y se vuelve a pedir a Discord.
      await removeChunkData(key).catch(() => undefined);
    }

    // 2. Fetch from Discord via Express Proxy (with automatic expired CDN renewal)
    if (chunk.discordAttachmentUrl && chunk.discordAttachmentUrl.startsWith('http')) {
      let targetUrl = chunk.discordAttachmentUrl;

      // Preemptively renew if Discord CDN ?ex= timestamp already expired
      if (isDiscordCdnUrlExpired(targetUrl) && chunk.webhookUrl && chunk.discordMessageId) {
        const renewed = await this.refreshChunkAttachmentUrl(chunk);
        if (renewed) {
          targetUrl = renewed;
          onUrlRefreshed?.(chunk.chunkIndex, renewed);
        }
      }

      const params = new URLSearchParams({ url: targetUrl });
      if (chunk.webhookUrl && isRealDiscordWebhookUrl(chunk.webhookUrl)) {
        params.set('webhookUrl', sanitizeWebhookUrl(chunk.webhookUrl));
      }
      if (chunk.discordMessageId) {
        params.set('messageId', chunk.discordMessageId);
      }

      const proxyRes = await fetchWithDiscordRetry(
        `/api/discord/download?${params.toString()}`,
        () => ({ method: 'GET' }),
        { maxAttempts: 3, useQueue: false, webhookUrl: chunk.webhookUrl }
      );

      if (proxyRes.ok) {
        const refreshedHeaderUrl = proxyRes.headers.get('X-Refreshed-Attachment-Url');
        if (refreshedHeaderUrl) {
          onUrlRefreshed?.(chunk.chunkIndex, refreshedHeaderUrl);
        }

        const buf = await proxyRes.arrayBuffer();
        for (const key of cacheKeys) {
          await storeChunkData(key, buf).catch(() => undefined);
        }
        return buf;
      }

      throw new Error(
        `No se pudo descargar la partición #${chunk.chunkIndex + 1} desde Discord (HTTP ${proxyRes.status}).`
      );
    }

    throw new Error(`Partición #${chunk.chunkIndex + 1} no disponible ni en caché local ni en Discord.`);
  }

  /**
   * Reassemble and download with SHA-256 verification and automatic URL renewal callback
   */
  static async reassembleAndDownload(
    file: DisboxFile,
    onProgress?: (percent: number, msg: string) => void,
    onUrlsRefreshed?: (updatedChunks: FileChunk[]) => void
  ): Promise<Blob> {
    const chunkBuffers: ArrayBuffer[] = [];
    // Un manifest importado puede traer las particiones desordenadas: se ordena
    // por posición de byte antes de concatenar para no corromper el archivo.
    const startOf = (chunk: FileChunk): number =>
      Number.isFinite(chunk.byteStart) ? chunk.byteStart : chunk.chunkIndex;
    const endOf = (chunk: FileChunk): number =>
      Number.isFinite(chunk.byteEnd) ? chunk.byteEnd : startOf(chunk) + Number(chunk.sizeBytes || 0);

    const orderedChunks = [...file.chunks].sort((a, b) => startOf(a) - startOf(b));
    const total = orderedChunks.length;
    const updatedChunks = [...file.chunks];

    // Validar cobertura ANTES de descargar: huecos, duplicados o solapes
    // producirían un archivo silenciosamente corrupto.
    if (file.size > 0 && total === 0) {
      throw new Error(`"${file.name}" declara ${file.size} bytes pero no tiene particiones.`);
    }
    if (file.size === 0 && total > 1) {
      throw new Error(`"${file.name}" está vacío pero tiene ${total} particiones.`);
    }
    const seenChunkIndexes = new Set<number>();
    let expectedStart = 0;
    for (let i = 0; i < total; i++) {
      const chunk = orderedChunks[i];
      const label = `Partición #${chunk.chunkIndex + 1} de "${file.name}"`;
      const start = startOf(chunk);
      const end = endOf(chunk);

      if (seenChunkIndexes.has(chunk.chunkIndex)) {
        throw new Error(`${label}: índice de partición duplicado.`);
      }
      seenChunkIndexes.add(chunk.chunkIndex);
      // `totalChunks` describe el número completo de partes: ignorarlo permitía
      // reensamblar un archivo truncado cuando el manifiesto perdía páginas.
      if (!Number.isInteger(chunk.totalChunks) || chunk.totalChunks !== total) {
        throw new Error(
          `${label}: declara ${chunk.totalChunks} partes pero el archivo tiene ${total}.`
        );
      }
      if (file.size === 0 && end !== start) {
        throw new Error(`${label}: el archivo está vacío pero la partición contiene bytes (${start}-${end}).`);
      }
      if (end < start || (end === start && !(file.size === 0 && total === 1))) {
        throw new Error(`${label}: rango de bytes inválido (${start}-${end}).`);
      }
      if (!Number.isFinite(chunk.sizeBytes) || chunk.sizeBytes !== end - start) {
        throw new Error(
          `${label}: sizeBytes (${chunk.sizeBytes}) no coincide con byteEnd - byteStart (${end - start}).`
        );
      }
      if (file.size > 0) {
        if (start !== expectedStart) {
          throw new Error(
            `${label}: se esperaba byteStart ${expectedStart} pero es ${start} (hueco, solape o particiones desordenadas).`
          );
        }
        expectedStart = end;
      }
    }
    if (file.size > 0 && expectedStart !== file.size) {
      throw new Error(
        `Las particiones de "${file.name}" cubren ${expectedStart} de ${file.size} bytes: falta información o hay duplicados.`
      );
    }

    for (let i = 0; i < total; i++) {
      const chunk = orderedChunks[i];
      onProgress?.(
        Math.round((i / total) * 85),
        `Descargando partición ${i + 1}/${total} desde ${chunk.serverName}...`
      );

      const chunkData = await this.fetchChunkData(chunk, (idx, freshUrl) => {
        const targetPos = updatedChunks.findIndex(c => c.chunkIndex === idx);
        if (targetPos >= 0) {
          updatedChunks[targetPos] = { ...updatedChunks[targetPos], discordAttachmentUrl: freshUrl };
          // Notificar en el momento de la renovación: si una partición posterior
          // falla, las URLs ya renovadas no deben perderse para la próxima carga.
          onUrlsRefreshed?.(updatedChunks);
        }
      });

      const expectedSize = endOf(chunk) - startOf(chunk);
      if (chunkData.byteLength !== expectedSize) {
        throw new Error(
          `Partición #${chunk.chunkIndex + 1} de "${file.name}": tamaño descargado (${chunkData.byteLength}) distinto del declarado (${expectedSize}).`
        );
      }

      const hash = (chunk.hashSha256 || '').trim();
      if (!/^[a-fA-F0-9]{64}$/.test(hash)) {
        throw new Error(
          `Hash SHA-256 ausente o corrupto en la partición #${chunk.chunkIndex + 1} de "${file.name}": integridad no verificada. Vuelve a subir el archivo.`
        );
      }
      const currentHash = await calculateSha256(chunkData);
      if (currentHash !== hash.toLowerCase()) {
        throw new Error(
          `Error de integridad SHA-256 en la partición #${chunk.chunkIndex + 1} de "${file.name}".`
        );
      }

      chunkBuffers.push(chunkData);
    }

    onProgress?.(92, 'Reensamblando particiones binarias...');

    const totalSize = chunkBuffers.reduce((acc, buf) => acc + buf.byteLength, 0);
    const combinedBuffer = new Uint8Array(totalSize);
    let offset = 0;
    for (const buf of chunkBuffers) {
      combinedBuffer.set(new Uint8Array(buf), offset);
      offset += buf.byteLength;
    }

    onProgress?.(100, '¡Archivo reconstruido!');
    return new Blob([combinedBuffer.buffer], { type: file.mimeType });
  }

  /**
   * Delete binary chunk messages, file metadata text messages, and local IndexedDB cache
   */
  static async deleteFile(file: DisboxFile, fallbackWebhookUrl?: string): Promise<void> {
    const cleanFallback = sanitizeWebhookUrl(fallbackWebhookUrl);
    // 1. Delete binary chunk messages (primarias y copias mirror)
    const allCopies = [...(file.chunks || []), ...(file.mirrorChunks || [])];
    for (const chunk of allCopies) {
      const chunkWebhook = sanitizeWebhookUrl(chunk.webhookUrl);
      // Un webhook presente pero inválido/simulado no debe impedir usar el fallback válido.
      const targetWebhook = isRealDiscordWebhookUrl(chunkWebhook) ? chunkWebhook : cleanFallback;
      if (chunk.discordMessageId && isRealDiscordWebhookUrl(targetWebhook)) {
        try {
          await fetchWithDiscordRetry(
            '/api/discord/message',
            () => ({
              method: 'DELETE',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                webhookUrl: targetWebhook,
                messageId: chunk.discordMessageId,
              }),
            }),
            { maxAttempts: 3, webhookUrl: targetWebhook, requireOk: true }
          );
        } catch (err) {
          console.warn(`No se pudo eliminar mensaje ${chunk.discordMessageId} de Discord:`, err);
        }
      }

      // Limpiar ambas variantes de clave de caché (ver fetchChunkData).
      const cacheKeys = new Set<string>([chunk.simulatedDataKey, this.chunkCacheKey(chunk)].filter(
        (key): key is string => Boolean(key)
      ));
      for (const key of cacheKeys) {
        await removeChunkData(key).catch(() => undefined);
      }
    }

    // 2. Delete structured text record messages for this file
    const recordWebhook = [
      cleanFallback,
      ...allCopies.map(c => sanitizeWebhookUrl(c.webhookUrl)),
    ].find(candidate => isRealDiscordWebhookUrl(candidate)) || '';
    if (isRealDiscordWebhookUrl(recordWebhook) && file.discordRecordMessageIds?.length) {
      for (const msgId of file.discordRecordMessageIds) {
        try {
          await fetchWithDiscordRetry(
            '/api/discord/message',
            () => ({
              method: 'DELETE',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                webhookUrl: recordWebhook,
                messageId: msgId,
              }),
            }),
            { maxAttempts: 2, webhookUrl: recordWebhook, requireOk: true }
          );
        } catch (err) {
          console.warn(`No se pudo eliminar el registro ${msgId} de Discord:`, err);
        }
      }
    }
  }
}
