/* Cliente de cuentas Astra Drive: correo + PIN + sesión + copia en la nube. */
import type { ActivityItem, DisboxFile, DisboxFolder } from '../types/disbox';

export interface AstraSession {
  token: string;
  accountId: string;
  email: string;
  username: string;
  syncCode: string;
  isAdmin: boolean;
  createdAt: number;
  lastSyncedAt: number;
  /** Aditivo: instante en que se escribió esta copia (localStorage o caché de Electron). */
  cachedAt?: number;
}

/** Datos mínimos para recuperar el índice y el webhook desde otra sesión. */
export interface AstraRecoveryInfo {
  indexMessageId: string | null;
  indexPageMessageIds: string[];
  primaryWebhookUrl: string | null;
}

/** Copia del espacio de trabajo; los binarios siguen en Discord. */
export interface AstraWorkspace {
  files: DisboxFile[];
  folders: DisboxFolder[];
  activities: ActivityItem[];
  updatedAt: number;
}

export interface AstraCloudSave {
  version: number;
  profile: Record<string, unknown>;
  servers: unknown[];
  settings: Record<string, unknown>;
  discordSync: Partial<AstraRecoveryInfo> & Record<string, unknown>;
  workspace?: AstraWorkspace;
  syncedAt: number;
}

const SESSION_KEY = 'astra_session_v1';
const SESSION_CLEARED_KEY = 'astra_session_cleared_v1';
const REQUEST_TIMEOUT_MS = 30000;

function desktopSessionBridge() {
  return typeof window === 'undefined' ? undefined : window.astraDesktop;
}

/** Una caché corrupta no debe suplantar a la sesión válida de localStorage. */
function isAstraSession(value: unknown): value is AstraSession {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<AstraSession>;
  return (
    typeof candidate.token === 'string' && candidate.token.length > 0 &&
    typeof candidate.accountId === 'string' && candidate.accountId.length > 0
  );
}

function readSessionClearedAt(): number {
  try {
    return Number(localStorage.getItem(SESSION_CLEARED_KEY)) || 0;
  } catch {
    return 0;
  }
}

function writeSessionClearedAt(value: number | null): void {
  try {
    if (value === null) localStorage.removeItem(SESSION_CLEARED_KEY);
    else localStorage.setItem(SESSION_CLEARED_KEY, String(value));
  } catch {
    // localStorage puede estar bloqueado; no debe impedir gestionar la sesión.
  }
}

function sessionTimestamp(session: AstraSession): number {
  return Number(session.cachedAt || session.createdAt || 0);
}

async function request<T>(url: string, init: RequestInit = {}, token?: string): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const controller = new AbortController();
  const timeoutError = () => new Error('Astra Drive tardó demasiado en responder. Vuelve a intentarlo.');
  // El timeout cubre también la lectura del body: un servidor que envía las
  // cabeceras y se cuelga antes del JSON tenía la UI esperando para siempre.
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    let res: Response;
    try {
      res = await fetch(url, {
        ...init,
        headers: { ...headers, ...(init.headers as any) },
        signal: controller.signal,
      });
    } catch {
      if (controller.signal.aborted) throw timeoutError();
      throw new Error(
        'No se pudo conectar con el servidor local de Astra Drive. Cierra la app y vuelve a abrirla.'
      );
    }
    let data: any;
    let parseFailed = false;
    try {
      data = await res.json();
    } catch {
      if (controller.signal.aborted) throw timeoutError();
      parseFailed = true;
      data = {};
    }
    if (!res.ok || data.ok === false) {
      const detail = data?.message || data?.error;
      throw new Error(
        typeof detail === 'string' && detail ? detail : `Error ${res.status} al contactar con Astra Drive.`
      );
    }
    // Un 200 con HTML/JSON inválido no es una respuesta válida: antes se trataba
    // como éxito vacío y la UI podía marcar «sincronizado» sin guardar nada.
    if (parseFailed) {
      throw new Error('Astra Drive devolvió una respuesta no válida. Vuelve a intentarlo.');
    }
    return data as T;
  } finally {
    clearTimeout(timeoutId);
  }
}

export const astraAccount = {
  session(): AstraSession | null {
    const clearedAt = readSessionClearedAt();
    try {
      // En Electron la caché vive en userData, así que sobrevive incluso si cambia el puerto,
      // pero no puede imponerse a un logout (o a un login) que no se pudo escribir en disco.
      const cached = desktopSessionBridge()?.getSessionCache?.();
      if (isAstraSession(cached)) {
        if (!clearedAt || clearedAt < sessionTimestamp(cached)) return cached;
        console.warn('[Astra Drive] Caché de escritorio anterior al último cambio de sesión; se ignora.');
      } else if (cached != null) {
        console.warn('[Astra Drive] Caché de sesión de escritorio inválida; se usa la copia local.');
      }
    } catch (error) {
      console.warn('[Astra Drive] No se pudo leer la caché de sesión de escritorio.', error);
    }
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      if (isAstraSession(parsed)) return parsed;
      console.warn('[Astra Drive] Sesión local guardada no válida; se ignora.');
    } catch (error) {
      console.warn('[Astra Drive] No se pudo leer la sesión guardada.', error);
    }
    return null;
  },

  async saveSession(session: AstraSession | null): Promise<void> {
    const stamped = session ? { ...session, cachedAt: Date.now() } : null;
    try {
      if (stamped) {
        localStorage.setItem(SESSION_KEY, JSON.stringify(stamped));
        writeSessionClearedAt(null);
      } else {
        localStorage.removeItem(SESSION_KEY);
        writeSessionClearedAt(Date.now());
      }
    } catch (error) {
      console.warn('[Astra Drive] No se pudo guardar la sesión local.', error);
    }
    try {
      const bridge = desktopSessionBridge()?.setSessionCache;
      if (!bridge) return;
      const stored = await bridge(stamped);
      if (stored === false) throw new Error('La escritura de la caché devolvió false.');
      if (stamped) writeSessionClearedAt(null);
    } catch (error) {
      console.warn('[Astra Drive] No se pudo guardar la caché de sesión de escritorio.', error);
      // La caché en disco sigue siendo la antigua: marcar el cambio para que
      // session() la descarte en este proceso y en el próximo arranque.
      if (stamped) writeSessionClearedAt(Date.now());
    }
  },

  register(email: string, username: string, pin: string, cloudSave: AstraCloudSave, adminSetupKey?: string) {
    const body = adminSetupKey
      ? { email, username, pin, cloudSave, adminSetupKey }
      : { email, username, pin, cloudSave };
    return request<{ session: AstraSession; cloudSave: AstraCloudSave; message: string }>(
      '/api/astradrive/register',
      { method: 'POST', body: JSON.stringify(body) }
    );
  },

  login(identifier: string, pin: string, cloudSave: AstraCloudSave) {
    return request<{ session: AstraSession; cloudSave: AstraCloudSave; message: string }>(
      '/api/astradrive/login',
      { method: 'POST', body: JSON.stringify({ identifier, pin, cloudSave }) }
    );
  },

  load(token: string) {
    return request<{ session: AstraSession; cloudSave: AstraCloudSave }>('/api/astradrive/load', {}, token);
  },

  sync(token: string, cloudSave: AstraCloudSave) {
    return request<{ session: AstraSession; cloudSave: AstraCloudSave; unchanged: boolean }>(
      '/api/astradrive/sync',
      { method: 'POST', body: JSON.stringify({ cloudSave }) },
      token
    );
  },

  async logout(token: string): Promise<void> {
    await request('/api/astradrive/logout', { method: 'POST', body: '{}' }, token);
    await this.saveSession(null);
  },

  async remove(token: string, pin: string) {
    const res = await request<{ message: string }>('/api/astradrive/account', {
      method: 'DELETE', body: JSON.stringify({ pin })
    }, token);
    await this.saveSession(null);
    return res;
  },

  apps(token: string) {
    return request<{ apps: Array<{ key: string; updatedAt: number; signature: string | null }> }>(
      '/api/astradrive/apps', {}, token
    );
  },

  getApp<T = unknown>(token: string, key: string) {
    return request<{ key: string; data: T | null; updatedAt: number; signature: string | null }>(
      '/api/astradrive/apps/' + encodeURIComponent(key), {}, token
    );
  },

  putApp<T = unknown>(token: string, key: string, data: T) {
    return request<{ ok: boolean; unchanged: boolean; updatedAt: number; signature: string }>(
      '/api/astradrive/apps/' + encodeURIComponent(key),
      { method: 'PUT', body: JSON.stringify({ data }) },
      token
    );
  },

  syncStatus(token: string) {
    return request<{
      account: { email: string; syncCode: string; createdAt: number; lastSyncedAt: number };
      astra: { lastSyncedAt: number; servers: number; channels: number };
      apps: Array<{ key: string; updatedAt: number }>;
      discord: { botConfigured: boolean; adminConfigured: boolean };
    }>('/api/astradrive/sync/status', {}, token);
  },

  mirrorStatus(token: string) {
    return request<{
      channels: {
        accounts: { name: string; configured: boolean };
        pato: { name: string; configured: boolean };
      };
      appCount: number;
    }>('/api/astradrive/mirror/status', {}, token);
  },

  publishMirror(token: string) {
    return request<{
      account: { posted: boolean; id?: string; reason?: string; error?: string };
      apps: Array<{ key: string; posted: boolean; id?: string; reason?: string; error?: string }>;
    }>('/api/astradrive/mirror/publish', { method: 'POST', body: '{}' }, token);
  },

  sharedWebhook(token: string) {
    return request<{ url: string }>('/api/astradrive/webhook', {}, token);
  },

  botStatus() {
    return request<{ configured: boolean; adminConfigured: boolean }>('/api/discord/bot/status');
  },

  botMe(token: string) {
    return request<{ username?: string; id?: string }>('/api/discord/bot/me', {}, token);
  },

  botGuilds(token: string) {
    return request<{ guilds: Array<{ id: string; name: string; owner?: boolean; permissions?: string }> }>(
      '/api/discord/bot/guilds', {}, token
    );
  },

  botChannels(token: string, guildId: string) {
    return request<{ channels: Array<{ id: string; name: string; type: number }> }>(
      '/api/discord/bot/channels?guildId=' + encodeURIComponent(guildId), {}, token
    );
  },

  botCreateWebhook(token: string, channelId: string, name: string) {
    return request<{ id: string; name: string; url: string; channelId: string }>(
      '/api/discord/bot/webhooks',
      { method: 'POST', body: JSON.stringify({ channelId, name }) },
      token
    );
  }
};

export function buildCloudSave(input: {
  profile: Record<string, unknown>;
  servers: unknown[];
  settings: Record<string, unknown>;
  discordSync: Record<string, unknown>;
  workspace?: AstraWorkspace;
}): AstraCloudSave {
  return { version: 1, ...input, syncedAt: Date.now() };
}
