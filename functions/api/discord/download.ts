import {
  errorMessage,
  fetchDiscordWithRetry,
  isAllowedDiscordHost,
  isValidDiscordWebhook,
  optionsResponse,
  sanitizeWebhookUrl,
} from './_utils';

const EXPOSED_HEADERS = 'X-Refreshed-Attachment-Url';
const MAX_DOWNLOAD_BYTES = 64 * 1024 * 1024;

// El cuerpo se reenvía como stream; el contador evita Marshal/AOOM aunque el
// CDN mienta el Content-Length o no lo envíe.
function guardedBody(response: Response): ReadableStream<Uint8Array> | null {
  if (!response.body) return null;
  let received = 0;
  return response.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        received += chunk.byteLength;
        if (received > MAX_DOWNLOAD_BYTES) {
          throw new Error('La descarga supera el límite seguro del proxy (64 MB).');
        }
        controller.enqueue(chunk);
      },
    })
  );
}

export async function onRequestOptions() {
  return optionsResponse();
}

export async function onRequestGet({ request }: { request: Request }) {
  try {
    const url = new URL(request.url);
    let cdnUrl = (url.searchParams.get('url') || '').trim();
    const webhookUrl = sanitizeWebhookUrl(url.searchParams.get('webhookUrl') || '');
    const messageId = (url.searchParams.get('messageId') || '').trim();

    if (!isAllowedDiscordHost(cdnUrl)) {
      return new Response('Solo se permiten URLs de Discord CDN.', { status: 400 });
    }

    let response = await fetchDiscordWithRetry(cdnUrl, () => ({ method: 'GET' }), 3);
    let refreshedUrl: string | null = null;

    if (
      !response.ok &&
      [401, 403, 404, 410].includes(response.status) &&
      isValidDiscordWebhook(webhookUrl) &&
      messageId
    ) {
      const msgRes = await fetchDiscordWithRetry(
        `${webhookUrl}/messages/${encodeURIComponent(messageId)}`,
        () => ({ method: 'GET', headers: { Accept: 'application/json' } }),
        3
      );

      if (msgRes.ok) {
        const msgData = (await msgRes.json()) as {
          attachments?: Array<{ url?: string }>;
        };
        const freshUrl = msgData.attachments?.[0]?.url;
        if (freshUrl && isAllowedDiscordHost(freshUrl)) {
          refreshedUrl = freshUrl;
          cdnUrl = freshUrl;
          response = await fetchDiscordWithRetry(freshUrl, () => ({ method: 'GET' }), 3);
        }
      }
    }

    if (!response.ok) {
      return new Response(`Error al descargar desde Discord (HTTP ${response.status}).`, {
        status: response.status,
      });
    }

    const declared = response.headers.get('content-length');
    const declaredBytes = declared ? Number(declared) : NaN;
    if (Number.isFinite(declaredBytes) && declaredBytes > MAX_DOWNLOAD_BYTES) {
      return new Response('La descarga supera el límite seguro del proxy (64 MB).', { status: 413 });
    }

    const headers = new Headers();
    const contentType = response.headers.get('content-type');
    const contentLength = response.headers.get('content-length');
    if (contentType) headers.set('Content-Type', contentType);
    if (contentLength) headers.set('Content-Length', contentLength);
    if (refreshedUrl) headers.set('X-Refreshed-Attachment-Url', refreshedUrl);
    headers.set('Access-Control-Expose-Headers', EXPOSED_HEADERS);

    const body = guardedBody(response);
    if (!body) {
      return new Response('Discord no devolvió cuerpo para esta descarga.', { status: 502 });
    }
    return new Response(body, { status: response.status, headers });
  } catch (err) {
    return new Response(errorMessage(err, 'Error descargando partición.'), { status: 500 });
  }
}
