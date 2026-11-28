import type { AstraSession } from '../services/astraDriveAccount';

export {};

export interface AstraDesktopFilePayload {
  name: string;
  relativePath: string;
  size: number;
  lastModified: number;
  mime: string;
  base64: string;
}

export interface AstraDesktopFolderPayload {
  name: string;
  path: string;
  files: AstraDesktopFilePayload[];
}

export interface AstraDesktopListedFile {
  name: string;
  relativePath: string;
  absolutePath: string;
  size: number;
  lastModified: number;
  mime: string;
}

export interface AstraDesktopListedFolder {
  name: string;
  path: string;
  files: AstraDesktopListedFile[];
  /** Avisos no bloqueantes: enlaces omitidos, archivos inaccesibles, etc. */
  warnings?: string[];
}

/** Contenido aceptado por `writeRestoreFile`. Los strings son base64, como en `readFile`. */
export type AstraDesktopRestoreBytes = Uint8Array | string;

export interface AstraDesktopWriteResult {
  ok: true;
  bytes: number;
}

/** Estado de alimentación del equipo (Electron). */
export interface AstraDesktopPowerState {
  onBattery: boolean;
}

/** Información ligera del dispositivo, sin recorrer los archivos. */
export interface AstraDesktopDeviceInfo {
  supported: boolean;
  platform: string;
  roots: string[];
  /** Ruta del sistema que se excluye (C:\Windows en Windows). */
  systemFolder: string | null;
  /** Prefijos de primer nivel excluidos en cada raíz. */
  excluded: string[];
  reason?: string;
}

/** Resultado de escanear el dispositivo completo. */
export interface AstraDesktopDevicePayload {
  name: string;
  roots: string[];
  scannedRoots: string[];
  files: AstraDesktopListedFile[];
  warnings?: string[];
  excluded: string[];
}

/** Métricas mostradas en el panel flotante del icono de bandeja. */
export interface AstraTrayStats {
  cpuPercent: number;
  memoryBytes: number;
  memoryPercent: number;
  systemCpuPercent: number;
  systemMemoryPercent: number;
  uptimeMs: number;
  serverActive: boolean;
  serverPort: number | null;
  updatedAt: number;
}

/** Puente nativo expuesto como `window.astraDesktop` solo en la ventana local. */
export interface AstraDesktopBridge {
  isElectron: boolean;
  /** Abre el diálogo nativo para elegir la carpeta a copiar. */
  selectFolder: () => Promise<string | null>;

  /**
   * Abre el mismo diálogo nativo con el título «Elegir carpeta donde restaurar».
   * La carpeta devuelta queda autorizada igual que la de `selectFolder`; devuelve
   * `null` si el usuario cancela.
   */
  selectRestoreFolder: () => Promise<string | null>;

  /**
   * Crea, si faltan, los subdirectorios indicados dentro de la raíz autorizada.
   * `folderPath` debe ser una raíz elegida previamente con el diálogo nativo;
   * `relativeDir` admite '/' o '\' y `''` para la raíz. Se rechazan `..`, rutas
   * absolutas, unidades/UNC y cualquier componente cuyo `realpath` salga de la
   * raíz (enlaces simbólicos incluidos).
   */
  ensureRestoreDir: (folderPath: string, relativeDir: string) => Promise<void>;

  /**
   * Escribe un archivo de la copia dentro de la raíz autorizada, creando los
   * directorios intermedios de forma segura. `relativePath` es relativa, sin
   * `..` ni rutas absolutas/UNC; `bytes` puede ser `Uint8Array` o un string en
   * base64 (mismo formato que devuelve `readFile`). La escritura es atómica y
   * no sobrescribe enlaces simbólicos.
   */
  writeRestoreFile: (
    folderPath: string,
    relativePath: string,
    bytes: AstraDesktopRestoreBytes
  ) => Promise<AstraDesktopWriteResult>;

  listFolder?: (folderPath: string) => Promise<AstraDesktopListedFolder>;
  /** V3: describe las unidades y la carpeta del sistema excluida sin escanear. */
  getDeviceInfo?: () => Promise<AstraDesktopDeviceInfo>;
  /** V3: lista todo el dispositivo, omitiendo la carpeta del sistema. */
  listDevice?: () => Promise<AstraDesktopDevicePayload>;
  /** Estado de batería para posponer copias automáticas. */
  getPowerState?: () => Promise<AstraDesktopPowerState>;
  /** Contenido del archivo en base64: el main siempre devuelve un string. */
  readFile?: (filePath: string) => Promise<string>;
  /** @deprecated Canal astra:read-folder eliminado: siempre rechaza. Usa listFolder + readFile. */
  readFolder: (folderPath: string) => Promise<AstraDesktopFolderPayload>;
  revealItem?: (itemPath: string) => Promise<void>;
  /**
   * Abre un sitio de «Más apps» en una ventana nativa con sesión persistente.
   * `id` identifica la carpeta de perfil/caché de esa app concreta.
   */
  openAppWindow?: (app: { id: string; name: string; url: string; icon: string }) => Promise<boolean>;
  /** Devuelve CPU, memoria y tiempo activo de Astra Drive para el panel de bandeja. */
  getTrayStats?: () => Promise<AstraTrayStats>;
  /** Ejecuta una acción rápida del panel de bandeja. */
  trayAction?: (action: 'open' | 'backups' | 'quit') => Promise<boolean>;
  /** Puede lanzar si el origen no es de confianza; el llamador debe capturarlo. */
  getSessionCache?: () => AstraSession | null;
  setSessionCache?: (session: AstraSession | null) => Promise<boolean>;
  /** Suscripción del menú de la bandeja para abrir «Copias de seguridad». */
  onOpenBackupView?: (callback: () => void) => () => void;
}

declare global {
  interface Window {
    astraDesktop?: AstraDesktopBridge;
  }
}
