const { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, powerMonitor, screen, session, shell, Tray } = require('electron');
const { execFile, spawn } = require('node:child_process');
const { createHash, randomBytes } = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

let mainWindow = null;
let tray = null;
let trayPanel = null;
let serverProcess = null;
let serverLog = '';
let stoppingServer = false;
let appQuitting = false;
let serverReady = false;
let serverPort = null;
let bridgeOrigin = '';
let creatingWindowPromise = null;
let startupReady = null;
let startupAborted = false;
let startupFailure = null;
let startupErrorReported = false;
// La bandeja puede pedir «Copias de seguridad» antes de que React monte el
// listener `astra:open-view`; guardamos la petición y la reenviamos tras el montaje.
let pendingOpenView = null;
let openViewTimer = null;

// Solo el diálogo nativo (astra:select-folder) puede autorizar raíces de lectura.
// El renderer NO puede autorizar rutas: ni el proyecto/.astra-data ni arguments de IPC.
const allowedReadRoots = new Set();
// V3: las unidades autorizadas por «Copia de este dispositivo» viven solo en
// memoria. No se escriben en authorized-folders.json: se reautorizan al escanear.
const deviceReadRoots = new Set();
// Las carpetas elegidas en el diálogo nativo se recuerdan para que las copias
// sigan funcionando tras reiniciar. SOLO las escribe el proceso principal.
const AUTHORIZED_ROOTS_FILE = () => path.join(app.getPath('userData'), 'authorized-folders.json');
const MAX_READ_ROOTS = 8;
const MAX_LISTED_FILES = 50000;
// El límite de archivos no cubre directorios vacíos: sin este tope un árbol de
// cien mil carpetas vacías recorre y acumula entradas hasta agotar la memoria.
const MAX_LISTED_ENTRIES = 50000;
// El bridge IPC envía base64: 512 MiB se convierten en ~683 MiB de string y
// requieren más de 1 GB de RAM (Buffer + string). 350 MiB se envían en ~467 MiB.
const MAX_FILE_BYTES = 350 * 1024 * 1024;
const MAX_LIST_WARNINGS = 100;
// El dispositivo completo necesita topes más altos, pero se trunca con aviso
// en lugar de fallar: así la copia iCloud sigue funcionando en equipos grandes.
const MAX_DEVICE_LISTED_FILES = 250000;
const MAX_DEVICE_LISTED_ENTRIES = 400000;
// Solo el lanzador en modo V3 define esta variable; así la compilación "nueva"
// no expone el escaneo de dispositivo aunque use el mismo main de Electron.
const DEVICE_BACKUP_ENABLED = process.env.VITE_ASTRA_VERSION === 'v3';

// Métricas del panel de bandeja. Se muestrean solo cuando se abre el panel o
// cuando él pide una actualización; no hay temporizadores siempre activos.
const APP_STARTED_AT = Date.now();
let lastMainCpu = { usage: process.cpuUsage(), at: APP_STARTED_AT };
let lastServerCpu = null;
let lastSystemCpus = os.cpus();

const MIME_TYPES = {
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  json: 'application/json',
  log: 'text/plain',
  html: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
  ts: 'text/plain',
  xml: 'application/xml',
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  zip: 'application/zip',
  rar: 'application/vnd.rar',
  '7z': 'application/x-7z-compressed',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

function mimeFromName(name) {
  const ext = path.extname(name).slice(1).toLowerCase();
  return MIME_TYPES[ext] || 'application/octet-stream';
}

// Los errores de fs (ENOENT, EACCES, EBUSY...) se traducen antes de llegar al renderer.
async function safeRealpath(target, label) {
  try {
    return await fsp.realpath(target);
  } catch {
    throw new Error(`No se pudo resolver ${label}. Comprueba que la ruta siga existiendo y sea accesible.`);
  }
}

async function safeStat(target, label) {
  try {
    return await fsp.stat(target);
  } catch {
    throw new Error(`No se pudo consultar ${label}. Comprueba que la ruta siga existiendo y sea accesible.`);
  }
}

function showStartupError(message) {
  if (startupErrorReported) return;
  startupErrorReported = true;
  dialog.showErrorBox(
    'Astra Drive',
    `${message}${serverLog ? `\n\n${serverLog.slice(-1200)}` : ''}`
  );
}

function showRuntimeError(error) {
  console.error(error);
  dialog.showErrorBox('Astra Drive', error instanceof Error ? error.message : String(error));
}

function focusMainWindow() {
  const window = mainWindow;
  if (!window || window.isDestroyed()) return false;
  if (window.isMinimized()) window.restore();
  // Cerrar la ventana la oculta en la bandeja; el clic en la bandeja la muestra.
  if (!window.isVisible()) window.show();
  window.focus();
  return true;
}

/** Envía la vista pedida por la bandeja y la repite tras el montaje del renderer. */
function sendOpenView(view) {
  if (!view) return;
  pendingOpenView = view;
  const deliver = () => {
    if (!pendingOpenView) return;
    const window = mainWindow;
    if (window && !window.isDestroyed()) {
      window.webContents.send('astra:open-view', pendingOpenView);
    }
  };
  deliver();
  if (openViewTimer) clearTimeout(openViewTimer);
  openViewTimer = setTimeout(() => {
    openViewTimer = null;
    deliver();
    pendingOpenView = null;
  }, 600);
}

async function showMainWindow(view) {
  if (focusMainWindow()) {
    sendOpenView(view);
    return;
  }
  if (!serverPort) {
    // Clic en la bandeja durante el arranque: se entrega al crear la ventana.
    if (view) pendingOpenView = view;
    return;
  }
  const window = await createWindow(serverPort);
  if (view && window && !window.isDestroyed()) sendOpenView(view);
}

function clampPercent(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

function roundOne(value) {
  return Math.round(clampPercent(value) * 10) / 10;
}

function sampleMainCpuPercent() {
  const usage = process.cpuUsage();
  const now = Date.now();
  const elapsedMs = Math.max(1, now - lastMainCpu.at);
  const micros = Math.max(0, usage.user - lastMainCpu.usage.user) +
    Math.max(0, usage.system - lastMainCpu.usage.system);
  lastMainCpu = { usage, at: now };
  return clampPercent((micros / (elapsedMs * 1000)) * 100);
}

function sampleSystemCpuPercent() {
  const cpus = os.cpus();
  let total = 0;
  let idle = 0;
  cpus.forEach((cpu, index) => {
    const previous = lastSystemCpus[index]?.times;
    if (!previous) return;
    const current = cpu.times;
    const delta = Math.max(0, current.user - previous.user) +
      Math.max(0, current.nice - previous.nice) +
      Math.max(0, current.sys - previous.sys) +
      Math.max(0, current.idle - previous.idle);
    total += delta;
    idle += Math.max(0, current.idle - previous.idle);
  });
  lastSystemCpus = cpus;
  return total > 0 ? clampPercent((1 - idle / total) * 100) : 0;
}

function readServerUsage() {
  const pid = serverProcess && Number.isInteger(serverProcess.pid) ? serverProcess.pid : null;
  if (!pid) return Promise.resolve({ cpuSeconds: null, memoryBytes: 0 });

  if (process.platform === 'win32') {
    return new Promise(resolve => {
      const script = `$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; ` +
        `if ($p) { Write-Output ("{0} {1}" -f [double]$p.CPU, [long]$p.WorkingSet64) }`;
      execFile('powershell.exe', ['-NoProfile', '-Command', script], {
        windowsHide: true,
        timeout: 2000,
      }, (error, stdout) => {
        if (error) return resolve({ cpuSeconds: null, memoryBytes: 0 });
        const parts = String(stdout || '').trim().split(/\s+/);
        const cpuSeconds = Number(parts[0]);
        const memoryBytes = Number(parts[1]);
        resolve({
          cpuSeconds: Number.isFinite(cpuSeconds) ? cpuSeconds : null,
          memoryBytes: Number.isFinite(memoryBytes) ? memoryBytes : 0,
        });
      });
    });
  }

  return new Promise(resolve => {
    execFile('ps', ['-o', '%cpu=,rss=', '-p', String(pid)], {
      timeout: 2000,
    }, (error, stdout) => {
      if (error) return resolve({ cpuSeconds: null, memoryBytes: 0 });
      const parts = String(stdout || '').trim().split(/\s+/);
      const cpuPercent = Number(parts[0]);
      const rssKb = Number(parts[1]);
      resolve({
        cpuSeconds: null,
        cpuPercent: Number.isFinite(cpuPercent) ? cpuPercent : null,
        memoryBytes: Number.isFinite(rssKb) ? rssKb * 1024 : 0,
      });
    });
  });
}

function sampleServerCpuPercent(usage) {
  if (typeof usage?.cpuPercent === 'number') return clampPercent(usage.cpuPercent);
  if (typeof usage?.cpuSeconds !== 'number') return null;
  const now = Date.now();
  if (!lastServerCpu || usage.cpuSeconds < lastServerCpu.cpuSeconds) {
    lastServerCpu = { cpuSeconds: usage.cpuSeconds, at: now };
    return 0;
  }
  const delta = usage.cpuSeconds - lastServerCpu.cpuSeconds;
  const elapsedSeconds = Math.max(0.2, (now - lastServerCpu.at) / 1000);
  lastServerCpu = { cpuSeconds: usage.cpuSeconds, at: now };
  return clampPercent((delta / elapsedSeconds) * 100);
}

async function getTrayStats() {
  const mainCpu = sampleMainCpuPercent();
  const systemCpu = sampleSystemCpuPercent();
  const serverUsage = await readServerUsage();
  const serverCpu = sampleServerCpuPercent(serverUsage);
  const mainMemory = process.memoryUsage().rss;
  const memoryBytes = mainMemory + (serverUsage.memoryBytes || 0);
  const cpuPercent = mainCpu + (serverCpu || 0);
  const totalMemory = os.totalmem() || 1;
  const stats = {
    cpuPercent: roundOne(cpuPercent),
    memoryBytes,
    memoryPercent: roundOne((memoryBytes / totalMemory) * 100),
    systemCpuPercent: roundOne(systemCpu),
    systemMemoryPercent: roundOne(((totalMemory - os.freemem()) / totalMemory) * 100),
    uptimeMs: Math.max(0, Date.now() - APP_STARTED_AT),
    serverActive: Boolean(serverReady && serverPort),
    serverPort,
    updatedAt: Date.now(),
  };
  if (tray && !tray.isDestroyed()) {
    tray.setToolTip(
      `Astra Drive · ${Math.round(memoryBytes / 1024 / 1024)} MB · ${stats.cpuPercent}% CPU · clic para ver el estado`
    );
  }
  return stats;
}

const DEFAULT_ELECTRON_PORT = 4310;

function findFreePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.unref();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = address && typeof address === 'object' ? address.port : 3000;
      probe.close(() => resolve(port));
    });
  });
}

function isPortFree(port) {
  return new Promise(resolve => {
    const probe = net.createServer();
    probe.unref();
    probe.once('error', () => resolve(false));
    probe.listen(port, '127.0.0.1', () => probe.close(() => resolve(true)));
  });
}

function parseConfiguredPort(value) {
  if (typeof value !== 'string' || !/^\d+$/.test(value.trim())) return null;
  const port = Number(value.trim());
  return Number.isInteger(port) && port > 0 && port <= 65535 ? port : null;
}

async function resolveElectronPort() {
  const raw = process.env.ASTRA_ELECTRON_PORT;
  const configured = parseConfiguredPort(raw);
  if (raw && configured === null) {
    console.warn(`[Astra Drive] ASTRA_ELECTRON_PORT="${raw}" no es válido; se ignorará.`);
  }
  if (configured !== null) {
    // El override también debe estar libre: si otro proceso escucha ahí, el hijo
    // moriría con EADDRINUSE y podríamos acabar cargando la página de ese proceso.
    if (await isPortFree(configured)) return configured;
    console.warn(
      `[Astra Drive] El puerto ${configured} de ASTRA_ELECTRON_PORT está ocupado; ` +
        'se usará uno libre. La sesión puede pedir iniciar sesión de nuevo.'
    );
    return findFreePort();
  }
  if (await isPortFree(DEFAULT_ELECTRON_PORT)) return DEFAULT_ELECTRON_PORT;
  console.warn(
    `[Astra Drive] El puerto ${DEFAULT_ELECTRON_PORT} está ocupado; se usará uno libre. ` +
      'La sesión puede pedir iniciar sesión de nuevo.'
  );
  return findFreePort();
}

function readJsonFile(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function readAccountsFile(file) {
  const data = readJsonFile(file);
  return data && Array.isArray(data.accounts) ? data : { accounts: [] };
}

// Escritura atómica: el servidor web puede estar usando el mismo data dir en
// desarrollo. Un writeFileSync directo puede dejar accounts.json truncado o
// sobreescribir una escritura concurrente del proceso servidor.
function writeJsonAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
    fs.renameSync(tmp, file);
  } catch (error) {
    try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch { /* mejor seguir */ }
    throw error;
  }
}

function writeAccountsFile(file, db) {
  writeJsonAtomic(file, db);
}

function isValidSharesFile(file) {
  const data = readJsonFile(file);
  return !!data && Array.isArray(data.shares);
}

/** Añade solo las cuentas que falten; respeta las más recientes de userData. */
function mergeAccounts(targetFile, sourceFile) {
  if (!fs.existsSync(sourceFile)) return 0;
  const target = readAccountsFile(targetFile);
  const source = readAccountsFile(sourceFile);
  let added = 0;
  for (const account of source.accounts) {
    const known = target.accounts.some(a =>
      (account.accountId && a.accountId === account.accountId) ||
      (account.email && a.email === account.email) ||
      (account.syncCode && a.syncCode === account.syncCode)
    );
    if (!known) {
      target.accounts.push(account);
      added += 1;
    }
  }
  if (added) writeAccountsFile(targetFile, target);
  return added;
}

/**
 * En desarrollo se comparte .astra-data con la app web para que la cuenta Astra
 * sea la misma. En la app instalada se importan las cuentas incluidas en el
 * instalador (o las de una carpeta portable) sin borrar las ya existentes.
 * Esto es datos del servidor, NO una raíz autorizada para el bridge de archivos.
 */
function prepareDataDir(root) {
  const projectDir = path.join(root, '.astra-data');
  const userDir = path.join(app.getPath('userData'), 'astra-data');
  // En la app instalada root es <install>\resources\app: dos niveles arriba está
  // la carpeta portable. En desarrollo root es la carpeta del proyecto: el
  // hermano correcto es uno solo (el hermano del proyecto, no el abuelo).
  const siblingDir = app.isPackaged
    ? path.join(root, '..', '..', '.astra-data')
    : path.join(root, '..', '.astra-data');

  // shares.json puede existir aunque se haya borrado accounts.json; elegir el
  // userData en ese caso deja los enlaces QR de la app web fuera de Electron.
  if (!app.isPackaged && (
    fs.existsSync(path.join(projectDir, 'accounts.json')) ||
    fs.existsSync(path.join(projectDir, 'shares.json'))
  )) {
    console.log(`[Astra Drive] Usando datos del proyecto: ${projectDir}`);
    return projectDir;
  }

  fs.mkdirSync(userDir, { recursive: true });
  const targetAccounts = path.join(userDir, 'accounts.json');
  if (!fs.existsSync(targetAccounts)) writeAccountsFile(targetAccounts, { accounts: [] });

  const seeds = app.isPackaged ? [projectDir, siblingDir] : [siblingDir];
  for (const seed of seeds) {
    const added = mergeAccounts(targetAccounts, path.join(seed, 'accounts.json'));
    const seedShares = path.join(seed, 'shares.json');
    const targetShares = path.join(userDir, 'shares.json');
    if (fs.existsSync(seedShares)) {
      const targetValid = fs.existsSync(targetShares) && isValidSharesFile(targetShares);
      if (!fs.existsSync(targetShares) || !targetValid) {
        if (fs.existsSync(targetShares)) {
          const backup = `${targetShares}.corrupt-${Date.now()}`;
          try {
            fs.copyFileSync(targetShares, backup);
            console.warn(`[Astra Drive] shares.json no válido; copia en ${backup}`);
          } catch { /* mejor seguir que bloquear */ }
        }
        fs.copyFileSync(seedShares, targetShares);
      }
    }
    if (added) console.log(`[Astra Drive] Importadas ${added} cuentas desde ${seed}`);
  }
  return userDir;
}

function sessionCacheFile() {
  return path.join(app.getPath('userData'), 'astra-session.json');
}

function isExpectedAppUrl(rawUrl) {
  if (!bridgeOrigin || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.origin === bridgeOrigin && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

/** URLs permitidas para el lanzador de «Más apps»: solo http/https explícitos. */
function isSafeWebUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const parsed = new URL(value.trim());
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      Boolean(parsed.hostname) &&
      !parsed.username &&
      !parsed.password
    );
  } catch {
    return false;
  }
}

function isTrustedSender(event) {
  try {
    const senderUrl = event.senderFrame?.url || event.sender?.getURL?.() || '';
    return isExpectedAppUrl(senderUrl);
  } catch {
    return false;
  }
}

function assertTrustedSender(event) {
  if (!isTrustedSender(event)) {
    throw new Error('Solicitud bloqueada: el puente solo existe en la ventana local de Astra Drive.');
  }
}

/** Comparación segura de rutas: C:\Foo2 NO está dentro de C:\Foo. */
function normalizeForCompare(value) {
  const resolved = path.resolve(value);
  return process.platform === 'win32' || process.platform === 'darwin'
    ? resolved.toLowerCase()
    : resolved;
}

function isInside(parent, child) {
  const root = normalizeForCompare(parent);
  const target = normalizeForCompare(child);
  if (target === root) return true;
  const relative = path.relative(root, target);
  return (
    !!relative &&
    relative !== '..' &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}

/**
 * Toda lectura de disco del renderer pasa por aquí ANTES de stat/readdir/readFile.
 * Comprobamos la ruta lexicalmente y también tras realpath para que un symlink o
 * junction inside la carpeta elegida no permita salirse de ella.
 */
async function requireAllowedPath(input, label, hint = 'Elegir carpeta', { allowDeviceRoots = true } = {}) {
  if (typeof input !== 'string' || !input.trim()) {
    throw new Error(`${label} no válida.`);
  }
  // Las unidades autorizadas por el escaneo V3 solo sirven para LEER la copia.
  // La restauración siempre debe limitarse a una raíz elegida en el diálogo
  // nativo; si no, `writeRestoreFile` podría escribir en cualquier unidad.
  const roots = [...new Set([...allowedReadRoots, ...(allowDeviceRoots ? deviceReadRoots : [])])];
  if (roots.length === 0) {
    throw new Error(`Primero elige una carpeta con el selector nativo (${hint}).`);
  }
  const resolved = path.resolve(input);
  const candidates = roots.filter(root => isInside(root, resolved));
  if (candidates.length === 0) {
    throw new Error(`La ${label.toLowerCase()} no está dentro de la carpeta elegida.`);
  }

  const realPath = await safeRealpath(resolved, `la ${label.toLowerCase()}`);
  for (const root of candidates) {
    try {
      if (isInside(await safeRealpath(root, 'una carpeta autorizada'), realPath)) {
        return { resolved, realPath };
      }
    } catch {
      // La raíz pudo desaparecer; se descarta (y se olvida) y se prueba la siguiente.
      // Las raíces de dispositivo no se persisten: solo se limpian de memoria.
      if (allowedReadRoots.delete(root)) persistAuthorizedRoots();
      else deviceReadRoots.delete(root);
    }
  }
  throw new Error(`La ${label.toLowerCase()} sale de la carpeta elegida (enlace simbólico).`);
}

const RESTORE_ROOT_HINT = 'Elegir carpeta donde restaurar';

function readAuthorizedRoots() {
  try {
    const parsed = JSON.parse(fs.readFileSync(AUTHORIZED_ROOTS_FILE(), 'utf8'));
    return Array.isArray(parsed)
      ? parsed.filter(root => typeof root === 'string' && root.trim()).slice(0, MAX_READ_ROOTS)
      : [];
  } catch {
    return [];
  }
}

function persistAuthorizedRoots() {
  try {
    const file = AUTHORIZED_ROOTS_FILE();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify([...allowedReadRoots], null, 2), { mode: 0o600 });
  } catch (error) {
    console.warn('[Astra Drive] No se pudieron recordar las carpetas autorizadas:', error);
  }
}

async function restoreAuthorizedRoots() {
  for (const stored of readAuthorizedRoots()) {
    try {
      const root = await safeRealpath(path.resolve(stored), 'una carpeta autorizada guardada');
      if ((await fsp.stat(root)).isDirectory()) allowedReadRoots.add(root);
    } catch {
      // La carpeta ya no existe o dejó de ser un directorio: se olvida.
    }
  }
  if (allowedReadRoots.size > 0) persistAuthorizedRoots();
}

/**
 * Las rutas relativas de restauración se aceptan con '/' o '\', pero nunca con
 * '..', unidades, UNC ni barras iniciales. Se devuelven componentes saneados para
 * construir la ruta siempre desde la raíz autorizada.
 */
function normalizeRestoreSegments(value, label, { allowEmpty = false } = {}) {
  if (typeof value !== 'string') throw new Error(`${label} no válida.`);
  if (value.includes('\0')) throw new Error(`${label} contiene caracteres no válidos.`);
  if (
    path.win32.isAbsolute(value) || path.posix.isAbsolute(value) ||
    /^[A-Za-z]:/.test(value) || value.startsWith('\\\\') || value.startsWith('//')
  ) {
    throw new Error(`${label} debe ser relativa: no se admiten rutas absolutas ni UNC.`);
  }
  const segments = value.replace(/\\/g, '/').split('/').filter(segment => segment.length > 0);
  if (segments.length === 0 && !allowEmpty) throw new Error(`${label} no válida.`);
  for (const segment of segments) {
    if (segment === '..' || segment === '.') {
      throw new Error(`${label} no admite componentes '.' ni '..'.`);
    }
    if (/^[A-Za-z]:/.test(segment)) {
      throw new Error(`${label} no admite componentes con letra de unidad.`);
    }
  }
  return segments;
}

/** Crea cada componente desde la raíz real ya validada, comprobando realpath en cada paso. */
async function ensureRestoreDirFromSegments(rootRealPath, segments) {
  const rootStats = await safeStat(rootRealPath, 'la carpeta de restauración');
  if (!rootStats.isDirectory()) throw new Error('La carpeta de restauración no es una carpeta.');
  let current = rootRealPath;
  for (const segment of segments) {
    const candidate = path.join(current, segment);
    let realCandidate;
    try {
      realCandidate = await fsp.realpath(candidate);
    } catch (error) {
      if (!error || error.code !== 'ENOENT') {
        throw new Error(`No se pudo resolver "${segment}" dentro de la carpeta de restauración.`);
      }
      try {
        await fsp.mkdir(candidate);
      } catch {
        throw new Error(`No se pudo crear la carpeta "${segment}" dentro de la carpeta de restauración.`);
      }
      realCandidate = await safeRealpath(candidate, `la carpeta "${segment}"`);
    }
    if (!isInside(rootRealPath, realCandidate)) {
      throw new Error(`La ruta "${segment}" sale de la carpeta elegida (enlace simbólico).`);
    }
    const stats = await safeStat(realCandidate, `la carpeta "${segment}"`);
    if (!stats.isDirectory()) throw new Error(`"${segment}" no es una carpeta.`);
    current = realCandidate;
  }
  return current;
}

/** Los strings se interpretan como base64, el mismo formato que devuelve readFile. */
function restoreBytesToBuffer(value) {
  if (typeof Uint8Array !== 'undefined' && value instanceof Uint8Array) {
    return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  }
  if (typeof value === 'string') {
    const compact = value.replace(/\s+/g, '');
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(compact) || compact.length % 4 !== 0) {
      throw new Error('El contenido a restaurar debe ser base64 válido o Uint8Array.');
    }
    return Buffer.from(compact, 'base64');
  }
  throw new Error('El contenido a restaurar debe ser base64 válido o Uint8Array.');
}

// Solo rutas que el servidor define de verdad: /api/health no existe, así que
// en modo dev responde index.html y en producción el SPA; siempre fallaba y no
// aportaba firma. Los dos probes restantes siguen siendo comprobación fuerte.
const ASTRA_PROBES = ['/api/shares/config', '/api/astradrive/load'];

const PROBE_MAX_MS = 1500;

function probeTimeoutError() {
  const error = new Error('Tiempo de espera agotado.');
  error.code = 'ETIMEDOUT';
  return error;
}

function fetchJson(port, probePath) {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now();
    const request = http.get(
      {
        host: '127.0.0.1',
        port,
        path: probePath,
        timeout: 1000,
        headers: { accept: 'application/json' },
      },
      response => {
        let raw = '';
        response.setEncoding('utf8');
        response.on('data', chunk => {
          raw += chunk;
          if (raw.length > 16000) request.destroy(new Error('Respuesta demasiado grande.'));
          // El timeout de http es de inactividad: un servidor que envía un byte
          // cada 900 ms nunca lo dispara y deja el arranque colgado.
          if (Date.now() - startedAt > PROBE_MAX_MS) request.destroy(probeTimeoutError());
        });
        response.on('end', () => {
          if (Date.now() - startedAt > PROBE_MAX_MS) {
            reject(probeTimeoutError());
            return;
          }
          if (!/application\/json/i.test(String(response.headers['content-type'] || ''))) {
            reject(new Error(`${probePath} no devolvió JSON.`));
            return;
          }
          try {
            resolve({ status: response.statusCode || 0, data: JSON.parse(raw) });
          } catch {
            reject(new Error(`${probePath} devolvió JSON no válido.`));
          }
        });
      }
    );
    request.once('timeout', () => request.destroy(probeTimeoutError()));
    request.once('error', reject);
  });
}

function hasAstraSignature(probePath, port, status, data) {
  if (!data || typeof data !== 'object') return false;
  if (probePath === '/api/shares/config') {
    return (
      status >= 200 && status < 300 &&
      Number(data.port) === port &&
      data.expiresInHours === 168 &&
      typeof data.localBase === 'string' &&
      Array.isArray(data.lanBases)
    );
  }
  if (probePath === '/api/astradrive/load') {
    if (status === 401 && data.ok === false) {
      return /Sesi[oó]n no autorizada/i.test(String(data.message || ''));
    }
    return (
      status >= 200 && status < 300 && data.ok === true &&
      !!data.session && typeof data.session === 'object'
    );
  }
  return false;
}

async function checkAstraIdentity(port) {
  let lastError = null;
  let sawResponse = false;
  for (const probe of ASTRA_PROBES) {
    let result;
    try {
      result = await fetchJson(port, probe);
    } catch (error) {
      // Si un probe anterior respondió como servidor ajeno, un error de red en
      // el segundo no debe convertir el fallo en "no responde" y reintentar
      // durante 24 s: la identidad ya quedó descartada.
      if (sawResponse) break;
      const code = error && error.code;
      if (['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'EHOSTUNREACH'].includes(code)) {
        throw error; // El servidor aún no está escuchando: se reintenta.
      }
      lastError = error;
      continue;
    }
    sawResponse = true;
    if (hasAstraSignature(probe, port, result.status, result.data)) return;
    lastError = new Error(`El endpoint ${probe} no corresponde a Astra Drive.`);
  }
  if (sawResponse) {
    const error = new Error('El servidor responde pero no parece ser Astra Drive.');
    error.code = 'FOREIGN_SERVER';
    throw error;
  }
  throw lastError || new Error('El servidor local no respondió.');
}

/**
 * No basta con "HTTP < 500": antes de cargar la URL verificamos una respuesta
 * JSON conocida de Astra en el puerto elegido. Así no se carga la página de un
 * proceso ajeno con el preload expuesto.
 */
function waitForServer(port, shouldAbort = () => false, attempts = 120) {
  return new Promise((resolve, reject) => {
    let tried = 0;
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const fail = (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    const retry = (message) => {
      tried += 1;
      if (tried >= attempts) {
        fail(new Error(`El servidor local de Astra no respondió. ${message || ''}`.trim()));
        return;
      }
      setTimeout(check, 200);
    };
    const check = async () => {
      if (settled) return;
      if (shouldAbort()) {
        fail(new Error('El servidor local se detuvo antes de responder.'));
        return;
      }
      try {
        await checkAstraIdentity(port);
      } catch (error) {
        if (settled) return;
        if (error && error.code === 'FOREIGN_SERVER') {
          fail(new Error(
            `El puerto ${port} responde, pero no pertenece a Astra Drive. ` +
              'Cierra ese proceso o define ASTRA_ELECTRON_PORT con otro puerto libre.'
          ));
          return;
        }
        retry(error instanceof Error ? error.message : String(error));
        return;
      }
      done();
    };
    check();
  });
}

function serverExitMessage(port, code, signal) {
  const detail = code === null ? `señal ${signal}` : `código ${code}`;
  if (/EADDRINUSE|address already in use|ya est[aá] en uso/i.test(serverLog.slice(-3000))) {
    return (
      `El puerto ${port} ya está en uso por otro proceso (el servidor salió con ${detail}). ` +
      'Cierra esa aplicación o define ASTRA_ELECTRON_PORT con un puerto libre.'
    );
  }
  return `El servidor local terminó antes de iniciar (${detail}).`;
}

async function startLocalServer() {
  const port = await resolveElectronPort();
  const root = app.getAppPath();
  const serverScript = path.join(root, 'dist-server', 'server.cjs');
  const distDir = path.join(root, 'dist');

  if (!fs.existsSync(serverScript)) {
    throw new Error('Falta dist-server/server.cjs. Ejecuta "Compilar servidor" desde el .bat.');
  }
  // Forzar NODE_ENV=production sin la interfaz compilada deja una pantalla en blanco.
  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error('Falta dist/index.html: compila la aplicación antes de iniciar Astra Drive.');
  }

  let rejectStartup = () => {};
  const startupPromise = new Promise((_, reject) => {
    rejectStartup = reject;
  });

  serverReady = false;
  startupAborted = false;
  startupFailure = null;
  startupErrorReported = false;

  const env = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1',
    NODE_ENV: 'production',
    PORT: String(port),
    ASTRA_NO_BROWSER: '1',
    ASTRA_DATA_DIR: prepareDataDir(root),
    ASTRA_DIST_DIR: distDir,
    // Los probes del electron usan 127.0.0.1: forzamos el bind del hijo en
    // loopback aunque el entorno trajera otra IP (QR/LAN sigue en la app web).
    ASTRA_BIND_HOST: '127.0.0.1',
  };

  serverProcess = spawn(process.execPath, [serverScript], {
    cwd: root,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  // spawn puede fallar sin llegar a 'exit' (ENOENT, EACCES...): sin esto el
  // error se convierte en uncaughtException y la app muere sin explicación.
  serverProcess.on('error', (error) => {
    const detail = error && error.code === 'ENOENT'
      ? 'no se encontró el ejecutable o el script del servidor'
      : error && error.code === 'EACCES'
        ? 'permiso denegado al iniciar el servidor'
        : (error instanceof Error ? error.message : String(error));
    const message = `No se pudo iniciar el servidor local de Astra Drive: ${detail}.`;
    console.error(`[Astra Drive] ${message}`);
    serverProcess = null;
    if (!serverReady) {
      startupAborted = true;
      startupFailure = new Error(message);
      rejectStartup(startupFailure);
    }
    if (!appQuitting) showStartupError(message);
  });

  serverProcess.stdout.on('data', (chunk) => {
    const line = chunk.toString();
    serverLog = `${serverLog}${line}`.slice(-8000);
    process.stdout.write(`[Astra Drive] ${line}`);
  });
  serverProcess.stderr.on('data', (chunk) => {
    const line = chunk.toString();
    serverLog = `${serverLog}${line}`.slice(-8000);
    process.stderr.write(`[Astra Drive] ${line}`);
  });
  serverProcess.once('exit', (code, signal) => {
    serverProcess = null;
    // 'error' ya informó y rechazó: evitamos un segundo diálogo o un falso "terminó".
    if (startupErrorReported) {
      startupAborted = true;
      if (!serverReady) rejectStartup(startupFailure || new Error('El servidor local no pudo iniciar.'));
      else app.quit();
      return;
    }
    if (stoppingServer || signal === 'SIGTERM' || appQuitting) {
      stoppingServer = false;
      if (!serverReady) {
        startupAborted = true;
        rejectStartup(new Error('El servidor local se detuvo antes de arrancar.'));
      }
      return;
    }
    const detail = code === null ? `señal ${signal}` : `código ${code}`;
    if (!serverReady) {
      // TOCTOU: el pudo parecer libre y otro proceso ocuparlo antes del spawn.
      // Rechazamos en cuanto el hijo muere, sin esperar los ~24 s de reintentos.
      startupAborted = true;
      startupFailure = new Error(serverExitMessage(port, code, signal));
      console.error(`[Astra Drive] ${startupFailure.message}`);
      rejectStartup(startupFailure);
      return;
    }
    console.error(`[Astra Drive] El servidor terminó inesperadamente (${detail}).`);
    dialog.showErrorBox(
      'Astra Drive',
      'El servidor local se detuvo. Cierra la app y vuelve a abrirla para seguir usando Astra Drive.'
    );
    app.quit();
  });

  try {
    await Promise.race([
      waitForServer(port, () => startupAborted || appQuitting),
      startupPromise,
    ]);
    // El hijo puede morir justo después del último probe y antes de marcar la
    // ventana como lista: en ese caso no debe cargarse una URL muerta.
    if (startupAborted || appQuitting || !serverProcess || serverProcess.killed) {
      throw new Error('El servidor local se detuvo antes de abrir la ventana.');
    }
    serverReady = true;
  } finally {
    rejectStartup = () => {};
  }
  return port;
}

function stopLocalServer() {
  stoppingServer = true;
  if (serverProcess && !serverProcess.killed) {
    serverProcess.kill('SIGTERM');
    serverProcess = null;
  }
}

async function createWindow(port) {
  // Varios clics rápidos (second-instance/activate) deben compartir la ventana,
  // no descartarse: devolvemos la promesa en curso.
  if (creatingWindowPromise) return creatingWindowPromise;
  if (mainWindow && !mainWindow.isDestroyed()) return mainWindow;

  let window = null;
  creatingWindowPromise = (async () => {
    serverPort = port;
    bridgeOrigin = `http://127.0.0.1:${port}`;
    window = new BrowserWindow({
      width: 1440,
      height: 900,
      minWidth: 820,
      minHeight: 600,
      show: false,
      title: 'Astra Drive',
      backgroundColor: '#0a0a0a',
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
        allowRunningInsecureContent: false,
        // El preload solo expone el bridge si window.location.origin === este valor.
        additionalArguments: [`--astra-expected-origin=${bridgeOrigin}`],
      },
    });
    mainWindow = window;

    window.once('ready-to-show', () => {
      if (!window.isDestroyed()) window.show();
    });
    // Cerrar la ventana no apaga la app: sigue en la bandeja y las copias
    // programadas continúan. «Salir» del menú de la bandeja sí la cierra.
    window.on('close', event => {
      if (appQuitting) return;
      event.preventDefault();
      if (!window.isDestroyed()) window.hide();
    });
    window.on('closed', () => {
      if (mainWindow === window) mainWindow = null;
    });

    // Confirmación desde el proceso principal para el preload (además del flag).
    const confirmBridge = () => {
      if (!window.isDestroyed() && isExpectedAppUrl(window.webContents.getURL())) {
        window.webContents.send('astra:bridge-allowed', bridgeOrigin);
      }
    };
    window.webContents.on('did-navigate', confirmBridge);
    window.webContents.on('dom-ready', confirmBridge);

    // Nunca se navega a un origen ajeno con el preload instalado.
    window.webContents.on('will-navigate', (event, url) => {
      if (isExpectedAppUrl(url)) return;
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    });
    window.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
      return { action: 'deny' };
    });

    await window.loadURL(`${bridgeOrigin}/`);
    // Si la bandeja pidió una vista mientras arrancaba el servidor, el evento
    // original se envió sin ventana: lo entregamos ahora que ya existe.
    if (pendingOpenView) sendOpenView(pendingOpenView);
    return window;
  })();

  try {
    return await creatingWindowPromise;
  } catch (error) {
    // loadURL falló: destruimos la ventana oculta y liberamos mainWindow para
    // que 'activate'/'second-instance' puedan recrearla.
    if (window && !window.isDestroyed()) window.destroy();
    if (mainWindow === window) mainWindow = null;
    throw error;
  } finally {
    creatingWindowPromise = null;
  }
}

/** Devuelve false cuando el escaneo debe pararse por tope (solo modo dispositivo). */
function assertListLimit(collected, state) {
  const limit = state.maxFiles || MAX_LISTED_FILES;
  if (collected.length < limit) return true;
  if (state.truncateOnLimit) {
    if (!state.limitWarned) {
      addListWarning(state, `Se alcanzó el límite de ${limit} archivos; el resto se omitió.`);
      state.limitWarned = true;
    }
    return false;
  }
  throw new Error(`La carpeta tiene demasiados archivos (límite: ${limit}).`);
}

function addListWarning(state, text) {
  if (state.warnings.length < MAX_LIST_WARNINGS) state.warnings.push(text);
}

/** Unidades accesibles. En Windows se prueban las letras A:..Z:; en el resto, /. */
async function listDeviceRoots() {
  if (process.platform !== 'win32') {
    const root = path.parse(path.resolve('/')).root;
    return [root];
  }
  const roots = [];
  for (let code = 65; code <= 90; code += 1) {
    const candidate = `${String.fromCharCode(code)}:\\`;
    try {
      const stats = await fsp.stat(candidate);
      if (stats.isDirectory()) roots.push(candidate);
    } catch {
      // Unidad no montada o sin permiso: no es una raíz utilizable.
    }
  }
  return roots;
}

function deviceRootLabel(root) {
  if (process.platform === 'win32') return path.parse(root).root.slice(0, 1).toUpperCase();
  if (root === path.parse(root).root) return 'Disco';
  return path.basename(root) || 'Disco';
}

/**
 * V3: «todo menos el OS». En Windows solo se excluye C:\Windows (o la ruta que
 * indique %SystemRoot%) de la unidad del sistema. En Linux/macOS el sistema no
 * está en una sola carpeta, por lo que se excluyen sus directorios de primer nivel.
 */
function deviceExclusionsForRoot(root) {
  const rootKey = normalizeForCompare(root);
  if (process.platform === 'win32') {
    const systemRoot = process.env.SystemRoot || `${process.env.SystemDrive || 'C:'}\\Windows`;
    const systemFolder = path.resolve(systemRoot);
    const systemDrive = path.parse(systemFolder).root;
    if (normalizeForCompare(systemDrive) === rootKey) {
      // No asumir que la carpeta del sistema se llama «Windows»: si %SystemRoot%
      // apunta a otra carpeta, excluir `windows/` dejaría copiar todo el SO.
      const topFolder = path.relative(root, systemFolder).split(/[\\/]/)[0];
      const prefix = (topFolder && topFolder !== '.' ? topFolder : 'Windows').toLowerCase();
      return {
        systemFolder,
        // El alcance pedido es exacto: solo se omite la carpeta del sistema.
        // Los archivos bloqueados se registran como aviso y no detienen la copia.
        prefixes: [`${prefix}/`],
      };
    }
    return { systemFolder: null, prefixes: [] };
  }
  if (process.platform === 'darwin') {
    return {
      systemFolder: '/System',
      prefixes: ['system/', 'library/', 'bin/', 'sbin/', 'usr/', 'dev/', 'private/'],
    };
  }
  return {
    systemFolder: '/usr',
    prefixes: [
      'bin/', 'boot/', 'dev/', 'etc/', 'lib/', 'lib32/', 'lib64/',
      'proc/', 'run/', 'sbin/', 'sys/', 'usr/', 'var/',
    ],
  };
}

function isExcludedDevicePath(relativePath, prefixes) {
  if (!prefixes.length) return false;
  const normalized = String(relativePath).replace(/\\/g, '/').toLowerCase();
  return prefixes.some(prefix =>
    normalized === prefix.slice(0, -1) || normalized.startsWith(prefix)
  );
}

async function listFolderRecursive(folderPath, relativePrefix, collected, authorizedRoot, state) {
  let entries;
  try {
    entries = await fsp.readdir(folderPath, { withFileTypes: true });
  } catch {
    throw new Error(
      `No se pudo leer la carpeta "${relativePrefix || path.basename(folderPath)}". ` +
        'Comprueba los permisos o que siga existiendo.'
    );
  }

  for (const entry of entries) {
    const fullPath = path.join(folderPath, entry.name);
    const relativePath = relativePrefix ? `${relativePrefix}/${entry.name}` : entry.name;
    // El SO excluido no debe consumir el presupuesto de entradas/archivos: en
    // Windows C:\Windows tiene cientos de miles de entradas y desplazaba del
    // escaneo los archivos del usuario que sí se deben copiar.
    if (isExcludedDevicePath(relativePath, state.excludePrefixes || [])) continue;
    state.entries += 1;
    const maxEntries = state.maxEntries || MAX_LISTED_ENTRIES;
    if (state.entries > maxEntries) {
      if (state.truncateOnLimit) {
        if (!state.limitWarned) {
          addListWarning(state, `Se alcanzó el límite de ${maxEntries} entradas; el resto se omitió.`);
          state.limitWarned = true;
        }
        return;
      }
      throw new Error(`La carpeta tiene demasiadas entradas (límite: ${maxEntries}).`);
    }
    if (!assertListLimit(collected, state)) return;
    let isDirectory = entry.isDirectory();
    let isFile = entry.isFile();

    if (entry.isSymbolicLink()) {
      let target;
      try {
        target = await fsp.realpath(fullPath);
      } catch {
        addListWarning(state, `Se omitió "${relativePath}": no se pudo resolver el enlace.`);
        continue;
      }
      if (!isInside(authorizedRoot, target)) {
        addListWarning(state, `Se omitió "${relativePath}": el enlace sale de la carpeta autorizada.`);
        continue;
      }
      try {
        const linkStats = await fsp.stat(fullPath);
        isDirectory = linkStats.isDirectory();
        isFile = linkStats.isFile();
      } catch {
        addListWarning(state, `Se omitió "${relativePath}": no se pudo acceder al enlace.`);
        continue;
      }
    }

    if (isDirectory) {
      let realDir;
      try {
        realDir = await fsp.realpath(fullPath);
      } catch {
        addListWarning(state, `Se omitió "${relativePath}": no se pudo resolver la carpeta.`);
        continue;
      }
      if (!isInside(authorizedRoot, realDir)) {
        addListWarning(state, `Se omitió "${relativePath}": la carpeta enlazada sale de la carpeta autorizada.`);
        continue;
      }
      const key = normalizeForCompare(realDir);
      if (state.visitedDirs.has(key)) {
        addListWarning(state, `Se omitió "${relativePath}": carpeta ya visitada (enlace circular).`);
        continue;
      }
      state.visitedDirs.add(key);
      await listFolderRecursive(fullPath, relativePath, collected, authorizedRoot, state);
      continue;
    }
    if (!isFile) continue;

    let stats;
    try {
      stats = await fsp.stat(fullPath);
    } catch {
      // Un archivo inaccesible no impide listar el resto de la carpeta.
      addListWarning(state, `Se omitió "${relativePath}": no se pudo consultar el archivo.`);
      continue;
    }
    // OneDrive y otros proveedores pueden cambiar una entrada entre readdir y
    // stat. No la enviamos al renderer como si fuera un archivo: allí readFile
    // la rechazaría y abortaría toda la copia.
    if (!stats.isFile()) {
      addListWarning(state, `Se omitió "${relativePath}": ya no es un archivo.`);
      continue;
    }
    if (!assertListLimit(collected, state)) return; // justo antes de push: un readdir grande ya no desborda.
    collected.push({
      name: entry.name,
      relativePath,
      absolutePath: fullPath,
      size: stats.size,
      lastModified: Math.floor(stats.mtimeMs),
      mime: mimeFromName(entry.name),
    });
  }
}

function registerIpcHandlers() {
  ipcMain.on('astra:get-session-cache', (event) => {
    event.returnValue = isTrustedSender(event) ? readJsonFile(sessionCacheFile()) : null;
  });

  ipcMain.handle('astra:set-session-cache', async (event, session) => {
    assertTrustedSender(event);
    const file = sessionCacheFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (session) writeJsonAtomic(file, session);
    else if (fs.existsSync(file)) fs.unlinkSync(file);
    return true;
  });

  async function authorizeFolderFromDialog(event, title) {
    assertTrustedSender(event);
    if (!mainWindow || mainWindow.isDestroyed()) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      title,
      properties: ['openDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const root = await safeRealpath(path.resolve(result.filePaths[0]), 'la carpeta elegida');
    // Ya está cubierta por otra raíz: no gasta uno de los 8 slots.
    if ([...allowedReadRoots].some(allowed => isInside(allowed, root))) return root;
    if (!allowedReadRoots.has(root) && allowedReadRoots.size >= MAX_READ_ROOTS) {
      throw new Error(
        `Ya hay ${MAX_READ_ROOTS} carpetas autorizadas. No se puede añadir otra sin ` +
          'cerrar la app: elige una subcarpeta de las autorizadas o reinicia Astra Drive.'
      );
    }
    allowedReadRoots.add(root);
    persistAuthorizedRoots();
    return root;
  }

  ipcMain.handle('astra:select-folder', async (event) =>
    authorizeFolderFromDialog(event, 'Elige la carpeta para copiar en Astra Drive')
  );

  ipcMain.handle('astra:select-restore-folder', async (event) =>
    authorizeFolderFromDialog(event, RESTORE_ROOT_HINT)
  );

  ipcMain.handle('astra:ensure-restore-dir', async (event, folderPath, relativeDir) => {
    assertTrustedSender(event);
    const { realPath: root } = await requireAllowedPath(
      folderPath, 'Ruta de restauración', RESTORE_ROOT_HINT, { allowDeviceRoots: false }
    );
    const segments = normalizeRestoreSegments(
      typeof relativeDir === 'string' ? relativeDir : '',
      'Ruta de carpeta a restaurar',
      { allowEmpty: true }
    );
    await ensureRestoreDirFromSegments(root, segments);
  });

  ipcMain.handle('astra:write-restore-file', async (event, folderPath, relativePath, bytes) => {
    assertTrustedSender(event);
    const { realPath: root } = await requireAllowedPath(
      folderPath, 'Ruta de restauración', RESTORE_ROOT_HINT, { allowDeviceRoots: false }
    );
    const segments = normalizeRestoreSegments(relativePath, 'Ruta del archivo a restaurar');
    const parentDir = await ensureRestoreDirFromSegments(root, segments.slice(0, -1));
    const fileName = segments[segments.length - 1];
    const target = path.join(parentDir, fileName);

    // Un rename atómico sobrescribiría el enlace en vez de su destino: se rechaza.
    let existing = null;
    try {
      existing = await fsp.lstat(target);
    } catch (error) {
      if (!error || error.code !== 'ENOENT') {
        throw new Error('No se pudo consultar el destino de la restauración.');
      }
    }
    if (existing && existing.isSymbolicLink()) {
      throw new Error('El destino es un enlace simbólico; no se sobrescriben enlaces al restaurar.');
    }
    if (existing && existing.isDirectory()) {
      throw new Error('El destino es una carpeta; no se puede restaurar un archivo ahí.');
    }

    const buffer = restoreBytesToBuffer(bytes);
    const tmp = path.join(parentDir, `${fileName}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`);
    try {
      await fsp.writeFile(tmp, buffer, { flag: 'wx' });
      await fsp.rename(tmp, target);
    } catch {
      try { await fsp.unlink(tmp); } catch { /* mejor seguir */ }
      throw new Error('No se pudo escribir el archivo restaurado. Comprueba permisos y espacio.');
    }
    return { ok: true, bytes: buffer.length };
  });

  // Estado de alimentación: permite posponer copias cuando el equipo va con batería.
  ipcMain.handle('astra:power-state', async (event) => {
    assertTrustedSender(event);
    try {
      return { onBattery: Boolean(powerMonitor.isOnBatteryPower()) };
    } catch {
      return { onBattery: false };
    }
  });

  // V3: información ligera para el asistente iCloud, sin recorrer archivos.
  ipcMain.handle('astra:device-info', async (event) => {
    assertTrustedSender(event);
    if (!DEVICE_BACKUP_ENABLED) {
      throw new Error('La copia de dispositivo solo está disponible en Astra v3.');
    }
    const roots = await listDeviceRoots();
    const excluded = new Set();
    let systemFolder = null;
    for (const root of roots) {
      const info = deviceExclusionsForRoot(root);
      info.prefixes.forEach(prefix => excluded.add(prefix));
      if (!systemFolder && info.systemFolder) systemFolder = info.systemFolder;
    }
    return {
      supported: roots.length > 0,
      platform: process.platform,
      roots,
      systemFolder,
      excluded: [...excluded],
      ...(roots.length ? {} : { reason: 'No se encontraron unidades accesibles.' }),
    };
  });

  // V3: escanea todas las unidades, autoriza sus raíces en memoria y omite el OS.
  ipcMain.handle('astra:list-device', async (event) => {
    assertTrustedSender(event);
    if (!DEVICE_BACKUP_ENABLED) {
      throw new Error('La copia de dispositivo solo está disponible en Astra v3.');
    }
    const roots = await listDeviceRoots();
    if (roots.length === 0) {
      throw new Error('No se encontraron unidades accesibles para copiar.');
    }

    const files = [];
    const warnings = [];
    const excluded = new Set();
    const scannedRoots = [];

    for (const root of roots) {
      let realRoot;
      try {
        realRoot = await safeRealpath(root, `la unidad ${root}`);
      } catch (error) {
        if (warnings.length < MAX_LIST_WARNINGS) {
          warnings.push(`${deviceRootLabel(root)}: ${error.message}`);
        }
        continue;
      }

      // Autoriza la unidad solo en esta sesión; readFile usará esta misma raíz.
      deviceReadRoots.add(realRoot);
      const { prefixes } = deviceExclusionsForRoot(root);
      prefixes.forEach(prefix => excluded.add(prefix));
      const state = {
        warnings: [],
        visitedDirs: new Set([normalizeForCompare(realRoot)]),
        entries: 0,
        excludePrefixes: prefixes,
        maxFiles: MAX_DEVICE_LISTED_FILES,
        maxEntries: MAX_DEVICE_LISTED_ENTRIES,
        truncateOnLimit: true,
        limitWarned: false,
      };

      const before = files.length;
      await listFolderRecursive(realRoot, '', files, realRoot, state);
      const label = deviceRootLabel(root);
      for (let index = before; index < files.length; index += 1) {
        files[index] = { ...files[index], relativePath: `${label}/${files[index].relativePath}` };
      }
      for (const warning of state.warnings) {
        if (warnings.length >= MAX_LIST_WARNINGS) break;
        warnings.push(`${label}: ${warning}`);
      }
      scannedRoots.push(root);
    }

    if (files.length === 0) {
      throw new Error('No se encontraron archivos copyables en el dispositivo. Revisa los permisos.');
    }

    return {
      name: 'Este dispositivo',
      roots,
      scannedRoots,
      files,
      warnings,
      excluded: [...excluded],
    };
  });

  ipcMain.handle('astra:list-folder', async (event, folderPath) => {
    assertTrustedSender(event);
    // Validación ANTES de cualquier readdir; la raíz solo viene del diálogo nativo.
    const { resolved, realPath } = await requireAllowedPath(folderPath, 'Ruta de carpeta');
    const stats = await safeStat(resolved, 'la carpeta elegida');
    if (!stats.isDirectory()) throw new Error('La ruta elegida no es una carpeta.');

    const files = [];
    const state = {
      warnings: [],
      visitedDirs: new Set([normalizeForCompare(realPath)]),
      entries: 0,
    };
    await listFolderRecursive(resolved, '', files, realPath, state);
    return { name: path.basename(resolved), path: resolved, files, warnings: state.warnings };
  });

  ipcMain.handle('astra:read-file', async (event, filePath) => {
    assertTrustedSender(event);
    const { realPath } = await requireAllowedPath(filePath, 'Ruta de archivo');
    const stats = await safeStat(realPath, 'el archivo');
    if (!stats.isFile()) throw new Error(`La ruta no es un archivo: ${filePath}`);
    if (stats.size > MAX_FILE_BYTES) {
      const limitMb = Math.floor(MAX_FILE_BYTES / (1024 * 1024));
      throw new Error(
        `El archivo supera el límite de ${limitMb} MiB por archivo; no se puede leer de una vez.`
      );
    }
    let data;
    try {
      data = await fsp.readFile(realPath);
    } catch {
      throw new Error('No se pudo leer el archivo. Comprueba que siga existiendo y sea accesible.');
    }
    return data.toString('base64');
  });

  // astra:read-folder se eliminó: el backup usa listFolder + readFile bajo demanda.
  // Mantenerlo implicaría acumular base64 de toda la carpeta en memoria.

  ipcMain.handle('astra:reveal-item', async (event, itemPath) => {
    assertTrustedSender(event);
    const { realPath } = await requireAllowedPath(itemPath, 'Ruta de elemento');
    await safeStat(realPath, 'el elemento');
    shell.showItemInFolder(realPath);
  });

  // «Más apps»: ventana nativa aparte que carga el sitio directamente. El
  // contenido remoto nunca se carga en la ventana principal ni recibe el bridge.
  ipcMain.handle('astra:open-app-window', (event, payload) => {
    assertTrustedSender(event);
    const data = payload && typeof payload === 'object' ? payload : {};
    if (!isSafeWebUrl(data.url)) {
      throw new Error('La URL debe empezar por http:// o https://');
    }
    const name = typeof data.name === 'string' && data.name.trim()
      ? data.name.trim().slice(0, 80)
      : 'Aplicación';
    const icon = typeof data.icon === 'string' && data.icon.trim()
      ? data.icon.trim().slice(0, 200)
      : '🌐';
    const appUrl = data.url.trim();
    const allowedOrigin = new URL(appUrl).origin;

    // Cada app tiene una sesión persistente estable: conserva cookies, login,
    // localStorage/IndexedDB y caché HTTP al cerrar y reabrir su ventana.
    const rawId = typeof data.id === 'string' ? data.id : '';
    const safeId = /^[A-Za-z0-9_-]{1,64}$/.test(rawId)
      ? rawId
      : createHash('sha256').update(appUrl).digest('hex').slice(0, 32);
    const appSession = session.fromPartition(`persist:astra_app_${safeId}`, { cache: true });

    const appWindow = new BrowserWindow({
      width: 1100,
      height: 760,
      minWidth: 640,
      minHeight: 480,
      show: true,
      title: `Astra Drive · ${name}`,
      backgroundColor: '#0a0a0a',
      webPreferences: {
        session: appSession,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
        allowRunningInsecureContent: false,
      },
    });

    appWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (isSafeWebUrl(url)) void shell.openExternal(url);
      return { action: 'deny' };
    });
    appWindow.webContents.on('will-navigate', (navEvent, url) => {
      if (isSafeWebUrl(url) && new URL(url).origin === allowedOrigin) return;
      navEvent.preventDefault();
      if (isSafeWebUrl(url)) void shell.openExternal(url);
    });
    appWindow.webContents.on('did-navigate', () => {
      appWindow.setTitle(appWindow.webContents.getTitle() || `Astra Drive · ${name}`);
    });
    // Cargar el sitio directamente evita los 150 px por defecto de <webview>:
    // el contenido ocupa siempre todo el área de la ventana nativa.
    void appWindow.loadURL(appUrl);
    return true;
  });

  // Panel de la bandeja: métricas reales del proceso principal y del servidor.
  ipcMain.handle('astra:get-tray-stats', async event => {
    assertTrustedSender(event);
    return getTrayStats();
  });

  ipcMain.handle('astra:tray-action', (event, action) => {
    assertTrustedSender(event);
    hideTrayPanel();
    if (action === 'open') {
      void showMainWindow();
      return true;
    }
    if (action === 'backups') {
      void showMainWindow('backups');
      return true;
    }
    if (action === 'quit') {
      appQuitting = true;
      setImmediate(() => app.quit());
      return true;
    }
    throw new Error('Acción de bandeja no reconocida.');
  });
}

function configureApplicationMenu() {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null);
    return;
  }
  // En macOS, menú nulo deja sin Cmd+Q ni forma de ocultar la app residente.
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {
      label: 'Astra Drive',
      submenu: [
        { label: 'Ocultar Astra Drive', role: 'hide' },
        { role: 'hideOthers' },
        { type: 'separator' },
        { label: 'Salir', role: 'quit' },
      ],
    },
    {
      label: 'Editar',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'Ventana',
      submenu: [
        { label: 'Cerrar', role: 'close' },
        { label: 'Minimizar', role: 'minimize' },
        { type: 'separator' },
        { label: 'Traer todas al frente', role: 'front' },
      ],
    },
  ]));
}

function loadTrayIcon() {
  const candidates = [
    path.join(__dirname, '..', 'dist', 'favicon.ico'),
    path.join(__dirname, '..', 'favicon.ico'),
    path.join(process.resourcesPath || '', 'app', 'dist', 'favicon.ico'),
  ];
  for (const candidate of candidates) {
    try {
      if (!fs.existsSync(candidate)) continue;
      const image = nativeImage.createFromPath(candidate);
      if (!image.isEmpty()) {
        return process.platform === 'win32' ? image.resize({ width: 16, height: 16 }) : image;
      }
    } catch {
      // Probamos el siguiente candidato.
    }
  }
  // Sin icono no hay bandeja y cerrar la ventana deja la app sin forma de
  // volver a mostrarla (ni de «Salir» desde el menú contextual).
  if (process.platform === 'win32') {
    try {
      const exeIcon = nativeImage.createFromPath(process.execPath);
      if (!exeIcon.isEmpty()) return exeIcon.resize({ width: 16, height: 16 });
    } catch { /* probamos el icono embebido */ }
  }
  try {
    const embedded = nativeImage.createFromDataURL(
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAIklEQVR4nGMQERH5TwlmABEaFXfIwqMGjBowagC1DaAEAwBW0DAfmkzH3gAAAABJRU5ErkJggg=='
    );
    if (!embedded.isEmpty()) return embedded;
  } catch { /* el error se reporta al crear la bandeja */ }
  return nativeImage.createEmpty();
}

function hideTrayPanel() {
  if (trayPanel && !trayPanel.isDestroyed()) trayPanel.hide();
}

function positionTrayPanel(panel) {
  const width = 330;
  const height = 452;
  const bounds = tray && !tray.isDestroyed() ? tray.getBounds() : null;
  const display = bounds ? screen.getDisplayMatching(bounds) : screen.getPrimaryDisplay();
  const area = display.workArea;
  let x = bounds
    ? Math.round(bounds.x + bounds.width / 2 - width / 2)
    : area.x + area.width - width - 12;
  let y = bounds
    ? Math.round(bounds.y + bounds.height + 8)
    : area.y + area.height - height - 12;
  if (y + height > area.y + area.height) {
    y = bounds ? Math.round(bounds.y - height - 8) : area.y + area.height - height - 12;
  }
  x = Math.max(area.x, Math.min(x, area.x + area.width - width));
  y = Math.max(area.y, Math.min(y, area.y + area.height - height));
  panel.setBounds({ x, y, width, height });
}

function showTrayPanel() {
  if (!bridgeOrigin) {
    // Durante el arranque aún no hay servidor local; mostramos la ventana principal.
    void showMainWindow();
    return;
  }
  if (trayPanel && !trayPanel.isDestroyed()) {
    positionTrayPanel(trayPanel);
    trayPanel.show();
    trayPanel.focus();
    return;
  }

  const panel = new BrowserWindow({
    width: 330,
    height: 452,
    show: false,
    frame: false,
    resizable: false,
    movable: true,
    skipTaskbar: true,
    backgroundColor: '#101012',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      additionalArguments: [`--astra-expected-origin=${bridgeOrigin}`],
    },
  });
  trayPanel = panel;
  panel.setAlwaysOnTop(true, 'floating');
  panel.setSkipTaskbar(true);
  positionTrayPanel(panel);

  panel.once('ready-to-show', () => {
    if (!panel.isDestroyed()) {
      panel.show();
      panel.focus();
    }
  });
  panel.on('blur', () => {
    if (!panel.isDestroyed() && !panel.webContents.isDevToolsOpened()) panel.hide();
  });
  panel.on('closed', () => {
    if (trayPanel === panel) trayPanel = null;
  });
  void panel.loadURL(`${bridgeOrigin}/tray-panel.html`).catch(error => {
    console.error('[Astra Drive] No se pudo abrir el panel de bandeja:', error);
    panel.close();
  });
}

function createTray() {
  if (tray) return;
  const icon = loadTrayIcon();
  if (icon.isEmpty()) return;

  tray = new Tray(icon);
  tray.setToolTip('Astra Drive · copias de seguridad en segundo plano');
  tray.setContextMenu(Menu.buildFromTemplate([
    {
      label: 'Estado y consumo',
      click: () => showTrayPanel(),
    },
    {
      label: 'Abrir Astra Drive',
      click: () => { hideTrayPanel(); void showMainWindow(); },
    },
    {
      label: 'Copias de seguridad',
      click: () => { hideTrayPanel(); void showMainWindow('backups'); },
    },
    { type: 'separator' },
    {
      label: 'Salir de Astra Drive',
      click: () => {
        appQuitting = true;
        app.quit();
      },
    },
  ]));
  // Clic izquierdo: panel flotante tipo Dropbox con consumo y accesos rápidos.
  // El menú contextual sigue accesible con clic derecho.
  tray.on('click', () => {
    if (trayPanel && !trayPanel.isDestroyed() && trayPanel.isVisible()) hideTrayPanel();
    else showTrayPanel();
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    // Si la ventana está en camino, esperamos a la promesa de arranque/de creación
    // en vez de perder el clic; al resolverse enfocamos (o creamos en macOS).
    if (focusMainWindow()) return;
    let pending = creatingWindowPromise || startupReady;
    if (!pending) pending = app.whenReady().then(() => startupReady);
    void Promise.resolve(pending)
      .then(async () => {
        if (focusMainWindow() || appQuitting) return;
        if (process.platform === 'darwin' && serverPort) {
          await createWindow(serverPort);
          focusMainWindow();
        }
      })
      .catch(error => showRuntimeError(error));
  });

  app.whenReady().then(async () => {
    configureApplicationMenu();
    createTray();
    await restoreAuthorizedRoots();
    registerIpcHandlers();

    startupReady = (async () => {
      const port = await startLocalServer();
      await createWindow(port);
    })().catch(error => {
      const message = error instanceof Error ? error.message : String(error);
      console.error(message);
      if (!appQuitting) showStartupError(message);
      app.quit();
    });

    // macOS: la app permanece residente con el servidor vivo. Al cerrar la última
    // ventana NO se apaga el servidor, para que 'activate' pueda recrear la ventana
    // con la misma sesión. En Windows/Linux sí se apaga y se hace quit.
    app.on('activate', () => {
      if (appQuitting || startupAborted) return;
      if (focusMainWindow()) return;
      if (BrowserWindow.getAllWindows().length === 0 && serverPort) {
        void createWindow(serverPort)
          .then(() => focusMainWindow())
          .catch(error => showRuntimeError(error));
      }
    });
    return startupReady;
  }).catch(error => {
    console.error(error);
    showStartupError(error instanceof Error ? error.message : String(error));
    app.quit();
  });

  app.on('window-all-closed', () => {
    // Con bandeja activa la ventana puede ocultarse sin apagar el programador.
    if (process.platform !== 'darwin' && !tray) {
      stopLocalServer();
      app.quit();
    }
  });

  app.on('before-quit', () => {
    appQuitting = true;
    if (tray && !tray.isDestroyed()) tray.destroy();
    tray = null;
    stopLocalServer();
  });
}
