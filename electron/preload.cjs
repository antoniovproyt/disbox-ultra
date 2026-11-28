const { contextBridge, ipcRenderer } = require('electron');

// El proceso principal pasa el origen esperado con additionalArguments.
// El bridge solo se crea cuando el documento cargado es exactamente ese origen.
const ORIGIN_FLAG = '--astra-expected-origin=';
const expectedOrigin = (() => {
  const arg = Array.isArray(process.argv)
    ? process.argv.find(value => typeof value === 'string' && value.startsWith(ORIGIN_FLAG))
    : undefined;
  const value = arg ? arg.slice(ORIGIN_FLAG.length) : '';
  return /^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(value) ? value : '';
})();

let exposed = false;

function isTrustedPage() {
  if (!expectedOrigin) return false;
  try {
    return window.location.origin === expectedOrigin;
  } catch {
    return false;
  }
}

function invoke(channel, ...args) {
  // Verificación adicional en cada llamada: nunca se reenvía IPC desde otro origen.
  // Rechazamos como promesa (no throw síncrono) para que los métodos del bridge
  // declarados como Promise sigan siendo siempre Promise<...> para el renderer.
  if (!isTrustedPage()) {
    return Promise.reject(new Error('Puente de Astra Drive desactivado: origen no autorizado.'));
  }
  return ipcRenderer.invoke(channel, ...args);
}

function exposeBridge() {
  if (exposed || !isTrustedPage()) return;
  exposed = true;
  contextBridge.exposeInMainWorld('astraDesktop', {
    isElectron: true,
    selectFolder: () => invoke('astra:select-folder'),
    // Restauración: mismo diálogo y mismas raíces autorizadas que selectFolder.
    selectRestoreFolder: () => invoke('astra:select-restore-folder'),
    ensureRestoreDir: (folderPath, relativeDir) =>
      invoke('astra:ensure-restore-dir', folderPath, relativeDir),
    writeRestoreFile: (folderPath, relativePath, bytes) =>
      invoke('astra:write-restore-file', folderPath, relativePath, bytes),
    listFolder: (folderPath) => invoke('astra:list-folder', folderPath),
    // V3: copia de dispositivo tipo iCloud; el main autoriza las unidades y
    // excluye la carpeta del sistema antes de devolver cualquier archivo.
    getDeviceInfo: () => invoke('astra:device-info'),
    listDevice: () => invoke('astra:list-device'),
    // Estado de alimentación para la programación tipo iCloud (opcional).
    getPowerState: () => invoke('astra:power-state'),
    readFile: (filePath) => invoke('astra:read-file', filePath),
    // astra:read-folder se eliminó en main: se mantiene el nombre para que el
    // código antiguo falle con un mensaje claro en vez de leer toda la carpeta.
    readFolder: () => Promise.reject(
      new Error('readFolder está desactivado: usa listFolder + readFile.')
    ),
    revealItem: (itemPath) => invoke('astra:reveal-item', itemPath),
    // «Más apps»: abre una ventana nativa con sesión persistente por app.
    openAppWindow: (app) => invoke('astra:open-app-window', app),
    // Panel de la bandeja: consumo real y accesos rápidos.
    getTrayStats: () => invoke('astra:get-tray-stats'),
    trayAction: (action) => invoke('astra:tray-action', action),
    getSessionCache: () => {
      if (!isTrustedPage()) {
        throw new Error('Puente de Astra Drive desactivado: origen no autorizado.');
      }
      return ipcRenderer.sendSync('astra:get-session-cache');
    },
    setSessionCache: (session) => invoke('astra:set-session-cache', session),
    // La bandeja pide abrir directamente la sección de copias de seguridad.
    onOpenBackupView: (callback) => {
      if (!isTrustedPage() || typeof callback !== 'function') return () => {};
      const listener = (_event, view) => {
        if (view === 'backups') callback();
      };
      ipcRenderer.on('astra:open-view', listener);
      return () => ipcRenderer.removeListener('astra:open-view', listener);
    },
  });
}

if (isTrustedPage()) {
  exposeBridge();
} else {
  // Fallback: el principal confirma el origen tras la navegación (dom-ready/did-navigate).
  ipcRenderer.on('astra:bridge-allowed', (_event, origin) => {
    if (origin === expectedOrigin) exposeBridge();
  });
}
