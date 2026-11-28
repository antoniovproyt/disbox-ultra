import {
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

export async function onRequestPost({ request }: { request: Request }) {
  try {
    const formData = await request.formData();
    const webhookUrl = sanitizeWebhookUrl(String(formData.get('webhookUrl') || ''));
    const content = String(formData.get('content') || '');
    const file = formData.get('file');

    if (!isValidDiscordWebhook(webhookUrl)) {
      return json({ error: 'URL de Webhook inválida.' }, 400);
    }
    if (!(file instanceof File)) {
      return json({ error: 'No se recibió ninguna partición binaria.' }, 400);
    }

    // El servidor local limita las partes a 32 MB; el worker aplica el mismo
    // tope para no convertir un formData arbitrario en memoria sin límite.
    const MAX_UPLOAD_BYTES = 32 * 1024 * 1024;
    if (file.size > MAX_UPLOAD_BYTES) {
      return json({ error: 'La partición supera el límite máximo permitido (32 MB).' }, 413);
    }
    const fileName = (file.name || 'chunk.bin').slice(0, 200);
    const makeDiscordFormData = () => {
      const discordFormData = new FormData();
      // `file` ya es un Blob: se reenvía sin arrayBuffer() ni copia adicional.
      discordFormData.append('files[0]', file, fileName);
      discordFormData.append('content', (content || `Disbox Chunk | ${fileName}`).slice(0, 2000));
      return discordFormData;
    };

    const response = await fetchDiscordWithRetry(`${webhookUrl}?wait=true`, () => ({
      method: 'POST',
      body: makeDiscordFormData(),
    }));

    const text = await response.text();
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = { raw: text.slice(0, 500) };
    }

    if (response.status === 413) {
      return json(
        {
          error:
            'La partición supera el límite permitido por Discord (10 MB en servidores sin Boost). Reduce el tamaño de partición a 8 MB o 4 MB.',
          code: 'DISCORD_PAYLOAD_TOO_LARGE',
          ...data,
        },
        413
      );
    }

    if (!response.ok && !data.error && !data.message) {
      return json(
        {
          error: `Discord rechazó el envío (HTTP ${response.status}).`,
          ...data,
        },
        response.status
      );
    }

    return json(data, response.status);
  } catch (err) {
    return json({ error: errorMessage(err, 'Error subiendo partición a Discord.') }, 500);
  }
}
