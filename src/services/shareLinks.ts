/**
 * Enlaces cortos con QR para compartir archivos de Astra Drive.
 * El manifiesto (URLs de Discord y webhooks) se guarda solo en el servidor local;
 * el enlace público no expone esos secretos.
 */
import { DisboxFile } from '../types/disbox';
import { isRealDiscordWebhookUrl, sanitizeWebhookUrl } from './storageEngine';

export interface ShareConfig {
  port: number;
  localBase: string;
  lanBases: string[];
  publicBaseUrl: string | null;
  expiresInHours: number;
}

export interface CreatedShare {
  id: string;
  path: string;
  adminToken: string;
  expiresAt: number;
  chunks: number;
}

/** Referencia mínima a un enlace creado en este dispositivo (sin exponerlo en logs). */
export interface CreatedShareRef {
  id: string;
  token: string;
}

export const SHARE_TOKENS_STORAGE_KEY = 'astra_share_admin_tokens_v1';
const TOKEN_STORAGE_KEY = SHARE_TOKENS_STORAGE_KEY;

type CreatedSharesListener = () => void;
const createdSharesListeners = new Set<CreatedSharesListener>();

/** La UI puede suscribirse para refrescar «Compartidos» sin depender de un render ajeno. */
export function subscribeCreatedShares(listener: CreatedSharesListener): () => void {
  createdSharesListeners.add(listener);
  return () => { createdSharesListeners.delete(listener); };
}

function notifyCreatedSharesChanged(): void {
  createdSharesListeners.forEach(listener => {
    try {
      listener();
    } catch (err) {
      console.warn('No se pudo refrescar la lista de enlaces compartidos:', err);
    }
  });
}

function readAdminTokens(): Record<string, string> {
  try {
    const raw = localStorage.getItem(TOKEN_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveAdminToken(id: string, token: string): void {
  const tokens = readAdminTokens();
  tokens[id] = token;
  try { localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(tokens)); } catch { /* sin almacenamiento */ }
}

function forgetAdminToken(id: string): void {
  const tokens = readAdminTokens();
  delete tokens[id];
  try { localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(tokens)); } catch { /* sin almacenamiento */ }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new Error(text.startsWith('<') ? 'El servidor devolvió HTML en lugar de JSON.' : 'Respuesta no válida del servidor.');
  }
  if (!res.ok) {
    const error = new Error(data?.error || data?.message || `HTTP ${res.status}`) as Error & {
      status?: number;
    };
    error.status = res.status;
    throw error;
  }
  return data as T;
}

/** Lista de enlaces creados en este dispositivo, leyendo el mismo almacenamiento de tokens. */
export function getCreated(): CreatedShareRef[] {
  const tokens = readAdminTokens();
  return Object.keys(tokens)
    .filter(id => typeof tokens[id] === 'string' && tokens[id].length > 0)
    .map(id => ({ id, token: tokens[id] }));
}

export function getCreatedIds(): string[] {
  return getCreated().map(ref => ref.id);
}

/**
 * Cuenta cuántos enlaces creados siguen activos consultando el endpoint "peek",
 * que no incrementa el contador de descargas. 404/410 = inactivo; fallos de red
 * o del servidor => null (desconocido), nunca 0. No lanza ni registra tokens.
 */
export async function getActiveCreatedCount(): Promise<number | null> {
  try {
    const created = getCreated();
    if (created.length === 0) return 0;

    const results = await Promise.all(
      created.map(async ({ id }): Promise<number | null> => {
        try {
          await request<unknown>(`/api/shares/${encodeURIComponent(id)}/peek`, { cache: 'no-store' });
          return 1;
        } catch (error) {
          const status = (error as { status?: number } | null)?.status;
          if (status === 404 || status === 410) return 0;
          return null;
        }
      })
    );
    if (results.some(result => result === null)) return null;
    return results.reduce<number>((total, active) => total + (active ?? 0), 0);
  } catch {
    return null;
  }
}

export const ShareLinks = {
  getCreated,
  getCreatedIds,
  getActiveCreatedCount,
  subscribeCreatedShares,

  config() {
    return request<ShareConfig>('/api/shares/config');
  },

  async create(file: DisboxFile, expiresInHours: number) {
    const chunks = file.chunks.map(chunk => ({
      index: chunk.chunkIndex,
      byteStart: chunk.byteStart,
      byteEnd: chunk.byteEnd,
      sizeBytes: chunk.sizeBytes,
      hashSha256: chunk.hashSha256,
      url: chunk.discordAttachmentUrl,
      messageId: chunk.discordMessageId,
      webhookUrl: sanitizeWebhookUrl(chunk.webhookUrl),
    }));

    const invalid = chunks.find(
      c => !c.url?.startsWith('http') || !isRealDiscordWebhookUrl(c.webhookUrl)
    );
    if (invalid) {
      throw new Error(
        'Este archivo tiene partes locales o sin webhook válido. Vuelve a subirlo para poder compartirlo.'
      );
    }

    const created = await request<CreatedShare>('/api/shares', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: file.name,
        size: file.size,
        mimeType: file.mimeType,
        expiresInHours,
        chunks,
      }),
    });
    saveAdminToken(created.id, created.adminToken);
    notifyCreatedSharesChanged();
    return created;
  },

  async revoke(id: string): Promise<void> {
    const token = readAdminTokens()[id];
    if (!token) {
      throw new Error('Este enlace se creó en otro dispositivo; solo se puede revocar desde allí.');
    }
    try {
      await request<{ ok: boolean }>(`/api/shares/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch (err) {
      const status = (err as { status?: number } | null)?.status;
      // Un enlace ya revocado/caducado debe dejar de ocupar la lista local:
      // el servidor responde 404/410 y el token ya no sirve para nada.
      if (status === 404 || status === 410) {
        forgetAdminToken(id);
        notifyCreatedSharesChanged();
        return;
      }
      throw err;
    }
    forgetAdminToken(id);
    notifyCreatedSharesChanged();
  },
};
