import {
  clientRetryAfterMs,
  errorMessage,
  fetchDiscordWithRetry,
  isValidDiscordWebhook,
  json,
  optionsResponse,
  sanitizeWebhookUrl,
} from './_utils';

export async function onRequestOptions() {
  return optionsResponse();
}

export async function onRequestGet({ request }: { request: Request }) {
  try {
    const url = new URL(request.url);
    const cleanUrl = sanitizeWebhookUrl(url.searchParams.get('url') || '');

    if (!isValidDiscordWebhook(cleanUrl)) {
      return json({ ok: false, error: 'URL de Webhook inválida.' }, 400);
    }

    const start = performance.now();
    const response = await fetchDiscordWithRetry(
      cleanUrl,
      () => ({ method: 'GET', headers: { Accept: 'application/json' } }),
      1
    );
    const latencyMs = Math.round(performance.now() - start);

    const remainingHeader = response.headers.get('x-ratelimit-remaining');
    const limitHeader = response.headers.get('x-ratelimit-limit');
    const resetAfterHeader = response.headers.get('x-ratelimit-reset-after');
    const rateLimitRemaining = remainingHeader !== null ? Number(remainingHeader) : undefined;
    const rateLimitLimit = limitHeader !== null ? Number(limitHeader) : undefined;
    const rateLimitResetAfterSec = resetAfterHeader !== null ? Number(resetAfterHeader) : undefined;

    if (response.status === 429) {
      const errBody = (await response.json().catch(() => ({}))) as {
        message?: string;
        retry_after?: number;
      };
      const retryAfterMs = clientRetryAfterMs(errBody.retry_after);
      return json(
        {
          ok: false,
          rateLimited: true,
          retryAfterMs,
          latencyMs,
          rateLimitRemaining: 0,
          rateLimitLimit,
          rateLimitResetAfterSec,
          error:
            errBody.message ||
            `Límite de velocidad Discord (HTTP 429). Espera ${Math.ceil(retryAfterMs / 1000)}s.`,
        },
        429
      );
    }

    if (!response.ok) {
      const errBody = (await response.json().catch(() => ({}))) as { message?: string };
      return json(
        {
          ok: false,
          latencyMs,
          rateLimitRemaining,
          rateLimitLimit,
          rateLimitResetAfterSec,
          error: errBody.message || `Discord respondió HTTP ${response.status}`,
        },
        response.status
      );
    }

    const data = (await response.json()) as {
      name?: string;
      channel_id?: string;
      guild_id?: string;
    };
    return json({
      ok: true,
      latencyMs,
      name: data.name,
      channel_id: data.channel_id,
      guild_id: data.guild_id,
      rateLimited: false,
      rateLimitRemaining: Number.isFinite(rateLimitRemaining) ? rateLimitRemaining : undefined,
      rateLimitLimit: Number.isFinite(rateLimitLimit) ? rateLimitLimit : undefined,
      rateLimitResetAfterSec: Number.isFinite(rateLimitResetAfterSec)
        ? rateLimitResetAfterSec
        : undefined,
    });
  } catch (err) {
    return json(
      { ok: false, error: errorMessage(err, 'Error interno al verificar Webhook.') },
      500
    );
  }
}
