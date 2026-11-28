import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cloud,
  CloudUpload,
  Folder,
  FolderSync,
  HardDrive,
  HardDriveUpload,
  History,
  Info,
  Monitor,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  StopCircle,
  Trash2,
  X,
} from 'lucide-react';
import { useDisbox } from '../../context/DisboxContext';
import { StorageEngine } from '../../services/storageEngine';
import { subscribeBackupCommands } from '../../services/backupCommands';
import {
  BackupFileEntry,
  BackupHashEntry,
  BackupHistoryEntry,
  BackupJobDefinition,
  BackupProgress as DisboxBackupProgress,
  BackupResult,
  DisboxFile,
} from '../../types/disbox';
import type {
  AstraDesktopDeviceInfo,
  AstraDesktopDevicePayload,
  AstraDesktopListedFile,
  AstraDesktopListedFolder,
} from '../../types/desktop';
import { buildBackupVersionIndex } from '../../utils/backupFiles';
import { formatBytes } from '../../utils/crypto';
import { DEVICE_BACKUP_ENABLED } from '../../config/version';

type BackupSourceKind = BackupJobDefinition['sourceKind'];

type SkipReason = { relativePath: string; reason: string };

type BackupManifestEntry = {
  relativePath: string;
  size: number;
  mtime: number;
  tag: string;
  fileId?: string;
};

// El historial serie se enriquece con el manifiesto local para poder restaurar versiones.
type BackupHistoryItem = BackupHistoryEntry & {
  summary?: string;
  errorText?: string;
  manifest: BackupManifestEntry[];
};

type RunProgress = DisboxBackupProgress & {
  startedAt: number | null;
  etaMs: number | null;
};

type BackupJob = {
  id: string;
  folderName: string;
  sourceKind: BackupSourceKind;
  targetFolderId: string | null;
  targetFolderName: string;
  intervalMinutes: number;
  retentionCopies: number;
  chunkSizeMb: number;
  handle: any | null;
  nativePath: string | null;
  entries: BackupFileEntry[];
  auto: boolean;
  paused: boolean;
  running: boolean;
  lastRunAt: number | null;
  nextRunAt: number;
  lastSummary: string | null;
  error: string | null;
  needsReselect: boolean;
  excludePatterns: string[];
  maxFileMb: number | null;
  manifest: BackupManifestEntry[];
  history: BackupHistoryItem[];
  hashCache: Record<string, BackupHashEntry>;
  progress: RunProgress;
};

// Definición serie: nunca contiene `File` ni handles nativos.
type PersistedBackupJob = BackupJobDefinition & {
  targetFolderName?: string;
  excludePatterns?: string[];
  manifest?: BackupManifestEntry[];
  history?: BackupHistoryEntry[];
};

type VerificationRow = {
  relativePath: string;
  state: 'ok' | 'missing' | 'corrupt';
  detail: string;
};

const CHUNK_SIZES = [4, 8, 9, 24];
const STORAGE_KEY = 'astra_backup_jobs_ui_v1';
const POWER_PREF_KEY = 'astra_backup_skip_on_battery_v1';
const DEFAULT_EXCLUDES = ['node_modules', '.git', '*.tmp'];

/** La retención elegida por el usuario también se aplica al historial de la UI. */
const retentionFor = (job: { retentionCopies?: number }): number =>
  Math.max(1, Math.min(20, job.retentionCopies || 3));

const emptyProgress = (): RunProgress => ({
  file: '',
  index: 0,
  total: 0,
  bytesDone: 0,
  bytesTotal: 0,
  phase: 'scanning',
  startedAt: null,
  etaMs: null,
});

async function readDirectory(handle: any, prefix: string): Promise<BackupFileEntry[]> {
  const collected: BackupFileEntry[] = [];
  for await (const [name, entry] of handle.entries()) {
    const path = `${prefix}${name}`;
    if (entry.kind === 'directory') {
      collected.push(...(await readDirectory(entry, `${path}/`)));
    } else if (entry.kind === 'file') {
      collected.push({ file: await entry.getFile(), relativePath: path });
    }
  }
  return collected;
}

async function ensurePermission(handle: any): Promise<void> {
  if (!handle?.queryPermission) return;
  let permission = await handle.queryPermission({ mode: 'read' });
  if (permission !== 'granted' && handle.requestPermission) {
    permission = await handle.requestPermission({ mode: 'read' });
  }
  if (permission !== 'granted') throw new Error('Permiso de lectura no concedido');
}

const desktopBytesToArrayBuffer = (data: Uint8Array | string): ArrayBuffer => {
  if (data instanceof Uint8Array) {
    return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
  }
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes.buffer;
};

// Electron solo lista la carpeta; el contenido de cada archivo se lee cuando el motor de subida lo pide.
const listedFileToFile = (item: AstraDesktopListedFile): File => {
  const file = new File([], item.name, {
    type: item.mime,
    lastModified: item.lastModified,
  });
  Object.defineProperty(file, 'size', { value: item.size, configurable: true });
  Object.defineProperty(file, 'arrayBuffer', {
    configurable: true,
    value: async () => {
      const bridge = window.astraDesktop;
      if (!bridge?.readFile) throw new Error('Esta versión de Electron no puede leer archivos locales.');
      try {
        return desktopBytesToArrayBuffer(await bridge.readFile(item.absolutePath));
      } catch (error) {
        // El error IPC no incluye la ruta: sin este contexto no se sabe qué
        // archivo falló cuando hay decenas de archivos en la copia.
        const detail = error instanceof Error ? error.message : String(error);
        throw new Error(`No se pudo leer "${item.relativePath}": ${detail}`);
      }
    },
  });
  return file;
};

const desktopListToEntries = (payload: AstraDesktopListedFolder): BackupFileEntry[] =>
  payload.files.map(item => ({
    file: listedFileToFile(item),
    relativePath: `${payload.name}/${item.relativePath}`,
  }));

// El main ya prefija la unidad en relativePath (C/Users/...), así que no se
// añade otro nombre de carpeta como en desktopListToEntries.
const deviceListToEntries = (payload: AstraDesktopDevicePayload): BackupFileEntry[] =>
  payload.files.map(item => ({
    file: listedFileToFile(item),
    relativePath: item.relativePath,
  }));

const normalizePath = (relativePath: string) =>
  String(relativePath).replace(/\\/g, '/').replace(/^\/+/, '');

// El bridge de Electron rechaza '..', absolutas y UNC; sanitizamos antes de escribir.
const safeRestorePath = (relativePath: string) =>
  normalizePath(relativePath)
    .split('/')
    .filter(segment => segment && segment !== '.' && segment !== '..' && !/^[a-zA-Z]:$/.test(segment))
    .join('/');

const tagPrefixFor = (relativePath: string) =>
  `backup:${normalizePath(relativePath).toLowerCase()}:`;

const signatureFor = (entry: BackupFileEntry) =>
  `${tagPrefixFor(entry.relativePath)}${entry.file.size}:${Math.floor(entry.file.lastModified)}`;

const manifestFromEntries = (entries: BackupFileEntry[]): BackupManifestEntry[] =>
  entries.map(entry => ({
    relativePath: normalizePath(entry.relativePath),
    size: entry.file.size,
    mtime: Math.floor(entry.file.lastModified),
    tag: signatureFor(entry),
  }));

const manifestFromFiles = (entries: BackupFileEntry[], files: DisboxFile[]): BackupManifestEntry[] => {
  // Índice único de etiquetas: buscar con `files.find` por cada archivo hacía
  // O(n²) y bloqueaba la interfaz en copias grandes del dispositivo.
  const idByTag = new Map<string, string>();
  for (const file of files) {
    if (file.deletedAt) continue;
    for (const tag of file.tags || []) {
      if (tag.startsWith('backup:') && !idByTag.has(tag)) idByTag.set(tag, file.id);
    }
  }
  return entries.map(entry => {
    const tag = signatureFor(entry);
    return {
      relativePath: normalizePath(entry.relativePath),
      size: entry.file.size,
      mtime: Math.floor(entry.file.lastModified),
      tag,
      fileId: idByTag.get(tag),
    };
  });
};

const globToRegExp = (pattern: string) =>
  new RegExp(
    `^${pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`,
    'i'
  );

const isExcludedPath = (relativePath: string, patterns: string[]) => {
  const normalized = normalizePath(relativePath);
  const segments = normalized.split('/').filter(Boolean);
  return patterns.some(raw => {
    const pattern = raw.trim();
    if (!pattern) return false;
    const matcher = globToRegExp(pattern);
    if (matcher.test(normalized)) return true;
    if (matcher.test(segments[0] || '')) return true;
    return segments.some(segment => matcher.test(segment));
  });
};

const filterEntries = (
  next: BackupFileEntry[],
  patterns: string[],
  maxFileMb: number | null
): { kept: BackupFileEntry[]; skipped: SkipReason[] } => {
  const skipped: SkipReason[] = [];
  const kept = next.filter(entry => {
    if (isExcludedPath(entry.relativePath, patterns)) {
      skipped.push({ relativePath: normalizePath(entry.relativePath), reason: 'Excluido por patrón' });
      return false;
    }
    if (maxFileMb !== null && entry.file.size > maxFileMb * 1024 * 1024) {
      skipped.push({
        relativePath: normalizePath(entry.relativePath),
        reason: `Supera el límite de ${maxFileMb} MB`,
      });
      return false;
    }
    return true;
  });
  return { kept, skipped };
};

const normalizeSourceKind = (value: unknown): BackupSourceKind => {
  if (value === 'device' || value === 'icloud') return 'device';
  if (value === 'native-path' || value === 'electron') return 'native-path';
  if (value === 'web-handle' || value === 'native') return 'web-handle';
  return 'input-files';
};

const readPersistedJobs = (): PersistedBackupJob[] => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is PersistedBackupJob => {
      const candidate = item as Partial<PersistedBackupJob> | null;
      return Boolean(candidate && typeof candidate.id === 'string' && Array.isArray(candidate.history));
    });
  } catch {
    return [];
  }
};

const writePersistedJobs = (jobs: BackupJob[]) => {
  try {
    const payload: PersistedBackupJob[] = jobs
      .filter(job => job.auto && job.id !== 'manual')
      .map(job => ({
        id: job.id,
        name: job.folderName,
        sourceKind: job.sourceKind,
        nativePath: job.nativePath,
        needsReselect: job.needsReselect,
        targetFolderId: job.targetFolderId,
        targetFolderName: job.targetFolderName,
        intervalMinutes: job.intervalMinutes,
        paused: job.paused,
        chunkSizeMb: job.chunkSizeMb,
        excludePatterns: [...job.excludePatterns],
        maxFileBytes: job.maxFileMb === null ? undefined : job.maxFileMb * 1024 * 1024,
        lastRunAt: job.lastRunAt,
        nextRunAt: job.nextRunAt,
        lastSummary: job.lastSummary,
        error: job.error,
        manifest: job.manifest.slice(-2000),
        history: job.history.slice(-retentionFor(job)).map(entry => ({
          ...entry,
          manifest: entry.manifest.slice(-2000),
        })),
        // Un dispositivo completo genera cientos de miles de entradas: si se
        // guardan todas, localStorage se llena y la copia se pierde al recargar.
        hashCache: Object.fromEntries(Object.entries(job.hashCache).slice(-5000)),
      }));
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Almacenamiento bloqueado: las copias siguen funcionando en esta sesión.
  }
};

const summarize = (result: BackupResult) =>
  `${result.uploaded} nuevos · ${result.updated} actualizados · ${result.skipped} sin cambios` +
  (result.hashed ? ` · ${result.hashed} hashes` : '') +
  (result.bytesUploaded ? ` · ${formatBytes(result.bytesUploaded)}` : '') +
  (result.foldersCreated > 0 ? ` · ${result.foldersCreated} carpetas creadas` : '') +
  (result.deleted ? ` · ${result.deleted} versiones retiradas` : '') +
  (result.excluded ? ` · ${result.excluded} excluidos` : '') +
  (result.cancelled ? ' · cancelada' : '') +
  (result.errors.length > 0 ? ` · ${result.errors.length} errores` : '');

export const BackupFolderModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
}> = ({ isOpen, onClose }) => {
  const {
    folders,
    files,
    settings,
    syncFolderBackup,
    createBackupJob,
    updateBackupJob,
    deleteBackupJob,
    backupJobs,
    setBackupRuntimeEntry,
    downloadFile,
    refreshFileChunkUrls,
    isBackupModalOpen,
    setIsBackupModalOpen,
    backupModalMode,
    setBackupModalMode,
  } = useDisbox();

  const directoryInputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  const hydratedRef = useRef(false);
  const migratedBackupRef = useRef(new Set<string>());
  const controllersRef = useRef<Record<string, AbortController>>({});
  const filesRef = useRef(files);
  const runJobRef = useRef<
    (jobId: string, sourceJob?: BackupJob, removeAfter?: boolean) => Promise<void>
  >(async () => {});

  const [folderName, setFolderName] = useState('');
  const [entries, setEntries] = useState<BackupFileEntry[]>([]);
  const [pickedHandle, setPickedHandle] = useState<any | null>(null);
  const [nativePath, setNativePath] = useState<string | null>(null);
  const [sourceKind, setSourceKind] = useState<BackupSourceKind>('input-files');
  const [deviceInfo, setDeviceInfo] = useState<AstraDesktopDeviceInfo | null>(null);
  const [deviceScan, setDeviceScan] = useState<AstraDesktopDevicePayload | null>(null);
  const [deviceScanning, setDeviceScanning] = useState(false);
  const [retentionCopies, setRetentionCopies] = useState(3);
  const [skipOnBattery, setSkipOnBattery] = useState(() => {
    try {
      return window.localStorage.getItem(POWER_PREF_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [onBattery, setOnBattery] = useState(false);
  const [targetFolderId, setTargetFolderId] = useState<string | null>(null);
  const [chunkSizeMb, setChunkSizeMb] = useState(settings.defaultChunkSizeMb || 8);
  const [intervalMinutes, setIntervalMinutes] = useState(15);
  const [excludeText, setExcludeText] = useState(DEFAULT_EXCLUDES.join('\n'));
  const [maxFileMb, setMaxFileMb] = useState<number | null>(null);
  const [jobs, setJobs] = useState<BackupJob[]>([]);
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [skipped, setSkipped] = useState<SkipReason[]>([]);
  const [verification, setVerification] = useState<{
    at: number;
    rows: VerificationRow[];
  } | null>(null);
  const [restorePath, setRestorePath] = useState<string | null>(null);
  const [restoreFileId, setRestoreFileId] = useState<string | null>(null);
  const [expandedErrors, setExpandedErrors] = useState<Record<string, boolean>>({});
  const [manualHistory, setManualHistory] = useState<BackupHistoryItem[]>([]);
  // NEW-E06: varias copias pueden solaparse; el botón sólo se libera cuando termina la última.
  const activeRunsRef = useRef(0);

  const excludePatterns = excludeText
    .split(/[\n,]/)
    .map(pattern => pattern.trim())
    .filter(Boolean);

  const beginRun = (jobId: string) => {
    activeRunsRef.current += 1;
    setRunning(true);
    setBackupRuntimeEntry(jobId, { running: true, progress: emptyProgress() });
  };

  const endRun = (jobId: string) => {
    activeRunsRef.current = Math.max(0, activeRunsRef.current - 1);
    setRunning(activeRunsRef.current > 0);
    setBackupRuntimeEntry(jobId, { running: false });
  };

  const makeJob = (values: Partial<BackupJob> & Pick<BackupJob, 'id' | 'folderName'>): BackupJob => ({
    sourceKind: 'input-files',
    targetFolderId: null,
    targetFolderName: 'Mi unidad (raíz)',
    intervalMinutes: 15,
    retentionCopies: 3,
    chunkSizeMb: settings.defaultChunkSizeMb || 8,
    handle: null,
    nativePath: null,
    entries: [],
    auto: false,
    paused: false,
    running: false,
    lastRunAt: null,
    nextRunAt: Date.now(),
    lastSummary: null,
    error: null,
    needsReselect: false,
    excludePatterns: [...excludePatterns],
    maxFileMb,
    manifest: [],
    history: [],
    hashCache: {},
    progress: emptyProgress(),
    ...values,
  });

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    filesRef.current = files;
  }, [files]);

  useEffect(() => {
    if (isOpen) setChunkSizeMb(settings.defaultChunkSizeMb || 8);
  }, [isOpen, settings.defaultChunkSizeMb]);

  useEffect(() => {
    if (!isOpen) return;
    if (backupModalMode === 'device' && DEVICE_BACKUP_ENABLED) {
      setSourceKind('device');
      setDeviceScan(null);
    } else if (backupModalMode === 'folder' && sourceKind === 'device') {
      setSourceKind('input-files');
      setDeviceScan(null);
    }
    // sourceKind se ajusta solo al abrir; el usuario puede cambiarlo después.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, backupModalMode]);

  useEffect(() => {
    const bridge = window.astraDesktop;
    if (!DEVICE_BACKUP_ENABLED || !bridge?.getDeviceInfo) return;
    bridge
      .getDeviceInfo()
      .then(setDeviceInfo)
      .catch(() =>
        setDeviceInfo({
          supported: false,
          platform: 'unknown',
          roots: [],
          systemFolder: null,
          excluded: [],
          reason: 'No se pudo consultar el dispositivo.',
        })
      );
  }, []);

  useEffect(() => {
    const bridge = window.astraDesktop;
    if (!bridge?.getPowerState) return;
    const refresh = () => {
      void bridge.getPowerState?.().then(state => setOnBattery(state.onBattery)).catch(() => undefined);
    };
    refresh();
    const timer = window.setInterval(refresh, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(POWER_PREF_KEY, skipOnBattery ? '1' : '0');
    } catch {
      // localStorage puede estar lleno o bloqueado: la preferencia solo afecta a esta sesión.
    }
  }, [skipOnBattery]);

  // Persistencia NEW-B01: rehidratar al montar (no al abrir) para que el
  // programador siga funcionando con el modal cerrado y la ventana en la bandeja.
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    const restored = readPersistedJobs().map(item => {
      const sourceKind = normalizeSourceKind(item.sourceKind);
      return makeJob({
        id: item.id,
        folderName: item.name || (item as PersistedBackupJob & { folderName?: string }).folderName || 'Copia',
        sourceKind,
        nativePath: sourceKind === 'native-path' ? item.nativePath ?? null : null,
        targetFolderId: item.targetFolderId ?? null,
        targetFolderName: item.targetFolderName || 'Mi unidad (raíz)',
        intervalMinutes: item.intervalMinutes || 15,
        retentionCopies: Math.max(1, Math.min(20, item.retentionCopies || 3)),
        chunkSizeMb: item.chunkSizeMb || settings.defaultChunkSizeMb || 8,
        paused: Boolean(item.paused),
        lastRunAt: item.lastRunAt ?? null,
        nextRunAt: item.nextRunAt || Date.now(),
        lastSummary: item.lastSummary ?? null,
        error: item.error ?? null,
        auto: true,
        needsReselect:
          sourceKind === 'device'
            ? !window.astraDesktop?.isElectron
            : sourceKind !== 'native-path'
              ? true
              : !item.nativePath,
        excludePatterns: Array.isArray(item.excludePatterns) ? item.excludePatterns : [...DEFAULT_EXCLUDES],
        maxFileMb:
          typeof item.maxFileBytes === 'number'
            ? Math.round(item.maxFileBytes / (1024 * 1024))
            : typeof (item as PersistedBackupJob & { maxFileMb?: number }).maxFileMb === 'number'
              ? (item as PersistedBackupJob & { maxFileMb?: number }).maxFileMb ?? null
              : null,
        manifest: Array.isArray(item.manifest) ? item.manifest : [],
        history: Array.isArray(item.history)
          ? item.history.slice(-retentionFor(item)).map(entry => ({
              ...entry,
              manifest: (entry as BackupHistoryItem).manifest ?? [],
            }))
          : [],
        hashCache: item.hashCache && typeof item.hashCache === 'object' ? item.hashCache : {},
      });
    });
    setJobs(restored);
  }, [settings.defaultChunkSizeMb]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    writePersistedJobs(jobs);
  }, [jobs]);

  // La sección «Copias de seguridad» y el modal comparten la definición serie
  // del contexto. Esta sincronización evita que cambiar el intervalo, pausar o
  // borrar desde la vista se pierda al volver a abrir el modal.
  useEffect(() => {
    if (!hydratedRef.current) return;
    setJobs(prev =>
      prev.map(local => {
        const definition = backupJobs.find(item => item.id === local.id);
        if (!definition) return local;
        return {
          ...local,
          name: definition.name,
          folderName: definition.name,
          paused: definition.paused,
          intervalMinutes: definition.intervalMinutes,
          retentionCopies: definition.retentionCopies || local.retentionCopies,
          targetFolderId: definition.targetFolderId,
          targetFolderName: definition.targetFolderName || local.targetFolderName,
          excludePatterns: [...(definition.excludePatterns || local.excludePatterns)],
          maxFileMb:
            typeof definition.maxFileBytes === 'number'
              ? Math.round(definition.maxFileBytes / (1024 * 1024))
              : local.maxFileMb,
          hashCache: definition.hashCache || local.hashCache,
          lastRunAt: definition.lastRunAt ?? local.lastRunAt,
          nextRunAt: definition.nextRunAt ?? local.nextRunAt,
          lastSummary: definition.lastSummary ?? local.lastSummary,
          error: definition.error ?? local.error,
        };
      })
    );
  }, [backupJobs]);

  // Trabajos creados por versiones anteriores sólo existían en la clave de UI:
  // los elevamos a la definición serie del contexto para que la vista los vea.
  useEffect(() => {
    if (!hydratedRef.current) return;
    jobs.forEach(local => {
      if (local.id === 'manual' || migratedBackupRef.current.has(local.id)) return;
      if (backupJobs.some(definition => definition.id === local.id)) return;
      migratedBackupRef.current.add(local.id);
      createBackupJob({
        id: local.id,
        name: local.folderName,
        sourceKind: local.sourceKind,
        nativePath: local.nativePath,
        needsReselect: local.needsReselect,
        targetFolderId: local.targetFolderId,
        targetFolderName: local.targetFolderName,
        intervalMinutes: local.intervalMinutes,
        paused: local.paused,
        chunkSizeMb: local.chunkSizeMb,
        excludePatterns: [...local.excludePatterns],
        ...(local.maxFileMb === null ? {} : { maxFileBytes: local.maxFileMb * 1024 * 1024 }),
      });
    });
  }, [jobs, backupJobs, createBackupJob]);

  // Accesibilidad real del diálogo: foco inicial, Escape y trap de Tab.
  useEffect(() => {
    if (!isOpen) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter(element => element.offsetParent !== null);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      previouslyFocused?.focus();
    };
  }, [isOpen]);

  const collectForJob = async (job: BackupJob): Promise<BackupFileEntry[]> => {
    const bridge = window.astraDesktop;
    if (job.sourceKind === 'device') {
      if (!DEVICE_BACKUP_ENABLED || !bridge?.listDevice) {
        throw new Error('La copia de este dispositivo solo está disponible en Astra v3 para Windows.');
      }
      const payload = await bridge.listDevice();
      setDeviceScan(payload);
      return deviceListToEntries(payload);
    }
    if (job.nativePath) {
      if (!bridge?.listFolder) throw new Error('Esta versión de Electron no permite leer la carpeta.');
      const payload = await bridge.listFolder(job.nativePath);
      return desktopListToEntries(payload);
    }
    if (job.handle) {
      await ensurePermission(job.handle);
      return readDirectory(job.handle, `${job.folderName}/`);
    }
    if (job.needsReselect) {
      throw new Error('Vuelve a seleccionar la carpeta: los permisos del navegador no se pueden persistir.');
    }
    return job.entries;
  };

  const applyFilters = (
    next: BackupFileEntry[],
    patterns: string[] = excludePatterns,
    maxMb: number | null = maxFileMb
  ) => {
    const result = filterEntries(next, patterns, maxMb);
    setSkipped(result.skipped);
    return result.kept;
  };

  const runJob = async (jobId: string, sourceJob?: BackupJob, removeAfter = false) => {
    const job = sourceJob ?? jobs.find(item => item.id === jobId);
    if (!job || job.running || controllersRef.current[jobId]) return;

    const controller = new AbortController();
    controllersRef.current[jobId] = controller;
    setJobs(prev =>
      prev.map(item =>
        item.id === jobId
          ? {
              ...item,
              running: true,
              error: null,
              excludePatterns: [...job.excludePatterns],
              maxFileMb: job.maxFileMb,
              progress: emptyProgress(),
            }
          : item
      )
    );
    beginRun(jobId);

    try {
      const filesForRun = applyFilters(await collectForJob(job), job.excludePatterns, job.maxFileMb);
      if (filesForRun.length === 0) {
        throw new Error('No quedan archivos tras aplicar los filtros. La carpeta está vacía o todo fue excluido.');
      }
      if (controller.signal.aborted) throw new Error('Cancelado por el usuario.');

      const totalBytes = filesForRun.reduce((sum, item) => sum + item.file.size, 0);
      const startedAt = Date.now();

      const result = await syncFolderBackup(filesForRun, job.targetFolderId, {
        chunkSizeMb: job.chunkSizeMb || chunkSizeMb,
        signal: controller.signal,
        jobId: job.id === 'manual' ? undefined : job.id,
        writeManifest: true,
        excludePatterns: [...job.excludePatterns],
        hashCache: job.hashCache,
        onProgress: progress => {
          if (controller.signal.aborted) return;
          const elapsed = Math.max(1, Date.now() - startedAt);
          const etaMs =
            progress.bytesDone > 0 && progress.bytesTotal >= progress.bytesDone
              ? Math.round((elapsed / progress.bytesDone) * (progress.bytesTotal - progress.bytesDone))
              : null;
          const runtimeProgress = { ...progress, startedAt, etaMs };
          setJobs(prev =>
            prev.map(item =>
              item.id === jobId ? { ...item, progress: runtimeProgress } : item
            )
          );
          setBackupRuntimeEntry(jobId, { running: true, progress: runtimeProgress });
        },
      });
      if (controller.signal.aborted) throw new Error('Cancelado por el usuario.');

      const summary = summarize(result);
      const manifest = manifestFromFiles(filesForRun, filesRef.current);
      // El motor devuelve los hashes SHA-256 reales que calculó; no se reescriben
      // con la firma legacy `ruta:size:mtime`, que no es un hash y se descartaría.
      const hashCache: Record<string, BackupHashEntry> = {
        ...job.hashCache,
        ...(result.hashes || {}),
      };
      const finishedAt = Date.now();
      const historyItem: BackupHistoryItem = {
        id: `hist_${finishedAt}`,
        jobId,
        startedAt: startedAt,
        finishedAt,
        status: result.cancelled
          ? 'cancelled'
          : result.errors.length === 0
            ? 'ok'
            : 'partial',
        uploaded: result.uploaded,
        updated: result.updated,
        skipped: result.skipped,
        errors: result.errors.length,
        bytesUploaded: result.bytesUploaded ?? totalBytes,
        manifestId: result.manifestId,
        summary,
        errorText: result.errors[0],
        manifest,
      };
      if (!removeAfter && job.id !== 'manual') {
        setBackupRuntimeEntry(jobId, {
          running: false,
          progress: {
            jobId,
            file: '',
            index: filesForRun.length,
            total: filesForRun.length,
            bytesDone: totalBytes,
            bytesTotal: totalBytes,
            phase: 'done',
            etaMs: 0,
          },
        });
      }
      setJobs(prev =>
        removeAfter
          ? prev.filter(item => item.id !== jobId)
          : prev.map(item =>
              item.id === jobId
                ? {
                    ...item,
                    running: false,
                    lastRunAt: finishedAt,
                    nextRunAt: finishedAt + item.intervalMinutes * 60 * 1000,
                    lastSummary: summary,
                    error: result.errors.length > 0 ? result.errors[0] : null,
                    manifest,
                    hashCache,
                    history: [...item.history, historyItem].slice(-retentionFor(item)),
                    progress: {
                      ...item.progress,
                      file: '',
                      index: filesForRun.length,
                      total: filesForRun.length,
                      bytesDone: totalBytes,
                      bytesTotal: totalBytes,
                      phase: 'done',
                      etaMs: 0,
                    },
                  }
                : item
          )
      );
      if (removeAfter || job.id === 'manual') {
        setManualHistory(prev => [historyItem, ...prev].slice(0, 5));
        setNotice({ ok: result.errors.length === 0, text: summary });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error al sincronizar la carpeta.';
      const cancelled = /cancelad/i.test(message);
      const now = Date.now();
      // Sin esto, una carpeta que ya no se puede leer queda «pendiente» para
      // siempre y la vista no deja de ofrecer «Ejecutar pendientes».
      if (job.id !== 'manual') {
        updateBackupJob(job.id, {
          error: cancelled ? null : message,
          nextRunAt: now + job.intervalMinutes * 60_000,
        });
      }
      const historyItem: BackupHistoryItem = {
        id: `hist_${now}`,
        jobId,
        startedAt: now,
        finishedAt: now,
        status: cancelled ? 'cancelled' : 'error',
        uploaded: 0,
        updated: 0,
        skipped: 0,
        errors: cancelled ? 0 : 1,
        bytesUploaded: 0,
        summary: cancelled ? 'Ejecución cancelada' : 'Ejecución fallida',
        errorText: message,
        manifest: [],
      };
      setJobs(prev =>
        removeAfter || job.id === 'manual'
          ? prev.filter(item => item.id !== jobId)
          : prev.map(item =>
              item.id === jobId
                ? {
                    ...item,
                    running: false,
                    error: message,
                    history: [...item.history, historyItem].slice(-retentionFor(item)),
                    progress: emptyProgress(),
                  }
                : item
            )
      );
      if (removeAfter || job.id === 'manual') {
        setManualHistory(prev => [historyItem, ...prev].slice(0, 5));
      }
      if (!removeAfter && job.id !== 'manual') {
        setBackupRuntimeEntry(jobId, {
          running: false,
          progress: {
            jobId,
            file: '',
            index: 0,
            total: 0,
            bytesDone: 0,
            bytesTotal: 0,
            phase: 'error',
          },
        });
      }
      setNotice({ ok: false, text: message });
    } finally {
      delete controllersRef.current[jobId];
      endRun(jobId);
    }
  };

  useEffect(() => {
    runJobRef.current = runJob;
  }, [runJob]);

  // La sección «Copias de seguridad» no tiene los File/handles: el motor los
  // conserva aquí y atiende sus órdenes aunque el modal esté cerrado.
  useEffect(() => {
    return subscribeBackupCommands(command => {
      if (command.type === 'run') {
        void runJobRef.current(command.jobId);
      } else if (command.type === 'remove') {
        controllersRef.current[command.jobId]?.abort();
        delete controllersRef.current[command.jobId];
        setJobs(prev => prev.filter(item => item.id !== command.jobId));
        setBackupRuntimeEntry(command.jobId, null);
      } else {
        controllersRef.current[command.jobId]?.abort();
        setNotice({
          ok: false,
          text: 'Cancelación solicitada. La copia se detendrá al terminar la parte en curso.',
        });
      }
    });
  }, []);

  // NEW-E04: el tamaño de parte también debe refrescar el closure del intervalo.
  useEffect(() => {
    if (!jobs.some(job => job.auto && !job.paused)) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      const due = jobs.filter(
        job => job.auto && !job.paused && !job.running && job.nextRunAt <= now
      );
      if (due.length === 0) return;
      if (skipOnBattery && onBattery) {
        // Se reprograma para no insistir cada 15 s ni disparar todas al enchufar.
        const deferredIds = new Set(due.map(job => job.id));
        setJobs(prev =>
          prev.map(job =>
            deferredIds.has(job.id)
              ? { ...job, nextRunAt: now + job.intervalMinutes * 60_000 }
              : job
          )
        );
        setNotice({
          ok: true,
          text: 'Copia pospuesta: el equipo está con batería. Se reanudará al enchufarlo.',
        });
        return;
      }
      due.forEach(job => void runJobRef.current(job.id, job));
    }, 15000);
    return () => window.clearInterval(timer);
  }, [jobs, chunkSizeMb, skipOnBattery, onBattery]);

  if (!isOpen && !isBackupModalOpen) return null;

  const totalBytes = entries.reduce((sum, item) => sum + item.file.size, 0);
  const canNativePicker = typeof window !== 'undefined' && !!(window as any).showDirectoryPicker;
  const isElectron = typeof window !== 'undefined' && !!window.astraDesktop?.isElectron;
  const bridge = window.astraDesktop;
  const canWriteLocal = Boolean(
    bridge?.isElectron &&
      typeof bridge.selectRestoreFolder === 'function' &&
      typeof bridge.ensureRestoreDir === 'function' &&
      typeof bridge.writeRestoreFile === 'function'
  );
  const targetName =
    folders.find(folder => folder.id === targetFolderId)?.name || 'Mi unidad (raíz)';

  const applyEntries = (
    next: BackupFileEntry[],
    name: string,
    handle: any | null,
    path: string | null = null,
    kind: BackupSourceKind = 'input-files'
  ) => {
    setNotice(null);
    const kept = applyFilters(next);
    setEntries(kept);
    setFolderName(name);
    setPickedHandle(handle);
    setNativePath(path);
    setSourceKind(kind);
  };

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const list = event.target.files;
    if (!list || list.length === 0) return;
    const filesInFolder = Array.from(list);
    const root = filesInFolder[0].webkitRelativePath?.split('/')[0] || 'Carpeta';
    applyEntries(
      filesInFolder.map(file => ({
        file,
        relativePath: file.webkitRelativePath || file.name,
      })),
      root,
      null,
      null,
      'input-files'
    );
    event.target.value = '';
  };

  const handleNativePicker = async () => {
    try {
      const handle = await (window as any).showDirectoryPicker({ mode: 'read' });
      await ensurePermission(handle);
      applyEntries(await readDirectory(handle, `${handle.name}/`), handle.name, handle, null, 'web-handle');
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setNotice({ ok: false, text: (err as Error).message || 'No se pudo leer la carpeta.' });
      }
    }
  };

  const handleElectronPicker = async () => {
    const bridge = window.astraDesktop;
    if (!bridge?.selectFolder) return;
    try {
      const folderPath = await bridge.selectFolder();
      if (!folderPath) return;
      if (!bridge.listFolder) {
        throw new Error('Esta versión de Electron no permite listar carpetas. Actualiza la app.');
      }
      const payload = await bridge.listFolder(folderPath);
      applyEntries(desktopListToEntries(payload), payload.name, null, folderPath, 'native-path');
    } catch (err) {
      setNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'No se pudo leer la carpeta.',
      });
    }
  };

  const scanDevice = async () => {
    const bridge = window.astraDesktop;
    if (!DEVICE_BACKUP_ENABLED || !bridge?.listDevice) {
      setNotice({
        ok: false,
        text: 'La copia de dispositivo requiere Astra v3 en la app de Electron.',
      });
      return;
    }
    setDeviceScanning(true);
    setNotice(null);
    try {
      const payload = await bridge.listDevice();
      setDeviceScan(payload);
      setFolderName('Este dispositivo');
      setSourceKind('device');
      setBackupModalMode('device');
      setNotice({
        ok: true,
        text: `${payload.files.length} archivos encontrados en ${payload.scannedRoots.length} unidad(es). Se excluyó la carpeta del sistema.`,
      });
    } catch (err) {
      setNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'No se pudo escanear el dispositivo.',
      });
    } finally {
      setDeviceScanning(false);
    }
  };

  const canRunCurrent =
    sourceKind === 'device'
      ? Boolean(window.astraDesktop?.listDevice)
      : entries.length > 0;

  const runNow = () => {
    if (!canRunCurrent) {
      setNotice({
        ok: false,
        text:
          sourceKind === 'device'
            ? 'La copia de dispositivo requiere Astra v3 en Electron.'
            : 'Primero elige una carpeta local.',
      });
      return;
    }
    const runEntries =
      sourceKind === 'device' && deviceScan ? deviceListToEntries(deviceScan) : entries;
    const temporary = makeJob({
      id: 'manual',
      folderName: sourceKind === 'device' ? 'Este dispositivo' : folderName,
      sourceKind,
      targetFolderId,
      targetFolderName: targetName,
      intervalMinutes,
      retentionCopies,
      chunkSizeMb,
      handle: pickedHandle,
      nativePath,
      entries: runEntries,
      excludePatterns: [...excludePatterns],
      maxFileMb,
      manifest: manifestFromEntries(runEntries),
    });
    // Se guarda solo mientras dura la ejecución para reutilizar runJob y re-leer la carpeta.
    setJobs(prev => [...prev.filter(job => job.id !== 'manual'), temporary]);
    void runJob('manual', temporary, true);
  };

  const startAutoSync = () => {
    if (!canRunCurrent) {
      setNotice({
        ok: false,
        text:
          sourceKind === 'device'
            ? 'La copia de dispositivo requiere Astra v3 en Electron.'
            : 'Primero elige una carpeta local.',
      });
      return;
    }
    const jobName = sourceKind === 'device' ? 'Copia de este dispositivo' : folderName;
    const runEntries =
      sourceKind === 'device' && deviceScan ? deviceListToEntries(deviceScan) : entries;
    // NEW-E03: runJob acepta el trabajo fuente, así la primera pasada no se pierde.
    const job = makeJob({
      id: `job_${Date.now()}`,
      folderName: jobName,
      sourceKind,
      nativePath: sourceKind === 'native-path' ? nativePath : null,
      handle: sourceKind === 'web-handle' ? pickedHandle : null,
      targetFolderId,
      targetFolderName: targetName,
      intervalMinutes,
      retentionCopies,
      chunkSizeMb,
      auto: true,
      needsReselect:
        sourceKind === 'device'
          ? !window.astraDesktop?.isElectron
          : sourceKind !== 'native-path',
      entries: runEntries,
      excludePatterns: [...excludePatterns],
      maxFileMb,
      manifest: manifestFromEntries(runEntries),
      nextRunAt: Date.now(),
    });
    // La definición serie vive en el contexto (por cuenta); el modal conserva
    // sólo los datos de UI no serializables (handle, entradas, manifiesto).
    createBackupJob({
      id: job.id,
      name: jobName,
      sourceKind: job.sourceKind,
      nativePath: job.nativePath,
      needsReselect: job.needsReselect,
      targetFolderId: job.targetFolderId,
      targetFolderName: job.targetFolderName,
      intervalMinutes: job.intervalMinutes,
      retentionCopies: job.retentionCopies,
      paused: job.paused,
      chunkSizeMb: job.chunkSizeMb,
      excludePatterns: [...job.excludePatterns],
      ...(job.maxFileMb === null ? {} : { maxFileBytes: job.maxFileMb * 1024 * 1024 }),
    });
    setJobs(prev => [...prev.filter(item => item.id !== job.id), job]);
    setNotice({
      ok: true,
      text: `«${jobName}» se ejecutará cada ${intervalMinutes} min mientras Astra esté abierta, incluso en la bandeja.`,
    });
    window.setTimeout(() => void runJobRef.current(job.id, job), 50);
  };

  const cancelJob = (jobId: string) => {
    controllersRef.current[jobId]?.abort();
    setNotice({
      ok: false,
      text: 'Cancelación solicitada. La copia se detendrá al terminar la parte en curso.',
    });
  };

  const togglePause = (id: string) => {
    const current = jobs.find(job => job.id === id);
    if (!current) return;
    const paused = !current.paused;
    const nextRunAt = Date.now();
    updateBackupJob(id, { paused, nextRunAt: paused ? undefined : nextRunAt });
    setJobs(prev =>
      prev.map(job =>
        job.id === id
          ? {
              ...job,
              paused,
              nextRunAt,
            }
          : job
      )
    );
  };

  const removeJob = (id: string) => {
    controllersRef.current[id]?.abort();
    deleteBackupJob(id);
    setJobs(prev => prev.filter(job => job.id !== id));
    setNotice({ ok: true, text: 'Sincronización eliminada. Su historial se conservó en el manifiesto local.' });
  };

  const verifyCopy = (job?: BackupJob) => {
    const candidates = job?.entries.length
      ? job.entries
      : sourceKind === 'device' && deviceScan
        ? deviceListToEntries(deviceScan)
        : entries;
    const limited = candidates.slice(0, 2000);
    if (candidates.length > limited.length) {
      setNotice({
        ok: true,
        text: `Verificando las primeras ${limited.length} entradas de ${candidates.length} para no bloquear la interfaz.`,
      });
    }
    const rootId = job?.targetFolderId ?? targetFolderId;
    const index = buildBackupVersionIndex(rootId, folders, filesRef.current);
    const rows: VerificationRow[] = limited.map(entry => {
      const relativePath = normalizePath(entry.relativePath);
      const versions = index.get(relativePath) || [];
      const signature = signatureFor(entry);
      const found = versions.find(file => (file.tags || []).includes(signature)) || versions[0];
      if (!found) {
        return { relativePath, state: 'missing', detail: 'Sin copia en Astra' };
      }
      const broken = found.chunks.some(chunk => chunk.status !== 'stored');
      if (broken) {
        return { relativePath, state: 'corrupt', detail: 'Partes ausentes o corruptas' };
      }
      const hasVersion = (found.tags || []).includes(signature);
      if (!hasVersion) {
        return { relativePath, state: 'corrupt', detail: 'Versión local distinta de la copia' };
      }
      return { relativePath, state: 'ok', detail: 'Coincide con la copia' };
    });
    setVerification({ at: Date.now(), rows });
    setRestorePath(rows[0]?.relativePath ?? null);
  };

  const restoreVersions = restorePath
    ? buildBackupVersionIndex(targetFolderId, folders, files).get(normalizePath(restorePath)) || []
    : [];

  const restoreToLocalFolder = async () => {
    const target = restoreVersions.find(file => file.id === restoreFileId);
    if (!target || !canWriteLocal || !bridge) return;
    const relativePath = safeRestorePath(restorePath || target.name);
    if (!relativePath) {
      setNotice({ ok: false, text: 'La ruta del manifiesto no es válida para restauración local.' });
      return;
    }
    try {
      const root = await bridge.selectRestoreFolder();
      if (!root) return;
      const blob = await StorageEngine.reassembleAndDownload(target, undefined, updatedChunks =>
        refreshFileChunkUrls(target.id, updatedChunks)
      );
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const slash = relativePath.lastIndexOf('/');
      if (slash > 0) await bridge.ensureRestoreDir(root, relativePath.slice(0, slash));
      const written = await bridge.writeRestoreFile(root, relativePath, bytes);
      setNotice({
        ok: written.ok,
        text: `Restaurado ${relativePath} (${formatBytes(written.bytes)}) en la carpeta elegida.`,
      });
    } catch (err) {
      setNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'No se pudo restaurar en la carpeta local.',
      });
    }
  };

  const formatEta = (etaMs: number | null) => {
    if (etaMs === null) return '—';
    const seconds = Math.max(0, Math.round(etaMs / 1000));
    return seconds < 60 ? `${seconds} s` : `${Math.ceil(seconds / 60)} min`;
  };

  const renderProgress = (job: BackupJob) => {
    const percent =
      job.progress.bytesTotal > 0
        ? Math.min(100, Math.round((job.progress.bytesDone / job.progress.bytesTotal) * 100))
        : job.progress.total > 0
          ? Math.min(100, Math.round((job.progress.index / job.progress.total) * 100))
          : 0;
    return (
      <div className="mt-2 space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-400">
          <span className="truncate max-w-[320px]">
            {job.progress.file || (job.running ? 'Preparando archivos…' : 'Sin ejecución en curso')}
          </span>
          <span className="font-mono tabular-nums">
            {job.progress.index}/{job.progress.total} archivos · {formatBytes(job.progress.bytesDone)}/
            {formatBytes(job.progress.bytesTotal)} · ETA {formatEta(job.progress.etaMs)}
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-800">
          <div
            className="h-full rounded-full bg-cyan-500 transition-all duration-200"
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-[65] flex items-center justify-center bg-neutral-950/85 p-4 backdrop-blur-sm">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Copia de seguridad de una carpeta"
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-neutral-800 bg-neutral-900 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-neutral-800 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-950/50 text-cyan-300">
              {sourceKind === 'device' ? <Cloud className="h-5 w-5" /> : <FolderSync className="h-5 w-5" />}
            </div>
            <div>
              <h3 className="text-base font-bold text-white">
                {sourceKind === 'device' ? 'Copia de este dispositivo' : 'Copia de seguridad de una carpeta'}
              </h3>
              <p className="text-xs text-neutral-400">
                {sourceKind === 'device'
                  ? 'Tipo iCloud para Windows: automática, incremental y restaurable desde Astra.'
                  : 'Sube una carpeta local a Astra conservando su estructura de subcarpetas.'}
              </p>
            </div>
          </div>
          <button
            ref={closeButtonRef}
            onClick={() => setIsBackupModalOpen(false)}
            className="rounded-lg p-1.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-white"
            aria-label="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-5">
          <div className="flex gap-1 rounded-xl border border-neutral-800 bg-neutral-950/60 p-1">
            <button
              onClick={() => {
                setSourceKind('input-files');
                setBackupModalMode('folder');
              }}
              className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                sourceKind !== 'device'
                  ? 'bg-neutral-800 text-white'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              <Folder className="h-3.5 w-3.5" /> Una carpeta
            </button>
            {DEVICE_BACKUP_ENABLED && (
              <button
                onClick={() => {
                  setSourceKind('device');
                  setBackupModalMode('device');
                }}
                className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                  sourceKind === 'device'
                    ? 'bg-cyan-700 text-white'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                <Cloud className="h-3.5 w-3.5" /> Este dispositivo
                <span className="rounded bg-cyan-950/70 px-1.5 py-0.5 text-[9px] text-cyan-300">V3</span>
              </button>
            )}
          </div>

          {sourceKind === 'device' ? (
            <section className="rounded-xl border border-cyan-800/50 bg-cyan-950/20 p-4">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-cyan-700/50 bg-cyan-950/60 text-cyan-300">
                  <HardDrive className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-sm font-semibold text-cyan-100">Copia completa, sin el sistema</h4>
                  <p className="mt-1 text-[11px] leading-relaxed text-cyan-200/70">
                    Incluye todos los archivos accesibles de cada unidad. Se excluye la carpeta del
                    sistema operativo ({deviceInfo?.systemFolder || (isElectron ? 'C:\\Windows' : 'la del SO')})
                    y los archivos bloqueados por Windows. Solo se vuelven a subir los cambios.
                  </p>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {(deviceInfo?.roots || []).map(root => (
                  <span
                    key={root}
                    className="rounded-md border border-cyan-800/60 bg-cyan-950/50 px-2 py-0.5 font-mono text-[10px] text-cyan-300"
                  >
                    {root}
                  </span>
                ))}
                {deviceInfo?.supported === false && (
                  <span className="rounded-md border border-red-800/60 bg-red-950/30 px-2 py-0.5 text-[10px] text-red-300">
                    {deviceInfo.reason || 'No disponible en este navegador'}
                  </span>
                )}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  onClick={() => void scanDevice()}
                  disabled={deviceScanning || !isElectron}
                  className="flex items-center gap-2 rounded-lg bg-cyan-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <RefreshCw className={`h-4 w-4 ${deviceScanning ? 'animate-spin' : ''}`} />
                  {deviceScanning ? 'Escaneando unidades…' : 'Escanear dispositivo'}
                </button>
                {deviceScan && (
                  <span className="font-mono text-[11px] text-neutral-400">
                    {deviceScan.files.length} archivos ·{' '}
                    {formatBytes(deviceScan.files.reduce((sum, item) => sum + item.size, 0))}
                  </span>
                )}
                {!isElectron && (
                  <span className="text-[11px] text-amber-300">
                    Abre Astra desde el lanzador para usar esta función.
                  </span>
                )}
              </div>

              {deviceScan && (
                <div className="mt-3 rounded-lg border border-neutral-800 bg-neutral-900 p-3">
                  <div className="max-h-20 space-y-0.5 overflow-y-auto font-mono text-[10px] text-neutral-500">
                    {deviceScan.files.slice(0, 8).map(item => (
                      <p key={item.absolutePath} className="truncate">
                        {item.relativePath}
                      </p>
                    ))}
                    {deviceScan.files.length > 8 && <p>… y {deviceScan.files.length - 8} más</p>}
                  </div>
                  {(deviceScan.warnings || []).length > 0 && (
                    <details className="mt-2 text-[10px] text-amber-300">
                      <summary className="cursor-pointer">
                        {deviceScan.warnings!.length} aviso(s) del escaneo
                      </summary>
                      <ul className="mt-1 max-h-20 space-y-0.5 overflow-y-auto font-mono">
                        {deviceScan.warnings!.slice(0, 20).map((warning, index) => (
                          <li key={`${warning}-${index}`} className="truncate">
                            {warning}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </div>
              )}
            </section>
          ) : (
            <div className="rounded-xl border border-neutral-800 bg-neutral-950/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                  1 · Elige la carpeta local
                </h4>
                {isElectron ? (
                  <span className="rounded bg-cyan-950/60 px-2 py-0.5 text-[10px] text-cyan-300">
                    Selector de Windows disponible
                  </span>
                ) : (
                  canNativePicker && (
                    <span className="rounded bg-emerald-950/60 px-2 py-0.5 text-[10px] text-emerald-300">
                      Selector nativo disponible
                    </span>
                  )
                )}
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                {isElectron && (
                  <button
                    onClick={() => void handleElectronPicker()}
                    className="flex items-center gap-2 rounded-lg bg-cyan-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-cyan-500"
                  >
                    <Monitor className="h-4 w-4" /> Elegir carpeta (Electron)
                  </button>
                )}
                {canNativePicker && (
                  <button
                    onClick={() => void handleNativePicker()}
                    className="flex items-center gap-2 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-500"
                  >
                    <Folder className="h-4 w-4" /> Elegir carpeta
                  </button>
                )}
                <button
                  onClick={() => directoryInputRef.current?.click()}
                  className="flex items-center gap-2 rounded-lg border border-neutral-700 px-3 py-2 text-xs font-medium text-neutral-300 transition-colors hover:bg-neutral-800 hover:text-white"
                >
                  <HardDriveUpload className="h-4 w-4" /> Elegir con el explorador
                </button>
                <input
                  ref={directoryInputRef}
                  type="file"
                  multiple
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  {...({ webkitdirectory: '', directory: '' } as any)}
                  onChange={handleInputChange}
                  className="hidden"
                />
              </div>

              {entries.length > 0 ? (
                <div className="mt-3 rounded-lg border border-neutral-800 bg-neutral-900 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-neutral-200">{folderName}</span>
                    <span className="font-mono text-neutral-400">
                      {entries.length} {entries.length === 1 ? 'archivo' : 'archivos'} ·{' '}
                      {formatBytes(totalBytes)}
                    </span>
                  </div>
                  <div className="mt-2 max-h-24 space-y-1 overflow-y-auto font-mono text-[11px] text-neutral-500">
                    {entries.slice(0, 12).map(entry => (
                      <p key={entry.relativePath} className="truncate">
                        {entry.relativePath}
                      </p>
                    ))}
                    {entries.length > 12 && <p>… y {entries.length - 12} más</p>}
                  </div>
                </div>
              ) : (
                <p className="mt-3 text-xs text-neutral-500">
                  Selecciona una carpeta. Se subirán todos sus archivos y subcarpetas.
                </p>
              )}

              {skipped.length > 0 && (
                <details className="mt-2 rounded-lg border border-amber-900/50 bg-amber-950/20 p-2 text-[11px] text-amber-300">
                  <summary className="cursor-pointer">
                    {skipped.length} archivo(s) omitido(s) por filtros
                  </summary>
                  <ul className="mt-1 max-h-24 space-y-0.5 overflow-y-auto font-mono">
                    {skipped.slice(0, 30).map(item => (
                      <li key={`${item.relativePath}-${item.reason}`} className="truncate">
                        {item.relativePath} — {item.reason}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block rounded-xl border border-neutral-800 bg-neutral-950/60 p-4">
              <span className="text-xs font-semibold text-neutral-400">2 · Destino en Astra</span>
              <select
                value={targetFolderId ?? ''}
                onChange={e => setTargetFolderId(e.target.value || null)}
                className="mt-2 w-full rounded-lg border border-neutral-700 bg-neutral-900 px-2.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
              >
                <option value="">Mi unidad (raíz)</option>
                {folders
                  .filter(folder => !folder.deletedAt)
                  .map(folder => (
                    <option key={folder.id} value={folder.id}>
                      {folder.name}
                    </option>
                  ))}
              </select>
              <span className="mt-1 block text-[11px] text-neutral-500">
                Se creará una carpeta llamada «{folderName || 'tu carpeta'}» dentro de {targetName}.
              </span>
            </label>

            <div className="rounded-xl border border-neutral-800 bg-neutral-950/60 p-4">
              <span className="text-xs font-semibold text-neutral-400">3 · Tamaño de cada parte</span>
              <div className="mt-2 grid grid-cols-4 gap-1.5">
                {CHUNK_SIZES.map(size => (
                  <button
                    key={size}
                    type="button"
                    onClick={() => setChunkSizeMb(size)}
                    className={`rounded-md border py-1.5 font-mono text-[11px] transition-colors ${
                      chunkSizeMb === size
                        ? 'border-indigo-500 bg-indigo-600 text-white'
                        : 'border-neutral-800 bg-neutral-900 text-neutral-400 hover:text-white'
                    }`}
                  >
                    {size} MB
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block rounded-xl border border-neutral-800 bg-neutral-950/60 p-4">
              <span className="text-xs font-semibold text-neutral-400">4 · Excluir patrones</span>
              <textarea
                value={excludeText}
                onChange={e => setExcludeText(e.target.value)}
                rows={3}
                className="mt-2 w-full resize-y rounded-lg border border-neutral-700 bg-neutral-900 px-2.5 py-2 font-mono text-[11px] text-white focus:border-indigo-500 focus:outline-none"
                aria-label="Patrones de archivos a excluir, uno por línea"
              />
              <span className="mt-1 block text-[11px] text-neutral-500">
                Se aceptan carpetas y comodines: node_modules, .git, *.tmp.
              </span>
            </label>
            <label className="block rounded-xl border border-neutral-800 bg-neutral-950/60 p-4">
              <span className="text-xs font-semibold text-neutral-400">5 · Tamaño máximo por archivo</span>
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={4096}
                  value={maxFileMb ?? ''}
                  onChange={e => setMaxFileMb(e.target.value ? Number(e.target.value) : null)}
                  placeholder="Sin límite"
                  className="w-full rounded-lg border border-neutral-700 bg-neutral-900 px-2.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
                  aria-label="Tamaño máximo por archivo en megabytes"
                />
                <span className="text-[11px] text-neutral-500">MB</span>
              </div>
              <span className="mt-1 block text-[11px] text-neutral-500">
                Los archivos mayores se omiten y se contabilizan arriba.
              </span>
            </label>
          </div>

          <div className="rounded-xl border border-neutral-800 bg-neutral-950/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h4 className="text-xs font-semibold text-neutral-300">
                  6 · Copia automática e incremental
                </h4>
                <p className="mt-1 text-[11px] leading-relaxed text-neutral-500">
                  «Copiar esta carpeta» ejecuta una copia única. «Guardar como automática» la
                  programa y la deja corriendo con el modal cerrado. Solo se vuelve a subir lo que
                  cambió (tamaño, fecha y SHA-256).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 text-[11px] text-neutral-400">
                  Cada
                  <select
                    value={intervalMinutes}
                    onChange={e => setIntervalMinutes(Number(e.target.value))}
                    className="rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-xs text-white"
                  >
                    {[5, 15, 30, 60, 180, 720, 1440].map(minutes => (
                      <option key={minutes} value={minutes}>
                        {minutes >= 1440 ? '1 día' : minutes >= 60 ? `${minutes / 60} h` : `${minutes} min`}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-1.5 text-[11px] text-neutral-400">
                  Conservar
                  <select
                    value={retentionCopies}
                    onChange={e => setRetentionCopies(Number(e.target.value))}
                    className="rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-xs text-white"
                    aria-label="Número de copias conservadas"
                  >
                    {[1, 3, 5, 10].map(count => (
                      <option key={count} value={count}>
                        {count} copia{count === 1 ? '' : 's'}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
            {isElectron && window.astraDesktop?.getPowerState && (
              <label className="mt-3 flex cursor-pointer items-center gap-2 rounded-lg border border-neutral-800 bg-neutral-900/60 px-3 py-2 text-[11px] text-neutral-400">
                <input
                  type="checkbox"
                  checked={skipOnBattery}
                  onChange={event => setSkipOnBattery(event.target.checked)}
                  className="h-3.5 w-3.5 accent-cyan-500"
                />
                No copiar automáticamente con batería
                {onBattery && (
                  <span className="rounded bg-amber-950/50 px-1.5 py-0.5 text-[10px] text-amber-300">
                    Ahora con batería
                  </span>
                )}
              </label>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                onClick={runNow}
                disabled={running || !canRunCurrent}
                className="flex items-center gap-2 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <CloudUpload className="h-4 w-4" /> Copiar esta carpeta
              </button>
              <button
                onClick={startAutoSync}
                disabled={running || !canRunCurrent}
                className="flex items-center gap-2 rounded-lg border border-cyan-600/50 bg-cyan-950/30 px-3.5 py-2 text-xs font-semibold text-cyan-200 transition-colors hover:bg-cyan-950/60 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RefreshCw className="h-4 w-4" /> Guardar como automática
              </button>
              <button
                onClick={() => verifyCopy()}
                disabled={!canRunCurrent}
                className="flex items-center gap-2 rounded-lg border border-emerald-700/50 bg-emerald-950/30 px-3.5 py-2 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-950/60 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <ShieldCheck className="h-4 w-4" /> Verificar esta carpeta
              </button>
            </div>
          </div>

          {notice && (
            <div
              className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
                notice.ok
                  ? 'border-emerald-800/60 bg-emerald-950/30 text-emerald-300'
                  : 'border-red-800/60 bg-red-950/30 text-red-300'
              }`}
            >
              {notice.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <span>{notice.text}</span>
            </div>
          )}

          {verification && (
            <div className="rounded-xl border border-neutral-800 bg-neutral-950/60 p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-semibold text-neutral-200">Resultado de verificación</h4>
                <span className="font-mono text-[11px] text-neutral-500">
                  {new Date(verification.at).toLocaleTimeString('es-ES', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-3 text-[11px]">
                <span className="text-emerald-300">
                  {verification.rows.filter(row => row.state === 'ok').length} coincidentes
                </span>
                <span className="text-amber-300">
                  {verification.rows.filter(row => row.state === 'missing').length} faltantes
                </span>
                <span className="text-red-300">
                  {verification.rows.filter(row => row.state === 'corrupt').length} corruptos/desactualizados
                </span>
              </div>
              <ul className="mt-2 max-h-28 space-y-0.5 overflow-y-auto font-mono text-[11px] text-neutral-400">
                {verification.rows
                  .filter(row => row.state !== 'ok')
                  .slice(0, 20)
                  .map(row => (
                    <li key={`${row.relativePath}-${row.state}`} className="truncate">
                      {row.relativePath} — {row.detail}
                    </li>
                  ))}
              </ul>
            </div>
          )}

          <div className="rounded-xl border border-neutral-800 bg-neutral-950/60 p-4">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-indigo-400" />
              <h4 className="text-xs font-semibold text-neutral-300">Restaurar versión del manifiesto</h4>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <select
                value={restorePath ?? ''}
                onChange={e => {
                  setRestorePath(e.target.value || null);
                  setRestoreFileId(null);
                }}
                className="min-w-[180px] flex-1 rounded-lg border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-[11px] text-white"
                aria-label="Archivo del manifiesto"
              >
                <option value="">Selecciona un archivo…</option>
                {Array.from(
                  new Set([
                    ...(verification?.rows.map(row => row.relativePath) || []),
                    ...(jobs.flatMap(job => job.manifest.map(item => item.relativePath)) || []),
                    ...(manualHistory.flatMap(item => item.manifest.map(entry => entry.relativePath)) || []),
                  ])
                ).map(path => (
                  <option key={path} value={path}>
                    {path}
                  </option>
                ))}
              </select>
              <select
                value={restoreFileId ?? ''}
                onChange={e => setRestoreFileId(e.target.value || null)}
                className="min-w-[180px] flex-1 rounded-lg border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-[11px] text-white"
                aria-label="Versión del manifiesto"
              >
                <option value="">Selecciona una versión…</option>
                {restoreVersions.map(file => (
                  <option key={file.id} value={file.id}>
                    {new Date(file.createdAt).toLocaleString('es-ES')} · {formatBytes(file.size)}
                  </option>
                ))}
              </select>
              <button
                onClick={() => {
                  const target = restoreVersions.find(file => file.id === restoreFileId);
                  if (target) void downloadFile(target);
                }}
                disabled={!restoreFileId}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Descargar versión
              </button>
              {canWriteLocal && (
                <button
                  onClick={() => void restoreToLocalFolder()}
                  disabled={!restoreFileId}
                  className="rounded-lg border border-cyan-700/60 bg-cyan-950/40 px-3 py-1.5 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-950/70 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Restaurar en carpeta local
                </button>
              )}
            </div>
            <p className="mt-2 text-[11px] text-neutral-500">
              {canWriteLocal
                ? 'En Electron puedes restaurar en una carpeta elegida con el selector nativo; en el navegador se usa la descarga existente.'
                : 'La restauración usa la API de descarga existente; la escritura directa requiere la app de escritorio.'}{' '}
              No se ofrece cifrado de extremo a extremo.
            </p>
            {manualHistory.length > 0 && (
              <details className="mt-2 text-[11px] text-neutral-400">
                <summary className="cursor-pointer">Historial manual (últimas 5 ejecuciones)</summary>
                <ul className="mt-1 space-y-0.5">
                  {manualHistory.map(item => (
                    <li key={item.id} className="truncate">
                      {new Date(item.finishedAt).toLocaleString('es-ES')} —{' '}
                      {item.summary || item.status}
                      {item.errorText ? ` · ${item.errorText}` : ''}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>

          {jobs.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                Sincronizaciones activas
              </h4>
              {jobs.map(job => {
                const expanded = Boolean(expandedErrors[job.id]);
                return (
                  <div
                    key={job.id}
                    className="rounded-xl border border-neutral-800 bg-neutral-950/60 p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-neutral-200">
                          {job.folderName}{' '}
                          <span className="text-neutral-500">→ {job.targetFolderName}</span>
                        </p>
                        <p className="mt-0.5 text-[11px] text-neutral-500">
                          {job.running
                            ? 'Subiendo…'
                            : job.lastRunAt
                              ? `Última ejecución: ${new Date(job.lastRunAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`
                              : 'Pendiente de primera ejecución'}
                          {job.lastSummary ? ` · ${job.lastSummary}` : ''}
                        </p>
                        {job.needsReselect && (
                          <p className="mt-0.5 text-[11px] text-amber-300">
                            Volver a seleccionar la carpeta (los permisos web no se persisten).
                          </p>
                        )}
                        {job.error && (
                          <button
                            onClick={() =>
                              setExpandedErrors(prev => ({ ...prev, [job.id]: !prev[job.id] }))
                            }
                            className="mt-0.5 flex items-center gap-1 text-[11px] text-red-400 hover:text-red-300"
                            aria-expanded={expanded}
                          >
                            {expanded ? (
                              <ChevronDown className="h-3 w-3" />
                            ) : (
                              <ChevronRight className="h-3 w-3" />
                            )}
                            {job.error}
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        {job.auto && (
                          <button
                            onClick={() => togglePause(job.id)}
                            className="rounded-lg p-1.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-white"
                            title={job.paused ? 'Reanudar' : 'Pausar'}
                            aria-label={job.paused ? 'Reanudar' : 'Pausar'}
                          >
                            {job.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                          </button>
                        )}
                        <button
                          onClick={() => void runJobRef.current(job.id, job)}
                          disabled={job.running}
                          className="rounded-lg p-1.5 text-cyan-400 transition-colors hover:bg-cyan-950/50 disabled:opacity-40"
                          title="Sincronizar ahora"
                          aria-label="Sincronizar ahora"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                        {job.running && (
                          <button
                            onClick={() => cancelJob(job.id)}
                            className="rounded-lg p-1.5 text-amber-300 transition-colors hover:bg-amber-950/50"
                            title="Cancelar ejecución"
                            aria-label="Cancelar ejecución"
                          >
                            <AlertTriangle className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          onClick={() => verifyCopy(job)}
                          disabled={job.needsReselect && !job.nativePath}
                          className="rounded-lg p-1.5 text-emerald-400 transition-colors hover:bg-emerald-950/50 disabled:opacity-40"
                          title="Verificar copia"
                          aria-label="Verificar copia"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => removeJob(job.id)}
                          className="rounded-lg p-1.5 text-neutral-400 transition-colors hover:bg-red-950/40 hover:text-red-300"
                          title="Quitar sincronización"
                          aria-label="Quitar sincronización"
                        >
                          <StopCircle className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {job.running && renderProgress(job)}

                    {expanded && job.error && (
                      <p className="mt-2 whitespace-pre-wrap rounded-lg border border-red-900/40 bg-red-950/20 p-2 text-[11px] text-red-300">
                        {job.error}
                      </p>
                    )}

                    {job.history.length > 0 && (
                      <details className="mt-2 text-[11px] text-neutral-400">
                        <summary className="cursor-pointer">Historial (últimas 5 ejecuciones)</summary>
                        <ul className="mt-1 space-y-0.5">
                          {job.history.map(item => (
                            <li key={item.id} className="truncate">
                              {new Date(item.finishedAt).toLocaleString('es-ES')} —{' '}
                              {item.summary || item.status}
                              {item.errorText ? ` · ${item.errorText}` : ''}
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </div>
                );
              })}
              <p className="text-[11px] text-neutral-500">
                Las sincronizaciones se guardan en este navegador y se reactivan al abrir la app. Las
                copias de la papelera siguen sujetas a la política de retención del catálogo.
              </p>
            </div>
          )}

          {!canWriteLocal && (
            <p className="flex items-center gap-1.5 text-[11px] text-neutral-500">
              <Trash2 className="h-3 w-3" /> Los archivos excluidos y las versiones antiguas se
              gestionan dentro de Astra; no se borran archivos locales.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
