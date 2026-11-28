export type DiscordBoostTier = 0 | 1 | 2 | 3;

/* Perfil local de Astra Drive. No depende de un login de Discord: se guarda en este dispositivo. */
export interface UserAccount {
  displayName: string;
  handle: string;
  avatar: string; // emoji o inicial que se muestra en el avatar
  bio: string;
  createdAt: number;
  updatedAt: number;
}

export interface DiscordChannel {
  id: string;
  name: string;
  webhookUrl: string; // Real Discord webhook or simulated URL
  category: 'general' | 'media' | 'archives' | 'documents' | 'encrypted';
  isSimulated: boolean;
  status: 'online' | 'untested' | 'error';
  lastPingMs?: number;
  lastCheckedAt?: number;
  lastError?: string;
  rateLimitHits?: number;
  lastRateLimitAt?: number;
  lastRetryAfterMs?: number;
  rateLimitRemaining?: number;
  rateLimitLimit?: number;
  totalChunksStored: number;
  totalBytesStored: number;
}

export interface DiscordServer {
  id: string;
  name: string;
  iconUrl?: string;
  color: string;
  tier: DiscordBoostTier; // 0 = 25MB, 1 = 50MB, 2 = 100MB, 3 = 500MB
  maxChunkSizeMb: number;
  channels: DiscordChannel[];
  createdAt: number;
}

export interface FileChunk {
  chunkIndex: number;
  totalChunks: number;
  byteStart: number;
  byteEnd: number;
  sizeBytes: number;
  hashSha256: string;
  serverId: string;
  serverName: string;
  channelId: string;
  channelName: string;
  fileId?: string; // Propietario de la partición: evita colisiones de clave de caché y AAD
  discordMessageId?: string;
  discordAttachmentUrl?: string; // Direct Discord CDN or local-node link
  webhookUrl?: string; // Webhook URL used to upload the chunk (used for deletion & renewal)
  simulatedDataKey?: string; // Key in IndexedDB for local acceleration & sandbox
  status: 'stored' | 'missing' | 'corrupt';
}

export interface DisboxFile {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  extension: string;
  folderId: string | null; // null = root
  createdAt: number;
  updatedAt: number;
  isEncrypted: boolean;
  encryptionIv?: string; // Hex IV for AES-GCM
  encryptionSaltHex?: string; // Hex salt PBKDF2 usado con AES-GCM
  chunks: FileChunk[];
  /** Copias de redundancia (mirror_redundancy). No se usan para reensamblar el archivo. */
  mirrorChunks?: FileChunk[];
  tags: string[];
  description?: string;
  discordRecordMessageIds?: string[]; // Structured text message ID(s) in Discord
  isStarred?: boolean;
  lastOpenedAt?: number;
  deletedAt?: number | null;
  previousFolderId?: string | null;
  origin?: 'upload' | 'doc' | 'sheet';
}

export interface DisboxFolder {
  id: string;
  name: string;
  parentId: string | null;
  color?: string;
  createdAt: number;
  discordRecordMessageId?: string; // Structured text message ID in Discord
  deletedAt?: number | null;
  previousParentId?: string | null;
}

export interface BackupFileEntry {
  file: File;
  relativePath: string;
}

/** Firma de un archivo local ya calculada; se persiste para no volver a leerlo. */
export interface BackupHashEntry {
  size: number;
  lastModified: number;
  hash: string;
}

/** Progreso emitido durante una ejecución de copia de seguridad. */
export interface BackupProgress {
  jobId?: string;
  file: string;
  index: number;
  total: number;
  bytesDone: number;
  bytesTotal: number;
  phase: 'scanning' | 'hashing' | 'uploading' | 'verifying' | 'done' | 'error';
  /** Añadidos por la UI para mostrar ETA; el motor no los emite. */
  startedAt?: number | null;
  etaMs?: number | null;
}

/** Estado en memoria de una ejecución; lo publica el programador para las vistas. */
export interface BackupRuntimeEntry {
  running: boolean;
  progress?: BackupProgress;
}

/** Resumen persistido de una ejecución. */
export interface BackupHistoryEntry {
  id: string;
  jobId: string;
  startedAt: number;
  finishedAt: number;
  status: 'ok' | 'partial' | 'error' | 'cancelled';
  uploaded: number;
  updated: number;
  skipped: number;
  errors: number;
  bytesUploaded: number;
  manifestId?: string;
  summary?: string;
  errorText?: string;
  manifest?: Array<{ relativePath: string; size: number; mtime: number; tag: string; fileId?: string }>;
}

/** Definición serie de un trabajo; nunca contiene `File` ni handles del File System Access API. */
export interface BackupJobDefinition {
  id: string;
  name: string;
  sourceKind: 'web-handle' | 'native-path' | 'input-files' | 'device';
  nativePath?: string | null;
  needsReselect?: boolean;
  targetFolderId: string | null;
  targetFolderName?: string;
  intervalMinutes: number;
  paused: boolean;
  /** Copias de seguridad iCloud: cuántos puntos de restauración se conservan. */
  retentionCopies?: number;
  chunkSizeMb?: number;
  excludePatterns?: string[];
  maxFileBytes?: number;
  lastRunAt?: number | null;
  nextRunAt?: number;
  lastSummary?: string | null;
  error?: string | null;
  history?: BackupHistoryEntry[];
  hashCache?: Record<string, BackupHashEntry>;
}

export interface BackupResult {
  uploaded: number;
  skipped: number;
  updated: number;
  foldersCreated: number;
  errors: string[];
  /** Campos aditivos: herramientas antiguos pueden ignorarlos. */
  hashed?: number;
  bytesUploaded?: number;
  deleted?: number;
  excluded?: number;
  cancelled?: boolean;
  manifestId?: string;
  /** Caché real de hashes SHA-256 calculados durante la ejecución. */
  hashes?: Record<string, BackupHashEntry>;
}

export type DiscordSyncStatus = 'unconfigured' | 'idle' | 'syncing' | 'synced' | 'error';

export interface DiscordSyncState {
  indexMessageId: string | null;
  indexPageMessageIds?: string[];
  primaryWebhookUrl: string | null;
  status: DiscordSyncStatus;
  lastSyncedAt: number | null;
  lastError: string | null;
  syncedFilesCount: number;
  syncedFoldersCount: number;
}

export type StorageStrategy = 'round_robin' | 'category_routing' | 'mirror_redundancy' | 'single_server';

export interface StorageStrategyConfig {
  mode: StorageStrategy;
  preferredServerId?: string;
  redundancyFactor: number; // e.g. 2 for RAID-1
  defaultChunkSizeMb: number; // default 10MB or 24MB
  autoEncrypt: boolean;
}

export type ThemePreset = 'discord' | 'midnight' | 'nanobanana' | 'emerald';
export type ColorMode = 'dark' | 'light' | 'system';
/** Secciones de la unidad. `backups` es la copia automática tipo Google Photos. */
export type DriveView = 'drive' | 'recent' | 'starred' | 'shared' | 'trash' | 'backups';
export type ViewMode =
  | 'icons-xl'
  | 'icons-lg'
  | 'icons-md'
  | 'icons-sm'
  | 'list'
  | 'detailed'
  | 'tiles'
  | 'content';

export interface DisboxSettings {
  theme: ThemePreset;
  colorMode: ColorMode;
  strategy: StorageStrategyConfig;
  defaultChunkSizeMb: number;
  concurrencyLimit: number; // 1-4
  encryptionEnabledByDefault: boolean;
  offlineSimulatorEnabled: boolean;
}

export interface UploadProgress {
  fileId: string;
  fileName: string;
  totalBytes: number;
  uploadedBytes: number;
  percent: number;
  currentChunkIndex: number;
  totalChunks: number;
  speedBps: number;
  status: 'chunking' | 'encrypting' | 'uploading' | 'retrying' | 'syncing_metadata' | 'completed' | 'error';
  errorMessage?: string;
  retryInfo?: string;
  targetChannelName?: string;
}

export type ActivityType =
  | 'upload'
  | 'delete'
  | 'trash'
  | 'restore'
  | 'star'
  | 'edit'
  | 'rename'
  | 'move'
  | 'tag'
  | 'folder_create'
  | 'folder_delete'
  | 'sync'
  | 'empty_trash';

export interface ActivityItem {
  id: string;
  type: ActivityType;
  title: string;
  description: string;
  timestamp: number;
  fileName?: string;
  fileSize?: number;
  folderName?: string;
  details?: string;
}
