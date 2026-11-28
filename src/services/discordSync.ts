/**
 * Discord Structured Text Message Sync Service
 *
 * Persists ALL drive information (servers/webhooks, folders, files, tags, chunk maps)
 * directly inside Discord text messages (under Discord's 2,000-character limit per message).
 *
 * Architecture:
 * - Each Folder -> 1 structured Discord text message ([DISBOX:FOLDER:V1])
 * - Each File   -> 1+ chained structured Discord text messages ([DISBOX:FILE:V1] -> [DISBOX:FILE_CONT:V1])
 * - Master Index -> 1 permanent root text message updated in-place via PATCH ([DISBOX:INDEX:V1]),
 *                   chaining continuation pages ([DISBOX:INDEX_CONT:V1]) if the library grows large.
 *
 * Restoring on any new browser/device only requires:
 *   1. The Discord Webhook URL
 *   2. The Master Index Message ID (or Discord message link)
 */

import { DiscordBoostTier, DiscordServer, DisboxFile, DisboxFolder, FileChunk } from '../types/disbox';
import {
  fetchWithDiscordRetry,
  isRealDiscordWebhookUrl,
  sanitizeWebhookUrl,
} from './storageEngine';
import { stripAutomaticTags } from '../utils/tags';

const MAX_DISCORD_MESSAGE_CHARS = 1950;

// Compact serialized types for Discord text messages
interface CompactChannel {
  i: string; // id
  n: string; // name
  w: string; // webhookUrl
  c: DiscordServer['channels'][number]['category'];
}

interface CompactServer {
  i: string; // id
  n: string; // name
  col: string; // color
  t: DiscordServer['tier'];
  m: number; // maxChunkSizeMb
  at: number; // createdAt
  ch: CompactChannel[];
}

// Tuple: [chunkIndex, totalChunks, byteStart, byteEnd, sizeBytes, hashSha256, serverId, channelId, discordMessageId, discordAttachmentUrl]
type CompactChunkTuple = [
  number,
  number,
  number,
  number,
  number,
  string,
  string,
  string,
  string,
  string
];

interface FolderTextPayload {
  t: 'folder';
  v: 1;
  id: string;
  n: string;
  p: string | null;
  c?: string;
  at: number;
  del?: number;
  pp?: string | null;
}

interface FileTextPayload {
  t: 'file';
  v: 1;
  id: string;
  n: string;
  sz: number;
  mt: string;
  ext: string;
  f: string | null;
  at: number;
  up: number;
  tags: string[];
  desc?: string;
  star?: boolean;
  lo?: number;
  del?: number;
  pf?: string | null;
  org?: 'upload' | 'doc' | 'sheet';
  enc?: boolean; // isEncrypted
  iv?: string; // encryptionIv (hex)
  salt?: string; // encryptionSaltHex (hex)
  mc?: CompactChunkTuple[]; // copias mirror (mirror_redundancy)
  c: CompactChunkTuple[];
  next: string | null;
}

interface FileContPayload {
  t: 'file_cont';
  v: 1;
  fid: string;
  c: CompactChunkTuple[];
  mc?: CompactChunkTuple[]; // copias mirror cuando no caben en el mensaje principal
  next: string | null;
}

interface IndexTextPayload {
  t: 'index' | 'index_cont';
  v: 1;
  up: number;
  sv: CompactServer[];
  fld: string[]; // folder message IDs
  fil: string[]; // primary file message IDs
  next: string | null;
}

export class DiscordSyncService {
  /**
   * Extract a Discord message ID from either a raw snowflake ID or a Discord message link
   * e.g. https://discord.com/channels/123456/789012/1307381928371928319 -> 1307381928371928319
   */
  static extractMessageId(input: string): string | null {
    const trimmed = (input || '').trim();
    if (!trimmed) return null;

    if (/^\d{15,22}$/.test(trimmed)) {
      return trimmed;
    }

    const linkMatch = trimmed.match(/discord(?:app)?\.com\/channels\/\d+\/\d+\/(\d{15,22})/i);
    if (linkMatch?.[1]) {
      return linkMatch[1];
    }
    // Un enlace de canal (sin ID de mensaje) no debe resolverse al azar al
    // primer número largo: eso es el ID del servidor, no un mensaje índice.
    if (/discord(?:app)?\.com\/channels\//i.test(trimmed)) {
      return null;
    }

    const fallbackDigits = trimmed.match(/(\d{17,22})/);
    return fallbackDigits?.[1] || null;
  }

  /**
   * Parse JSON payload from a structured Disbox Discord text message
   */
  static parsePayload<T>(content: string): T | null {
    if (!content) return null;
    // Probar todos los bloques ```json (de atrás hacia delante): un nombre de
    // archivo con backticks pudo crear un falso bloque en la cabecera.
    const candidates: string[] = [];
    for (const match of content.matchAll(/```json\s*([\s\S]*?)```/gi)) {
      if (match[1]) candidates.push(match[1].trim());
    }
    candidates.push(content.trim());
    for (const candidate of candidates.reverse()) {
      try {
        return JSON.parse(candidate) as T;
      } catch {
        // Probar el siguiente candidato.
      }
    }
    return null;
  }

  /** Los backticks en nombres rompían el bloque ```json del manifiesto. */
  private static headerText(value: string, maxLength: number): string {
    return (value || '').slice(0, maxLength).replace(/`/g, "'");
  }

  static async postTextMessage(webhookUrl: string, content: string): Promise<{ id: string }> {
    const cleanUrl = sanitizeWebhookUrl(webhookUrl);
    if (!isRealDiscordWebhookUrl(cleanUrl)) {
      throw new Error('URL de Webhook de Discord inválida.');
    }
    if (content.length > 2000) {
      throw new Error(`Mensaje excede límite de 2000 caracteres (${content.length}).`);
    }

    const res = await fetchWithDiscordRetry(
      '/api/discord/message',
      () => ({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ webhookUrl: cleanUrl, content }),
      }),
      { webhookUrl: cleanUrl }
    );

    const data = await res.json().catch(() => ({})) as { id?: string; error?: string; message?: string };
    if (!res.ok || !data.id) {
      throw new Error(data.error || data.message || `Error HTTP ${res.status} publicando texto en Discord.`);
    }
    return { id: data.id };
  }

  static async patchTextMessage(
    webhookUrl: string,
    messageId: string,
    content: string
  ): Promise<{ id: string; notFound?: boolean }> {
    const cleanUrl = sanitizeWebhookUrl(webhookUrl);
    if (!isRealDiscordWebhookUrl(cleanUrl)) {
      throw new Error('URL de Webhook de Discord inválida.');
    }
    if (content.length > 2000) {
      throw new Error(`Mensaje excede límite de 2000 caracteres (${content.length}).`);
    }

    const res = await fetchWithDiscordRetry(
      '/api/discord/message',
      () => ({
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ webhookUrl: cleanUrl, messageId, content }),
      }),
      { webhookUrl: cleanUrl }
    );

    if (res.status === 404) {
      return { id: messageId, notFound: true };
    }

    const data = await res.json().catch(() => ({})) as { id?: string; error?: string; message?: string };
    if (!res.ok || !data.id) {
      throw new Error(data.error || data.message || `Error HTTP ${res.status} actualizando texto en Discord.`);
    }
    return { id: data.id };
  }

  static async getTextMessage(
    webhookUrl: string,
    messageId: string
  ): Promise<{ id: string; content: string; attachments?: Array<{ url?: string }> }> {
    const cleanUrl = sanitizeWebhookUrl(webhookUrl);
    if (!isRealDiscordWebhookUrl(cleanUrl)) {
      throw new Error('URL de Webhook de Discord inválida.');
    }

    const res = await fetchWithDiscordRetry(
      `/api/discord/message?webhookUrl=${encodeURIComponent(cleanUrl)}&messageId=${encodeURIComponent(messageId)}`,
      () => ({ method: 'GET' }),
      { webhookUrl: cleanUrl }
    );

    const data = await res.json().catch(() => ({})) as {
      id?: string;
      content?: string;
      attachments?: Array<{ url?: string }>;
      error?: string;
      message?: string;
    };

    if (!res.ok || !data.id) {
      throw new Error(
        data.error ||
          data.message ||
          `No se encontró el mensaje ${messageId} en este Webhook (HTTP ${res.status}).`
      );
    }

    return {
      id: data.id,
      content: data.content || '',
      attachments: data.attachments,
    };
  }

  static async deleteTextMessage(webhookUrl: string, messageId: string): Promise<void> {
    const cleanUrl = sanitizeWebhookUrl(webhookUrl);
    if (!isRealDiscordWebhookUrl(cleanUrl) || !messageId) return;

    await fetchWithDiscordRetry(
      '/api/discord/message',
      () => ({
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ webhookUrl: cleanUrl, messageId }),
      }),
      { webhookUrl: cleanUrl, requireOk: true }
    );
  }

  /**
   * Sustituye TODOS los marcadores de la propiedad JSON "next" sin tocar
   * otro texto (por ejemplo, un nombre de archivo que contenga el token).
   */
  private static replaceNextIdToken(template: string, nextId: string | null): string {
    const replacement = nextId ? `"${nextId}"` : 'null';
    return template.replace(/"next"\s*:\s*"__NEXT_ID__"/g, `"next":${replacement}`);
  }

  private static formatFolderMessage(folder: DisboxFolder): string {
    const payload: FolderTextPayload = {
      t: 'folder',
      v: 1,
      id: folder.id,
      n: folder.name,
      p: folder.parentId ?? null,
      c: folder.color,
      at: folder.createdAt,
      ...(folder.deletedAt ? { del: folder.deletedAt } : {}),
      ...(folder.previousParentId !== undefined ? { pp: folder.previousParentId } : {}),
    };
    const header = `📁 **Disbox Carpeta** · \`${this.headerText(folder.name, 60)}\``;
    return `${header}\n\`\`\`json\n${JSON.stringify(payload)}\n\`\`\``;
  }

  private static toCompactChunk(chunk: FileChunk): CompactChunkTuple {
    return [
      chunk.chunkIndex,
      chunk.totalChunks,
      chunk.byteStart,
      chunk.byteEnd,
      chunk.sizeBytes,
      chunk.hashSha256 || '',
      chunk.serverId,
      chunk.channelId,
      chunk.discordMessageId || '',
      chunk.discordAttachmentUrl || '',
    ];
  }

  /**
   * Convierte un tuple serializado con validación estricta. Devuelve null para
   * tuples mal formados en vez de producir particiones con NaN o índices basura.
   */
  private static fromCompactChunk(
    tuple: unknown,
    serverLookup: Map<string, { serverName: string; channels: Map<string, { channelName: string; webhookUrl: string }> }>,
    fileId?: string
  ): FileChunk | null {
    if (!Array.isArray(tuple) || (tuple.length !== 10 && tuple.length !== 11)) return null;
    const [
      chunkIndex,
      totalChunks,
      byteStart,
      byteEnd,
      sizeBytes,
      hashSha256,
      serverId,
      channelId,
      discordMessageId,
      discordAttachmentUrl,
    ] = tuple as unknown[];

    const numeric: unknown[] = [chunkIndex, totalChunks, byteStart, byteEnd, sizeBytes];
    if (!numeric.every((value): value is number => typeof value === 'number' && Number.isFinite(value))) {
      return null;
    }
    const [indexNumber, totalNumber, startNumber, endNumber, sizeNumber] = numeric as number[];
    if (
      !Number.isInteger(indexNumber) ||
      indexNumber < 0 ||
      !Number.isInteger(totalNumber) ||
      totalNumber < 1 ||
      startNumber < 0 ||
      sizeNumber < 0 ||
      endNumber < startNumber
    ) {
      return null;
    }
    const strings = [hashSha256, serverId, channelId, discordMessageId, discordAttachmentUrl];
    if (!strings.every(value => typeof value === 'string')) return null;

    const srvMeta = serverLookup.get(serverId as string);
    const chnMeta = srvMeta?.channels.get(channelId as string);
    const messageId = discordMessageId as string;

    return {
      chunkIndex: chunkIndex as number,
      totalChunks: totalChunks as number,
      byteStart: byteStart as number,
      byteEnd: byteEnd as number,
      sizeBytes: sizeBytes as number,
      hashSha256: hashSha256 as string,
      serverId: serverId as string,
      serverName: srvMeta?.serverName || 'Servidor Discord',
      channelId: channelId as string,
      channelName: chnMeta?.channelName || 'canal-discord',
      fileId,
      discordMessageId: messageId || undefined,
      discordAttachmentUrl: (discordAttachmentUrl as string) || undefined,
      webhookUrl: chnMeta?.webhookUrl || '',
      ...(messageId ? { simulatedDataKey: `disbox_chunk_${messageId}_${chunkIndex}` } : {}),
      status: 'stored',
    };
  }

  private static buildFileMessageStrings(file: DisboxFile): string[] {
    type PageItem = { kind: 'c' | 'mc'; tuple: CompactChunkTuple };
    const items: PageItem[] = [
      ...file.chunks.map(chunk => ({ kind: 'c' as const, tuple: this.toCompactChunk(chunk) })),
      ...(file.mirrorChunks || []).map(chunk => ({
        kind: 'mc' as const,
        tuple: this.toCompactChunk(chunk),
      })),
    ];
    const sizeLabel =
      file.size >= 1024 * 1024
        ? `${(file.size / (1024 * 1024)).toFixed(2)} MB`
        : `${Math.max(1, Math.round(file.size / 1024))} KB`;

    const safeName = this.headerText(file.name, 60);
    const primaryHeader = `📄 **Disbox Archivo** · \`${safeName}\` (${sizeLabel} · ${file.chunks.length} ${file.chunks.length === 1 ? 'parte' : 'partes'})`;
    const contHeader = `📄 **Disbox Partes** · \`${this.headerText(file.name, 50)}\` (cont.)`;

    const select = (pageItems: PageItem[], kind: 'c' | 'mc'): CompactChunkTuple[] =>
      pageItems.filter(item => item.kind === kind).map(item => item.tuple);

    // Los espejos se paginan junto a las particiones: antes todos los `mc`
    // se metían en la ficha principal y un archivo con muchas copias hacía
    // imposible publicar el manifiesto (Error 2000 caracteres).
    const formatPrimary = (pageItems: PageItem[], nextId: string | null) => {
      const c = select(pageItems, 'c');
      const mc = select(pageItems, 'mc');
      const payload: FileTextPayload = {
        t: 'file',
        v: 1,
        id: file.id,
        n: file.name,
        sz: file.size,
        mt: file.mimeType,
        ext: file.extension,
        f: file.folderId ?? null,
        at: file.createdAt,
        up: file.updatedAt,
        tags: file.tags || [],
        ...(file.description ? { desc: file.description.slice(0, 140) } : {}),
        ...(file.isStarred ? { star: true } : {}),
        ...(file.lastOpenedAt ? { lo: file.lastOpenedAt } : {}),
        ...(file.deletedAt ? { del: file.deletedAt } : {}),
        ...(file.previousFolderId !== undefined ? { pf: file.previousFolderId } : {}),
        ...(file.origin ? { org: file.origin } : {}),
        ...(file.isEncrypted ? { enc: true } : {}),
        ...(file.encryptionIv ? { iv: file.encryptionIv } : {}),
        ...(file.encryptionSaltHex ? { salt: file.encryptionSaltHex } : {}),
        ...(mc.length > 0 ? { mc } : {}),
        c,
        next: nextId,
      };
      return `${primaryHeader}\n\`\`\`json\n${JSON.stringify(payload)}\n\`\`\``;
    };

    const formatCont = (pageItems: PageItem[], nextId: string | null) => {
      const c = select(pageItems, 'c');
      const mc = select(pageItems, 'mc');
      const payload: FileContPayload = {
        t: 'file_cont',
        v: 1,
        fid: file.id,
        c,
        ...(mc.length > 0 ? { mc } : {}),
        next: nextId,
      };
      return `${contHeader}\n\`\`\`json\n${JSON.stringify(payload)}\n\`\`\``;
    };

    const render = (pageItems: PageItem[], isPrimary: boolean, nextId: string | null) =>
      isPrimary ? formatPrimary(pageItems, nextId) : formatCont(pageItems, nextId);

    if (formatPrimary([], null).length > MAX_DISCORD_MESSAGE_CHARS) {
      throw new Error(
        `La ficha de "${file.name}" (con metadatos de cifrado) no cabe en un mensaje de Discord.`
      );
    }

    const pages: PageItem[][] = [[]];
    for (const item of items) {
      let placed = false;
      for (let p = 0; p < pages.length; p++) {
        const candidate = [...pages[p], item];
        if (render(candidate, p === 0, '12345678901234567890').length <= MAX_DISCORD_MESSAGE_CHARS) {
          pages[p] = candidate;
          placed = true;
          break;
        }
      }
      if (!placed) pages.push([item]);
    }

    for (let p = 0; p < pages.length; p++) {
      if (pages[p].length !== 1) continue;
      if (render(pages[p], p === 0, '12345678901234567890').length > MAX_DISCORD_MESSAGE_CHARS) {
        throw new Error(
          `Una partición de "${file.name}" es demasiado grande para el manifiesto de Discord ` +
            `(${render(pages[p], p === 0, null).length}/${MAX_DISCORD_MESSAGE_CHARS} caracteres).`
        );
      }
    }

    // Store page templates encoded with placeholder token __NEXT_ID__
    return pages.map((page, index) =>
      render(page, index === 0, pages.length > 1 ? '__NEXT_ID__' : null)
    );
  }

  /**
   * Create or update (PATCH) a folder's structured text message in Discord
   */
  static async upsertFolderMessage(
    webhookUrl: string,
    folder: DisboxFolder
  ): Promise<DisboxFolder> {
    const content = this.formatFolderMessage(folder);
    if (folder.discordRecordMessageId) {
      const patched = await this.patchTextMessage(webhookUrl, folder.discordRecordMessageId, content);
      if (!patched.notFound) {
        return folder;
      }
    }
    const created = await this.postTextMessage(webhookUrl, content);
    return {
      ...folder,
      discordRecordMessageId: created.id,
    };
  }

  /**
   * Create or update (PATCH) a file's structured text message(s) in Discord
   */
  static async upsertFileMessages(
    webhookUrl: string,
    file: DisboxFile
  ): Promise<DisboxFile> {
    const templates = this.buildFileMessageStrings(file);
    const oldIds = file.discordRecordMessageIds || [];

    // Fast path: 1 message and already exists -> PATCH in place
    if (templates.length === 1 && oldIds.length === 1) {
      const content = templates[0];
      const patched = await this.patchTextMessage(webhookUrl, oldIds[0], content);
      if (!patched.notFound) {
        return file;
      }
    }

    // Post continuation pages from tail to head so each points to the next message ID.
    // Si falla la raíz, las páginas recién creadas quedarían huérfanas: se eliminan.
    const newContIds: string[] = [];
    let nextId: string | null = null;

    let primaryId: string;
    try {
      for (let i = templates.length - 1; i >= 1; i--) {
        const raw = this.replaceNextIdToken(templates[i], nextId);
        const posted = await this.postTextMessage(webhookUrl, raw);
        newContIds.unshift(posted.id);
        nextId = posted.id;
      }

      // Primary message
      const primaryContent = this.replaceNextIdToken(templates[0], nextId);
      if (oldIds[0]) {
        const patched = await this.patchTextMessage(webhookUrl, oldIds[0], primaryContent);
        if (!patched.notFound) {
          primaryId = oldIds[0];
        } else {
          primaryId = (await this.postTextMessage(webhookUrl, primaryContent)).id;
        }
      } else {
        primaryId = (await this.postTextMessage(webhookUrl, primaryContent)).id;
      }
    } catch (err) {
      for (const contId of newContIds) {
        await this.deleteTextMessage(webhookUrl, contId).catch(() => undefined);
      }
      throw err;
    }

    // Delete any obsolete old continuation messages
    const oldContIds = oldIds.slice(1);
    for (const oldContId of oldContIds) {
      if (!newContIds.includes(oldContId)) {
        await this.deleteTextMessage(webhookUrl, oldContId).catch(() => undefined);
      }
    }

    return {
      ...file,
      discordRecordMessageIds: [primaryId, ...newContIds],
    };
  }

  private static toCompactServers(servers: DiscordServer[]): CompactServer[] {
    return servers
      .filter(s => s.channels.some(c => !c.isSimulated && isRealDiscordWebhookUrl(c.webhookUrl)))
      .map(s => ({
        i: s.id,
        n: s.name,
        col: s.color,
        t: s.tier,
        m: s.maxChunkSizeMb,
        at: s.createdAt,
        ch: s.channels
          .filter(c => !c.isSimulated && isRealDiscordWebhookUrl(c.webhookUrl))
          .map(c => ({
            i: c.id,
            n: c.name,
            w: sanitizeWebhookUrl(c.webhookUrl),
            c: c.category,
          })),
      }));
  }

  private static fromCompactServers(compact: CompactServer[]): DiscordServer[] {
    return (Array.isArray(compact) ? compact : [])
      .filter(s => Boolean(s) && typeof s.i === 'string' && Boolean(s.i) && typeof s.n === 'string')
      .map(s => {
        // Un índice editado a mano no puede introducir tiers o tamaños imposibles.
        const tier: DiscordBoostTier =
          Number.isInteger(s.t) && (s.t as number) >= 0 && (s.t as number) <= 3
            ? (s.t as DiscordBoostTier)
            : 0;
        const maxChunkSizeMb =
          typeof s.m === 'number' && Number.isFinite(s.m)
            ? Math.min(500, Math.max(1, s.m))
            : 25;
        const channels = (Array.isArray(s.ch) ? s.ch : []).filter(
          c => Boolean(c) && typeof c.i === 'string' && Boolean(c.i) && typeof c.w === 'string'
        );
        return {
          id: s.i,
          name: s.n,
          color: typeof s.col === 'string' ? s.col : '#5865F2',
          tier,
          maxChunkSizeMb,
          createdAt: typeof s.at === 'number' && Number.isFinite(s.at) ? s.at : Date.now(),
          channels: channels.map(c => ({
            id: c.i,
            name: typeof c.n === 'string' ? c.n : c.i,
            webhookUrl: c.w,
            category: c.c || 'general',
            isSimulated: false,
            status: 'online',
            totalChunksStored: 0,
            totalBytesStored: 0,
          })),
        };
      });
  }

  private static buildIndexPageContents(
    servers: DiscordServer[],
    folders: DisboxFolder[],
    files: DisboxFile[]
  ): Array<{ isRoot: boolean; payload: Omit<IndexTextPayload, 'next'> }> {
    const compactServers = this.toCompactServers(servers);
    const folderMsgIds = folders.map(f => f.discordRecordMessageId).filter((x): x is string => Boolean(x));
    const fileMsgIds = files
      .map(f => f.discordRecordMessageIds?.[0])
      .filter((x): x is string => Boolean(x));

    const headerRoot = `🗂️ **Disbox Índice Maestro** · ${compactServers.length} srv · ${folderMsgIds.length} carpetas · ${fileMsgIds.length} archivos`;
    const headerCont = `🗂️ **Disbox Índice** (pág. cont.)`;

    const serialize = (
      isRoot: boolean,
      sv: CompactServer[],
      fld: string[],
      fil: string[]
    ): string => {
      const payload: IndexTextPayload = {
        t: isRoot ? 'index' : 'index_cont',
        v: 1,
        up: Date.now(),
        sv,
        fld,
        fil,
        next: '12345678901234567890',
      };
      return `${isRoot ? headerRoot : headerCont}\n\`\`\`json\n${JSON.stringify(payload)}\n\`\`\``;
    };

    const pages: Array<{ isRoot: boolean; payload: Omit<IndexTextPayload, 'next'> }> = [];
    let svIdx = 0;
    let fldIdx = 0;
    let filIdx = 0;
    let isFirst = true;

    do {
      const pageSv: CompactServer[] = [];
      const pageFld: string[] = [];
      const pageFil: string[] = [];

      while (svIdx < compactServers.length) {
        const candidate = [...pageSv, compactServers[svIdx]];
        if (serialize(isFirst, candidate, pageFld, pageFil).length <= MAX_DISCORD_MESSAGE_CHARS) {
          pageSv.push(compactServers[svIdx]);
          svIdx++;
        } else if (pageSv.length === 0 && serialize(isFirst, [compactServers[svIdx]], [], []).length > MAX_DISCORD_MESSAGE_CHARS) {
          // Un servidor solo no cabe en un mensaje: incluirlo crearía un mensaje
          // inválido y el bucle no avanzaría. Fallar con un mensaje accionable.
          throw new Error(
            `El servidor "${compactServers[svIdx].n || compactServers[svIdx].i}" es demasiado grande para el índice de Discord ` +
              `(${serialize(isFirst, [compactServers[svIdx]], [], []).length}/${MAX_DISCORD_MESSAGE_CHARS} caracteres). ` +
              `Reduce el número de canales o acorta nombres/URLs de webhook.`
          );
        } else {
          break;
        }
      }

      while (fldIdx < folderMsgIds.length) {
        const candidate = [...pageFld, folderMsgIds[fldIdx]];
        if (serialize(isFirst, pageSv, candidate, pageFil).length <= MAX_DISCORD_MESSAGE_CHARS) {
          pageFld.push(folderMsgIds[fldIdx]);
          fldIdx++;
        } else {
          break;
        }
      }

      while (filIdx < fileMsgIds.length) {
        const candidate = [...pageFil, fileMsgIds[filIdx]];
        if (serialize(isFirst, pageSv, pageFld, candidate).length <= MAX_DISCORD_MESSAGE_CHARS) {
          pageFil.push(fileMsgIds[filIdx]);
          filIdx++;
        } else {
          break;
        }
      }

      pages.push({
        isRoot: isFirst,
        payload: {
          t: isFirst ? 'index' : 'index_cont',
          v: 1,
          up: Date.now(),
          sv: pageSv,
          fld: pageFld,
          fil: pageFil,
        },
      });
      isFirst = false;
    } while (svIdx < compactServers.length || fldIdx < folderMsgIds.length || filIdx < fileMsgIds.length);

    return pages;
  }

  /**
   * Update the permanent Master Index text message in-place via PATCH
   * (or create it if none exists yet).
   */
  static async upsertMasterIndex(
    webhookUrl: string,
    existingIndexMessageId: string | null,
    existingPageMessageIds: string[] = [],
    servers: DiscordServer[],
    folders: DisboxFolder[],
    files: DisboxFile[]
  ): Promise<{ indexMessageId: string; indexPageMessageIds: string[] }> {
    const pages = this.buildIndexPageContents(servers, folders, files);
    const compactServers = this.toCompactServers(servers);
    const headerRoot = `🗂️ **Disbox Índice Maestro** · ${compactServers.length} srv · ${folders.filter(f => f.discordRecordMessageId).length} carpetas · ${files.filter(f => f.discordRecordMessageIds?.[0]).length} archivos`;
    const headerCont = `🗂️ **Disbox Índice** (pág. cont.)`;

    // Post continuation pages tail-to-head. Si la raíz falla, se revierten las
    // páginas nuevas para no dejar un índice huérfano e incoherente.
    const newContPageIds: string[] = [];
    let nextId: string | null = null;

    let rootMessageId = existingIndexMessageId;
    try {
      for (let i = pages.length - 1; i >= 1; i--) {
        const fullPayload: IndexTextPayload = { ...pages[i].payload, next: nextId };
        const text = `${headerCont}\n\`\`\`json\n${JSON.stringify(fullPayload)}\n\`\`\``;
        if (text.length > 2000) {
          throw new Error(
            `La página ${i + 1} del índice maestro supera el límite de Discord (${text.length}/2000 caracteres). Reduce el número de canales o acorta nombres/URLs de webhook.`
          );
        }
        const created = await this.postTextMessage(webhookUrl, text);
        newContPageIds.unshift(created.id);
        nextId = created.id;
      }

      const rootPayload: IndexTextPayload = { ...pages[0].payload, next: nextId };
      const rootText = `${headerRoot}\n\`\`\`json\n${JSON.stringify(rootPayload)}\n\`\`\``;
      if (rootText.length > 2000) {
        throw new Error(
          `El índice maestro supera el límite de Discord (${rootText.length}/2000 caracteres). Reduce el número de canales o acorta nombres/URLs de webhook.`
        );
      }

      if (rootMessageId) {
        const patched = await this.patchTextMessage(webhookUrl, rootMessageId, rootText);
        if (patched.notFound) {
          rootMessageId = (await this.postTextMessage(webhookUrl, rootText)).id;
        }
      } else {
        rootMessageId = (await this.postTextMessage(webhookUrl, rootText)).id;
      }
    } catch (err) {
      for (const pageId of newContPageIds) {
        await this.deleteTextMessage(webhookUrl, pageId).catch(() => undefined);
      }
      throw err;
    }

    // Clean up obsolete old continuation pages
    for (const oldPageId of existingPageMessageIds) {
      if (oldPageId !== rootMessageId && !newContPageIds.includes(oldPageId)) {
        await this.deleteTextMessage(webhookUrl, oldPageId).catch(() => undefined);
      }
    }

    return {
      indexMessageId: rootMessageId,
      indexPageMessageIds: newContPageIds,
    };
  }

  /**
   * Restore the ENTIRE workspace (servers, webhooks, folders, files, chunks)
   * purely from Discord text messages using Webhook URL + Master Index Message ID / Link.
   */
  static async restoreWorkspaceFromIndex(
    webhookUrl: string,
    messageIdOrLink: string,
    onProgress?: (msg: string) => void
  ): Promise<{
    servers: DiscordServer[];
    folders: DisboxFolder[];
    files: DisboxFile[];
    indexMessageId: string;
    indexPageMessageIds: string[];
    warnings: string[];
  }> {
    const cleanUrl = sanitizeWebhookUrl(webhookUrl);
    if (!isRealDiscordWebhookUrl(cleanUrl)) {
      throw new Error('La URL del Webhook de Discord no es válida.');
    }

    const rootMsgId = this.extractMessageId(messageIdOrLink);
    if (!rootMsgId) {
      throw new Error('El ID o enlace del Mensaje Índice no tiene un formato válido.');
    }

    const warnings: string[] = [];
    const collectedServers: CompactServer[] = [];
    const collectedFolderMsgIds: string[] = [];
    const collectedFileMsgIds: string[] = [];
    const indexPageMessageIds: string[] = [];

    // 1. Read Master Index & any continuation pages
    let currentIndexId: string | null = rootMsgId;
    const visitedIndexIds = new Set<string>();

    while (currentIndexId && !visitedIndexIds.has(currentIndexId)) {
      const pageId = currentIndexId;
      const isRootPage = pageId === rootMsgId;
      visitedIndexIds.add(pageId);
      onProgress?.(`Leyendo mensaje índice ${pageId} en Discord...`);

      try {
        const msg = await this.getTextMessage(cleanUrl, pageId);
        const parsed = this.parsePayload<IndexTextPayload>(msg.content);

        // La raíz debe ser 'index': una página 'index_cont' no puede usarse como raíz.
        const validRoot = parsed?.t === 'index';
        const validContinuation = parsed?.t === 'index' || parsed?.t === 'index_cont';
        if (!parsed || (isRootPage ? !validRoot : !validContinuation)) {
          if (isRootPage) {
            throw new Error(`El mensaje ${pageId} no contiene un índice raíz válido de Disbox.`);
          }
          warnings.push(`Página de índice ${pageId} ilegible; se omite y se continúa con lo ya recuperado.`);
          break;
        }

        if (!isRootPage) {
          indexPageMessageIds.push(pageId);
        }

        // Un índice con páginas repetidas (concurrencia o edición manual) no debe
        // duplicar servidores, carpetas ni archivos al restaurar.
        const seenServerIds = new Set(collectedServers.map(s => s?.i).filter(Boolean));
        for (const s of Array.isArray(parsed.sv) ? parsed.sv : []) {
          if (!s || typeof s.i !== 'string' || !s.i || seenServerIds.has(s.i)) continue;
          seenServerIds.add(s.i);
          collectedServers.push(s);
        }
        const seenFolders = new Set(collectedFolderMsgIds);
        for (const id of Array.isArray(parsed.fld) ? parsed.fld : []) {
          if (typeof id !== 'string' || !id || seenFolders.has(id)) continue;
          seenFolders.add(id);
          collectedFolderMsgIds.push(id);
        }
        const seenFiles = new Set(collectedFileMsgIds);
        for (const id of Array.isArray(parsed.fil) ? parsed.fil : []) {
          if (typeof id !== 'string' || !id || seenFiles.has(id)) continue;
          seenFiles.add(id);
          collectedFileMsgIds.push(id);
        }

        currentIndexId = parsed.next || null;
      } catch (err) {
        if (isRootPage) {
          throw err instanceof Error
            ? err
            : new Error(`No se pudo leer el índice ${pageId}: ${String(err)}`);
        }
        warnings.push(
          `No se pudo leer la página de índice ${pageId} (${
            err instanceof Error ? err.message : String(err)
          }); se omite y se continúa.`
        );
        break;
      }
    }

    let servers = this.fromCompactServers(collectedServers);

    // Ensure at least the recovery webhook itself exists in servers if none were serialized
    if (servers.length === 0) {
      servers = [
        {
          id: 'srv_restored_primary',
          name: 'Servidor Discord Restaurado',
          color: '#5865F2',
          tier: 0,
          maxChunkSizeMb: 25,
          createdAt: Date.now(),
          channels: [
            {
              id: 'chn_restored_primary',
              name: 'almacen-disbox',
              webhookUrl: cleanUrl,
              category: 'general',
              isSimulated: false,
              status: 'online',
              totalChunksStored: 0,
              totalBytesStored: 0,
            },
          ],
        },
      ];
    }

    // Build lookup map for restoring serverName, channelName, and webhookUrl onto chunks
    const serverLookup = new Map<
      string,
      {
        serverName: string;
        channels: Map<string, { channelName: string; webhookUrl: string }>;
      }
    >();

    for (const srv of servers) {
      const chMap = new Map<string, { channelName: string; webhookUrl: string }>();
      for (const ch of srv.channels) {
        chMap.set(ch.id, { channelName: ch.name, webhookUrl: ch.webhookUrl });
      }
      serverLookup.set(srv.id, { serverName: srv.name, channels: chMap });
    }

    // 2. Read all Folder text messages
    const folders: DisboxFolder[] = [];
    const seenFolderIds = new Set<string>();
    for (let i = 0; i < collectedFolderMsgIds.length; i++) {
      const fMsgId = collectedFolderMsgIds[i];
      onProgress?.(`Recuperando carpeta ${i + 1}/${collectedFolderMsgIds.length}...`);
      try {
        const msg = await this.getTextMessage(cleanUrl, fMsgId);
        const parsed = this.parsePayload<FolderTextPayload>(msg.content);
        if (
          parsed &&
          parsed.t === 'folder' &&
          typeof parsed.id === 'string' &&
          parsed.id &&
          typeof parsed.n === 'string'
        ) {
          if (seenFolderIds.has(parsed.id)) {
            warnings.push(`Carpeta duplicada ${parsed.id} (${fMsgId}); se omite.`);
            continue;
          }
          seenFolderIds.add(parsed.id);
          folders.push({
            id: parsed.id,
            name: parsed.n,
            parentId: typeof parsed.p === 'string' && parsed.p ? parsed.p : null,
            color: typeof parsed.c === 'string' ? parsed.c : undefined,
            createdAt: typeof parsed.at === 'number' && Number.isFinite(parsed.at) ? parsed.at : Date.now(),
            deletedAt: typeof parsed.del === 'number' && Number.isFinite(parsed.del) ? parsed.del : null,
            previousParentId: typeof parsed.pp === 'string' ? parsed.pp : null,
            discordRecordMessageId: fMsgId,
          });
        } else {
          warnings.push(`Mensaje de carpeta ${fMsgId} ilegible o con campos no válidos.`);
        }
      } catch {
        warnings.push(`No se pudo leer la carpeta ${fMsgId} (posiblemente eliminada en Discord).`);
      }
    }

    // 3. Read all File text messages (+ chained continuation pages)
    const files: DisboxFile[] = [];
    const seenFileIds = new Set<string>();
    for (let i = 0; i < collectedFileMsgIds.length; i++) {
      const filePrimaryMsgId = collectedFileMsgIds[i];
      onProgress?.(`Recuperando archivo ${i + 1}/${collectedFileMsgIds.length}...`);
      try {
        const msg = await this.getTextMessage(cleanUrl, filePrimaryMsgId);
        const parsed = this.parsePayload<FileTextPayload>(msg.content);
        if (!parsed || parsed.t !== 'file') {
          warnings.push(`Mensaje de archivo ${filePrimaryMsgId} no válido.`);
          continue;
        }
        // Campos básicos del manifiesto: sin validarlos, un "sz" como cadena hace
        // que el reensamblado compare `100 !== "100"` y falle siempre.
        if (
          typeof parsed.id !== 'string' ||
          !parsed.id ||
          typeof parsed.n !== 'string' ||
          typeof parsed.sz !== 'number' ||
          !Number.isFinite(parsed.sz) ||
          parsed.sz < 0
        ) {
          warnings.push(`Ficha ${filePrimaryMsgId} con identificador o tamaño no válido; se omite.`);
          continue;
        }
        if (seenFileIds.has(parsed.id)) {
          warnings.push(`Archivo duplicado ${parsed.id} (${filePrimaryMsgId}); se omite.`);
          continue;
        }
        const createdAt =
          typeof parsed.at === 'number' && Number.isFinite(parsed.at) ? parsed.at : Date.now();
        const updatedAt =
          typeof parsed.up === 'number' && Number.isFinite(parsed.up) ? parsed.up : createdAt;
        const folderId = typeof parsed.f === 'string' && parsed.f ? parsed.f : null;

        const recordIds = [filePrimaryMsgId];
        const allTuples: unknown[] = Array.isArray(parsed.c) ? [...parsed.c] : [];
        const allMirrorTuples: unknown[] = Array.isArray(parsed.mc) ? [...parsed.mc] : [];

        let nextContId = parsed.next;
        const visitedCont = new Set<string>([filePrimaryMsgId]);
        while (nextContId && !visitedCont.has(nextContId)) {
          const contId = nextContId;
          visitedCont.add(contId);
          try {
            const contMsg = await this.getTextMessage(cleanUrl, contId);
            const contParsed = this.parsePayload<FileContPayload>(contMsg.content);
            if (!contParsed || contParsed.t !== 'file_cont') {
              warnings.push(
                `Continuación ${contId} del archivo ${filePrimaryMsgId} ilegible; se conservan las partes ya leídas.`
              );
              break;
            }
            if (typeof contParsed.fid !== 'string' || contParsed.fid !== parsed.id) {
              warnings.push(
                `Continuación ${contId} no pertenece al archivo ${parsed.id}; se omite para evitar mezclar particiones.`
              );
              break;
            }
            recordIds.push(contId);
            if (Array.isArray(contParsed.c)) allTuples.push(...contParsed.c);
            if (Array.isArray(contParsed.mc)) allMirrorTuples.push(...contParsed.mc);
            nextContId = contParsed.next;
          } catch (err) {
            warnings.push(
              `No se pudo leer la continuación ${contId} del archivo ${filePrimaryMsgId} (${
                err instanceof Error ? err.message : String(err)
              }); se conservan las partes ya leídas.`
            );
            break;
          }
        }

        const chunks: FileChunk[] = [];
        const seenChunkIndexes = new Set<number>();
        for (const tuple of allTuples) {
          const chunk = this.fromCompactChunk(tuple, serverLookup, parsed.id);
          if (!chunk) {
            warnings.push(`Partición mal formada en el archivo ${filePrimaryMsgId}; se omite.`);
            continue;
          }
          if (seenChunkIndexes.has(chunk.chunkIndex)) {
            warnings.push(`Partición #${chunk.chunkIndex + 1} duplicada en ${filePrimaryMsgId}; se omite.`);
            continue;
          }
          seenChunkIndexes.add(chunk.chunkIndex);
          chunks.push(chunk);
        }

        const mirrorChunks: FileChunk[] = [];
        const seenMirrorKeys = new Set<string>();
        for (const tuple of allMirrorTuples) {
          const mirror = this.fromCompactChunk(tuple, serverLookup, parsed.id);
          if (!mirror) {
            warnings.push(`Espejo mal formado en el archivo ${filePrimaryMsgId}; se omite.`);
            continue;
          }
          const mirrorKey = [
            mirror.chunkIndex,
            mirror.serverId,
            mirror.channelId,
            mirror.discordMessageId || '',
            mirror.discordAttachmentUrl || '',
          ].join(':');
          if (seenMirrorKeys.has(mirrorKey)) {
            warnings.push(`Espejo duplicado de la partición #${mirror.chunkIndex + 1} en ${filePrimaryMsgId}; se omite.`);
            continue;
          }
          seenMirrorKeys.add(mirrorKey);
          mirrorChunks.push(mirror);
        }

        // Tally chunk counts onto servers (primarias y espejos)
        for (const c of [...chunks, ...mirrorChunks]) {
          const srv = servers.find(s => s.id === c.serverId);
          const chn = srv?.channels.find(ch => ch.id === c.channelId);
          if (chn) {
            chn.totalChunksStored = (chn.totalChunksStored || 0) + 1;
            chn.totalBytesStored = (chn.totalBytesStored || 0) + c.sizeBytes;
          }
        }

        seenFileIds.add(parsed.id);
        files.push({
          id: parsed.id,
          name: parsed.n,
          size: parsed.sz,
          mimeType: typeof parsed.mt === 'string' ? parsed.mt : 'application/octet-stream',
          extension: typeof parsed.ext === 'string' ? parsed.ext : '',
          folderId,
          createdAt,
          updatedAt,
          isEncrypted: Boolean(parsed.enc) || Boolean(parsed.iv || parsed.salt),
          encryptionIv: typeof parsed.iv === 'string' ? parsed.iv : undefined,
          encryptionSaltHex: typeof parsed.salt === 'string' ? parsed.salt : undefined,
          chunks,
          ...(mirrorChunks.length > 0 ? { mirrorChunks } : {}),
          // Un tag no cadena revienta los filtros de la UI (`tag.includes`).
          // Las etiquetas por extensión ya no se crean ni se restauran.
          tags: stripAutomaticTags(
            Array.isArray(parsed.tags)
              ? parsed.tags.filter((tag): tag is string => typeof tag === 'string')
              : [],
            parsed.n
          ),
          description: parsed.desc,
          isStarred: Boolean(parsed.star),
          lastOpenedAt: typeof parsed.lo === 'number' && Number.isFinite(parsed.lo) ? parsed.lo : 0,
          deletedAt: typeof parsed.del === 'number' && Number.isFinite(parsed.del) ? parsed.del : null,
          previousFolderId: typeof parsed.pf === 'string' ? parsed.pf : null,
          origin: parsed.org === 'doc' || parsed.org === 'sheet' ? parsed.org : 'upload',
          discordRecordMessageIds: recordIds,
        });
      } catch {
        warnings.push(`No se pudo leer el archivo ${filePrimaryMsgId} desde Discord.`);
      }
    }

    return {
      servers,
      folders,
      files,
      indexMessageId: rootMsgId,
      indexPageMessageIds,
      warnings,
    };
  }
}
