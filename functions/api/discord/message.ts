import {
  errorMessage,
  fetchDiscordWithRetry,
  isValidDiscordWebhook,
  json,
  optionsResponse,
  sanitizeWebhookUrl,
} from './_utils';

type MessageBody = {
  webhookUrl?: string;
  messageId?: string;
  content?: string;
};

async function parseJsonBody(request: Request): Promise<MessageBody> {
  try {
    const parsed = await request.json();
    // `null`, arrays y primitivos son JSON válido: sin esta guarda,
    // `body.webhookUrl` lanzaba TypeError y el worker devolvía 500 en vez de 400.
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as MessageBody
      : {};
  } catch {
    return {};
  }
}

export async function onRequestOptions() {
  return optionsResponse();
}

export async function onRequest({ request }: { request: Request }) {
  try {
    const method = request.method;
    const url = new URL(request.url);
    let webhookUrl = '';
    let messageId = '';
    let content = '';

    if (method === 'GET') {
      webhookUrl = sanitizeWebhookUrl(url.searchParams.get('webhookUrl') || '');
      messageId = (url.searchParams.get('messageId') || '').trim();
    } else {
      const body = await parseJsonBody(request);
      webhookUrl = sanitizeWebhookUrl(String(body.webhookUrl || ''));
      messageId = String(body.messageId || '').trim();
      // Discord rechaza más de 2000 caracteres; el proxy local aplica el mismo tope.
      content = String(body.content || '').slice(0, 2000);
    }

    if (!isValidDiscordWebhook(webhookUrl)) {
      return json({ error: 'webhookUrl inválido.' }, 400);
    }

    const messageUrl = `${webhookUrl}/messages/${encodeURIComponent(messageId)}`;

    if (method === 'GET') {
      if (!messageId) {
        return json({ error: 'messageId es requerido.' }, 400);
      }

      const response = await fetchDiscordWithRetry(messageUrl, () => ({
        method: 'GET',
        headers: { Accept: 'application/json' },
      }));
      const text = await response.text();
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(text) as Record<string, unknown>;
      } catch {
        data = { raw: text.slice(0, 500) };
      }
      return json(data, response.status);
    }

    if (method === 'POST') {
      if (!content) {
        return json({ error: 'content es requerido.' }, 400);
      }

      const response = await fetchDiscordWithRetry(`${webhookUrl}?wait=true`, () => ({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      }));
      const text = await response.text();
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(text) as Record<string, unknown>;
      } catch {
        data = { raw: text.slice(0, 500) };
      }
      return json(data, response.status);
    }

    if (method === 'PATCH') {
      if (!messageId) {
        return json({ error: 'messageId es requerido.' }, 400);
      }
      if (!content) {
        return json({ error: 'content es requerido.' }, 400);
      }

      const response = await fetchDiscordWithRetry(messageUrl, () => ({
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      }));
      const text = await response.text();
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(text) as Record<string, unknown>;
      } catch {
        data = { raw: text.slice(0, 500) };
      }
      return json(data, response.status);
    }

    if (method === 'DELETE') {
      if (!messageId) {
        return json({ error: 'messageId es requerido.' }, 400);
      }

      const response = await fetchDiscordWithRetry(messageUrl, () => ({ method: 'DELETE' }));

      if (response.status === 204 || response.ok) {
        return json({ ok: true });
      }
      if (response.status === 404) {
        return json({ ok: true, alreadyDeleted: true });
      }

      const text = await response.text();
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(text) as Record<string, unknown>;
      } catch {
        data = { raw: text.slice(0, 500) };
      }
      return json({ ok: false, ...data }, response.status);
    }

    return json({ error: 'Método no permitido.' }, 405);
  } catch (err) {
    return json({ error: errorMessage(err, 'Error en el proxy de Discord.') }, 500);
  }
}
