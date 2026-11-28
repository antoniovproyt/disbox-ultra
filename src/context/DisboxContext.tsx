import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ActivityItem,
  BackupFileEntry,
  BackupHashEntry,
  BackupHistoryEntry,
  BackupJobDefinition,
  BackupProgress,
  BackupResult,
  BackupRuntimeEntry,
  DriveView,
  DiscordBoostTier,
  DiscordChannel,
  DiscordServer,
  DiscordSyncState,
  DisboxFile,
  DisboxFolder,
  DisboxSettings,
  FileChunk,
  UploadProgress,
  UserAccount,
  ViewMode,
} from '../types/disbox';
import {
  isRealDiscordWebhookUrl,
  sanitizeWebhookUrl,
  StorageEngine,
  subscribeWebhookRateLimits,
} from '../services/storageEngine';
import { DiscordSyncService } from '../services/discordSync';
import { emitBackupCommand } from '../services/backupCommands';
import { calculateSha256 } from '../utils/crypto';
import { isInternalBackupTag, stripAutomaticTags } from '../utils/tags';
import { astraAccount, AstraCloudSave, AstraSession, AstraWorkspace, buildCloudSave } from '../services/astraDriveAccount';
import { ConfirmModal } from '../components/Common/ConfirmModal';

export interface ConfirmDialogState {
  isOpen: boolean;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void;
  isDestructive?: boolean;
}

/** Entrada aditiva para crear un trabajo: el handle web nunca se persiste. */
export interface BackupJobDraft {
  /** Opcional: permite que la UI y el contexto compartan el mismo identificador. */
  id?: string;
  name: string;
  sourceKind: BackupJobDefinition['sourceKind'];
  nativePath?: string | null;
  needsReselect?: boolean;
  targetFolderId?: string | null;
  targetFolderName?: string;
  intervalMinutes?: number;
  paused?: boolean;
  retentionCopies?: number;
  chunkSizeMb?: number;
  excludePatterns?: string[];
  maxFileBytes?: number;
}

interface DisboxContextType {
  account: UserAccount;
  updateAccount: (partial: Partial<UserAccount>) => void;
  astraSession: AstraSession | null;
  astraSyncing: boolean;
  astraSyncError: string | null;
  astraLastSyncAt: number | null;
  registerAstra: (email: string, username: string, pin: string) => Promise<void>;
  loginAstra: (identifier: string, pin: string) => Promise<void>;
  logoutAstra: () => Promise<void>;
  deleteAstraAccount: (pin: string) => Promise<void>;
  syncAstra: () => Promise<void>;
  restoreAstraRecovery: (options?: { overwrite?: boolean }) => Promise<{
    ok: boolean;
    restored: {
      indexMessageId: boolean;
      indexPages: number;
      primaryWebhookUrl: boolean;
      files: number;
      folders: number;
      activities: number;
      source: 'cloud' | 'discord' | null;
    };
    error?: string;
  }>;
  applyAstraCloudSave: (
    save: AstraCloudSave,
    options?: { forceWorkspace?: boolean }
  ) => void;
  servers: DiscordServer[];
  activeServerId: string | 'all';
  setActiveServerId: (id: string | 'all') => void;
  folders: DisboxFolder[];
  files: DisboxFile[];
  currentFolderId: string | null;
  setCurrentFolderId: (id: string | null) => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  categoryFilter: string;
  setCategoryFilter: (cat: string) => void;
  selectedTagFilter: string | null;
  setSelectedTagFilter: (tag: string | null) => void;
  viewMode: ViewMode;
  setViewMode: (mode: ViewMode) => void;
  driveView: DriveView;
  setDriveView: (view: DriveView) => void;
  sortBy: 'name' | 'date' | 'size' | 'chunks';
  setSortBy: (sort: 'name' | 'date' | 'size' | 'chunks') => void;
  sortOrder: 'asc' | 'desc';
  setSortOrder: (order: 'asc' | 'desc') => void;
  settings: DisboxSettings;
  updateSettings: (partial: Partial<DisboxSettings>) => void;
  uploadQueue: UploadProgress[];
  clearCompletedUploads: () => void;
  isUploading: boolean;

  // Modals & Sheets
  isUploadModalOpen: boolean;
  setIsUploadModalOpen: (open: boolean) => void;
  isServerModalOpen: boolean;
  setIsServerModalOpen: (open: boolean) => void;
  isSettingsModalOpen: boolean;
  setIsSettingsModalOpen: (open: boolean) => void;
  isHelpModalOpen: boolean;
  setIsHelpModalOpen: (open: boolean) => void;
  isTutorialOpen: boolean;
  setIsTutorialOpen: (open: boolean) => void;
  isSyncModalOpen: boolean;
  setIsSyncModalOpen: (open: boolean) => void;
  previewFile: DisboxFile | null;
  setPreviewFile: (file: DisboxFile | null) => void;
  editorFile: DisboxFile | null;
  setEditorFile: (file: DisboxFile | null) => void;
  editorKind: 'doc' | 'sheet' | null;
  setEditorKind: (kind: 'doc' | 'sheet' | null) => void;
  nowPlaying: DisboxFile | null;
  setNowPlaying: (file: DisboxFile | null) => void;
  chunkMapFile: DisboxFile | null;
  setChunkMapFile: (file: DisboxFile | null) => void;
  shareFile: DisboxFile | null;
  setShareFile: (file: DisboxFile | null) => void;
  movingFile: DisboxFile | null;
  setMovingFile: (file: DisboxFile | null) => void;
  isFolderModalOpen: boolean;
  setIsFolderModalOpen: (open: boolean) => void;
  editingFolder: DisboxFolder | null;
  setEditingFolder: (folder: DisboxFolder | null) => void;
  isDesktopModalOpen: boolean;
  setIsDesktopModalOpen: (open: boolean) => void;
  isBackupModalOpen: boolean;
  setIsBackupModalOpen: (open: boolean) => void;
  /** V3: el asistente se abre en modo «carpeta» o «dispositivo». */
  backupModalMode: 'folder' | 'device';
  setBackupModalMode: (mode: 'folder' | 'device') => void;

  // Selection
  selectedFileIds: string[];
  setSelectedFileIds: (ids: string[]) => void;

  // In-app confirm modal (avoids window.confirm iframe bug)
  requestConfirm: (options: Omit<ConfirmDialogState, 'isOpen'>) => void;
  isConfirmModalOpen: boolean;

  // Discord Text-Message Sync & Recovery
  discordSyncState: DiscordSyncState;
  getPrimaryRealWebhookUrl: () => string | null;
  initializeDiscordSync: (webhookUrl: string, serverList?: DiscordServer[]) => Promise<{ ok: boolean; indexMessageId?: string; error?: string }>;
  syncAllToDiscord: () => Promise<{ ok: boolean; indexMessageId?: string; error?: string }>;
  restoreFromDiscordIndex: (
    webhookUrl: string,
    messageIdOrLink: string,
    onProgress?: (msg: string) => void
  ) => Promise<{ ok: boolean; filesCount?: number; foldersCount?: number; warnings?: string[]; error?: string }>;
  refreshFileChunkUrls: (fileId: string, updatedChunks: FileChunk[]) => void;

  // Server & Channel Actions
  addServer: (server: Omit<DiscordServer, 'id' | 'createdAt'>) => DiscordServer;
  updateServer: (server: DiscordServer) => void;
  deleteServer: (serverId: string) => void;
  addChannel: (serverId: string, channel: Omit<DiscordChannel, 'id' | 'totalChunksStored' | 'totalBytesStored'>) => void;
  updateChannel: (serverId: string, channel: DiscordChannel) => void;
  deleteChannel: (serverId: string, channelId: string) => void;
  testChannelWebhook: (serverId: string, channelId: string) => Promise<boolean>;
  checkAllChannelsHealth: (serverId?: string) => Promise<void>;
  clearChannelWarnings: (serverId: string, channelId: string) => void;
  isCheckingHealth: boolean;
  checkingChannelIds: string[];

  // Folder Actions
  createFolder: (name: string, color?: string, parentId?: string | null) => DisboxFolder;
  updateFolder: (folderId: string, updates: Partial<DisboxFolder>) => void;
  renameFolder: (folderId: string, newName: string) => void;
  deleteFolder: (folderId: string) => void;
  trashFolder: (folderId: string) => void;
  restoreFolder: (folderId: string) => void;
  deleteFolderForever: (folderId: string) => Promise<void>;

  // File Actions
  uploadFileList: (
    files: File[],
    customChunkSize?: number,
    preferredServerId?: string,
    folderOverride?: string | null
  ) => Promise<{ succeeded: number; failed: number; errors: string[]; uploadedFiles?: DisboxFile[] }>;
  syncFolderBackup: (
    entries: BackupFileEntry[],
    rootFolderId: string | null,
    options?: {
      chunkSizeMb?: number;
      signal?: AbortSignal;
      onProgress?: (progress: BackupProgress) => void;
      excludePatterns?: string[];
      hashCache?: Record<string, BackupHashEntry>;
      /** Escribe además un manifiesto verificable en la carpeta destino. */
      jobId?: string;
      writeManifest?: boolean;
    }
  ) => Promise<BackupResult>;
  /** Definiciones persistidas (por cuenta) de trabajos de backup. */
  backupJobs: BackupJobDefinition[];
  createBackupJob: (input: BackupJobDraft) => BackupJobDefinition;
  updateBackupJob: (id: string, patch: Partial<BackupJobDefinition>) => BackupJobDefinition | null;
  deleteBackupJob: (id: string) => void;
  /** Un trabajo web necesita volver a elegir la carpeta: el handle no es serializable. */
  isBackupJobRunnable: (job: BackupJobDefinition) => boolean;
  /** Ejecución en curso publicada por el motor; la sección Copias la consume. */
  backupRuntime: Record<string, BackupRuntimeEntry>;
  setBackupRuntimeEntry: (jobId: string, patch: Partial<BackupRuntimeEntry> | null) => void;
  /** La sección Copias ordena al motor (que posee los handles/File) que ejecute o cancele. */
  requestBackupRun: (jobId: string) => void;
  requestBackupCancel: (jobId: string) => void;
  downloadFile: (file: DisboxFile) => Promise<void>;
  deleteFile: (fileId: string) => Promise<void>;
  deleteFiles: (fileIds: string[]) => Promise<void>;
  trashFile: (fileId: string) => void;
  trashFiles: (ids: string[]) => void;
  restoreFile: (id: string) => void;
  restoreFiles: (ids: string[]) => void;
  deleteFileForever: (id: string) => Promise<void>;
  deleteFilesForever: (ids: string[]) => Promise<void>;
  emptyTrash: () => Promise<void>;
  toggleStar: (id: string) => void;
  markFileOpened: (id: string) => void;
  saveTextFile: (name: string, content: string, mimeType: string, folderId?: string | null, replaceFileId?: string) => Promise<{ ok: boolean; error?: string; fileId?: string }>;
  readTextFile: (file: DisboxFile) => Promise<string>;
  renameFile: (fileId: string, newName: string) => void;
  moveFile: (fileId: string, newFolderId: string | null) => void;
  addTagToFile: (fileId: string, tag: string) => void;
  setTagsOnFile: (fileId: string, tags: string[]) => void;
  removeTagFromFile: (fileId: string, tag: string) => void;
  clearAllFiles: () => Promise<void>;
  clearDemoData: () => Promise<void>;
  exportManifestJson: () => void;
  importManifestJson: (json: string) => void;

  // Activity History
  activities: ActivityItem[];
  logActivity: (item: Omit<ActivityItem, 'id' | 'timestamp'>) => void;
  clearActivities: () => void;
  isActivityModalOpen: boolean;
  setIsActivityModalOpen: (open: boolean) => void;

  // Metrics
  totalBytesStored: number;
  totalChunksStored: number;
  totalFilesCount: number;
  allUniqueTags: string[];
}

const DisboxContext = createContext<DisboxContextType | null>(null);

const STORAGE_KEYS = {
  ACCOUNT: 'astra_account_v1',
  SERVERS: 'disbox_servers_v2',
  FOLDERS: 'disbox_folders_v2',
  FILES: 'disbox_files_v2',
  SETTINGS: 'disbox_settings_v2',
  ACTIVITIES: 'disbox_activities_v2',
  SYNC_STATE: 'disbox_sync_state_v2',
  WORKSPACE_REVISION: 'astra_workspace_revision_v1',
  VIEW_MODE: 'disbox_view_mode_v1',
};

// El reloj del workspace es por cuenta: cambiar de cuenta no debe arrastrar la revisión anterior.
const revisionStorageKey = (accountId?: string | null) =>
  accountId ? `${STORAGE_KEYS.WORKSPACE_REVISION}:${accountId}` : STORAGE_KEYS.WORKSPACE_REVISION;

const readWorkspaceRevision = (accountId?: string | null): number => {
  try {
    const saved = Number(localStorage.getItem(revisionStorageKey(accountId)));
    return Number.isFinite(saved) && saved > 0 ? saved : 0;
  } catch {
    return 0;
  }
};

const writeWorkspaceRevision = (accountId: string | null | undefined, value: number) => {
  safeStorageSet(revisionStorageKey(accountId), String(value));
};

/** Toda escritura en localStorage debe ser tolerante a modo privado / cuota agotada. */
const safeStorageSet = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch (err) {
    console.warn(`No se pudo guardar "${key}" en localStorage:`, err);
  }
};

const safeStorageRemove = (key: string) => {
  try {
    localStorage.removeItem(key);
  } catch (err) {
    console.warn(`No se pudo borrar "${key}" de localStorage:`, err);
  }
};

/* Definiciones de backup: localStorage por cuenta, sin File ni handles. */
const BACKUP_JOBS_KEY = 'astra_backup_jobs_v1';
const backupAccountKey = (accountId?: string | null) => accountId || 'local';
const isBackupRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const normalizeBackupHashCache = (value: unknown): Record<string, BackupHashEntry> => {
  const result: Record<string, BackupHashEntry> = {};
  if (!isBackupRecord(value)) return result;
  for (const [key, entry] of Object.entries(value)) {
    if (!isBackupRecord(entry)) continue;
    const size = finiteNumber(entry.size);
    const lastModified = finiteNumber(entry.lastModified);
    if (size === null || size < 0 || lastModified === null || typeof entry.hash !== 'string') continue;
    result[key] = { size, lastModified, hash: entry.hash };
  }
  return result;
};

const normalizeBackupHistory = (value: unknown): BackupHistoryEntry[] => {
  if (!Array.isArray(value)) return [];
  return value.flatMap(entry => {
    if (!isBackupRecord(entry)) return [];
    const startedAt = finiteNumber(entry.startedAt);
    const finishedAt = finiteNumber(entry.finishedAt);
    if (typeof entry.id !== 'string' || typeof entry.jobId !== 'string') return [];
    if (startedAt === null || finishedAt === null) return [];
    const status = entry.status;
    if (status !== 'ok' && status !== 'partial' && status !== 'error' && status !== 'cancelled') return [];
    return [{
      id: entry.id,
      jobId: entry.jobId,
      startedAt,
      finishedAt,
      status,
      uploaded: finiteNumber(entry.uploaded) ?? 0,
      updated: finiteNumber(entry.updated) ?? 0,
      skipped: finiteNumber(entry.skipped) ?? 0,
      errors: finiteNumber(entry.errors) ?? 0,
      bytesUploaded: finiteNumber(entry.bytesUploaded) ?? 0,
      ...(typeof entry.manifestId === 'string' ? { manifestId: entry.manifestId } : {}),
    }];
  });
};

const normalizeBackupJobDefinition = (value: unknown): BackupJobDefinition | null => {
  if (!isBackupRecord(value)) return null;
  if (typeof value.id !== 'string' || typeof value.name !== 'string') return null;
  const sourceKind = value.sourceKind;
  if (
    sourceKind !== 'web-handle' &&
    sourceKind !== 'native-path' &&
    sourceKind !== 'input-files' &&
    sourceKind !== 'device'
  ) return null;
  const intervalMinutes = finiteNumber(value.intervalMinutes);
  if (intervalMinutes === null || intervalMinutes <= 0) return null;
  return {
    id: value.id,
    name: value.name,
    sourceKind,
    ...(typeof value.nativePath === 'string' ? { nativePath: value.nativePath } : {}),
    ...(typeof value.needsReselect === 'boolean' ? { needsReselect: value.needsReselect } : {}),
    targetFolderId: typeof value.targetFolderId === 'string' ? value.targetFolderId : null,
    ...(typeof value.targetFolderName === 'string' ? { targetFolderName: value.targetFolderName } : {}),
    intervalMinutes,
    paused: value.paused === true,
    ...(typeof value.retentionCopies === 'number' && Number.isFinite(value.retentionCopies)
      ? { retentionCopies: Math.max(1, Math.min(20, Math.trunc(value.retentionCopies))) }
      : {}),
    ...(typeof value.chunkSizeMb === 'number' ? { chunkSizeMb: value.chunkSizeMb } : {}),
    ...(Array.isArray(value.excludePatterns)
      ? { excludePatterns: value.excludePatterns.filter((pattern): pattern is string => typeof pattern === 'string') }
      : {}),
    ...(typeof value.maxFileBytes === 'number' ? { maxFileBytes: value.maxFileBytes } : {}),
    lastRunAt: finiteNumber(value.lastRunAt),
    nextRunAt: finiteNumber(value.nextRunAt) ?? undefined,
    ...(typeof value.lastSummary === 'string' ? { lastSummary: value.lastSummary } : {}),
    ...(typeof value.error === 'string' ? { error: value.error } : {}),
    history: normalizeBackupHistory(value.history),
    hashCache: normalizeBackupHashCache(value.hashCache),
  };
};

const readAllBackupJobs = (): Record<string, BackupJobDefinition[]> => {
  try {
    const raw = localStorage.getItem(BACKUP_JOBS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!isBackupRecord(parsed)) return {};
    const result: Record<string, BackupJobDefinition[]> = {};
    for (const [accountId, jobs] of Object.entries(parsed)) {
      if (!Array.isArray(jobs)) continue;
      result[accountId] = jobs
        .map(normalizeBackupJobDefinition)
        .filter((job): job is BackupJobDefinition => Boolean(job));
    }
    return result;
  } catch {
    return {};
  }
};

const readBackupJobsFor = (accountId?: string | null): BackupJobDefinition[] =>
  readAllBackupJobs()[backupAccountKey(accountId)] || [];

/**
 * localStorage tiene ~5 MB: una copia del dispositivo con cientos de miles de
 * archivos no cabe. Se conservan los hashes y manifiestos más recientes; el
 * catálogo real sigue en Astra y la restauración no depende de estos datos.
 */
const compactBackupJob = (job: BackupJobDefinition): BackupJobDefinition => {
  const hashes = Object.entries(job.hashCache || {});
  const hashCache =
    hashes.length > 5000 ? Object.fromEntries(hashes.slice(-5000)) : job.hashCache;
  const history = (job.history || []).map(entry => ({
    ...entry,
    manifest: (entry.manifest || []).slice(-2000),
  }));
  return { ...job, ...(hashCache ? { hashCache } : {}), history };
};

const writeBackupJobsFor = (accountId: string | null | undefined, jobs: BackupJobDefinition[]) => {
  const all = readAllBackupJobs();
  all[backupAccountKey(accountId)] = jobs.map(compactBackupJob);
  safeStorageSet(BACKUP_JOBS_KEY, JSON.stringify(all));
};

/** Un cero remoto es un dato válido: no se puede descartar con `||`. */
const finiteNumber = (value: unknown): number | null => {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

/** Serialización estable (claves ordenadas) para comparar estado sin depender del orden. */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(item => stableStringify(item)).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map(key => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(',')}}`;
}

const sameContent = (a: unknown, b: unknown): boolean => stableStringify(a) === stableStringify(b);

const DEFAULT_SETTINGS: DisboxSettings = {
  theme: 'discord',
  colorMode: 'dark',
  strategy: {
    mode: 'single_server',
    redundancyFactor: 1,
    defaultChunkSizeMb: 8,
    autoEncrypt: false,
  },
  defaultChunkSizeMb: 8,
  concurrencyLimit: 2,
  encryptionEnabledByDefault: false,
  offlineSimulatorEnabled: true,
};

const DEFAULT_SYNC_STATE: DiscordSyncState = {
  indexMessageId: null,
  indexPageMessageIds: [],
  primaryWebhookUrl: null,
  status: 'unconfigured',
  lastSyncedAt: null,
  lastError: null,
  syncedFilesCount: 0,
  syncedFoldersCount: 0,
};

const DEFAULT_ACCOUNT: UserAccount = {
  displayName: 'Mi cuenta',
  handle: '',
  avatar: '🛰️',
  bio: '',
  createdAt: Date.now(),
  updatedAt: Date.now(),
};

/* ---------- Normalización de manifiestos importados ---------- */
const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const asString = (value: unknown, fallback = ''): string =>
  typeof value === 'string' ? value : fallback;

const asFinite = (value: unknown, fallback = 0): number => finiteNumber(value) ?? fallback;

const ACTIVITY_TYPES: ActivityItem['type'][] = [
  'upload', 'delete', 'trash', 'restore', 'star', 'edit', 'rename', 'move', 'tag',
  'folder_create', 'folder_delete', 'sync', 'empty_trash',
];

const normalizeTags = (value: unknown): string[] =>
  Array.isArray(value)
    ? value
        .filter((tag): tag is string => typeof tag === 'string' && Boolean(tag.trim()))
        .map(tag => tag.trim())
    : [];

const normalizeChunks = (value: unknown): FileChunk[] => {
  if (!Array.isArray(value)) return [];
  const chunks: FileChunk[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const chunkIndex = finiteNumber(item.chunkIndex);
    if (chunkIndex === null) continue;
    const chunk: FileChunk = {
      chunkIndex,
      totalChunks: Math.max(1, asFinite(item.totalChunks, 1)),
      byteStart: asFinite(item.byteStart),
      byteEnd: asFinite(item.byteEnd),
      sizeBytes: Math.max(0, asFinite(item.sizeBytes)),
      hashSha256: asString(item.hashSha256),
      serverId: asString(item.serverId),
      serverName: asString(item.serverName),
      channelId: asString(item.channelId),
      channelName: asString(item.channelName),
      status: item.status === 'missing' || item.status === 'corrupt' ? item.status : 'stored',
    };
    if (isDiscordMessageId(item.discordMessageId)) chunk.discordMessageId = item.discordMessageId;
    if (typeof item.discordAttachmentUrl === 'string') chunk.discordAttachmentUrl = item.discordAttachmentUrl;
    if (typeof item.webhookUrl === 'string') chunk.webhookUrl = item.webhookUrl;
    if (typeof item.simulatedDataKey === 'string') chunk.simulatedDataKey = item.simulatedDataKey;
    chunks.push(chunk);
  }
  return chunks;
};

const normalizeFile = (value: unknown): DisboxFile | null => {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id || typeof value.name !== 'string') {
    return null;
  }
  const file: DisboxFile = {
    id: value.id,
    name: value.name,
    size: Math.max(0, asFinite(value.size)),
    mimeType: asString(value.mimeType, 'application/octet-stream'),
    extension: asString(value.extension),
    folderId: typeof value.folderId === 'string' ? value.folderId : null,
    createdAt: asFinite(value.createdAt),
    updatedAt: asFinite(value.updatedAt),
    isEncrypted: value.isEncrypted === true,
    chunks: normalizeChunks(value.chunks),
    tags: stripAutomaticTags(normalizeTags(value.tags), value.name),
  };
  if (typeof value.description === 'string') file.description = value.description;
  if (Array.isArray(value.discordRecordMessageIds)) {
    file.discordRecordMessageIds = value.discordRecordMessageIds.filter(isDiscordMessageId);
  }
  if (typeof value.isStarred === 'boolean') file.isStarred = value.isStarred;
  if (finiteNumber(value.lastOpenedAt) !== null) file.lastOpenedAt = asFinite(value.lastOpenedAt);
  if (finiteNumber(value.deletedAt) !== null) file.deletedAt = asFinite(value.deletedAt);
  if (typeof value.previousFolderId === 'string') file.previousFolderId = value.previousFolderId;
  if (value.origin === 'upload' || value.origin === 'doc' || value.origin === 'sheet') {
    file.origin = value.origin;
  }
  // Metadatos añadidos por ST-13/ST-17: sin ellos el manifiesto importado
  // pierde la insignia y la información necesaria para derivar la clave.
  if (typeof value.encryptionIv === 'string') file.encryptionIv = value.encryptionIv;
  if (typeof value.encryptionSaltHex === 'string') file.encryptionSaltHex = value.encryptionSaltHex;
  return file;
};

const normalizeFolder = (value: unknown): DisboxFolder | null => {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id || typeof value.name !== 'string') {
    return null;
  }
  const folder: DisboxFolder = {
    id: value.id,
    name: value.name,
    parentId: typeof value.parentId === 'string' ? value.parentId : null,
    createdAt: asFinite(value.createdAt),
  };
  if (typeof value.color === 'string') folder.color = value.color;
  if (isDiscordMessageId(value.discordRecordMessageId)) folder.discordRecordMessageId = value.discordRecordMessageId;
  if (finiteNumber(value.deletedAt) !== null) folder.deletedAt = asFinite(value.deletedAt);
  if (typeof value.previousParentId === 'string') folder.previousParentId = value.previousParentId;
  return folder;
};

const normalizeChannel = (value: unknown): DiscordChannel | null => {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id || typeof value.name !== 'string') {
    return null;
  }
  const categories: DiscordChannel['category'][] = ['general', 'media', 'archives', 'documents', 'encrypted'];
  const statuses: DiscordChannel['status'][] = ['online', 'untested', 'error'];
  const channel: DiscordChannel = {
    id: value.id,
    name: value.name,
    webhookUrl: asString(value.webhookUrl),
    category: categories.includes(value.category as DiscordChannel['category'])
      ? value.category as DiscordChannel['category']
      : 'general',
    isSimulated: value.isSimulated === true,
    status: statuses.includes(value.status as DiscordChannel['status'])
      ? value.status as DiscordChannel['status']
      : 'untested',
    totalChunksStored: Math.max(0, asFinite(value.totalChunksStored)),
    totalBytesStored: Math.max(0, asFinite(value.totalBytesStored)),
  };
  if (finiteNumber(value.lastPingMs) !== null) channel.lastPingMs = asFinite(value.lastPingMs);
  if (finiteNumber(value.lastCheckedAt) !== null) channel.lastCheckedAt = asFinite(value.lastCheckedAt);
  if (typeof value.lastError === 'string') channel.lastError = value.lastError;
  if (finiteNumber(value.rateLimitHits) !== null) channel.rateLimitHits = asFinite(value.rateLimitHits);
  if (finiteNumber(value.lastRateLimitAt) !== null) channel.lastRateLimitAt = asFinite(value.lastRateLimitAt);
  if (finiteNumber(value.lastRetryAfterMs) !== null) channel.lastRetryAfterMs = asFinite(value.lastRetryAfterMs);
  if (finiteNumber(value.rateLimitRemaining) !== null) channel.rateLimitRemaining = asFinite(value.rateLimitRemaining);
  if (finiteNumber(value.rateLimitLimit) !== null) channel.rateLimitLimit = asFinite(value.rateLimitLimit);
  return channel;
};

const normalizeServer = (value: unknown): DiscordServer | null => {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id || typeof value.name !== 'string') {
    return null;
  }
  const tier = Math.max(0, Math.min(3, Math.trunc(asFinite(value.tier)))) as DiscordBoostTier;
  const channels = Array.isArray(value.channels)
    ? value.channels.map(normalizeChannel).filter((c): c is DiscordChannel => Boolean(c))
    : [];
  const server: DiscordServer = {
    id: value.id,
    name: value.name,
    color: asString(value.color, '#6366F1'),
    tier,
    maxChunkSizeMb: Math.max(1, asFinite(value.maxChunkSizeMb, 25)),
    channels,
    createdAt: asFinite(value.createdAt),
  };
  if (typeof value.iconUrl === 'string') server.iconUrl = value.iconUrl;
  return server;
};

const normalizeActivity = (value: unknown): ActivityItem | null => {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id) return null;
  if (!ACTIVITY_TYPES.includes(value.type as ActivityItem['type'])) return null;
  const activity: ActivityItem = {
    id: value.id,
    type: value.type as ActivityItem['type'],
    title: asString(value.title),
    description: asString(value.description),
    timestamp: asFinite(value.timestamp),
  };
  if (typeof value.fileName === 'string') activity.fileName = value.fileName;
  if (finiteNumber(value.fileSize) !== null) activity.fileSize = asFinite(value.fileSize);
  if (typeof value.folderName === 'string') activity.folderName = value.folderName;
  if (typeof value.details === 'string') activity.details = value.details;
  return activity;
};

const normalizeSettings = (value: unknown): DisboxSettings => {
  const raw = isRecord(value) ? value : {};
  const strategyRaw = isRecord(raw.strategy) ? raw.strategy : {};
  const themes: DisboxSettings['theme'][] = ['discord', 'midnight', 'nanobanana', 'emerald'];
  const modes: DisboxSettings['strategy']['mode'][] = [
    'round_robin', 'category_routing', 'mirror_redundancy', 'single_server',
  ];
  return {
    theme: themes.includes(raw.theme as DisboxSettings['theme'])
      ? raw.theme as DisboxSettings['theme']
      : DEFAULT_SETTINGS.theme,
    colorMode: raw.colorMode === 'light' || raw.colorMode === 'system' || raw.colorMode === 'dark'
      ? raw.colorMode as DisboxSettings['colorMode']
      : DEFAULT_SETTINGS.colorMode,
    strategy: {
      mode: modes.includes(strategyRaw.mode as DisboxSettings['strategy']['mode'])
        ? strategyRaw.mode as DisboxSettings['strategy']['mode']
        : DEFAULT_SETTINGS.strategy.mode,
      ...(typeof strategyRaw.preferredServerId === 'string'
        ? { preferredServerId: strategyRaw.preferredServerId }
        : {}),
      redundancyFactor: Math.max(1, asFinite(strategyRaw.redundancyFactor, DEFAULT_SETTINGS.strategy.redundancyFactor)),
      defaultChunkSizeMb: Math.max(1, asFinite(strategyRaw.defaultChunkSizeMb, DEFAULT_SETTINGS.strategy.defaultChunkSizeMb)),
      autoEncrypt: strategyRaw.autoEncrypt === true,
    },
    defaultChunkSizeMb: Math.max(1, asFinite(raw.defaultChunkSizeMb, DEFAULT_SETTINGS.defaultChunkSizeMb)),
    concurrencyLimit: Math.max(1, Math.min(4, Math.trunc(asFinite(raw.concurrencyLimit, DEFAULT_SETTINGS.concurrencyLimit)))),
    encryptionEnabledByDefault: raw.encryptionEnabledByDefault === true,
    offlineSimulatorEnabled: typeof raw.offlineSimulatorEnabled === 'boolean'
      ? raw.offlineSimulatorEnabled
      : DEFAULT_SETTINGS.offlineSimulatorEnabled,
  };
};

const normalizeSyncState = (value: unknown): DiscordSyncState => {
  const raw = isRecord(value) ? value : {};
  const statuses: DiscordSyncState['status'][] = ['unconfigured', 'idle', 'syncing', 'synced', 'error'];
  return {
    indexMessageId: isDiscordMessageId(raw.indexMessageId) ? raw.indexMessageId.trim() : null,
    indexPageMessageIds: Array.isArray(raw.indexPageMessageIds)
      ? raw.indexPageMessageIds.filter(isDiscordMessageId).map(id => id.trim())
      : [],
    primaryWebhookUrl: typeof raw.primaryWebhookUrl === 'string' ? sanitizeWebhookUrl(raw.primaryWebhookUrl) : null,
    status: statuses.includes(raw.status as DiscordSyncState['status'])
      ? raw.status as DiscordSyncState['status']
      : DEFAULT_SYNC_STATE.status,
    lastSyncedAt: finiteNumber(raw.lastSyncedAt),
    lastError: typeof raw.lastError === 'string' ? raw.lastError : null,
    syncedFilesCount: Math.max(0, asFinite(raw.syncedFilesCount)),
    syncedFoldersCount: Math.max(0, asFinite(raw.syncedFoldersCount)),
  };
};

const normalizeAccount = (value: unknown): UserAccount => {
  const raw = isRecord(value) ? value : {};
  return {
    displayName: asString(raw.displayName, DEFAULT_ACCOUNT.displayName),
    handle: asString(raw.handle),
    avatar: asString(raw.avatar, DEFAULT_ACCOUNT.avatar),
    bio: asString(raw.bio),
    createdAt: asFinite(raw.createdAt),
    updatedAt: asFinite(raw.updatedAt),
  };
};

function findFirstRealWebhook(servers: DiscordServer[]): string | null {
  for (const s of servers) {
    for (const c of s.channels) {
      if (!c.isSimulated && isRealDiscordWebhookUrl(c.webhookUrl)) {
        return sanitizeWebhookUrl(c.webhookUrl);
      }
    }
  }
  return null;
}

function isDiscordMessageId(value: unknown): value is string {
  return typeof value === 'string' && /^\d{15,22}$/.test(value.trim());
}

/** Extrae el ID del índice y el webhook guardados en la cuenta Astra. */
function extractAstraRecovery(save?: AstraCloudSave | null) {
  const ds = (save?.discordSync || {}) as Record<string, unknown>;
  const servers = Array.isArray(save?.servers) ? (save.servers as DiscordServer[]) : [];
  const rawWebhook = typeof ds.primaryWebhookUrl === 'string'
    ? sanitizeWebhookUrl(ds.primaryWebhookUrl)
    : '';

  return {
    indexMessageId: isDiscordMessageId(ds.indexMessageId) ? ds.indexMessageId.trim() : null,
    indexPageMessageIds: Array.isArray(ds.indexPageMessageIds)
      ? ds.indexPageMessageIds.filter(isDiscordMessageId).map(id => id.trim())
      : [],
    // Las cuentas antiguas guardaban el webhook solo dentro de servers[].channels[].
    primaryWebhookUrl:
      (rawWebhook && isRealDiscordWebhookUrl(rawWebhook) ? rawWebhook : null) ||
      findFirstRealWebhook(servers),
    servers,
  };
}

function isRealDisboxFile(file: DisboxFile): boolean {
  return file.chunks.some(c => isRealDiscordWebhookUrl(c.webhookUrl) || (c.discordAttachmentUrl?.startsWith('http') && !c.simulatedDataKey?.startsWith('disbox_chunk_sample_')));
}

export const DisboxProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [account, setAccount] = useState<UserAccount>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.ACCOUNT);
      if (saved) return normalizeAccount(JSON.parse(saved));
    } catch {
      // ignore
    }
    return DEFAULT_ACCOUNT;
  });

  const [astraSession, setAstraSession] = useState<AstraSession | null>(() => astraAccount.session());
  // La auto-sincronización espera a haber leído la recuperación de la cuenta.
  const [astraRecoveryReadyFor, setAstraRecoveryReadyFor] = useState<string | null>(null);
  const [astraSyncing, setAstraSyncing] = useState(false);
  const [astraSyncError, setAstraSyncError] = useState<string | null>(null);
  const [astraLastSyncAt, setAstraLastSyncAt] = useState<number | null>(null);

  // La app arranca vacía: solo se muestran datos reales del usuario o de Discord.
  const [servers, setServers] = useState<DiscordServer[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.SERVERS);
      if (!saved) return [];
      const parsed: unknown = JSON.parse(saved);
      return Array.isArray(parsed)
        ? parsed.map(normalizeServer).filter((s): s is DiscordServer => Boolean(s))
        : [];
    } catch {
      return [];
    }
  });

  const [folders, setFolders] = useState<DisboxFolder[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.FOLDERS);
      if (!saved) return [];
      const parsed: unknown = JSON.parse(saved);
      return Array.isArray(parsed)
        ? parsed.map(normalizeFolder).filter((f): f is DisboxFolder => Boolean(f))
        : [];
    } catch {
      return [];
    }
  });

  const [files, setFiles] = useState<DisboxFile[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.FILES);
      if (!saved) return [];
      const parsed: unknown = JSON.parse(saved);
      return Array.isArray(parsed)
        ? parsed.map(normalizeFile).filter((f): f is DisboxFile => Boolean(f))
        : [];
    } catch {
      return [];
    }
  });

  const [activities, setActivities] = useState<ActivityItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.ACTIVITIES);
      if (!saved) return [];
      const parsed: unknown = JSON.parse(saved);
      return Array.isArray(parsed)
        ? parsed.map(normalizeActivity).filter((a): a is ActivityItem => Boolean(a))
        : [];
    } catch {
      return [];
    }
  });

  const [settings, setSettings] = useState<DisboxSettings>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.SETTINGS);
      if (!saved) return DEFAULT_SETTINGS;
      const parsed = JSON.parse(saved) as Partial<DisboxSettings>;
      const merged: DisboxSettings = {
        ...DEFAULT_SETTINGS,
        ...parsed,
        strategy: { ...DEFAULT_SETTINGS.strategy, ...parsed.strategy },
      };
      const migratedFlag = localStorage.getItem('disbox_chunk_limit_migrated_v1');
      if (!migratedFlag) {
        safeStorageSet('disbox_chunk_limit_migrated_v1', 'true');
        if ((merged.defaultChunkSizeMb ?? 24) >= 20) {
          merged.defaultChunkSizeMb = 8;
          merged.strategy = { ...merged.strategy, defaultChunkSizeMb: 8 };
        }
      }
      const simpleFlag = localStorage.getItem('disbox_simple_strategy_default_v1');
      if (!simpleFlag) {
        safeStorageSet('disbox_simple_strategy_default_v1', 'true');
        // El reparto por turnos era el valor anterior; ahora se empieza en modo simple.
        if (merged.strategy.mode === 'round_robin') {
          merged.strategy = { ...merged.strategy, mode: 'single_server' };
        }
      }
      return normalizeSettings(merged);
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  const [discordSyncState, setDiscordSyncState] = useState<DiscordSyncState>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.SYNC_STATE);
      if (saved) return normalizeSyncState(JSON.parse(saved));
    } catch {
      // ignore
    }
    return DEFAULT_SYNC_STATE;
  });

  // Reloj lógico del workspace: sube solo con cambios locales, no con recargas.
  const [workspaceRevision, setWorkspaceRevision] = useState(() =>
    readWorkspaceRevision(astraAccount.session()?.accountId)
  );

  const [activeServerId, setActiveServerId] = useState<string | 'all'>('all');
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [selectedTagFilter, setSelectedTagFilter] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.VIEW_MODE);
      const valid: ViewMode[] = [
        'icons-xl',
        'icons-lg',
        'icons-md',
        'icons-sm',
        'list',
        'detailed',
        'tiles',
        'content',
      ];
      if (saved === 'grid') return 'icons-md';
      if (saved && valid.includes(saved as ViewMode)) return saved as ViewMode;
    } catch {
      // sin almacenamiento
    }
    return 'icons-md';
  });
  const [driveView, setDriveView] = useState<DriveView>('drive');
  const [sortBy, setSortBy] = useState<'name' | 'date' | 'size' | 'chunks'>('date');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const [uploadQueue, setUploadQueue] = useState<UploadProgress[]>([]);
  const isUploading = uploadQueue.some(
    t =>
      t.status === 'uploading' ||
      t.status === 'chunking' ||
      t.status === 'retrying' ||
      t.status === 'syncing_metadata'
  );

  // Modals state
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [isServerModalOpen, setIsServerModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isHelpModalOpen, setIsHelpModalOpen] = useState(false);
  const [isTutorialOpen, setIsTutorialOpen] = useState(false);
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  const [isActivityModalOpen, setIsActivityModalOpen] = useState(false);
  const [previewFile, setPreviewFile] = useState<DisboxFile | null>(null);
  const [editorFile, setEditorFile] = useState<DisboxFile | null>(null);
  const [editorKind, setEditorKind] = useState<'doc' | 'sheet' | null>(null);
  const [nowPlaying, setNowPlaying] = useState<DisboxFile | null>(null);
  const [chunkMapFile, setChunkMapFile] = useState<DisboxFile | null>(null);
  const [shareFile, setShareFile] = useState<DisboxFile | null>(null);
  const [movingFile, setMovingFile] = useState<DisboxFile | null>(null);
  const [isFolderModalOpen, setIsFolderModalOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<DisboxFolder | null>(null);
  const [isDesktopModalOpen, setIsDesktopModalOpen] = useState(false);
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);
  const [backupModalMode, setBackupModalMode] = useState<'folder' | 'device'>('folder');
  const [backupJobs, setBackupJobs] = useState<BackupJobDefinition[]>(() =>
    readBackupJobsFor(astraAccount.session()?.accountId)
  );
  const [backupRuntime, setBackupRuntime] = useState<Record<string, BackupRuntimeEntry>>({});
  const setBackupRuntimeEntry = useCallback(
    (jobId: string, patch: Partial<BackupRuntimeEntry> | null) => {
      setBackupRuntime(prev => {
        if (patch === null) {
          if (!(jobId in prev)) return prev;
          const next = { ...prev };
          delete next[jobId];
          return next;
        }
        return {
          ...prev,
          [jobId]: { ...(prev[jobId] || { running: false }), ...patch },
        };
      });
    },
    []
  );
  const requestBackupRun = useCallback((jobId: string) => {
    emitBackupCommand({ type: 'run', jobId });
  }, []);
  const requestBackupCancel = useCallback((jobId: string) => {
    emitBackupCommand({ type: 'cancel', jobId });
  }, []);
  const [selectedFileIds, setSelectedFileIds] = useState<string[]>([]);
  const [isCheckingHealth, setIsCheckingHealth] = useState(false);
  const checkingHealthRef = useRef(false);
  const [checkingChannelIds, setCheckingChannelIds] = useState<string[]>([]);
  const healthCheckPendingRef = useRef<Set<string>>(new Set());
  const healthCheckQueueRef = useRef<Promise<void>>(Promise.resolve());
  const astraSyncQueueRef = useRef<Promise<void>>(Promise.resolve());
  const astraSyncGenerationRef = useRef(0);

  // Live refs so async background Discord sync never reads stale closures
  const astraSessionRef = useRef(astraSession);
  const accountRef = useRef(account);
  const serversRef = useRef(servers);
  const foldersRef = useRef(folders);
  const filesRef = useRef(files);
  const activitiesRef = useRef(activities);
  const settingsRef = useRef(settings);
  const syncStateRef = useRef(discordSyncState);
  const workspaceRevisionRef = useRef(workspaceRevision);
  const workspaceHydratedRef = useRef(false);
  const syncMutexRef = useRef<Promise<unknown>>(Promise.resolve());
  const trashPurgeStartedRef = useRef(false);
  const trashPurgeAccountRef = useRef<string | null>(null);
  // Un cambio remoto se identifica por su contenido, no por un booleano global:
  // así no se pierde un debounce legítimo si el efecto se re-ejecuta.
  const remoteApplyPendingRef = useRef(false);
  const remoteWorkspaceSignatureRef = useRef<string | null>(null);
  const autoSyncSkipPendingRef = useRef(false);
  const skipAstraAutoSyncSignatureRef = useRef<string | null>(null);
  // Última cadena que ESTA pestaña escribió. Sirve para distinguir cambios
  // ajenos de la propia persistencia y sincronizarlos sin recargar la página.
  const lastPersistedFilesRef = useRef<string | null>(null);
  const lastPersistedFoldersRef = useRef<string | null>(null);

  astraSessionRef.current = astraSession;
  accountRef.current = account;
  serversRef.current = servers;
  foldersRef.current = folders;
  filesRef.current = files;
  activitiesRef.current = activities;
  settingsRef.current = settings;
  syncStateRef.current = discordSyncState;
  workspaceRevisionRef.current = workspaceRevision;

  /** Firma de todo lo que se sube a la cuenta (perfil, canales, ajustes, índice workspace). */
  const workspaceStateSignature = () =>
    stableStringify({
      account: accountRef.current,
      servers: serversRef.current,
      folders: foldersRef.current,
      files: filesRef.current,
      activities: activitiesRef.current,
      settings: settingsRef.current,
      discordSync: syncStateRef.current,
    });

  useEffect(() => {
    const next = readWorkspaceRevision(astraSession?.accountId);
    workspaceRevisionRef.current = next;
    setWorkspaceRevision(next);
    // Los trabajos de backup también son por cuenta: cambiar de sesión no debe
    // mostrar los trabajos (ni el caché de hashes) de la cuenta anterior.
    setBackupJobs(readBackupJobsFor(astraSession?.accountId));
  }, [astraSession?.accountId]);

  // In-app Confirm Modal State
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  const requestConfirm = (options: Omit<ConfirmDialogState, 'isOpen'>) => {
    setConfirmDialog({
      isOpen: true,
      ...options,
    });
  };

  const closeConfirm = () => {
    setConfirmDialog(null);
  };

  const logActivity = (item: Omit<ActivityItem, 'id' | 'timestamp'>) => {
    const newActivity: ActivityItem = {
      ...item,
      id: 'act_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      timestamp: Date.now(),
    };
    setActivities(prev => [newActivity, ...prev.slice(0, 99)]);
  };

  const clearActivities = () => {
    setActivities([]);
    safeStorageRemove(STORAGE_KEYS.ACTIVITIES);
  };

  useEffect(() => {
    safeStorageSet(STORAGE_KEYS.SERVERS, JSON.stringify(servers));
  }, [servers]);

  useEffect(() => {
    const raw = JSON.stringify(folders);
    lastPersistedFoldersRef.current = raw;
    safeStorageSet(STORAGE_KEYS.FOLDERS, raw);
  }, [folders]);

  useEffect(() => {
    const raw = JSON.stringify(files);
    lastPersistedFilesRef.current = raw;
    safeStorageSet(STORAGE_KEYS.FILES, raw);
  }, [files]);

  /** Otra pestaña cambió la biblioteca: adoptamos el cambio sin tocar la vista. */
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (
        event.key === STORAGE_KEYS.FILES &&
        typeof event.newValue === 'string' &&
        event.newValue !== lastPersistedFilesRef.current
      ) {
        try {
          const next = JSON.parse(event.newValue) as DisboxFile[];
          const ids = new Set(next.map(file => file.id));
          lastPersistedFilesRef.current = event.newValue;
          filesRef.current = next;
          setFiles(next);
          setSelectedFileIds(prev => prev.filter(id => ids.has(id)));
        } catch {
          /* valor corrupto: se conserva el estado actual */
        }
        return;
      }
      if (
        event.key === STORAGE_KEYS.FOLDERS &&
        typeof event.newValue === 'string' &&
        event.newValue !== lastPersistedFoldersRef.current
      ) {
        try {
          const next = JSON.parse(event.newValue) as DisboxFolder[];
          lastPersistedFoldersRef.current = event.newValue;
          foldersRef.current = next;
          setFolders(next);
          if (currentFolderId && !next.some(folder => folder.id === currentFolderId)) {
            setCurrentFolderId(null);
          }
        } catch {
          /* valor corrupto: se conserva el estado actual */
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [currentFolderId]);

  useEffect(() => {
    safeStorageSet(STORAGE_KEYS.ACTIVITIES, JSON.stringify(activities));
  }, [activities]);

  useEffect(() => {
    safeStorageSet(STORAGE_KEYS.SYNC_STATE, JSON.stringify(discordSyncState));
  }, [discordSyncState]);

  useEffect(() => {
    safeStorageSet(STORAGE_KEYS.VIEW_MODE, viewMode);
  }, [viewMode]);

  useEffect(() => {
    safeStorageSet(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
    const root = document.documentElement;
    root.setAttribute('data-theme', settings.theme);

    const mode = settings.colorMode ?? DEFAULT_SETTINGS.colorMode;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const applyColorMode = () => {
      const isDark = mode === 'dark' || (mode === 'system' && media.matches);
      root.classList.toggle('dark', isDark);
      root.setAttribute('data-color-mode', isDark ? 'dark' : 'light');
      root.style.colorScheme = isDark ? 'dark' : 'light';
    };

    applyColorMode();
    if (mode === 'system') {
      media.addEventListener('change', applyColorMode);
      return () => media.removeEventListener('change', applyColorMode);
    }
  }, [settings]);

  useEffect(() => {
    safeStorageSet(STORAGE_KEYS.ACCOUNT, JSON.stringify(account));
  }, [account]);

  // Cada cambio LOCAL del workspace incrementa el reloj lógico que se sube a la cuenta.
  // Incluye perfil, canales, ajustes y estado de Discord: todos viajan en la misma copia.
  useEffect(() => {
    if (!workspaceHydratedRef.current) {
      workspaceHydratedRef.current = true;
      return;
    }
    const signature = workspaceStateSignature();
    if (remoteWorkspaceSignatureRef.current === signature) {
      // Estado acabado de aplicar desde la nube: no es un cambio local.
      return;
    }
    remoteWorkspaceSignatureRef.current = null;
    const next = Math.max(Date.now(), workspaceRevisionRef.current + 1);
    workspaceRevisionRef.current = next;
    writeWorkspaceRevision(astraSession?.accountId, next);
    setWorkspaceRevision(next);
  }, [account, servers, settings, discordSyncState, files, folders, activities]);

  const updateAccount = (partial: Partial<UserAccount>) => {
    setAccount(prev => ({ ...prev, ...partial, updatedAt: Date.now() }));
  };

  const updateSettings = (partial: Partial<DisboxSettings>) => {
    setSettings(prev => ({
      ...prev,
      ...partial,
      strategy: partial.strategy ? { ...prev.strategy, ...partial.strategy } : prev.strategy,
    }));
  };

  /* ---------- Cuenta Astra (modelo Pato Maker PRO) ---------- */
  /** Prepara la copia del workspace: sin webhooks por chunk ni claves de caché local. */
  const sanitizeWorkspaceForCloud = (): AstraWorkspace => ({
    files: filesRef.current.map(file => ({
      ...file,
      chunks: file.chunks.map(chunk => {
        const { webhookUrl: _webhookUrl, simulatedDataKey: _simulatedDataKey, ...rest } = chunk;
        return rest as FileChunk;
      }),
    })),
    folders: foldersRef.current.map(folder => ({ ...folder })),
    activities: activitiesRef.current.map(activity => ({ ...activity })),
    updatedAt: workspaceRevisionRef.current || Date.now(),
  });

  /** Firma del contenido que se envía a Astra (sin `syncedAt`, que cambia en cada llamada). */
  const cloudSaveContentSignature = (): string => {
    const workspace = sanitizeWorkspaceForCloud();
    return stableStringify({
      profile: accountRef.current,
      servers: serversRef.current,
      settings: settingsRef.current,
      discordSync: syncStateRef.current,
      workspace: {
        files: workspace.files,
        folders: workspace.folders,
        activities: workspace.activities,
      },
    });
  };

  /** Aplica el workspace de la cuenta. Sin overwrite, solo gana la copia más reciente. */
  const applyAstraWorkspace = (
    save: AstraCloudSave | null | undefined,
    options?: { overwrite?: boolean }
  ): { applied: boolean; files: number; folders: number; activities: number; source: 'cloud' | null } => {
    const ws = save?.workspace;
    const hasWorkspace = Boolean(ws && typeof ws === 'object');
    const overwrite = Boolean(options?.overwrite);
    const remoteFiles = ws && Array.isArray(ws.files) ? (ws.files as DisboxFile[]) : null;
    const remoteFolders = ws && Array.isArray(ws.folders) ? (ws.folders as DisboxFolder[]) : null;
    const remoteActivities = ws && Array.isArray(ws.activities) ? (ws.activities as ActivityItem[]) : null;
    const remoteUpdatedAt = finiteNumber(ws?.updatedAt) ?? 0;
    const localHasWorkspace = filesRef.current.length > 0 || foldersRef.current.length > 0;
    const shouldApply = overwrite
      ? hasWorkspace
      : (hasWorkspace &&
          (!localHasWorkspace || remoteUpdatedAt > workspaceRevisionRef.current));
    // Un workspace remoto vacío es válido: significa que borraron todo en el otro dispositivo.

    if (!shouldApply) {
      return {
        applied: false,
        files: filesRef.current.length,
        folders: foldersRef.current.length,
        activities: activitiesRef.current.length,
        source: null,
      };
    }

    const localCloudView = sanitizeWorkspaceForCloud();
    const recovery = extractAstraRecovery(save);
    const hookByChannel = new Map<string, string>();
    const hookByServer = new Map<string, string>();
    const sourceServers = Array.isArray(save?.servers) && save.servers.length
      ? (save.servers as DiscordServer[])
      : serversRef.current;
    for (const server of sourceServers) {
      for (const channel of server.channels || []) {
        if (channel.isSimulated || !isRealDiscordWebhookUrl(channel.webhookUrl)) continue;
        const url = sanitizeWebhookUrl(channel.webhookUrl);
        hookByChannel.set(channel.id, url);
        if (!hookByServer.has(server.id)) hookByServer.set(server.id, url);
      }
    }

    const hydrate = (file: DisboxFile): DisboxFile => ({
      ...file,
      tags: stripAutomaticTags(file.tags, file.name),
      chunks: (file.chunks || []).map(chunk => {
        const ownHook = chunk.webhookUrl && isRealDiscordWebhookUrl(chunk.webhookUrl)
          ? sanitizeWebhookUrl(chunk.webhookUrl)
          : '';
        const webhookUrl = ownHook || hookByChannel.get(chunk.channelId) ||
          hookByServer.get(chunk.serverId) || recovery.primaryWebhookUrl || '';
        // Los archivos simulados se guardaron en IndexedDB con el id del archivo,
        // no con el id del mensaje (que es aleatorio y no sobrevive a la sincronía).
        const localNodeKey = chunk.discordAttachmentUrl?.startsWith('local-node://')
          ? `disbox_chunk_${file.id}_${chunk.chunkIndex}`
          : undefined;
        const simulatedDataKey = chunk.simulatedDataKey || localNodeKey ||
          (chunk.discordMessageId ? `disbox_chunk_${chunk.discordMessageId}_${chunk.chunkIndex}` : undefined);
        return { ...chunk, webhookUrl: webhookUrl || undefined, simulatedDataKey };
      }),
    });

    const nextFiles = (remoteFiles || []).map(hydrate);
    const nextFolders = remoteFolders || [];
    const nextActivities = remoteActivities || [];

    // El servidor sanea los webhooks por chunk: comparar la vista "nube" evita
    // recrear referencias y disparar otro auto-sync cuando el contenido es idéntico.
    if (sameContent(
      { files: localCloudView.files, folders: localCloudView.folders, activities: localCloudView.activities },
      { files: remoteFiles || [], folders: remoteFolders || [], activities: remoteActivities || [] }
    )) {
      return {
        applied: false,
        files: filesRef.current.length,
        folders: foldersRef.current.length,
        activities: activitiesRef.current.length,
        source: null,
      };
    }

    filesRef.current = nextFiles;
    foldersRef.current = nextFolders;
    activitiesRef.current = nextActivities;
    setFiles(nextFiles);
    setFolders(nextFolders);
    setActivities(nextActivities);
    // La biblioteca puede cambiar por completo tras un login/auto-sync: una
    // selección anterior apuntaría a IDs que ya no existen en esta copia.
    clearWorkspaceViewState();
    remoteApplyPendingRef.current = true;
    autoSyncSkipPendingRef.current = true;

    workspaceRevisionRef.current = remoteUpdatedAt;
    writeWorkspaceRevision(astraSession?.accountId, remoteUpdatedAt);
    setWorkspaceRevision(remoteUpdatedAt);

    return {
      applied: true,
      files: nextFiles.length,
      folders: nextFolders.length,
      activities: nextActivities.length,
      source: 'cloud',
    };
  };

  const buildCurrentCloudSave = (profileOverride?: Partial<UserAccount>): AstraCloudSave =>
    buildCloudSave({
      profile: { ...accountRef.current, ...(profileOverride || {}) } as unknown as Record<string, unknown>,
      servers: serversRef.current,
      settings: settingsRef.current as unknown as Record<string, unknown>,
      discordSync: { ...syncStateRef.current },
      workspace: sanitizeWorkspaceForCloud(),
    });

  /** El servidor responde `conflict: true` con `message` cuando conserva la copia remota. */
  const astraConflictMessage = (res: unknown, fallback: string): string | null => {
    const response = res as { conflict?: boolean; message?: string } | null;
    return response?.conflict ? response.message || fallback : null;
  };

  /** El reloj del workspace es por cuenta: se adopta ANTES de aplicar la copia remota. */
  const adoptSessionRevision = (session: AstraSession | null) => {
    const next = readWorkspaceRevision(session?.accountId);
    workspaceRevisionRef.current = next;
    setWorkspaceRevision(next);
  };

  const applyAstraCloudSave = (
    save: AstraCloudSave,
    options?: { forceWorkspace?: boolean }
  ) => {
    // No se salta el auto-sync aquí: si la cuenta aún no trae workspace,
    // el estado local debe poder subirse en cuanto se lee la cuenta.
    const profile = (save?.profile || {}) as Partial<UserAccount>;
    const remoteProfileUpdatedAt = finiteNumber(profile.updatedAt);
    const prevAccount = accountRef.current;
    // El perfil remoto no debe ganar por tener un timestamp fabricado en el cliente.
    const nextAccount: UserAccount =
      remoteProfileUpdatedAt !== null && prevAccount.updatedAt > remoteProfileUpdatedAt
        ? prevAccount
        : {
            ...prevAccount,
            displayName: asString(profile.displayName, prevAccount.displayName),
            handle: asString(profile.handle, prevAccount.handle),
            avatar: asString(profile.avatar, prevAccount.avatar),
            bio: asString(profile.bio, prevAccount.bio),
            updatedAt: remoteProfileUpdatedAt ?? 0,
          };
    if (!sameContent(nextAccount, prevAccount)) {
      accountRef.current = nextAccount;
      setAccount(nextAccount);
      remoteApplyPendingRef.current = true;
    }

    // Un array vacío remoto es un borrado legítimo, no una ausencia de datos.
    if (Array.isArray(save?.servers)) {
      const nextServers = save.servers as DiscordServer[];
      if (!sameContent(nextServers, serversRef.current)) {
        serversRef.current = nextServers;
        setServers(nextServers);
        remoteApplyPendingRef.current = true;
      }
    }
    if (save?.settings && typeof save.settings === 'object') {
      const incoming = save.settings as Partial<DisboxSettings>;
      const prevSettings = settingsRef.current;
      const nextSettings: DisboxSettings = {
        ...prevSettings,
        ...incoming,
        strategy: incoming.strategy ? { ...prevSettings.strategy, ...incoming.strategy } : prevSettings.strategy,
      };
      if (!sameContent(nextSettings, prevSettings)) {
        settingsRef.current = nextSettings;
        setSettings(nextSettings);
        remoteApplyPendingRef.current = true;
      }
    }
    if (save?.discordSync) {
      const incoming = save.discordSync as Record<string, unknown>;
      const recovery = extractAstraRecovery(save);
      const local = syncStateRef.current;
      const hasRemoteRecovery = Boolean(recovery.indexMessageId || recovery.primaryWebhookUrl);
      const statuses: DiscordSyncState['status'][] = ['unconfigured', 'idle', 'syncing', 'synced', 'error'];
      const incomingStatus = statuses.includes(incoming.status as DiscordSyncState['status'])
        ? incoming.status as DiscordSyncState['status']
        : null;
      const remoteSyncedFiles = finiteNumber(incoming.syncedFilesCount);
      const remoteSyncedFolders = finiteNumber(incoming.syncedFoldersCount);
      const nextSync: DiscordSyncState = {
        ...DEFAULT_SYNC_STATE,
        ...(incoming as Partial<DiscordSyncState>),
        // La cuenta rellena lo que tiene; nunca borra un ID/página/webhook local válido.
        indexMessageId: recovery.indexMessageId || local.indexMessageId || null,
        indexPageMessageIds: recovery.indexPageMessageIds.length
          ? recovery.indexPageMessageIds
          : (local.indexPageMessageIds || []),
        primaryWebhookUrl: recovery.primaryWebhookUrl || local.primaryWebhookUrl || null,
        status: hasRemoteRecovery && incomingStatus
          ? incomingStatus
          : (local.status || DEFAULT_SYNC_STATE.status),
        lastSyncedAt: finiteNumber(incoming.lastSyncedAt) ?? local.lastSyncedAt ?? null,
        lastError: typeof incoming.lastError === 'string' ? incoming.lastError : local.lastError,
        syncedFilesCount: remoteSyncedFiles ?? local.syncedFilesCount ?? 0,
        syncedFoldersCount: remoteSyncedFolders ?? local.syncedFoldersCount ?? 0,
      };
      if (!sameContent(nextSync, local)) {
        syncStateRef.current = nextSync;
        setDiscordSyncState(nextSync);
        remoteApplyPendingRef.current = true;
      }
    }
    // En conflicto el servidor conservó su copia: aunque la revisión sea igual,
    // hay que adoptar su workspace para que la pantalla no siga mostrando datos
    // que el servidor rechazó. El contenido idéntico se descarta más abajo.
    applyAstraWorkspace(save, { overwrite: Boolean(options?.forceWorkspace) });
  };

  /** Aplica el ID/páginas/webhook de la cuenta sin borrar datos locales válidos. */
  const mergeAstraRecovery = (save: AstraCloudSave | null | undefined, overwrite: boolean) => {
    const recovery = extractAstraRecovery(save);
    const local = syncStateRef.current;
    const nextSync: DiscordSyncState = {
      ...local,
      indexMessageId: overwrite
        ? recovery.indexMessageId
        : (recovery.indexMessageId || local.indexMessageId),
      indexPageMessageIds: overwrite
        ? recovery.indexPageMessageIds
        : (recovery.indexPageMessageIds.length
          ? recovery.indexPageMessageIds
          : (local.indexPageMessageIds || [])),
      primaryWebhookUrl: overwrite
        ? recovery.primaryWebhookUrl
        : (recovery.primaryWebhookUrl || local.primaryWebhookUrl),
    };
    if (nextSync.indexMessageId && nextSync.status === 'unconfigured') nextSync.status = 'idle';

    if (!sameContent(nextSync, local)) {
      syncStateRef.current = nextSync;
      setDiscordSyncState(nextSync);
      remoteApplyPendingRef.current = true;
      autoSyncSkipPendingRef.current = true;
    }
    if (overwrite && recovery.servers.length > 0 && !sameContent(recovery.servers, serversRef.current)) {
      serversRef.current = recovery.servers;
      setServers(recovery.servers);
      remoteApplyPendingRef.current = true;
      autoSyncSkipPendingRef.current = true;
    }

    return {
      restored: {
        indexMessageId: Boolean(recovery.indexMessageId),
        indexPages: recovery.indexPageMessageIds.length,
        primaryWebhookUrl: Boolean(recovery.primaryWebhookUrl),
      },
      serversCount: recovery.servers.length,
    };
  };

  // Tras aplicar una copia remota, recordamos la firma exacta de ese estado.
  // El reloj local y el auto-sync solo se saltan si el estado sigue siendo ese;
  // cualquier cambio posterior ya no se confunde con el apply anterior.
  useLayoutEffect(() => {
    if (remoteApplyPendingRef.current) {
      remoteApplyPendingRef.current = false;
      remoteWorkspaceSignatureRef.current = workspaceStateSignature();
    }
    // Solo se inhibe el auto-sync si se aplicó workspace/recuperación remota;
    // un cambio de perfil o ajustes no debe impedir subir la copia local inicial.
    if (autoSyncSkipPendingRef.current) {
      autoSyncSkipPendingRef.current = false;
      skipAstraAutoSyncSignatureRef.current = cloudSaveContentSignature();
    }
  }, [account, servers, settings, discordSyncState, files, folders, activities, workspaceRevision]);

  /** Los filtros y la selección viven en este contexto; App.tsx solo consume los setters. */
  const clearWorkspaceViewState = () => {
    setSelectedFileIds([]);
    setSearchQuery('');
    setCategoryFilter('all');
    setSelectedTagFilter(null);
    setDriveView('drive');
    setCurrentFolderId(null);
    setActiveServerId('all');
  };

  /** Un archivo borrado no debe seguir abierto en visor, editor o diálogos. */
  const closeModalsForFiles = (ids: Set<string>) => {
    if (ids.size === 0) return;
    if (previewFile && ids.has(previewFile.id)) setPreviewFile(null);
    if (editorFile && ids.has(editorFile.id)) {
      setEditorFile(null);
      setEditorKind(null);
    }
    if (nowPlaying && ids.has(nowPlaying.id)) setNowPlaying(null);
    if (chunkMapFile && ids.has(chunkMapFile.id)) setChunkMapFile(null);
    if (shareFile && ids.has(shareFile.id)) setShareFile(null);
    if (movingFile && ids.has(movingFile.id)) setMovingFile(null);
  };

  const restoreAstraRecovery = async (options?: { overwrite?: boolean }) => {
    const empty = {
      indexMessageId: false,
      indexPages: 0,
      primaryWebhookUrl: false,
      files: 0,
      folders: 0,
      activities: 0,
      source: null as 'cloud' | 'discord' | null,
    };
    const token = astraSession?.token;
    if (!token) {
      return { ok: false, restored: empty, error: 'Inicia sesión en Astra antes de restaurar.' };
    }
    const overwrite = Boolean(options?.overwrite);
    try {
      const res = await astraAccount.load(token);
      astraAccount.saveSession(res.session);
      setAstraSession(res.session);
      adoptSessionRevision(res.session);
      const merged = mergeAstraRecovery(res.cloudSave, overwrite);
      const recovery = extractAstraRecovery(res.cloudSave);
      const cloudWorkspace = res.cloudSave?.workspace;
      const cloudWorkspaceEmpty =
        !cloudWorkspace ||
        ((cloudWorkspace.files?.length || 0) === 0 && (cloudWorkspace.folders?.length || 0) === 0);

      // Si la nube está vacía pero hay índice en Discord, intentar primero el rescate:
      // aplicar un workspace vacío primero borraría la biblioteca local y dejaría sin rescate.
      let disc = null;
      if (
        overwrite &&
        cloudWorkspaceEmpty &&
        recovery.indexMessageId &&
        recovery.primaryWebhookUrl
      ) {
        disc = await restoreFromDiscordIndex(recovery.primaryWebhookUrl, recovery.indexMessageId);
      }

      const workspace = disc?.ok
        ? {
            applied: false,
            files: disc.filesCount || 0,
            folders: disc.foldersCount || 0,
            activities: activitiesRef.current.length,
          }
        : applyAstraWorkspace(res.cloudSave, { overwrite });

      let filesCount = workspace.files;
      let foldersCount = workspace.folders;
      let activitiesCount = workspace.activities;
      let source: 'cloud' | 'discord' | null = disc?.ok ? 'discord' : (workspace.applied ? 'cloud' : null);

      // Cuentas antiguas: sin workspace, pero con ID + webhook → se reconstruye desde Discord.
      // Si ya intentamos el rescate más arriba y falló, no repetimos la misma petición.
      if (overwrite && !workspace.applied && !disc && recovery.indexMessageId && recovery.primaryWebhookUrl) {
        const fallback = await restoreFromDiscordIndex(
          recovery.primaryWebhookUrl,
          recovery.indexMessageId
        );
        if (fallback.ok) {
          filesCount = fallback.filesCount || 0;
          foldersCount = fallback.foldersCount || 0;
          activitiesCount = activitiesRef.current.length;
          source = 'discord';
        }
      }

      const anyRestored = merged.restored.indexMessageId ||
        merged.restored.indexPages > 0 ||
        merged.restored.primaryWebhookUrl ||
        (overwrite && merged.serversCount > 0) ||
        workspace.applied ||
        source === 'discord';

      if (!anyRestored) {
        return {
          ok: false,
          restored: { ...empty, ...merged.restored },
          error: 'La cuenta aún no tiene archivos, ID ni webhook guardados. Sincroniza primero desde este dispositivo.',
        };
      }

      clearWorkspaceViewState();
      logActivity({
        type: 'restore',
        title: source === 'discord' ? 'Espacio restaurado desde Discord' : 'Espacio restaurado desde la cuenta',
        description: 'Se recuperaron archivos, carpetas, actividad, el índice maestro y el webhook.',
        details: `${filesCount} archivo(s) · ${foldersCount} carpeta(s) · ${activitiesCount} actividad(es) · ` +
          `ID ${merged.restored.indexMessageId ? 'restaurado' : 'no disponible'} · ` +
          `${merged.restored.indexPages} página(s) · ` +
          `webhook ${merged.restored.primaryWebhookUrl ? 'restaurado' : 'no disponible'}`,
      });
      setAstraLastSyncAt(Date.now());
      return {
        ok: true,
        restored: {
          ...merged.restored,
          files: filesCount,
          folders: foldersCount,
          activities: activitiesCount,
          source,
        },
      };
    } catch (err) {
      return {
        ok: false,
        restored: empty,
        error: err instanceof Error ? err.message : 'No se pudo restaurar desde la cuenta.',
      };
    }
  };

  const registerAstra = async (email: string, username: string, pin: string) => {
    setAstraSyncing(true);
    setAstraSyncError(null);
    try {
      const displayName = username.trim() || account.displayName;
      const res = await astraAccount.register(
        email,
        username,
        pin,
        buildCurrentCloudSave({ displayName })
      );
      astraAccount.saveSession(res.session);
      setAstraSession(res.session);
      adoptSessionRevision(res.session);
      const conflict = astraConflictMessage(res, 'La copia de la cuenta es más reciente; se conservó esa versión.');
      applyAstraCloudSave(res.cloudSave, { forceWorkspace: Boolean(conflict) });
      if (conflict) setAstraSyncError(conflict);
      else setAstraLastSyncAt(Date.now());
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo crear la cuenta.';
      setAstraSyncError(message);
      throw err;
    } finally {
      setAstraSyncing(false);
    }
  };

  const loginAstra = async (identifier: string, pin: string) => {
    setAstraSyncing(true);
    setAstraSyncError(null);
    try {
      const res = await astraAccount.login(identifier, pin, buildCurrentCloudSave());
      astraAccount.saveSession(res.session);
      setAstraSession(res.session);
      adoptSessionRevision(res.session);
      const conflict = astraConflictMessage(res, 'La copia de la cuenta es más reciente; se conservó esa versión.');
      applyAstraCloudSave(res.cloudSave, { forceWorkspace: Boolean(conflict) });
      if (conflict) setAstraSyncError(conflict);
      else setAstraLastSyncAt(Date.now());
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo iniciar sesión.';
      setAstraSyncError(message);
      throw err;
    } finally {
      setAstraSyncing(false);
    }
  };

  /** Las respuestas de sync deben aplicarse en orden: una copia antigua no puede ganar. */
  const enqueueAstraSync = (task: (generation: number) => Promise<void>): Promise<void> => {
    const generation = ++astraSyncGenerationRef.current;
    const run = astraSyncQueueRef.current
      .catch(() => undefined)
      .then(() => task(generation));
    astraSyncQueueRef.current = run.catch(() => undefined);
    return run.finally(() => {
      if (astraSyncGenerationRef.current === generation) setAstraSyncing(false);
    });
  };

  const syncAstra = async () => {
    const token = astraSession?.token;
    if (!token) throw new Error('Inicia sesión en Astra antes de sincronizar.');
    setAstraSyncError(null);
    await enqueueAstraSync(async generation => {
      if (astraSessionRef.current?.token !== token) return;
      setAstraSyncing(true);
      try {
        const res = await astraAccount.sync(token, buildCurrentCloudSave());
        if (generation !== astraSyncGenerationRef.current || astraSessionRef.current?.token !== token) {
          return;
        }
        astraAccount.saveSession(res.session);
        setAstraSession(res.session);
        // El servidor sanea/recorta la copia: mostramos lo que realmente quedó guardado.
        // Si hubo conflicto, su versión es la definitiva aunque la revisión empatara.
        const conflict = astraConflictMessage(res, 'La copia guardada es más reciente; no se sobrescribió.');
        applyAstraCloudSave(res.cloudSave, { forceWorkspace: Boolean(conflict) });
        if (conflict) {
          setAstraSyncError(conflict);
          return; // No es un éxito: no marcamos la sincronización como realizada.
        }
        setAstraLastSyncAt(Date.now());
      } catch (err) {
        if (generation !== astraSyncGenerationRef.current) return;
        const message = err instanceof Error ? err.message : 'No se pudo sincronizar.';
        setAstraSyncError(message);
        throw err;
      }
    });
  };

  const logoutAstra = async () => {
    const token = astraSession?.token;
    if (token) {
      try { await astraAccount.logout(token); } catch { /* sesión local se cierra igual */ }
    }
    // Conserva la revisión bajo la cuenta que se cierra para no contaminar a la siguiente.
    writeWorkspaceRevision(astraSession?.accountId, workspaceRevisionRef.current);
    astraAccount.saveSession(null);
    setAstraSession(null);
    setAstraSyncError(null);
  };

  const deleteAstraAccount = async (pin: string) => {
    const token = astraSession?.token;
    if (!token) throw new Error('No hay sesión activa.');
    await astraAccount.remove(token, pin);
    setAstraSession(null);
    setAstraSyncError(null);
  };

  // Al recuperar una sesión (otro dispositivo o recarga), lee primero el ID/webhook
  // guardados en la cuenta y los rellena sin borrar los datos locales válidos.
  useEffect(() => {
    const token = astraSession?.token;
    if (!token) {
      setAstraRecoveryReadyFor(null);
      return;
    }
    let cancelled = false;
    astraAccount
      .load(token)
      .then(res => {
        if (cancelled) return;
        astraAccount.saveSession(res.session);
        setAstraSession(res.session);
        adoptSessionRevision(res.session);
        applyAstraCloudSave(res.cloudSave);
      })
      .catch(() => { /* sin cuenta accesible: se mantiene el estado local */ })
      .finally(() => {
        if (!cancelled) setAstraRecoveryReadyFor(token);
      });
    return () => { cancelled = true; };
  }, [astraSession?.token]);

  // Auto-sync con debounce, igual que Pato Maker PRO. No corre hasta haber leído
  // la recuperación de la cuenta, para no sobrescribir el ID/webhook remoto con un estado local vacío.
  useEffect(() => {
    const token = astraSession?.token;
    if (!token || astraRecoveryReadyFor !== token) return;
    // Solo se salta el re-run inmediatamente posterior a aplicar ESA copia remota.
    const currentSignature = cloudSaveContentSignature();
    if (skipAstraAutoSyncSignatureRef.current === currentSignature) {
      skipAstraAutoSyncSignatureRef.current = null;
      return;
    }
    const timer = window.setTimeout(() => {
      void enqueueAstraSync(async generation => {
        if (astraSessionRef.current?.token !== token) return;
        try {
          const res = await astraAccount.sync(token, buildCurrentCloudSave());
          if (generation !== astraSyncGenerationRef.current || astraSessionRef.current?.token !== token) {
            return;
          }
          astraAccount.saveSession(res.session);
          setAstraSession(res.session);
          // El servidor puede sanear/recortar la copia: mostramos lo que realmente se guardó.
          // En conflicto adoptamos su workspace para no dejar una pantalla desactualizada.
          const conflict = astraConflictMessage(res, 'La copia guardada es más reciente; no se sobrescribió.');
          applyAstraCloudSave(res.cloudSave, { forceWorkspace: Boolean(conflict) });
          if (conflict) {
            setAstraSyncError(conflict);
            return;
          }
          setAstraLastSyncAt(Date.now());
          setAstraSyncError(null);
        } catch (err) {
          if (generation !== astraSyncGenerationRef.current || astraSessionRef.current?.token !== token) {
            return;
          }
          setAstraSyncError(err instanceof Error ? err.message : 'Error al sincronizar.');
        }
      });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [
    astraSession?.token,
    astraRecoveryReadyFor,
    account,
    servers,
    settings,
    discordSyncState,
    files,
    folders,
    activities,
    workspaceRevision,
  ]);

  const getPrimaryRealWebhookUrl = (): string | null => {
    // El canal elegido gana sobre "el primero de la lista": si no, seguiría
    // escribiéndose en el webhook antiguo aunque se haya seleccionado otro.
    const stored = syncStateRef.current.primaryWebhookUrl;
    if (stored && isRealDiscordWebhookUrl(stored)) return sanitizeWebhookUrl(stored);
    return findFirstRealWebhook(serversRef.current);
  };

  /**
   * Serialized Master Index updater to guarantee atomic, ordered PATCHes in Discord
   */
  const scheduleIndexPatch = (
    overrideServers?: DiscordServer[],
    overrideFolders?: DisboxFolder[],
    overrideFiles?: DisboxFile[] | ((current: DisboxFile[]) => DisboxFile[]),
    explicitWebhook?: string
  ): Promise<{ indexMessageId: string; indexPageMessageIds: string[] } | null> => {
    const run = syncMutexRef.current.then(async () => {
      const srvList = overrideServers ?? serversRef.current;
      const fldList = overrideFolders ?? foldersRef.current;
      // Se resuelve dentro del mutex: una subida concurrent puede haber cambiado los refs.
      const filList = typeof overrideFiles === 'function'
        ? overrideFiles(filesRef.current)
        : (overrideFiles ?? filesRef.current);
      const storedWebhook = isRealDiscordWebhookUrl(syncStateRef.current.primaryWebhookUrl || '')
        ? sanitizeWebhookUrl(syncStateRef.current.primaryWebhookUrl!)
        : null;
      // El webhook elegido por el usuario gana sobre el primero de la lista,
      // igual que en getPrimaryRealWebhookUrl(); findFirstRealWebhook es solo fallback.
      const webhookUrl =
        (explicitWebhook && isRealDiscordWebhookUrl(explicitWebhook)
          ? sanitizeWebhookUrl(explicitWebhook)
          : null) ||
        storedWebhook ||
        findFirstRealWebhook(srvList);

      if (!webhookUrl) {
        return null;
      }

      // La ref se actualiza ya: otro PATCH encolado debe ver este webhook y,
      // sobre todo, el ID de índice que el PATCH anterior haya publicado.
      const pendingSync: DiscordSyncState = {
        ...syncStateRef.current,
        primaryWebhookUrl: webhookUrl,
        status: 'syncing',
        lastError: null,
      };
      syncStateRef.current = pendingSync;
      setDiscordSyncState(pendingSync);

      try {
        const result = await DiscordSyncService.upsertMasterIndex(
          webhookUrl,
          syncStateRef.current.indexMessageId,
          syncStateRef.current.indexPageMessageIds || [],
          srvList,
          fldList,
          filList
        );

        const nextSyncState: DiscordSyncState = {
          indexMessageId: result.indexMessageId,
          indexPageMessageIds: result.indexPageMessageIds,
          primaryWebhookUrl: webhookUrl,
          status: 'synced',
          lastSyncedAt: Date.now(),
          lastError: null,
          syncedFilesCount: filList.filter(f => Boolean(f.discordRecordMessageIds?.[0])).length,
          syncedFoldersCount: fldList.filter(f => Boolean(f.discordRecordMessageId)).length,
        };
        syncStateRef.current = nextSyncState;
        setDiscordSyncState(nextSyncState);
        return result;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Error sincronizando índice con Discord.';
        const errorSync: DiscordSyncState = {
          ...syncStateRef.current,
          status: 'error',
          lastError: message,
        };
        syncStateRef.current = errorSync;
        setDiscordSyncState(errorSync);
        throw err;
      }
    });

    syncMutexRef.current = run.catch(() => undefined);
    return run;
  };

  /**
   * Initialize Master Index message in Discord right when connecting a new real webhook
   */
  const initializeDiscordSync = async (
    webhookUrl: string,
    serverList?: DiscordServer[]
  ): Promise<{ ok: boolean; indexMessageId?: string; error?: string }> => {
    const cleanUrl = sanitizeWebhookUrl(webhookUrl);
    if (!isRealDiscordWebhookUrl(cleanUrl)) {
      return { ok: false, error: 'URL de Webhook inválida.' };
    }

    try {
      const targetServers = serverList || serversRef.current;
      const res = await scheduleIndexPatch(targetServers, foldersRef.current, filesRef.current, cleanUrl);
      if (res?.indexMessageId) {
        logActivity({
          type: 'sync',
          title: 'Índice maestro creado en Discord',
          description: `Mensaje índice #${res.indexMessageId} inicializado en tu canal.`,
          details: `ID de recuperación: ${res.indexMessageId}`,
        });
        return { ok: true, indexMessageId: res.indexMessageId };
      }
      return { ok: false, error: 'No se pudo inicializar el índice.' };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Error inicializando índice en Discord.',
      };
    }
  };

  /**
   * Force full sync of all real servers, folders, and files into Discord structured text messages
   */
  const syncAllToDiscord = async (): Promise<{ ok: boolean; indexMessageId?: string; error?: string }> => {
    const webhookUrl = getPrimaryRealWebhookUrl();
    if (!webhookUrl) {
      return { ok: false, error: 'Configura primero un canal con un Webhook real de Discord.' };
    }

    setDiscordSyncState(prev => ({ ...prev, status: 'syncing', lastError: null }));

    try {
      // 1. Ensure all non-demo folders have structured text messages.
      // Tras cada await se releen los refs: lo que se haya creado/renombrado mientras
      // tanto no debe sobrescribirse con la instantánea inicial del bucle.
      const folderIds = foldersRef.current.map(folder => folder.id);
      for (const folderId of folderIds) {
        // La biblioteca puede acortarse durante un await (papelera, purga, restore):
        // indexar la ref viva por posición daría undefined y abortaría el sync.
        const folder = foldersRef.current.find(item => item.id === folderId);
        if (!folder) continue;
        const syncedFolder = await DiscordSyncService.upsertFolderMessage(webhookUrl, folder);
        const nextFolders = foldersRef.current.map(f =>
          f.id === syncedFolder.id
            ? { ...f, discordRecordMessageId: syncedFolder.discordRecordMessageId || f.discordRecordMessageId }
            : f
        );
        foldersRef.current = nextFolders;
        setFolders(nextFolders);
      }

      // 2. Ensure all real files have structured text messages (mismo criterio).
      const fileIds = filesRef.current.map(file => file.id);
      for (const fileId of fileIds) {
        const file = filesRef.current.find(item => item.id === fileId);
        if (!file || !isRealDisboxFile(file)) continue;
        const syncedFile = await DiscordSyncService.upsertFileMessages(webhookUrl, file);
        const nextFiles = filesRef.current.map(f =>
          f.id === syncedFile.id
            ? { ...f, discordRecordMessageIds: syncedFile.discordRecordMessageIds || f.discordRecordMessageIds }
            : f
        );
        filesRef.current = nextFiles;
        setFiles(nextFiles);
      }

      // 3. Upsert Master Index con el estado vigente en ese momento.
      const res = await scheduleIndexPatch(undefined, undefined, undefined, webhookUrl);

      logActivity({
        type: 'sync',
        title: 'Catálogo sincronizado en Discord',
        description: `Se guardaron ${foldersRef.current.length} carpetas y ${filesRef.current.filter(f => f.discordRecordMessageIds?.length).length} archivos en mensajes de texto.`,
        details: res?.indexMessageId ? `Índice: ${res.indexMessageId}` : undefined,
      });

      return { ok: true, indexMessageId: res?.indexMessageId };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error sincronizando con Discord.';
      setDiscordSyncState(prev => ({ ...prev, status: 'error', lastError: msg }));
      return { ok: false, error: msg };
    }
  };

  /**
   * Restore complete workspace from Discord text messages using Webhook + Index Message ID/Link
   */
  const restoreFromDiscordIndex = async (
    webhookUrl: string,
    messageIdOrLink: string,
    onProgress?: (msg: string) => void
  ): Promise<{
    ok: boolean;
    filesCount?: number;
    foldersCount?: number;
    warnings?: string[];
    error?: string;
  }> => {
    try {
      setDiscordSyncState(prev => ({ ...prev, status: 'syncing', lastError: null }));
      const restored = await DiscordSyncService.restoreWorkspaceFromIndex(
        webhookUrl,
        messageIdOrLink,
        onProgress
      );

      serversRef.current = restored.servers;
      foldersRef.current = restored.folders;
      filesRef.current = restored.files;

      setServers(restored.servers);
      setFolders(restored.folders);
      setFiles(restored.files);
      clearWorkspaceViewState();

      const nextSync: DiscordSyncState = {
        indexMessageId: restored.indexMessageId,
        indexPageMessageIds: restored.indexPageMessageIds,
        primaryWebhookUrl: sanitizeWebhookUrl(webhookUrl),
        status: 'synced',
        lastSyncedAt: Date.now(),
        lastError: null,
        syncedFilesCount: restored.files.length,
        syncedFoldersCount: restored.folders.length,
      };
      syncStateRef.current = nextSync;
      setDiscordSyncState(nextSync);

      safeStorageSet('disbox_has_connected_v2', 'true');

      logActivity({
        type: 'restore',
        title: 'Biblioteca restaurada desde Discord',
        description: `Recuperados ${restored.files.length} archivos y ${restored.folders.length} carpetas desde mensajes de texto.`,
        details: `Índice #${restored.indexMessageId}`,
      });

      return {
        ok: true,
        filesCount: restored.files.length,
        foldersCount: restored.folders.length,
        warnings: restored.warnings,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo restaurar desde Discord.';
      setDiscordSyncState(prev => ({ ...prev, status: 'error', lastError: msg }));
      return { ok: false, error: msg };
    }
  };

  /** El webhook primario sigue al servidor/canal elegido; nunca queda un fantasma. */
  const setPrimaryWebhookUrl = (url: string | null) => {
    const clean = url && isRealDiscordWebhookUrl(url) ? sanitizeWebhookUrl(url) : null;
    if ((syncStateRef.current.primaryWebhookUrl || null) === clean) return;
    const next = { ...syncStateRef.current, primaryWebhookUrl: clean };
    syncStateRef.current = next;
    setDiscordSyncState(next);
  };

  /** Incorpora los IDs de Discord sin perder cambios locales hechos durante el await. */
  const applySyncedFileToState = (
    synced: DisboxFile,
    webhookUrl: string,
    skipIndexPatch = false
  ): Promise<{ indexMessageId: string; indexPageMessageIds: string[] } | null> | null => {
    const next = filesRef.current.map(f =>
      f.id === synced.id
        ? { ...f, discordRecordMessageIds: synced.discordRecordMessageIds || f.discordRecordMessageIds }
        : f
    );
    filesRef.current = next;
    setFiles(next);
    if (skipIndexPatch) return null;
    // El índice se actualiza igual que en cualquier otra modificación de un archivo.
    return scheduleIndexPatch(undefined, undefined, undefined, webhookUrl);
  };

  /**
   * Persist renewed CDN attachment URLs in state and Discord file record message
   */
  const refreshFileChunkUrls = (fileId: string, updatedChunks: FileChunk[]) => {
    let targetFile: DisboxFile | null = null;
    const nextFiles = filesRef.current.map(f => {
      if (f.id === fileId) {
        targetFile = { ...f, chunks: updatedChunks, updatedAt: Date.now() };
        return targetFile;
      }
      return f;
    });
    filesRef.current = nextFiles;
    setFiles(nextFiles);

    const webhookUrl = getPrimaryRealWebhookUrl();
    if (webhookUrl && targetFile && isRealDisboxFile(targetFile)) {
      DiscordSyncService.upsertFileMessages(webhookUrl, targetFile)
        .then(synced => applySyncedFileToState(synced, webhookUrl))
        .catch(err => {
          console.warn('No se pudo actualizar URLs renovadas en Discord:', err);
        });
    }
  };

  // Metrics: la papelera no cuenta como espacio usado ni genera filtros de etiquetas.
  const activeFilesForMetrics = files.filter(f => !f.deletedAt);
  const totalBytesStored = activeFilesForMetrics.reduce((acc, f) => acc + f.size, 0);
  const totalChunksStored = activeFilesForMetrics.reduce((acc, f) => acc + f.chunks.length, 0);
  const totalFilesCount = activeFilesForMetrics.length;
  const allUniqueTags = Array.from(
    new Set(activeFilesForMetrics.flatMap(f => f.tags || []))
  ).filter(tag => tag && !isInternalBackupTag(tag));

  // Server management
  const addServer = (serverData: Omit<DiscordServer, 'id' | 'createdAt'>): DiscordServer => {
    const newServer: DiscordServer = {
      ...serverData,
      id: 'srv_' + Math.random().toString(36).substring(2, 9),
      createdAt: Date.now(),
    };
    const nextServers = [...serversRef.current, newServer];
    serversRef.current = nextServers;
    setServers(nextServers);

    // El índice debe crearse en el servidor recién elegido, no en el primero antiguo.
    const realHook = findFirstRealWebhook([newServer]);
    if (realHook) {
      setPrimaryWebhookUrl(realHook);
      scheduleIndexPatch(nextServers, foldersRef.current, filesRef.current, realHook).catch(console.warn);
    }
    return newServer;
  };

  const updateServer = (updatedServer: DiscordServer) => {
    const nextServers = serversRef.current.map(s => (s.id === updatedServer.id ? updatedServer : s));
    serversRef.current = nextServers;
    setServers(nextServers);
    if (getPrimaryRealWebhookUrl()) {
      scheduleIndexPatch(nextServers).catch(console.warn);
    }
  };

  const deleteServer = (serverId: string) => {
    const nextServers = serversRef.current.filter(s => s.id !== serverId);
    serversRef.current = nextServers;
    setServers(nextServers);
    if (activeServerId === serverId) {
      setActiveServerId('all');
    }
    if (findFirstRealWebhook(nextServers)) {
      scheduleIndexPatch(nextServers).catch(console.warn);
    } else {
      // Sin canales reales no debe quedar un webhook fantasma como fallback.
      setPrimaryWebhookUrl(null);
    }
  };

  const addChannel = (
    serverId: string,
    channelData: Omit<DiscordChannel, 'id' | 'totalChunksStored' | 'totalBytesStored'>
  ) => {
    const newChannel: DiscordChannel = {
      ...channelData,
      id: 'chn_' + Math.random().toString(36).substring(2, 9),
      totalChunksStored: 0,
      totalBytesStored: 0,
      status: channelData.isSimulated ? 'online' : 'untested',
    };

    const nextServers = serversRef.current.map(s =>
      s.id === serverId ? { ...s, channels: [...s.channels, newChannel] } : s
    );
    serversRef.current = nextServers;
    setServers(nextServers);
    const targetServer = nextServers.find(s => s.id === serverId);
    const ownHook = !newChannel.isSimulated && isRealDiscordWebhookUrl(newChannel.webhookUrl)
      ? sanitizeWebhookUrl(newChannel.webhookUrl)
      : null;
    const realHook = ownHook || (targetServer ? findFirstRealWebhook([targetServer]) : null);
    if (realHook) {
      // Las fichas nuevas deben ir al canal añadido (o a su servidor), no a otro servidor.
      setPrimaryWebhookUrl(realHook);
      scheduleIndexPatch(nextServers, foldersRef.current, filesRef.current, realHook).catch(console.warn);
    }
  };

  const updateChannel = (serverId: string, updatedChannel: DiscordChannel) => {
    const previous = serversRef.current
      .find(s => s.id === serverId)
      ?.channels.find(c => c.id === updatedChannel.id);
    const wasPrimary = Boolean(
      previous &&
        syncStateRef.current.primaryWebhookUrl &&
        sanitizeWebhookUrl(previous.webhookUrl) ===
          sanitizeWebhookUrl(syncStateRef.current.primaryWebhookUrl!)
    );
    const nextServers = serversRef.current.map(s =>
      s.id === serverId
        ? { ...s, channels: s.channels.map(c => (c.id === updatedChannel.id ? updatedChannel : c)) }
        : s
    );
    serversRef.current = nextServers;
    setServers(nextServers);
    if (wasPrimary) setPrimaryWebhookUrl(updatedChannel.webhookUrl);
    if (findFirstRealWebhook(nextServers)) {
      scheduleIndexPatch(nextServers).catch(console.warn);
    }
  };

  const deleteChannel = (serverId: string, channelId: string) => {
    const nextServers = serversRef.current.map(s =>
      s.id === serverId ? { ...s, channels: s.channels.filter(c => c.id !== channelId) } : s
    );
    serversRef.current = nextServers;
    setServers(nextServers);
    const realHook = findFirstRealWebhook(nextServers);
    if (realHook) {
      setPrimaryWebhookUrl(realHook);
      scheduleIndexPatch(nextServers).catch(console.warn);
    } else {
      // Igual que deleteServer: sin webhooks reales no queda un primario fantasma.
      setPrimaryWebhookUrl(null);
    }
  };

  useEffect(() => {
    const unsubscribe = subscribeWebhookRateLimits(event => {
      setServers(prev => {
        let changed = false;
        const next = prev.map(srv => ({
          ...srv,
          channels: srv.channels.map(ch => {
            if (sanitizeWebhookUrl(ch.webhookUrl) === event.webhookUrl) {
              changed = true;
              return {
                ...ch,
                rateLimitHits: (ch.rateLimitHits || 0) + 1,
                lastRateLimitAt: event.occurredAt,
                lastRetryAfterMs: event.retryAfterMs,
                lastError: `Límite de velocidad Discord (429) · Espera ${(event.retryAfterMs / 1000).toFixed(1)}s`,
              };
            }
            return ch;
          }),
        }));
        if (changed) {
          serversRef.current = next;
        }
        return changed ? next : prev;
      });
    });
    return unsubscribe;
  }, []);

  const testChannelWebhook = async (serverId: string, channelId: string): Promise<boolean> => {
    const server = serversRef.current.find(s => s.id === serverId);
    const channel = server?.channels.find(c => c.id === channelId);
    if (!channel) return false;

    setCheckingChannelIds(prev => (prev.includes(channelId) ? prev : [...prev, channelId]));
    try {
      const res = await StorageEngine.testWebhook(channel.webhookUrl);
      const checkedAt = Date.now();

      setServers(prev => {
        const next = prev.map(srv =>
          srv.id === serverId
            ? {
                ...srv,
                channels: srv.channels.map(c =>
                  c.id === channelId
                    ? {
                        ...c,
                        status: res.ok ? ('online' as const) : ('error' as const),
                        lastPingMs: res.latencyMs,
                        lastCheckedAt: checkedAt,
                        lastError: res.ok ? undefined : res.error,
                        rateLimitRemaining:
                          res.rateLimitRemaining !== undefined
                            ? res.rateLimitRemaining
                            : c.rateLimitRemaining,
                        rateLimitLimit:
                          res.rateLimitLimit !== undefined ? res.rateLimitLimit : c.rateLimitLimit,
                      }
                    : c
                ),
              }
            : srv
        );
        serversRef.current = next;
        return next;
      });
      return res.ok;
    } finally {
      setCheckingChannelIds(prev => prev.filter(id => id !== channelId));
    }
  };

  const runHealthTargets = async (serverIds: string[]): Promise<void> => {
    checkingHealthRef.current = true;
    setIsCheckingHealth(true);
    try {
      for (const serverId of serverIds) {
        const srv = serversRef.current.find(item => item.id === serverId);
        if (!srv) continue;
        for (const ch of srv.channels) {
          await testChannelWebhook(srv.id, ch.id);
          // Brief spacing between probes so bulk diagnostics do not self-trigger 429 bursts
          if (!ch.isSimulated && isRealDiscordWebhookUrl(ch.webhookUrl)) {
            await new Promise(resolve => setTimeout(resolve, 260));
          }
        }
      }
    } finally {
      checkingHealthRef.current = false;
      setIsCheckingHealth(false);
      // Las peticiones llegadas mientras se comprobaba no se pierden: se agrupan
      // en una última pasada en lugar de descartarse silenciosamente.
      const pending = Array.from(healthCheckPendingRef.current);
      healthCheckPendingRef.current.clear();
      if (pending.length > 0) {
        const nextIds = pending.includes('*')
          ? serversRef.current.map(item => item.id)
          : pending;
        await runHealthTargets(nextIds);
      }
    }
  };

  const checkAllChannelsHealth = async (targetServerId?: string): Promise<void> => {
    if (checkingHealthRef.current) {
      healthCheckPendingRef.current.add(targetServerId ?? '*');
      await healthCheckQueueRef.current;
      return;
    }
    const ids = targetServerId ? [targetServerId] : serversRef.current.map(item => item.id);
    const run = healthCheckQueueRef.current
      .catch(() => undefined)
      .then(() => runHealthTargets(ids));
    healthCheckQueueRef.current = run.catch(() => undefined);
    await run;
  };

  const clearChannelWarnings = (serverId: string, channelId: string) => {
    setServers(prev => {
      const next = prev.map(srv =>
        srv.id === serverId
          ? {
              ...srv,
              channels: srv.channels.map(c =>
                c.id === channelId
                  ? {
                      ...c,
                      rateLimitHits: 0,
                      lastRateLimitAt: undefined,
                      lastRetryAfterMs: undefined,
                      lastError: c.status === 'error' ? c.lastError : undefined,
                    }
                  : c
              ),
            }
          : srv
      );
      serversRef.current = next;
      return next;
    });
  };

  /** Incluye la carpeta raíz y todas sus descendientes (por parentId actual). */
  const getFolderSubtreeIds = (rootId: string): string[] => {
    const ids = [rootId];
    let changed = true;
    while (changed) {
      changed = false;
      for (const folder of foldersRef.current) {
        if (folder.parentId && ids.includes(folder.parentId) && !ids.includes(folder.id)) {
          ids.push(folder.id);
          changed = true;
        }
      }
    }
    return ids;
  };

  // Folder management with automatic Discord text-message persistence
  const createFolder = (
    name: string,
    color = '#6366F1',
    parentId: string | null = currentFolderId
  ): DisboxFolder => {
    const newFolder: DisboxFolder = {
      id: 'fld_' + Math.random().toString(36).substring(2, 9),
      name: name.trim() || 'Nueva Carpeta',
      parentId,
      color,
      createdAt: Date.now(),
    };

    const nextFolders = [...foldersRef.current, newFolder];
    foldersRef.current = nextFolders;
    setFolders(nextFolders);

    logActivity({
      type: 'folder_create',
      title: 'Carpeta creada',
      description: `Se creó la carpeta "${newFolder.name}"`,
      folderName: newFolder.name,
    });

    const webhookUrl = getPrimaryRealWebhookUrl();
    if (webhookUrl) {
      DiscordSyncService.upsertFolderMessage(webhookUrl, newFolder)
        .then(syncedFolder => {
          // Solo se incorpora el ID de Discord; cualquier cambio local posterior prevalece.
          const updated = foldersRef.current.map(f =>
            f.id === syncedFolder.id
              ? { ...f, discordRecordMessageId: syncedFolder.discordRecordMessageId || f.discordRecordMessageId }
              : f
          );
          foldersRef.current = updated;
          setFolders(updated);
          return scheduleIndexPatch(serversRef.current, updated, filesRef.current, webhookUrl);
        })
        .catch(err => {
          setDiscordSyncState(prev => ({
            ...prev,
            status: 'error',
            lastError: err instanceof Error ? err.message : 'Error guardando carpeta en Discord.',
          }));
        });
    }

    return newFolder;
  };

  const updateFolder = (folderId: string, updates: Partial<DisboxFolder>) => {
    let targetFolder: DisboxFolder | null = null;
    const nextFolders = foldersRef.current.map(f => {
      if (f.id === folderId) {
        targetFolder = { ...f, ...updates };
        return targetFolder;
      }
      return f;
    });
    foldersRef.current = nextFolders;
    setFolders(nextFolders);

    const webhookUrl = getPrimaryRealWebhookUrl();
    if (webhookUrl && targetFolder) {
      DiscordSyncService.upsertFolderMessage(webhookUrl, targetFolder)
        .then(synced => {
          const updated = foldersRef.current.map(f =>
            f.id === synced.id
              ? { ...f, discordRecordMessageId: synced.discordRecordMessageId || f.discordRecordMessageId }
              : f
          );
          foldersRef.current = updated;
          setFolders(updated);
          return scheduleIndexPatch(serversRef.current, updated, filesRef.current, webhookUrl);
        })
        .catch(err => {
          setDiscordSyncState(prev => ({
            ...prev,
            status: 'error',
            lastError: err instanceof Error ? err.message : 'Error actualizando carpeta en Discord.',
          }));
        });
    }
  };

  const renameFolder = (folderId: string, newName: string) => {
    if (!newName.trim()) return;
    updateFolder(folderId, { name: newName.trim() });
  };

  const deleteFolder = (folderId: string) => {
    const folder = foldersRef.current.find(f => f.id === folderId);
    if (!folder || folder.deletedAt) return;

    const folderIds = getFolderSubtreeIds(folderId);
    const now = Date.now();
    const affectedFolders: DisboxFolder[] = [];
    const nextFolders = foldersRef.current.map(f => {
      if (folderIds.includes(f.id) && !f.deletedAt) {
        const trashed: DisboxFolder = { ...f, deletedAt: now, previousParentId: f.parentId };
        affectedFolders.push(trashed);
        return trashed;
      }
      return f;
    });

    const affectedFiles: DisboxFile[] = [];
    const nextFiles = filesRef.current.map(file => {
      if (file.folderId && folderIds.includes(file.folderId) && !file.deletedAt) {
        const trashed: DisboxFile = {
          ...file,
          deletedAt: now,
          previousFolderId: file.folderId,
          updatedAt: now,
        };
        affectedFiles.push(trashed);
        return trashed;
      }
      return file;
    });

    foldersRef.current = nextFolders;
    filesRef.current = nextFiles;
    setFolders(nextFolders);
    setFiles(nextFiles);
    const affectedFileIds = affectedFiles.map(f => f.id);
    setSelectedFileIds(prev => prev.filter(id => !affectedFileIds.includes(id)));
    closeModalsForFiles(new Set(affectedFileIds));
    if (currentFolderId && folderIds.includes(currentFolderId)) {
      setCurrentFolderId(null);
    }

    logActivity({
      type: 'folder_delete',
      title: 'Carpeta movida a papelera',
      description: `Se movió la carpeta "${folder.name}" y su contenido a la papelera`,
      folderName: folder.name,
    });

    const webhookUrl = getPrimaryRealWebhookUrl();
    if (webhookUrl) {
      (async () => {
        for (const file of affectedFiles) {
          if (isRealDisboxFile(file)) {
            await DiscordSyncService.upsertFileMessages(webhookUrl, file).catch(() => undefined);
          }
        }
        for (const trashedFolder of affectedFolders) {
          await DiscordSyncService.upsertFolderMessage(webhookUrl, trashedFolder).catch(() => undefined);
        }
        // Sin instantáneas: el PATCH se ejecuta dentro del mutex y debe leer los
        // refs vigentes, no el estado de cuando empezó esta carpeta.
        await scheduleIndexPatch(undefined, undefined, undefined, webhookUrl);
      })().catch(err => {
        setDiscordSyncState(prev => ({
          ...prev,
          status: 'error',
          lastError: err instanceof Error ? err.message : 'Error actualizando carpeta en Discord.',
        }));
      });
    }
  };

  const trashFolder = (folderId: string) => {
    deleteFolder(folderId);
  };

  const clearCompletedUploads = () => {
    setUploadQueue(prev => prev.filter(t => t.status !== 'completed' && t.status !== 'error'));
  };

  // Strict File Upload Engine with Discord text-message persistence & atomic rollback
  const uploadFileList = async (
    fileList: File[],
    customChunkSize?: number,
    preferredServerId?: string,
    folderOverride?: string | null,
    signal?: AbortSignal,
    preloadedBuffer?: ArrayBuffer
  ): Promise<{ succeeded: number; failed: number; errors: string[]; uploadedFiles?: DisboxFile[] }> => {
    const chunkSizeMb = customChunkSize || settings.defaultChunkSizeMb || 24;
    let succeeded = 0;
    let failed = 0;
    const errors: string[] = [];
    const uploadedFiles: DisboxFile[] = [];

    for (const file of fileList) {
      if (signal?.aborted) {
        throw new DOMException('Copia de seguridad cancelada.', 'AbortError');
      }
      const pendingId = 'pending_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
      const task: UploadProgress = {
        fileId: pendingId,
        fileName: file.name,
        totalBytes: file.size,
        uploadedBytes: 0,
        percent: 0,
        currentChunkIndex: 0,
        totalChunks: Math.max(1, Math.ceil(file.size / (chunkSizeMb * 1024 * 1024))),
        speedBps: 0,
        status: 'chunking',
      };

      setUploadQueue(prev => [task, ...prev]);

      try {
        const disboxFile = await StorageEngine.uploadFile(
          file,
          folderOverride !== undefined ? folderOverride : currentFolderId,
          serversRef.current,
          preferredServerId
            ? { ...settings.strategy, preferredServerId }
            : settings.strategy,
          {
            chunkSizeMb,
            signal,
            preloadedBuffer,
            onProgress: p => {
              // La tarea se identifica siempre por su ID de cola: StorageEngine puede
              // generar un fileId nuevo al reintentar con un tamaño de parte menor.
              setUploadQueue(prev =>
                prev.map(item => (item.fileId === pendingId ? { ...p, fileId: pendingId } : item))
              );
            },
            onBeforeCommit: async uploadedFile => {
              const hasRealChunk = uploadedFile.chunks.some(c =>
                isRealDiscordWebhookUrl(c.webhookUrl)
              );
              const primaryHook =
                getPrimaryRealWebhookUrl() ||
                uploadedFile.chunks.find(c => isRealDiscordWebhookUrl(c.webhookUrl))?.webhookUrl ||
                null;

              if (!hasRealChunk || !primaryHook) {
                return uploadedFile;
              }

              // 1. Write structured DISBOX:FILE text message(s) in Discord
              const fileWithRecord = await DiscordSyncService.upsertFileMessages(
                primaryHook,
                uploadedFile
              );

              // 2. Ensure Master Index in Discord includes this file immediately.
              // Se fusiona al ejecutarse el patch (no al encolarlo) para no perder
              // archivos que otra subida haya confirmado mientras tanto.
              await scheduleIndexPatch(
                serversRef.current,
                foldersRef.current,
                current => [fileWithRecord, ...current.filter(f => f.id !== fileWithRecord.id)],
                primaryHook
              );

              return fileWithRecord;
            },
          }
        );

        const nextFiles = [disboxFile, ...filesRef.current.filter(f => f.id !== disboxFile.id)];
        filesRef.current = nextFiles;
        setFiles(nextFiles);
        setServers([...serversRef.current]);
        uploadedFiles.push(disboxFile);
        succeeded++;

        logActivity({
          type: 'upload',
          title: 'Archivo subido y asegurado',
          description: `Se subió "${disboxFile.name}" (${disboxFile.chunks.length} partes) y su ficha de texto en Discord.`,
          fileName: disboxFile.name,
          fileSize: disboxFile.size,
          details: disboxFile.discordRecordMessageIds?.[0]
            ? `Registro #${disboxFile.discordRecordMessageIds[0]}`
            : `${disboxFile.chunks.length} partes`,
        });
      } catch (err: unknown) {
        failed++;
        const errMsg =
          err instanceof Error ? err.message : 'Error al subir y confirmar archivo en Discord.';
        errors.push(`${file.name}: ${errMsg}`);
        setUploadQueue(prev =>
          prev.map(item =>
            item.fileId === pendingId
              ? {
                  ...item,
                  status: 'error',
                  errorMessage: errMsg,
                }
              : item
          )
        );
      }
    }

    return { succeeded, failed, errors, uploadedFiles };
  };

  // Download & Reassemble file with automatic expired link renewal
  const downloadFile = async (file: DisboxFile) => {
    try {
      const blob = await StorageEngine.reassembleAndDownload(
        file,
        undefined,
        updatedChunks => {
          refreshFileChunkUrls(file.id, updatedChunks);
        }
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      // Diferir la liberación para que el navegador termine de iniciar la descarga.
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err: unknown) {
      requestConfirm({
        title: 'Error de Descarga',
        message: `No se pudo descargar o reensamblar el archivo desde Discord: ${err instanceof Error ? err.message : 'Error desconocido'}`,
        confirmText: 'Entendido',
        isDestructive: false,
        onConfirm: () => {},
      });
    }
  };

  // deleteFile/deleteFiles siguen siendo la API pública: ahora envían a papelera (soft delete).
  const deleteFile = async (fileId: string) => {
    trashFile(fileId);
  };

  const deleteFiles = async (fileIds: string[]) => {
    trashFiles(fileIds);
  };

  const clearAllFiles = async () => {
    const webhookUrl = getPrimaryRealWebhookUrl() || undefined;
    const targets = [...filesRef.current];
    const targetIds = new Set(targets.map(file => file.id));
    // Mostrar el catálogo vacío de inmediato: borrar 100 archivos en Discord
    // podía tardar minutos con la pantalla todavía llena.
    const remaining = filesRef.current.filter(file => !targetIds.has(file.id));
    filesRef.current = remaining;
    setFiles(remaining);
    setSelectedFileIds([]);
    closeModalsForFiles(targetIds);

    for (const f of targets) {
      await StorageEngine.deleteFile(f, webhookUrl);
    }
    safeStorageRemove(STORAGE_KEYS.FILES);

    if (webhookUrl) {
      scheduleIndexPatch(
        undefined,
        undefined,
        current => current.filter(file => !targetIds.has(file.id)),
        webhookUrl
      ).catch(console.warn);
    }
  };

  const clearDemoData = async () => {
    const demoFiles = filesRef.current.filter(f => !isRealDisboxFile(f));
    for (const f of demoFiles) {
      await StorageEngine.deleteFile(f);
    }

    const realFiles = filesRef.current.filter(isRealDisboxFile);
    const realServers = serversRef.current.filter(s =>
      s.channels.some(c => !c.isSimulated && isRealDiscordWebhookUrl(c.webhookUrl))
    );
    const usedFolderIds = new Set(
      realFiles.flatMap(f => [f.folderId, f.previousFolderId].filter(Boolean) as string[])
    );
    const realFolders = realFiles.length > 0
      ? foldersRef.current
      : foldersRef.current.filter(f => usedFolderIds.has(f.id));

    filesRef.current = realFiles;
    foldersRef.current = realFolders;
    serversRef.current = realServers;

    setFiles(realFiles);
    setFolders(realFolders);
    setServers(realServers);
    setSelectedFileIds([]);
    setActiveServerId(
      realServers.some(s => s.id === activeServerId) ? activeServerId : (realServers[0]?.id || 'all')
    );
    clearActivities();
    // No regenerar el índice: conservamos el ID/páginas/webhook para poder recuperar la biblioteca.
    setDiscordSyncState(prev => ({
      ...prev,
      status: prev.indexMessageId && prev.primaryWebhookUrl ? 'idle' : prev.status,
    }));
  };

  const syncUpdatedFileToDiscord = (
    updatedFile: DisboxFile,
    skipIndexPatch = false
  ): Promise<void> => {
    const webhookUrl = getPrimaryRealWebhookUrl();
    if (!webhookUrl || !isRealDisboxFile(updatedFile)) return Promise.resolve();

    return DiscordSyncService.upsertFileMessages(webhookUrl, updatedFile)
      .then(async synced => {
        // Incorpora solo los IDs de Discord y refresca el índice salvo que el
        // llamador ya vaya a hacer un único PATCH global para todo el lote.
        const patch = applySyncedFileToState(synced, webhookUrl, skipIndexPatch);
        if (patch) await patch;
      })
      .catch(err => {
        setDiscordSyncState(prev => ({
          ...prev,
          status: 'error',
          lastError: err instanceof Error ? err.message : 'Error actualizando archivo en Discord.',
        }));
      });
  };

  /** Hard delete compartido: quita de pantalla al instante y borra en Discord después. */
  const permanentlyRemove = async (
    filesToDelete: DisboxFile[],
    foldersToDelete: DisboxFolder[],
    activity: Omit<ActivityItem, 'id' | 'timestamp'> | null
  ) => {
    const webhookUrl = getPrimaryRealWebhookUrl() || undefined;
    const fileIds = new Set(filesToDelete.map(f => f.id));
    const folderIds = new Set(foldersToDelete.map(f => f.id));

    // La UI no debe esperar a la red: si un webhook tarda o falla, el archivo
    // ya tiene que haber desaparecido. El índice se publica al final con el
    // estado local vigente.
    const nextFiles = filesRef.current.filter(f => !fileIds.has(f.id));
    const nextFolders = foldersRef.current.filter(f => !folderIds.has(f.id));
    filesRef.current = nextFiles;
    foldersRef.current = nextFolders;
    setFiles(nextFiles);
    setFolders(nextFolders);
    setSelectedFileIds(prev => prev.filter(id => !fileIds.has(id)));
    closeModalsForFiles(fileIds);
    if (currentFolderId && folderIds.has(currentFolderId)) setCurrentFolderId(null);

    const deletionErrors: string[] = [];
    for (const file of filesToDelete) {
      try {
        await StorageEngine.deleteFile(file, webhookUrl);
      } catch (err) {
        // Un fallo parcial no debe impedir limpiar el resto ni el índice:
        // dejaríamos archivos visibles apuntando a particiones ya borradas.
        deletionErrors.push(`${file.name}: ${err instanceof Error ? err.message : 'error al borrar'}`);
      }
    }
    if (deletionErrors.length > 0) console.warn('Borrado parcial en Discord:', deletionErrors);

    if (webhookUrl) {
      try {
        for (const folder of foldersToDelete) {
          if (folder.discordRecordMessageId) {
            await DiscordSyncService.deleteTextMessage(webhookUrl, folder.discordRecordMessageId).catch(
              () => undefined
            );
          }
        }
        // La promesa principal no debe resolverse antes de haber actualizado el índice.
        await scheduleIndexPatch(undefined, undefined, undefined, webhookUrl);
      } catch (err) {
        console.warn('No se pudo actualizar el índice tras borrar archivos:', err);
      }
    }

    if (activity) logActivity(activity);
  };

  const trashFiles = (ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const now = Date.now();
    const changedFiles: DisboxFile[] = [];
    const nextFiles = filesRef.current.map(file => {
      if (!idSet.has(file.id) || file.deletedAt) return file;
      const trashed: DisboxFile = {
        ...file,
        deletedAt: now,
        previousFolderId: file.folderId,
        updatedAt: now,
      };
      changedFiles.push(trashed);
      return trashed;
    });
    if (changedFiles.length === 0) return;

    filesRef.current = nextFiles;
    setFiles(nextFiles);
    setSelectedFileIds(prev => prev.filter(id => !idSet.has(id)));
    closeModalsForFiles(idSet);

    const recordUpdates: Promise<void>[] = [];
    for (const file of changedFiles) {
      logActivity({
        type: 'trash',
        title: 'Archivo movido a papelera',
        description: `Se movió "${file.name}" a la papelera`,
        fileName: file.name,
      });
      // Un único PATCH global para todo el lote (evita N+1 llamadas al índice).
      recordUpdates.push(syncUpdatedFileToDiscord(file, true));
    }

    const webhookUrl = getPrimaryRealWebhookUrl();
    if (webhookUrl && changedFiles.some(isRealDisboxFile)) {
      void (async () => {
        // El PATCH debe esperar a las fichas: si no, el índice conserva los IDs
        // anteriores aunque las fichas ya describan los archivos en papelera.
        await Promise.all(recordUpdates);
        await scheduleIndexPatch(undefined, undefined, undefined, webhookUrl);
      })().catch(console.warn);
    }
  };

  const trashFile = (id: string) => {
    trashFiles([id]);
  };

  /** Restauración en lote: una sola actualización de estado y un solo PATCH del índice. */
  const restoreFiles = (ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const now = Date.now();
    const activeFolderIds = new Set(
      foldersRef.current.filter(folder => !folder.deletedAt).map(folder => folder.id)
    );
    const changed: DisboxFile[] = [];
    const nextFiles = filesRef.current.map(file => {
      if (!idSet.has(file.id) || !file.deletedAt) return file;
      const previousFolderId = file.previousFolderId ?? null;
      const previousFolderAvailable = Boolean(
        previousFolderId && activeFolderIds.has(previousFolderId)
      );
      const restored: DisboxFile = {
        ...file,
        deletedAt: null,
        // Si la carpeta sigue en papelera, conservamos el enlace para que
        // restoreFolder pueda reasociar el archivo cuando se restaure la carpeta.
        previousFolderId: previousFolderAvailable ? null : previousFolderId,
        folderId: previousFolderAvailable ? previousFolderId : null,
        updatedAt: now,
      };
      changed.push(restored);
      return restored;
    });
    if (changed.length === 0) return;

    filesRef.current = nextFiles;
    setFiles(nextFiles);
    setSelectedFileIds(prev => prev.filter(id => !idSet.has(id)));

    for (const file of changed) {
      logActivity({
        type: 'restore',
        title: 'Archivo restaurado',
        description: `Se restauró "${file.name}" desde la papelera`,
        fileName: file.name,
      });
    }

    const webhookUrl = getPrimaryRealWebhookUrl();
    if (webhookUrl) {
      void (async () => {
        await Promise.all(changed.map(file => syncUpdatedFileToDiscord(file, true)));
        await scheduleIndexPatch(undefined, undefined, undefined, webhookUrl);
      })().catch(console.warn);
    }
  };

  const restoreFile = (id: string) => restoreFiles([id]);

  const toggleStar = (id: string) => {
    const target = filesRef.current.find(file => file.id === id);
    if (!target) return;
    const updatedFile: DisboxFile = {
      ...target,
      isStarred: !target.isStarred,
      updatedAt: Date.now(),
    };
    const nextFiles = filesRef.current.map(file => (file.id === id ? updatedFile : file));

    filesRef.current = nextFiles;
    setFiles(nextFiles);
    logActivity({
      type: 'star',
      title: updatedFile.isStarred ? 'Archivo añadido a destacados' : 'Archivo quitado de destacados',
      description: `${updatedFile.isStarred ? 'Se destacó' : 'Se quitó de destacados'} "${updatedFile.name}"`,
      fileName: updatedFile.name,
    });
    syncUpdatedFileToDiscord(updatedFile);
  };

  const markFileOpened = (id: string) => {
    const file = filesRef.current.find(f => f.id === id);
    if (!file) return;
    const updated: DisboxFile = { ...file, lastOpenedAt: Date.now() };
    const nextFiles = filesRef.current.map(f => (f.id === id ? updated : f));
    filesRef.current = nextFiles;
    setFiles(nextFiles);
  };

  const readTextFile = async (file: DisboxFile): Promise<string> => {
    const blob = await StorageEngine.reassembleAndDownload(file);
    return blob.text();
  };

  const saveTextFile = async (
    name: string,
    content: string,
    mimeType: string,
    folderId?: string | null,
    replaceFileId?: string
  ): Promise<{ ok: boolean; error?: string; fileId?: string }> => {
    const file = new File([content], name, { type: mimeType });
    const { succeeded, errors, uploadedFiles } = await uploadFileList(
      [file],
      undefined,
      undefined,
      folderId === undefined ? undefined : folderId
    );
    if (succeeded > 0 && replaceFileId) {
      trashFile(replaceFileId);
    }
    return {
      ok: succeeded > 0,
      // Aditivo: permite etiquetar el manifiesto sin buscarlo por nombre.
      ...(uploadedFiles?.[0]?.id ? { fileId: uploadedFiles[0].id } : {}),
      ...(errors.length > 0 ? { error: errors.join(' · ') } : {}),
    };
  };

  /** Borrado definitivo en lote: una sola actualización y un solo índice. */
  const deleteFilesForever = async (ids: string[]) => {
    const idSet = new Set(ids);
    const targets = filesRef.current.filter(file => idSet.has(file.id));
    if (targets.length === 0) return;
    await permanentlyRemove(targets, [], {
      type: 'delete',
      title: targets.length === 1
        ? 'Archivo eliminado permanentemente'
        : `${targets.length} archivos eliminados permanentemente`,
      description: targets.length === 1
        ? `Se eliminó "${targets[0].name}" y sus particiones en Discord`
        : `Se eliminaron ${targets.length} archivos y sus particiones en Discord`,
      fileName: targets.length === 1 ? targets[0].name : undefined,
      fileSize: targets.reduce((acc, file) => acc + file.size, 0),
    });
  };

  const deleteFileForever = (id: string) => deleteFilesForever([id]);

  const deleteFolderForever = async (folderId: string) => {
    const folder = foldersRef.current.find(f => f.id === folderId);
    if (!folder) return;

    const folderIds = new Set(getFolderSubtreeIds(folderId));
    // `previousFolderId` se conserva al restaurar un archivo mientras su carpeta
    // sigue en papelera (CTX-12): usarlo aquí borraría un archivo ya activo.
    const filesToDelete = filesRef.current.filter(file =>
      (Boolean(file.folderId) && folderIds.has(file.folderId!)) ||
      (Boolean(file.deletedAt) && Boolean(file.previousFolderId) && folderIds.has(file.previousFolderId!))
    );
    const foldersToDelete = foldersRef.current.filter(f => folderIds.has(f.id));
    await permanentlyRemove(filesToDelete, foldersToDelete, {
      type: 'folder_delete',
      title: 'Carpeta eliminada permanentemente',
      description: `Se eliminó permanentemente la carpeta "${folder.name}" y su contenido`,
      folderName: folder.name,
    });
  };

  const restoreFolder = (folderId: string) => {
    const folder = foldersRef.current.find(f => f.id === folderId);
    if (!folder || !folder.deletedAt) return;

    const restoreIds = new Set<string>([folderId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const candidate of foldersRef.current) {
        if (!candidate.deletedAt || restoreIds.has(candidate.id)) continue;
        const parentId = candidate.previousParentId ?? candidate.parentId;
        if (parentId && restoreIds.has(parentId)) {
          restoreIds.add(candidate.id);
          changed = true;
        }
      }
    }

    const restoredFolders: DisboxFolder[] = [];
    const nextFolders = foldersRef.current.map(f => {
      if (!restoreIds.has(f.id) || !f.deletedAt) return f;
      const previousParentId = f.previousParentId ?? null;
      const parentFolder = previousParentId
        ? foldersRef.current.find(item => item.id === previousParentId)
        : null;
      const parentAvailable = Boolean(
        parentFolder && (!parentFolder.deletedAt || restoreIds.has(parentFolder.id))
      );
      const restored: DisboxFolder = {
        ...f,
        deletedAt: null,
        previousParentId: null,
        parentId: parentAvailable ? previousParentId : null,
      };
      restoredFolders.push(restored);
      return restored;
    });

    const validFolderIds = new Set(nextFolders.filter(f => !f.deletedAt).map(f => f.id));
    const restoredFiles: DisboxFile[] = [];
    const nextFiles = filesRef.current.map(file => {
      if (!file.deletedAt) return file;
      const linkedFolderId = file.previousFolderId ?? file.folderId;
      if (!linkedFolderId || !restoreIds.has(linkedFolderId) || !validFolderIds.has(linkedFolderId)) {
        return file;
      }
      const restored: DisboxFile = {
        ...file,
        deletedAt: null,
        previousFolderId: null,
        folderId: linkedFolderId,
        updatedAt: Date.now(),
      };
      restoredFiles.push(restored);
      return restored;
    });

    foldersRef.current = nextFolders;
    filesRef.current = nextFiles;
    setFolders(nextFolders);
    setFiles(nextFiles);

    logActivity({
      type: 'restore',
      title: 'Carpeta restaurada',
      description: `Se restauró la carpeta "${folder.name}" y su contenido`,
      folderName: folder.name,
    });

    const webhookUrl = getPrimaryRealWebhookUrl();
    if (webhookUrl) {
      (async () => {
        for (const restoredFolder of restoredFolders) {
          await DiscordSyncService.upsertFolderMessage(webhookUrl, restoredFolder).catch(() => undefined);
        }
        // Esperar a las fichas evita publicar un índice con los IDs antiguos.
        const recordUpdates = restoredFiles.map(file =>
          syncUpdatedFileToDiscord(file, true)
        );
        await Promise.all(recordUpdates);
        await scheduleIndexPatch(undefined, undefined, undefined, webhookUrl);
      })().catch(console.warn);
    }
  };

  const emptyTrash = async () => {
    const trashedFolders = foldersRef.current.filter(f => f.deletedAt);
    const trashedFolderIds = new Set(trashedFolders.map(f => f.id));
    // Un archivo restaurado mientras su carpeta sigue en papelera conserva
    // previousFolderId: no debe borrarse al vaciar la papelera.
    const filesToDelete = filesRef.current.filter(file =>
      Boolean(file.deletedAt) ||
      (Boolean(file.folderId) && trashedFolderIds.has(file.folderId!))
    );
    if (filesToDelete.length === 0 && trashedFolders.length === 0) return;

    await permanentlyRemove(filesToDelete, trashedFolders, {
      type: 'empty_trash',
      title: 'Papelera vaciada',
      description: `Se eliminaron permanentemente ${filesToDelete.length} archivo(s) y ${trashedFolders.length} carpeta(s)`,
      fileSize: filesToDelete.reduce((acc, file) => acc + file.size, 0),
    });
  };

  // Google Drive borra definitivamente lo que lleva más de 30 días en la papelera.
  // Esperamos a haber leído la cuenta: purgar con el estado local obsoleto podría
  // borrar en Discord archivos que otra sesión había restaurado.
  useEffect(() => {
    const token = astraSession?.token;
    if (token && astraRecoveryReadyFor !== token) return;

    // La purga es por cuenta: cambiar de sesión debe permitir una nueva evaluación.
    const accountKey = astraSession?.accountId || 'local';
    if (trashPurgeAccountRef.current !== accountKey) {
      trashPurgeAccountRef.current = accountKey;
      trashPurgeStartedRef.current = false;
    }

    const runPurge = () => {
      const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
      const expiredFolders = foldersRef.current.filter(
        f => Boolean(f.deletedAt) && f.deletedAt! < cutoff
      );
      const expiredFolderIds = new Set(expiredFolders.map(f => f.id));
      const expiredFiles = filesRef.current.filter(file =>
        (Boolean(file.deletedAt) && file.deletedAt! < cutoff) ||
        (Boolean(file.folderId) && expiredFolderIds.has(file.folderId!)) ||
        // Un archivo restaurado mientras su carpeta sigue en papelera conserva
        // previousFolderId: sigue activo y no debe purgarse con la carpeta.
        (Boolean(file.deletedAt) &&
          Boolean(file.previousFolderId) &&
          expiredFolderIds.has(file.previousFolderId!))
      );
      if (expiredFiles.length === 0 && expiredFolders.length === 0) return;

      void permanentlyRemove(expiredFiles, expiredFolders, {
        type: 'empty_trash',
        title: 'Papelera purgada automáticamente',
        description: `Se eliminaron ${expiredFiles.length} archivo(s) y ${expiredFolders.length} carpeta(s) con más de 30 días en la papelera`,
      }).catch(console.warn);
    };

    if (!trashPurgeStartedRef.current) {
      trashPurgeStartedRef.current = true;
      runPurge();
    }
    // Los elementos que caducen mientras la app sigue abierta también se purgan.
    const timer = window.setInterval(runPurge, 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [astraSession?.token, astraRecoveryReadyFor]);

  const renameFile = (fileId: string, newName: string) => {
    const file = filesRef.current.find(f => f.id === fileId);
    if (!file || !newName.trim()) return;

    const updatedFile: DisboxFile = {
      ...file,
      name: newName.trim(),
      extension: newName.includes('.') ? newName.split('.').pop()!.toLowerCase() : file.extension,
      updatedAt: Date.now(),
    };
    const nextFiles = filesRef.current.map(f => (f.id === fileId ? updatedFile : f));
    filesRef.current = nextFiles;
    setFiles(nextFiles);

    logActivity({
      type: 'rename',
      title: 'Archivo renombrado',
      description: `Se renombró "${file.name}" a "${newName.trim()}"`,
      fileName: newName.trim(),
    });

    syncUpdatedFileToDiscord(updatedFile);
  };

  const moveFile = (fileId: string, newFolderId: string | null) => {
    const file = filesRef.current.find(f => f.id === fileId);
    if (!file) return;
    const targetFolder = newFolderId ? foldersRef.current.find(f => f.id === newFolderId) : null;
    if (targetFolder?.deletedAt) {
      // Mover a una carpeta en la papelera ocultaría el archivo y vaciar la papelera lo borraría.
      return;
    }

    const updatedFile: DisboxFile = {
      ...file,
      folderId: newFolderId,
      updatedAt: Date.now(),
    };
    const nextFiles = filesRef.current.map(f => (f.id === fileId ? updatedFile : f));
    filesRef.current = nextFiles;
    setFiles(nextFiles);

    logActivity({
      type: 'move',
      title: 'Archivo movido',
      description: `Se movió "${file.name}" a ${targetFolder ? `"${targetFolder.name}"` : 'Directorio Raíz'}`,
      fileName: file.name,
      folderName: targetFolder ? targetFolder.name : 'Raíz',
    });

    syncUpdatedFileToDiscord(updatedFile);
  };

  const addTagToFile = (fileId: string, tag: string) => setTagsOnFile(fileId, [tag]);

  /** Añade varias etiquetas de una vez: una sola ficha en Discord, no una por tag. */
  const setTagsOnFile = (fileId: string, tags: string[]) => {
    const incoming = [...new Set(
      tags.map(tag => tag.trim().toLowerCase().replace(/^#/, '')).filter(Boolean)
    )];
    if (incoming.length === 0) return;

    let updatedFile: DisboxFile | null = null;
    const nextFiles = filesRef.current.map(f => {
      if (f.id !== fileId) return f;
      const currentTags = f.tags || [];
      const merged = [...new Set([...currentTags, ...incoming])];
      if (merged.length === currentTags.length && merged.every(tag => currentTags.includes(tag))) {
        return f;
      }
      updatedFile = { ...f, tags: merged, updatedAt: Date.now() };
      return updatedFile;
    });

    if (updatedFile) {
      filesRef.current = nextFiles;
      setFiles(nextFiles);
      syncUpdatedFileToDiscord(updatedFile);
    }
  };

  /* ---------------------- Definiciones persistentes de backup ---------------------- */
  const mutateBackupJobs = (
    mutator: (jobs: BackupJobDefinition[]) => BackupJobDefinition[]
  ): BackupJobDefinition[] => {
    const accountId = astraSessionRef.current?.accountId;
    const next = mutator(readBackupJobsFor(accountId));
    writeBackupJobsFor(accountId, next);
    setBackupJobs(next);
    return next;
  };

  const createBackupJob = (input: BackupJobDraft): BackupJobDefinition => {
    const now = Date.now();
    const intervalMinutes = Math.max(1, Math.floor(input.intervalMinutes ?? 15));
    const job: BackupJobDefinition = {
      id: input.id || `backup_${now}_${Math.random().toString(36).slice(2, 8)}`,
      name: input.name.trim() || 'Copia de seguridad',
      sourceKind: input.sourceKind,
      ...(input.nativePath ? { nativePath: input.nativePath } : {}),
      // El handle del File System Access API no es serializable: al recargar hay
      // que volver a elegir la carpeta, incluso si antes estaba disponible.
      needsReselect:
        input.needsReselect ??
        (input.sourceKind === 'web-handle'
          ? true
          : input.sourceKind === 'native-path'
            ? !input.nativePath
            : input.sourceKind === 'device'
              ? !window.astraDesktop?.isElectron
              : false),
      targetFolderId: input.targetFolderId ?? null,
      ...(input.targetFolderName ? { targetFolderName: input.targetFolderName } : {}),
      intervalMinutes,
      paused: input.paused ?? false,
      ...(input.retentionCopies ? { retentionCopies: input.retentionCopies } : {}),
      ...(input.chunkSizeMb ? { chunkSizeMb: input.chunkSizeMb } : {}),
      ...(input.excludePatterns ? { excludePatterns: input.excludePatterns } : {}),
      ...(input.maxFileBytes ? { maxFileBytes: input.maxFileBytes } : {}),
      lastRunAt: null,
      nextRunAt: input.paused ? undefined : now + intervalMinutes * 60_000,
      history: [],
      hashCache: {},
    };
    mutateBackupJobs(jobs => [...jobs.filter(item => item.id !== job.id), job]);
    return job;
  };

  const updateBackupJob = (
    id: string,
    patch: Partial<BackupJobDefinition>
  ): BackupJobDefinition | null => {
    let updated: BackupJobDefinition | null = null;
    mutateBackupJobs(jobs =>
      jobs.map(job => {
        if (job.id !== id) return job;
        updated = { ...job, ...patch, id: job.id };
        return updated;
      })
    );
    return updated;
  };

  const deleteBackupJob = (id: string) => {
    mutateBackupJobs(jobs => jobs.filter(job => job.id !== id));
    // El modal guarda los File/handles en memoria; debe soltar también su copia.
    emitBackupCommand({ type: 'remove', jobId: id });
  };

  const isBackupJobRunnable = (job: BackupJobDefinition): boolean => {
    if (job.paused) return false;
    if (job.sourceKind === 'native-path') {
      return Boolean(job.nativePath) &&
        typeof window !== 'undefined' &&
        Boolean(window.astraDesktop?.listFolder);
    }
    if (job.sourceKind === 'device') return !job.needsReselect;
    if (job.sourceKind === 'web-handle') return !job.needsReselect;
    // `input-files` sólo existe en memoria: el contexto no tiene los File, así
    // que nunca puede ejecutarse desde aquí tras recargar.
    if (job.sourceKind === 'input-files') return false;
    return true;
  };

  const recordBackupJobRun = (
    jobId: string,
    startedAt: number,
    result: BackupResult,
    cancelled: boolean,
    manifestId?: string
  ) => {
    const finishedAt = Date.now();
    const status: BackupHistoryEntry['status'] = cancelled
      ? 'cancelled'
      : result.errors.length > 0
        ? 'partial'
        : 'ok';
    mutateBackupJobs(jobs =>
      jobs.map(job => {
        if (job.id !== jobId) return job;
        const entry: BackupHistoryEntry = {
          id: `run_${finishedAt}_${Math.random().toString(36).slice(2, 7)}`,
          jobId,
          startedAt,
          finishedAt,
          status,
          uploaded: result.uploaded,
          updated: result.updated,
          skipped: result.skipped,
          errors: result.errors.length,
          bytesUploaded: result.bytesUploaded ?? 0,
          ...(manifestId ? { manifestId } : {}),
        };
        return {
          ...job,
          lastRunAt: finishedAt,
          nextRunAt: job.paused
            ? undefined
            : finishedAt + job.intervalMinutes * 60_000,
          lastSummary: `${result.uploaded} nuevos · ${result.updated} actualizados · ${result.skipped} sin cambios`,
          error: result.errors[0] ?? null,
          history: [...(job.history || []), entry].slice(
            -Math.max(1, Math.min(20, job.retentionCopies ?? 3))
          ),
        };
      })
    );
  };

  // Backup de una carpeta local: recrea la estructura, sube solo cambios y marca cada archivo.
  const syncFolderBackup = async (
    entries: BackupFileEntry[],
    rootFolderId: string | null,
    options?: {
      chunkSizeMb?: number;
      signal?: AbortSignal;
      onProgress?: (progress: BackupProgress) => void;
      excludePatterns?: string[];
      hashCache?: Record<string, BackupHashEntry>;
      jobId?: string;
      writeManifest?: boolean;
    }
  ): Promise<BackupResult> => {
    const startedAt = Date.now();
    const jobId = options?.jobId;
    const jobDefinition = jobId ? backupJobs.find(job => job.id === jobId) : undefined;
    const { signal, onProgress } = options || {};
    const cache: Record<string, BackupHashEntry> = options?.hashCache
      ? { ...options.hashCache }
      : { ...(jobDefinition?.hashCache || {}) };
    const patterns = [
      ...(jobDefinition?.excludePatterns || []),
      ...(options?.excludePatterns || []),
    ];
    const maxFileBytes = jobDefinition?.maxFileBytes;
    const result: BackupResult = {
      uploaded: 0,
      skipped: 0,
      updated: 0,
      foldersCreated: 0,
      errors: [],
      hashed: 0,
      bytesUploaded: 0,
      deleted: 0,
      excluded: 0,
      cancelled: false,
    };
    const chunkSizeMb =
      options?.chunkSizeMb || jobDefinition?.chunkSizeMb || settings.defaultChunkSizeMb || 8;
    const folderByPath = new Map<string, string | null>();
    folderByPath.set('', rootFolderId);
    const folderKey = (parentId: string | null, name: string) => `${parentId || ''}\u0000${name}`;
    const folderIdByParentName = new Map<string, string>();
    for (const folder of foldersRef.current) {
      if (folder.deletedAt) continue;
      folderIdByParentName.set(folderKey(folder.parentId, folder.name), folder.id);
    }

    // Índice de etiquetas `backup:<ruta>:...` para no recorrer todo el catálogo
    // por cada archivo (O(n²) en copias del dispositivo con cientos de miles).
    const backupFileByPrefix = new Map<string, DisboxFile>();
    for (const item of filesRef.current) {
      if (item.deletedAt) continue;
      for (const tag of item.tags || []) {
        if (!tag.startsWith('backup:')) continue;
        const firstColon = tag.indexOf(':', 7);
        if (firstColon < 0) continue;
        const prefix = tag.slice(0, firstColon + 1);
        if (!backupFileByPrefix.has(prefix)) backupFileByPrefix.set(prefix, item);
      }
    }

    const makeAbortError = (): Error => {
      const reason = signal?.reason;
      const error = reason instanceof Error ? reason : new Error('Copia de seguridad cancelada.');
      error.name = 'AbortError';
      return error;
    };
    const throwIfAborted = () => {
      if (signal?.aborted) throw makeAbortError();
    };
    const isAbortError = (error: unknown): boolean =>
      error instanceof Error && error.name === 'AbortError';

    const globToRegExp = (glob: string): RegExp => {
      const normalized = glob.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
      const body = normalized
        .replace(/[.+^${}()|[\]\\]/g, '\\$&')
        .replace(/\*\*/g, '\u0000')
        .replace(/\*/g, '[^/]*')
        .replace(/\?/g, '[^/]')
        .replace(/\u0000/g, '.*');
      return new RegExp(`^${body}$`, 'i');
    };
    const compiledExcludes = patterns
      .map(pattern => globToRegExp(pattern))
      .filter(regex => regex.source !== '^$');

    const normalizedEntries = entries.map(entry => ({
      ...entry,
      normalized: entry.relativePath.replace(/\\/g, '/').replace(/^\/+/, ''),
    }));
    const candidates = normalizedEntries.filter(({ normalized, file }) => {
      if (compiledExcludes.some(regex => regex.test(normalized))) {
        result.excluded = (result.excluded || 0) + 1;
        return false;
      }
      if (typeof maxFileBytes === 'number' && file.size > maxFileBytes) {
        result.excluded = (result.excluded || 0) + 1;
        return false;
      }
      return true;
    });
    const bytesTotal = candidates.reduce((sum, entry) => sum + entry.file.size, 0);
    let bytesDone = 0;
    const emit = (file: string, index: number, phase: BackupProgress['phase']) => {
      onProgress?.({ jobId, file, index, total: candidates.length, bytesDone, bytesTotal, phase });
    };

    const getOrCreateFolder = (parts: string[]): string | null => {
      let parentId: string | null = rootFolderId;
      let prefix = '';
      for (const part of parts) {
        const clean = part.trim();
        if (!clean) continue;
        prefix = prefix ? `${prefix}/${clean}` : clean;
        const cached = folderByPath.get(prefix);
        if (cached !== undefined) {
          parentId = cached;
          continue;
        }
        const existingId = folderIdByParentName.get(folderKey(parentId, clean));
        if (existingId) {
          folderByPath.set(prefix, existingId);
          parentId = existingId;
        } else {
          const created = createFolder(clean, '#6366F1', parentId);
          folderIdByParentName.set(folderKey(parentId, clean), created.id);
          folderByPath.set(prefix, created.id);
          parentId = created.id;
          result.foldersCreated += 1;
        }
      }
      return parentId;
    };

    const manifestFiles: Array<{
      path: string;
      size: number;
      lastModified: number;
      hash: string;
      fileId: string;
    }> = [];
    let cancelled = false;

    try {
      for (let index = 0; index < candidates.length; index++) {
        throwIfAborted();
        const { file, normalized } = candidates[index];
        try {
          const parts = normalized.split('/').filter(Boolean);
          const fileName = parts.pop();
          if (!fileName) continue;

          const leafFolderId = getOrCreateFolder(parts);
          const tagPrefix = `backup:${normalized.toLowerCase()}:`;
          const size = file.size;
          const lastModified = file.lastModified;
          const cached = cache[normalized];
          const metadataMatches =
            !!cached &&
            cached.size === size &&
            cached.lastModified === lastModified &&
            /^[a-f0-9]{64}$/i.test(cached.hash || '');

          emit(normalized, index + 1, 'hashing');
          let hash: string;
          // Se reutilizan los mismos bytes para el hash y para la subida: así el
          // SHA-256 de la firma describe exactamente lo que llega a Discord y no
          // se lee el archivo dos veces desde disco.
          let preloadedBuffer: ArrayBuffer | undefined;
          if (cached && metadataMatches) {
            hash = cached.hash;
          } else {
            throwIfAborted();
            preloadedBuffer = await file.arrayBuffer();
            hash = await calculateSha256(preloadedBuffer);
            cache[normalized] = { size, lastModified, hash };
            result.hashed = (result.hashed || 0) + 1;
          }
          emit(normalized, index + 1, 'verifying');

          // El hash de contenido, no sólo tamaño/mtime, decide si el archivo cambió.
          const signature = `${tagPrefix}${size}:${lastModified}:${hash}`;
          const legacySignature = `${tagPrefix}${size}:${Math.floor(lastModified)}`;
          const candidate = backupFileByPrefix.get(tagPrefix);
          const existing = candidate?.folderId === leafFolderId ? candidate : undefined;

          // Sólo la firma con hash decide. La etiqueta antigua (sin hash) obliga a
          // subir una vez: así un cambio de contenido con el mismo mtime no se pierde.
          if (existing && (existing.tags || []).includes(signature)) {
            result.skipped += 1;
            bytesDone += size;
            manifestFiles.push({ path: normalized, size, lastModified, hash, fileId: existing.id });
            emit(normalized, index + 1, 'done');
            continue;
          }

          throwIfAborted();
          emit(normalized, index + 1, 'uploading');
          const upload = await uploadFileList(
            [file],
            chunkSizeMb,
            undefined,
            leafFolderId,
            signal,
            preloadedBuffer
          );
          // Si se canceló durante la subida, igualmente etiquetamos el archivo
          // creado: así una reanudación no lo volverá a subir como duplicado.
          const created = upload.uploadedFiles?.[0];
          if (created) {
            // Una sola ficha en Discord aunque haya dos etiquetas (la actual con
            // hash y la histórica que aún espera el verificador del modal).
            setTagsOnFile(
              created.id,
              legacySignature !== signature ? [signature, legacySignature] : [signature]
            );
            bytesDone += size;
            result.bytesUploaded = (result.bytesUploaded || 0) + size;
            manifestFiles.push({ path: normalized, size, lastModified, hash, fileId: created.id });
            if (existing) {
              trashFile(existing.id);
              result.updated += 1;
              result.deleted = (result.deleted || 0) + 1;
            } else {
              result.uploaded += 1;
            }
          } else {
            result.errors.push(`${normalized}: ${upload.errors[0] || 'No se pudo subir'}`);
          }
          throwIfAborted();
          emit(normalized, index + 1, 'done');
        } catch (err) {
          if (isAbortError(err)) throw err;
          // Un archivo ilegible (ruta cambiada, OneDrive en especial) no debe
          // abortar toda la copia: se registra y se sigue con el resto.
          const detail = err instanceof Error ? err.message : String(err);
          result.errors.push(`${normalized}: ${detail}`);
          emit(normalized, index + 1, 'error');
        }
      }

      // Manifiesto verificable en la propia carpeta destino.
      if ((jobId || options?.writeManifest) && manifestFiles.length > 0) {
        throwIfAborted();
        emit('', candidates.length, 'verifying');
        const createdAt = Date.now();
        // Identificador solo para el historial: no se escribe como etiqueta.
        const manifestId = `manifest_${jobId || 'manual'}_${createdAt}`;
        const manifest = {
          app: 'Astra Drive',
          kind: 'folder-backup-manifest',
          jobId: jobId || 'manual',
          createdAt,
          rootFolderId,
          files: manifestFiles,
        };
        const saved = await saveTextFile(
          `backup-manifest_${jobId || 'manual'}_${createdAt}.json`,
          JSON.stringify(manifest, null, 2),
          'application/json',
          rootFolderId
        );
        if (saved.ok && saved.fileId) {
          result.manifestId = manifestId;
        } else {
          result.errors.push(`manifiesto: ${saved.error || 'No se pudo guardar'}`);
        }
      }
    } catch (err) {
      if (!isAbortError(err)) throw err;
      cancelled = true;
      result.cancelled = true;
      result.errors.push('Copia de seguridad cancelada por el usuario.');
      onProgress?.({
        jobId,
        file: '',
        index: candidates.length,
        total: candidates.length,
        bytesDone,
        bytesTotal,
        phase: 'error',
      });
    } finally {
      if (jobId) {
        updateBackupJob(jobId, { hashCache: cache });
        recordBackupJobRun(jobId, startedAt, result, cancelled, result.manifestId);
      }
    }

    result.hashes = { ...cache };
    if (cancelled) throw makeAbortError();
    return result;
  };

  const removeTagFromFile = (fileId: string, tagToRemove: string) => {
    let updatedFile: DisboxFile | null = null;
    const nextFiles = filesRef.current.map(f => {
      if (f.id === fileId) {
        updatedFile = {
          ...f,
          tags: (f.tags || []).filter(t => t !== tagToRemove),
          updatedAt: Date.now(),
        };
        return updatedFile;
      }
      return f;
    });

    if (updatedFile) {
      filesRef.current = nextFiles;
      setFiles(nextFiles);
      syncUpdatedFileToDiscord(updatedFile);
    }
  };

  // Export / Import drive manifest
  const exportManifestJson = () => {
    const manifest = {
      app: 'Astra Drive',
      version: '4.0',
      exportedAt: new Date().toISOString(),
      discordSync: discordSyncState,
      servers,
      folders,
      files,
      activities,
      account,
      settings,
    };

    const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `astra_drive_manifest_${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // Diferir como en downloadFile: el navegador todavía está iniciando la descarga.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const importManifestJson = (jsonStr: string) => {
    try {
      const data: unknown = JSON.parse(jsonStr);
      if (!isRecord(data)) throw new Error('Manifiesto no válido.');

      // Se valida y normaliza todo antes de tocar el estado: un manifiesto parcial
      // no debe dejar la app a medias ni introducir fecha/campos malformados.
      const nextServers = Array.isArray(data.servers)
        ? data.servers.map(normalizeServer).filter((s): s is DiscordServer => Boolean(s))
        : null;
      const nextFolders = Array.isArray(data.folders)
        ? data.folders.map(normalizeFolder).filter((f): f is DisboxFolder => Boolean(f))
        : null;
      const nextFiles = Array.isArray(data.files)
        ? data.files.map(normalizeFile).filter((f): f is DisboxFile => Boolean(f))
        : null;
      const nextActivities = Array.isArray(data.activities)
        ? data.activities.map(normalizeActivity).filter((a): a is ActivityItem => Boolean(a))
        : null;
      const nextSettings = isRecord(data.settings) ? normalizeSettings(data.settings) : null;
      const nextSync = isRecord(data.discordSync) ? normalizeSyncState(data.discordSync) : null;
      const nextAccount = isRecord(data.account) ? normalizeAccount(data.account) : null;

      if (nextServers) { serversRef.current = nextServers; setServers(nextServers); }
      if (nextFolders) { foldersRef.current = nextFolders; setFolders(nextFolders); }
      if (nextFiles) { filesRef.current = nextFiles; setFiles(nextFiles); }
      if (nextActivities) { activitiesRef.current = nextActivities; setActivities(nextActivities); }
      if (nextSettings) { settingsRef.current = nextSettings; setSettings(nextSettings); }
      if (nextAccount) { accountRef.current = nextAccount; setAccount(nextAccount); }
      if (nextSync) { syncStateRef.current = nextSync; setDiscordSyncState(nextSync); }
      clearWorkspaceViewState();
    } catch (err) {
      console.warn('No se pudo importar el manifiesto:', err);
    }
  };

  return (
    <DisboxContext.Provider
      value={{
        account,
        updateAccount,
        astraSession,
        astraSyncing,
        astraSyncError,
        astraLastSyncAt,
        registerAstra,
        loginAstra,
        logoutAstra,
        deleteAstraAccount,
        syncAstra,
        restoreAstraRecovery,
        applyAstraCloudSave,
        servers,
        activeServerId,
        setActiveServerId,
        folders,
        files,
        currentFolderId,
        setCurrentFolderId,
        searchQuery,
        setSearchQuery,
        categoryFilter,
        setCategoryFilter,
        selectedTagFilter,
        setSelectedTagFilter,
        viewMode,
        setViewMode,
        driveView,
        setDriveView,
        sortBy,
        setSortBy,
        sortOrder,
        setSortOrder,
        settings,
        updateSettings,
        uploadQueue,
        clearCompletedUploads,
        isUploading,

        isUploadModalOpen,
        setIsUploadModalOpen,
        isServerModalOpen,
        setIsServerModalOpen,
        isSettingsModalOpen,
        setIsSettingsModalOpen,
        isHelpModalOpen,
        setIsHelpModalOpen,
        isTutorialOpen,
        setIsTutorialOpen,
        isSyncModalOpen,
        setIsSyncModalOpen,
        previewFile,
        setPreviewFile,
        editorFile,
        setEditorFile,
        editorKind,
        setEditorKind,
        nowPlaying,
        setNowPlaying,
        chunkMapFile,
        setChunkMapFile,
        shareFile,
        setShareFile,
        movingFile,
        setMovingFile,
        isFolderModalOpen,
        setIsFolderModalOpen,
        editingFolder,
        setEditingFolder,
        isDesktopModalOpen,
        setIsDesktopModalOpen,
        isBackupModalOpen,
        setIsBackupModalOpen,
        backupModalMode,
        setBackupModalMode,

        selectedFileIds,
        setSelectedFileIds,

        requestConfirm,
        isConfirmModalOpen: Boolean(confirmDialog?.isOpen),

        discordSyncState,
        getPrimaryRealWebhookUrl,
        initializeDiscordSync,
        syncAllToDiscord,
        restoreFromDiscordIndex,
        refreshFileChunkUrls,

        addServer,
        updateServer,
        deleteServer,
        addChannel,
        updateChannel,
        deleteChannel,
        testChannelWebhook,
        checkAllChannelsHealth,
        clearChannelWarnings,
        isCheckingHealth,
        checkingChannelIds,

        createFolder,
        updateFolder,
        renameFolder,
        deleteFolder,
        trashFolder,
        restoreFolder,
        deleteFolderForever,

        uploadFileList,
        syncFolderBackup,
        backupJobs,
        createBackupJob,
        updateBackupJob,
        deleteBackupJob,
        isBackupJobRunnable,
        backupRuntime,
        setBackupRuntimeEntry,
        requestBackupRun,
        requestBackupCancel,
        downloadFile,
        deleteFile,
        deleteFiles,
        trashFile,
        trashFiles,
        restoreFile,
        restoreFiles,
        deleteFileForever,
        deleteFilesForever,
        emptyTrash,
        toggleStar,
        markFileOpened,
        saveTextFile,
        readTextFile,
        renameFile,
        moveFile,
        addTagToFile,
        setTagsOnFile,
        removeTagFromFile,
        clearAllFiles,
        clearDemoData,
        exportManifestJson,
        importManifestJson,

        totalBytesStored,
        totalChunksStored,
        totalFilesCount,
        allUniqueTags,

        activities,
        logActivity,
        clearActivities,
        isActivityModalOpen,
        setIsActivityModalOpen,
      }}
    >
      {children}

      {confirmDialog && (
        <ConfirmModal
          isOpen={confirmDialog.isOpen}
          title={confirmDialog.title}
          message={confirmDialog.message}
          confirmText={confirmDialog.confirmText}
          cancelText={confirmDialog.cancelText}
          isDestructive={confirmDialog.isDestructive}
          onConfirm={() => {
            confirmDialog.onConfirm();
            closeConfirm();
          }}
          onCancel={closeConfirm}
        />
      )}
    </DisboxContext.Provider>
  );
};

export const useDisbox = () => {
  const context = useContext(DisboxContext);
  if (!context) throw new Error('useDisbox must be used within a DisboxProvider');
  return context;
};
