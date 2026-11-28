/**
 * Astra Drive - Discord Cloud Storage Engine
 * Inspired by Disbox Web (https://disboxapp.github.io/web/)
 * Seamless Webhook Login, Automatic Chunking, Multi-Server Topology & Client AES-256
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { DisboxProvider, useDisbox } from './context/DisboxContext';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { ExplorerToolbar } from './components/FileExplorer/ExplorerToolbar';
import { FileTable } from './components/FileExplorer/FileTable';
import { IconView, IconSize } from './components/FileExplorer/IconView';
import { TilesView } from './components/FileExplorer/TilesView';
import { ContentView } from './components/FileExplorer/ContentView';
import { EmptyState } from './components/FileExplorer/EmptyState';
import { StorageView } from './components/Storage/StorageView';
import { BackupsView } from './components/Backups/BackupsView';
import { UploadModal } from './components/UploadModal/UploadModal';
import { PreviewModal } from './components/PreviewModal/PreviewModal';
import { MediaPlayerDock } from './components/MediaPlayer/MediaPlayerDock';
import { ChunkMapModal } from './components/ChunkInspector/ChunkMapModal';
import { ShareModal } from './components/ShareModal/ShareModal';
import { SettingsModal } from './components/SettingsModal/SettingsModal';
import { DisboxConnectScreen } from './components/Auth/DisboxConnectScreen';
import { FolderGrid } from './components/FileExplorer/FolderGrid';
import { FolderModal } from './components/FolderModal/FolderModal';
import { MoveFileModal } from './components/MoveFileModal/MoveFileModal';
import { ActivityModal } from './components/Activity/ActivityModal';
import { DesktopInstallerModal } from './components/Common/DesktopInstallerModal';
import { SyncStatusModal } from './components/SyncModal/SyncStatusModal';
import { AccountView } from './components/Account/AccountView';
import { EditorModal } from './components/Editor/EditorModal';
import { HelpModal } from './components/Common/HelpModal';
import { TutorialPage } from './components/Common/TutorialPage';
import { ExplorerContextMenu } from './components/Common/ExplorerContextMenu';
import { BackupFolderModal } from './components/BackupFolder/BackupFolderModal';
import { AppTour } from './components/Common/AppTour';
import { AppsLauncherModal } from './components/Common/AppsLauncherModal';
import { CloudUpload, Folder, RotateCcw, Trash2 } from 'lucide-react';
import { getMediaKind, extensionOf } from './utils/mediaTypes';
import { getHiddenBackupFolderIds, isHiddenBackupFile } from './utils/backupFiles';
import { ShareLinks, SHARE_TOKENS_STORAGE_KEY, subscribeCreatedShares } from './services/shareLinks';
import { DisboxFile } from './types/disbox';

const CONNECTED_KEY = 'disbox_has_connected_v2';
const SESSION_KEY = 'astra_session_v1';
// `files`/`folders` se sincronizan en caliente desde DisboxContext: recargar la
// página por cada escritura hacía que la vista saltara sola (Papelera → Mi unidad).
const SYNCED_STORAGE_KEYS = new Set([
  SESSION_KEY,
  CONNECTED_KEY,
]);

/** Sólo importa la identidad de la sesión: `lastSyncedAt` cambia en cada sync. */
function sessionIdentity(raw: string | null): string {
  if (!raw) return '';
  try {
    const parsed = JSON.parse(raw) as { accountId?: unknown; token?: unknown };
    if (typeof parsed?.accountId !== 'string' || typeof parsed?.token !== 'string') return raw;
    return `${parsed.accountId}|${parsed.token}`;
  } catch {
    return raw;
  }
}

/** localStorage puede lanzar (modo privado, cuota agotada, políticas del navegador). */
export function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* almacenamiento no disponible: la sesión sigue en memoria */
  }
}

export function safeRemove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* almacenamiento no disponible */
  }
}

function DisboxMain() {
  const [activeTab, setActiveTab] = useState<'explorer' | 'storage' | 'account'>('explorer');
  const [isConnected, setIsConnected] = useState<boolean>(() => {
    // If user already has connected before or has servers
    return safeGet(CONNECTED_KEY) === 'true';
  });

  const [isWindowDragging, setIsWindowDragging] = useState(false);
  const [draggedFiles, setDraggedFiles] = useState<File[]>([]);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isAppsModalOpen, setIsAppsModalOpen] = useState(false);
  const [sharesRevision, setSharesRevision] = useState(0);

  useEffect(() => {
    const unsubscribe = subscribeCreatedShares(() => setSharesRevision(revision => revision + 1));
    const onStorage = (event: StorageEvent) => {
      if (event.key === SHARE_TOKENS_STORAGE_KEY && event.newValue !== event.oldValue) {
        setSharesRevision(revision => revision + 1);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      unsubscribe();
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // Sólo la sesión/conexión exige recargar. La biblioteca se aplica en vivo en
  // DisboxContext para no perder la vista ni provocar recargas en cadena.
  // storage NO se dispara en la pestaña que escribe, y comparamos newValue
  // para no recargar en bucle cuando la pestaña recién recargada vuelve a guardar.
  useEffect(() => {
    let reloadTimer: number | undefined;
    let lastSessionIdentity = sessionIdentity(safeGet(SESSION_KEY));
    const onStorage = (event: StorageEvent) => {
      if (!event.key || !SYNCED_STORAGE_KEYS.has(event.key)) return;
      if (event.newValue === event.oldValue) return;
      if (event.key === SESSION_KEY) {
        // `saveSession()` se llama en cada auto-sync: recargar por el cambio de
        // `lastSyncedAt` provoca un bucle de recargas entre pestañas.
        const identity = sessionIdentity(event.newValue);
        if (identity === lastSessionIdentity) return;
        lastSessionIdentity = identity;
      }
      if (reloadTimer !== undefined) window.clearTimeout(reloadTimer);
      reloadTimer = window.setTimeout(() => window.location.reload(), 120);
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
      if (reloadTimer !== undefined) window.clearTimeout(reloadTimer);
    };
  }, []);

  const {
    files,
    folders,
    activeServerId,
    setActiveServerId,
    currentFolderId,
    setCurrentFolderId,
    searchQuery,
    setSearchQuery,
    categoryFilter,
    setCategoryFilter,
    selectedTagFilter,
    setSelectedTagFilter,
    viewMode,
    sortBy,
    sortOrder,
    createFolder,
    isUploadModalOpen,
    setIsUploadModalOpen,
    isSettingsModalOpen,
    setIsSettingsModalOpen,
    isHelpModalOpen,
    setIsHelpModalOpen,
    isTutorialOpen,
    setIsTutorialOpen,
    previewFile,
    setPreviewFile,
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
    uploadFileList,
    isActivityModalOpen,
    setIsActivityModalOpen,
    isDesktopModalOpen,
    setIsDesktopModalOpen,
    isBackupModalOpen,
    setIsBackupModalOpen,
    isSyncModalOpen,
    setIsSyncModalOpen,
    requestConfirm,
    isConfirmModalOpen,
    driveView,
    setDriveView,
    editorFile,
    setEditorFile,
    editorKind,
    setEditorKind,
    setNowPlaying,
    saveTextFile,
    readTextFile,
    trashFolder,
    restoreFolder,
    deleteFolderForever,
    selectedFileIds,
    setSelectedFileIds,
    backupJobs,
  } = useDisbox();

  // Un único criterio de «modal abierto» para drag&drop y atajos de teclado.
  const hasOpenModal = useCallback(
    () =>
      isUploadModalOpen ||
      isSettingsModalOpen ||
      isHelpModalOpen ||
      isTutorialOpen ||
      isFolderModalOpen ||
      isBackupModalOpen ||
      isActivityModalOpen ||
      isDesktopModalOpen ||
      isSyncModalOpen ||
      isConfirmModalOpen ||
      Boolean(previewFile || chunkMapFile || shareFile || movingFile || editorFile),
    [
      isUploadModalOpen,
      isSettingsModalOpen,
      isHelpModalOpen,
      isTutorialOpen,
      isFolderModalOpen,
      isBackupModalOpen,
      isActivityModalOpen,
      isDesktopModalOpen,
      isSyncModalOpen,
      isConfirmModalOpen,
      previewFile,
      chunkMapFile,
      shareFile,
      movingFile,
      editorFile,
    ]
  );

  // Handle global window drag and drop
  useEffect(() => {
    let dragCounter = 0;

    const handleDragEnter = (e: DragEvent) => {
      e.preventDefault();
      // Sin conexión no hay panel de subida: evitar el overlay fantasma.
      if (!isConnected) return;
      dragCounter++;
      if (e.dataTransfer?.types.includes('Files')) {
        setIsWindowDragging(true);
      }
    };

    const handleDragLeave = (e: DragEvent) => {
      e.preventDefault();
      if (!isConnected) return;
      dragCounter--;
      if (dragCounter <= 0) {
        setIsWindowDragging(false);
      }
    };

    const handleDragOver = (e: DragEvent) => {
      e.preventDefault();
      if (!isConnected) return;
    };

    const handleDrop = (e: DragEvent) => {
      e.preventDefault();
      if (!isConnected) return;
      dragCounter = 0;
      setIsWindowDragging(false);
      // Un modal abierto tiene su propio contexto: no iniciar subidas "fantasma".
      if (hasOpenModal()) return;
      if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
        const fileList = Array.from(e.dataTransfer.files);
        uploadFileList(fileList)
          .then(res => {
            if (res.failed > 0) {
              requestConfirm({
                title: 'Subida no confirmada en Discord',
                message:
                  res.errors.join(' · ') ||
                  `${res.failed} archivo(s) no se pudieron confirmar en Discord. Los fragmentos parciales fueron revertidos.`,
                confirmText: 'Entendido',
                isDestructive: false,
                onConfirm: () => {},
              });
            }
          })
          .catch(err => {
            requestConfirm({
              title: 'Error de Subida',
              message: err instanceof Error ? err.message : 'No se pudieron subir los archivos.',
              confirmText: 'Entendido',
              isDestructive: false,
              onConfirm: () => {},
            });
          });
      }
    };

    window.addEventListener('dragenter', handleDragEnter);
    window.addEventListener('dragleave', handleDragLeave);
    window.addEventListener('dragover', handleDragOver);
    window.addEventListener('drop', handleDrop);

    return () => {
      window.removeEventListener('dragenter', handleDragEnter);
      window.removeEventListener('dragleave', handleDragLeave);
      window.removeEventListener('dragover', handleDragOver);
      window.removeEventListener('drop', handleDrop);
    };
  }, [
    uploadFileList,
    requestConfirm,
    isConnected,
    hasOpenModal,
    isUploadModalOpen,
    isSettingsModalOpen,
    isHelpModalOpen,
    isTutorialOpen,
    isFolderModalOpen,
    isBackupModalOpen,
    isActivityModalOpen,
    isDesktopModalOpen,
    isSyncModalOpen,
    previewFile,
    chunkMapFile,
    shareFile,
    movingFile,
    editorFile,
  ]);

  // Keyboard shortcuts: "/" busca, "?" ayuda, "Esc" limpia la búsqueda
  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      if (!el) return false;
      return (
        el.tagName === 'INPUT' ||
        el.tagName === 'TEXTAREA' ||
        el.tagName === 'SELECT' ||
        el.isContentEditable
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '/' && !isTypingTarget(e.target) && !hasOpenModal()) {
        const input = document.getElementById('astra-search') as HTMLInputElement | null;
        if (input) {
          e.preventDefault();
          input.focus();
          input.select();
        }
      }

      // UX-20: no apilar ayuda/guía sobre otro diálogo (foco y estado ambiguos).
      if (e.key === '?' && !isTypingTarget(e.target) && !hasOpenModal()) {
        e.preventDefault();
        setIsHelpModalOpen(true);
      }

      if ((e.key === 'g' || e.key === 'G') && !isTypingTarget(e.target) && !hasOpenModal()) {
        e.preventDefault();
        setIsTutorialOpen(true);
      }

      // Esc limpia la búsqueda aunque el foco ya no esté en el input, salvo que haya un modal abierto.
      if (e.key === 'Escape' && searchQuery && !hasOpenModal()) {
        setSearchQuery('');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    setIsHelpModalOpen,
    setIsTutorialOpen,
    searchQuery,
    setSearchQuery,
    hasOpenModal,
    isUploadModalOpen,
    isSettingsModalOpen,
    isHelpModalOpen,
    isTutorialOpen,
    isFolderModalOpen,
    isBackupModalOpen,
    isActivityModalOpen,
    isDesktopModalOpen,
    isSyncModalOpen,
    previewFile,
    chunkMapFile,
    shareFile,
    movingFile,
    editorFile,
  ]);

  // Esc cierra el menú lateral en móvil
  useEffect(() => {
    if (!isSidebarOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsSidebarOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isSidebarOpen]);

  // El menú de la bandeja de Electron abre directamente la sección de copias.
  useEffect(() => {
    const unsubscribe = window.astraDesktop?.onOpenBackupView?.(() => {
      setActiveTab('explorer');
      setDriveView('backups');
      setIsSidebarOpen(false);
      setIsBackupModalOpen(false);
    });
    return () => unsubscribe?.();
  }, [setDriveView]);

  const handleFinishConnection = () => {
    safeSet(CONNECTED_KEY, 'true');
    setIsConnected(true);
  };

  const handleDisconnect = () => {
    // Política: el botón real dice «Cerrar sesión Astra (tus datos siguen aquí)».
    // Sólo volvemos a la pantalla de conexión: NO borramos claves disbox_* ni
    // astra_session_v1, para no destruir el catálogo ni la sesión local.
    safeRemove(CONNECTED_KEY);
    setIsConnected(false);
    setIsWindowDragging(false);
    // Los modales viven en el provider: sin este reseteo reaparecen al reconectar
    // con archivos/filtros de la sesión anterior.
    setIsUploadModalOpen(false);
    setIsSettingsModalOpen(false);
    setIsHelpModalOpen(false);
    setIsTutorialOpen(false);
    setIsFolderModalOpen(false);
    setIsBackupModalOpen(false);
    setIsActivityModalOpen(false);
    setIsDesktopModalOpen(false);
    setIsSyncModalOpen(false);
    setPreviewFile(null);
    setChunkMapFile(null);
    setShareFile(null);
    setMovingFile(null);
    setEditorFile(null);
    setEditorKind(null);
    setNowPlaying(null);
    setSelectedFileIds([]);
    setSearchQuery('');
    setCategoryFilter('all');
    setSelectedTagFilter(null);
    setDriveView('drive');
    setCurrentFolderId(null);
    setActiveServerId('all');
  };

  const handleEditorSave = async (payload: {
    name: string;
    content: string;
    mimeType: string;
    folderId: string | null;
  }) => {
    const result = await saveTextFile(
      payload.name,
      payload.content,
      payload.mimeType,
      payload.folderId,
      editorFile?.id
    );
    if (!result.ok) {
      throw new Error(result.error || 'No se pudo guardar el archivo en Discord.');
    }
    setEditorFile(null);
    setEditorKind(null);
    // Sin limpiar filtros/carpeta, el archivo recién guardado puede quedar
    // invisible al volver a «Mi unidad» (búsqueda o etiqueta anterior).
    setSearchQuery('');
    setCategoryFilter('all');
    setSelectedTagFilter(null);
    setCurrentFolderId(payload.folderId ?? null);
    setDriveView('drive');
  };

  const handleEditorLoad = async (file: DisboxFile) => readTextFile(file);

  // Ids de los enlaces creados en este navegador (vista "Compartidos")
  const sharedFileIds = useMemo(() => {
    try {
      return new Set(ShareLinks.getCreatedIds());
    } catch {
      return new Set<string>();
    }
  }, [shareFile, files.length, driveView, sharesRevision]);

  // La selección no debe "seguir" al usuario al cambiar de vista o de filtro.
  useEffect(() => {
    setSelectedFileIds([]);
  }, [
    currentFolderId,
    driveView,
    activeServerId,
    searchQuery,
    categoryFilter,
    selectedTagFilter,
    setSelectedFileIds,
  ]);

  // Filter and sort files
  const filteredFiles = useMemo(() => {
    return files
      .filter(file => {
        // Papelera: solo eliminados. El resto de vistas: solo activos.
        if (driveView === 'trash') {
          if (!file.deletedAt) return false;
        } else if (file.deletedAt) {
          return false;
        }

        // Las copias y sus manifiestos sólo se exploran desde "Copias de seguridad".
        // En Papelera sí se muestran para poder restaurarlas o borrarlas.
        if (driveView !== 'trash' && isHiddenBackupFile(file)) return false;

        if (driveView === 'starred' && !file.isStarred) return false;
        if (driveView === 'shared' && !sharedFileIds.has(file.id)) return false;

        // Filter by server
        if (activeServerId !== 'all') {
          const hasChunkInServer = file.chunks.some(c => c.serverId === activeServerId);
          if (!hasChunkInServer) return false;
        }

        // "Recientes", "Destacados", "Compartidos" y "Papelera" son globales;
        // "Mi unidad" respeta la carpeta actual salvo que haya búsqueda/etiqueta.
        const isGlobalSearch = driveView !== 'drive' || Boolean(searchQuery.trim() || selectedTagFilter);
        if (!isGlobalSearch) {
          if (currentFolderId === null) {
            if (file.folderId !== null && file.folderId !== undefined) return false;
          } else {
            if (file.folderId !== currentFolderId) return false;
          }
        }

        // Filter by search query
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const matchName = file.name.toLowerCase().includes(q);
          const matchTag = file.tags.some(t => t.toLowerCase().includes(q));
          if (!matchName && !matchTag) return false;
        }

        // Filter by tag
        if (selectedTagFilter && (!file.tags || !file.tags.includes(selectedTagFilter))) {
          return false;
        }

        // Filter by category (extensiones normalizadas: .WEBM, ".MP3", etc.)
        if (categoryFilter === 'media') {
          return getMediaKind(file) !== null;
        }
        const ext = extensionOf(file);
        if (categoryFilter === 'documents') {
          return ['pdf', 'doc', 'docx', 'txt', 'md', 'json', 'ts', 'js', 'html', 'css'].includes(ext);
        }
        if (categoryFilter === 'archives') {
          return ['zip', 'rar', '7z', 'tar', 'gz'].includes(ext);
        }

        return true;
      })
      .sort((a, b) => {
        let diff = 0;
        if (sortBy === 'name') {
          diff = a.name.localeCompare(b.name);
        } else if (sortBy === 'size') {
          diff = a.size - b.size;
        } else if (sortBy === 'chunks') {
          diff = a.chunks.length - b.chunks.length;
        } else {
          // En "Recientes", la fecha por defecto es la última apertura.
          const aTime = driveView === 'recent'
            ? a.lastOpenedAt || a.updatedAt || a.createdAt
            : a.createdAt;
          const bTime = driveView === 'recent'
            ? b.lastOpenedAt || b.updatedAt || b.createdAt
            : b.createdAt;
          diff = aTime - bTime;
        }
        return sortOrder === 'asc' ? diff : -diff;
      });
  }, [
    files,
    activeServerId,
    currentFolderId,
    searchQuery,
    categoryFilter,
    selectedTagFilter,
    sortBy,
    sortOrder,
    driveView,
    sharedFileIds,
  ]);

  const hiddenBackupFolderIds = useMemo(
    () => getHiddenBackupFolderIds(backupJobs, folders, files),
    [backupJobs, folders, files]
  );

  // Si el usuario estaba dentro de una carpeta que ahora es sólo de copias,
  // lo devolvemos a la raíz en lugar de mostrar una vista vacía.
  useEffect(() => {
    if (
      driveView === 'drive' &&
      currentFolderId &&
      hiddenBackupFolderIds.has(currentFolderId)
    ) {
      setCurrentFolderId(null);
    }
  }, [driveView, currentFolderId, hiddenBackupFolderIds, setCurrentFolderId]);

  const currentSubfolders = useMemo(() => {
    if (driveView !== 'drive' || searchQuery.trim() || selectedTagFilter) return [];
    return folders.filter(
      folder =>
        !folder.deletedAt &&
        folder.parentId === currentFolderId &&
        !hiddenBackupFolderIds.has(folder.id)
    );
  }, [folders, currentFolderId, searchQuery, selectedTagFilter, driveView, hiddenBackupFolderIds]);

  const trashedFolders = useMemo(
    () => (driveView === 'trash' ? folders.filter(f => f.deletedAt) : []),
    [folders, driveView]
  );

  const hasActiveFilters = Boolean(searchQuery.trim() || categoryFilter !== 'all' || activeServerId !== 'all' || selectedTagFilter);

  // If user has not connected yet, show the Astra Drive setup gate
  if (!isConnected) {
    return <DisboxConnectScreen onConnected={handleFinishConnection} />;
  }

  return (
    <div className="astra-app min-h-screen bg-neutral-950 text-neutral-100 flex flex-col font-sans select-none">
      {/* Universal Top Bar */}
      <Header
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        driveView={driveView}
        setDriveView={setDriveView}
        onToggleSidebar={() => setIsSidebarOpen(open => !open)}
        isSidebarOpen={isSidebarOpen}
        onOpenApps={() => setIsAppsModalOpen(true)}
      />

      {/* Main App Workspace */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Sidebar (desktop) */}
        {activeTab === 'explorer' && (
          <div className="hidden lg:flex">
            <Sidebar onOpenServerManager={() => setActiveTab('storage')} />
          </div>
        )}

        {/* Left Sidebar (mobile drawer) */}
        {activeTab === 'explorer' && isSidebarOpen && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <button
              type="button"
              aria-label="Cerrar menú"
              className="astra-overlay absolute inset-0 bg-black/60 backdrop-blur-[2px]"
              onClick={() => setIsSidebarOpen(false)}
            />
            <div className="astra-drawer-enter absolute inset-y-0 left-0 flex shadow-2xl">
              <Sidebar
                onClose={() => setIsSidebarOpen(false)}
                onOpenServerManager={() => {
                  setActiveTab('storage');
                  setIsSidebarOpen(false);
                }}
              />
            </div>
          </div>
        )}

        {/* Center Main Viewport */}
        <main className="flex-1 overflow-y-auto p-3 sm:p-6 lg:p-8">
          <div key={`${activeTab}:${driveView}`} className="astra-view-enter max-w-7xl mx-auto">
            {activeTab === 'explorer' && driveView === 'backups' ? (
              <BackupsView />
            ) : activeTab === 'explorer' && (
              <div className="space-y-6" data-explorer-context-root>
                <ExplorerToolbar
                  onCreateFolderClick={() => {
                    setEditingFolder(null);
                    setIsFolderModalOpen(true);
                  }}
                />

                {/* Subfolder Grid inside Current Location */}
                <FolderGrid
                  foldersToShow={currentSubfolders}
                  onFolderClick={id => setCurrentFolderId(id)}
                />

                {/* Trashed folders */}
                {driveView === 'trash' && trashedFolders.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                      Carpetas en papelera ({trashedFolders.length})
                    </h4>
                    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                      {trashedFolders.map(folder => {
                        const nested = files.filter(
                          f => f.deletedAt && f.previousFolderId === folder.id
                        ).length;
                        return (
                          <div
                            key={folder.id}
                            data-context-folder-id={folder.id}
                            className="flex items-center gap-3 rounded-xl border border-neutral-800 bg-neutral-900 px-4 py-3"
                          >
                            <Folder className="w-5 h-5 shrink-0" style={{ color: folder.color || '#6366F1' }} />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium text-neutral-200">{folder.name}</p>
                              <p className="text-[11px] text-neutral-500">{nested} archivos dentro</p>
                            </div>
                            <button
                              onClick={() => restoreFolder(folder.id)}
                              className="p-1.5 text-neutral-400 hover:text-emerald-400 hover:bg-neutral-800 rounded-lg"
                              title="Restaurar carpeta"
                            >
                              <RotateCcw className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() =>
                                requestConfirm({
                                  title: `¿Eliminar definitivamente "${folder.name}"?`,
                                  message: 'La carpeta y los archivos que contiene se borrarán de Discord. No se puede deshacer.',
                                  confirmText: 'Sí, eliminar',
                                  isDestructive: true,
                                  onConfirm: () => { deleteFolderForever(folder.id); },
                                })
                              }
                              className="p-1.5 text-red-400/80 hover:text-red-400 hover:bg-red-950/30 rounded-lg"
                              title="Eliminar definitivamente"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Files Section */}
                {filteredFiles.length > 0 ? (
                  <div className="space-y-2.5">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                      {driveView === 'trash'
                        ? 'Archivos en papelera'
                        : driveView === 'recent'
                          ? 'Archivos recientes'
                          : driveView === 'starred'
                            ? 'Archivos destacados'
                            : driveView === 'shared'
                              ? 'Archivos compartidos'
                              : 'Archivos'} ({filteredFiles.length})
                    </h4>
                    {viewMode.startsWith('icons-') ? (
                      <IconView
                        files={filteredFiles}
                        size={viewMode.slice('icons-'.length) as IconSize}
                      />
                    ) : viewMode === 'tiles' ? (
                      <TilesView files={filteredFiles} />
                    ) : viewMode === 'content' ? (
                      <ContentView files={filteredFiles} />
                    ) : (
                      <FileTable
                        files={filteredFiles}
                        variant={viewMode === 'detailed' ? 'detailed' : 'list'}
                      />
                    )}
                  </div>
                ) : (
                  driveView === 'trash' && trashedFolders.length > 0 ? (
                    <div className="rounded-xl border border-dashed border-neutral-800 bg-neutral-900/30 px-4 py-3 text-xs text-neutral-400">
                      No hay archivos en la papelera. Restaura o elimina definitivamente las carpetas de arriba.
                    </div>
                  ) : currentSubfolders.length > 0 ? (
                    <div className="rounded-xl border border-dashed border-neutral-800 bg-neutral-900/30 px-4 py-3 text-xs text-neutral-400">
                      Sin archivos en esta carpeta. Pulsa <span className="font-medium text-neutral-200">Subir</span> para añadir el primero.
                    </div>
                  ) : (
                    <EmptyState
                      hasFilters={hasActiveFilters}
                      onClearFilters={() => {
                        setSearchQuery('');
                        setCategoryFilter('all');
                        setSelectedTagFilter(null);
                      }}
                    />
                  )
                )}
              </div>
            )}

            {activeTab === 'storage' && <StorageView />}

            {activeTab === 'account' && <AccountView onDisconnect={handleDisconnect} />}
          </div>
        </main>
      </div>

      {/* Global Drag and Drop Visual Overlay */}
      {isWindowDragging && (
        <div className="astra-overlay fixed inset-0 z-50 bg-indigo-950/80 backdrop-blur-md flex flex-col items-center justify-center p-6 border-4 border-dashed border-indigo-400">
          <div className="w-20 h-20 rounded-3xl bg-indigo-600/30 flex items-center justify-center text-indigo-300 mb-4 animate-bounce">
            <CloudUpload className="w-10 h-10" />
          </div>
          <h2 className="text-2xl font-bold text-white mb-2">
            Suelta tus archivos aquí
          </h2>
          <p className="text-sm text-indigo-200">
            Se dividirán en partes y se subirán automáticamente a Discord.
          </p>
        </div>
      )}

      {/* Interactive Modals */}
      <UploadModal
        isOpen={isUploadModalOpen}
        onClose={() => setIsUploadModalOpen(false)}
      />

      <PreviewModal
        file={previewFile}
        onClose={() => setPreviewFile(null)}
      />

      <MediaPlayerDock />

      <ChunkMapModal
        file={chunkMapFile}
        onClose={() => setChunkMapFile(null)}
      />

      <ShareModal
        file={shareFile}
        onClose={() => setShareFile(null)}
      />

      <EditorModal
        kind={editorKind}
        file={editorFile}
        folderId={driveView === 'drive' ? currentFolderId : null}
        onClose={() => {
          setEditorKind(null);
          setEditorFile(null);
        }}
        onLoad={handleEditorLoad}
        onSave={handleEditorSave}
      />

      <SettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
      />

      <HelpModal />
      <TutorialPage />

      <FolderModal
        isOpen={isFolderModalOpen}
        onClose={() => {
          setIsFolderModalOpen(false);
          setEditingFolder(null);
        }}
        folderToEdit={editingFolder}
      />

      <MoveFileModal
        file={movingFile}
        onClose={() => setMovingFile(null)}
      />

      <ActivityModal
        isOpen={isActivityModalOpen}
        onClose={() => setIsActivityModalOpen(false)}
      />

      <DesktopInstallerModal
        isOpen={isDesktopModalOpen}
        onClose={() => setIsDesktopModalOpen(false)}
      />

      <BackupFolderModal
        isOpen={isBackupModalOpen}
        onClose={() => setIsBackupModalOpen(false)}
      />

      <SyncStatusModal
        isOpen={isSyncModalOpen}
        onClose={() => setIsSyncModalOpen(false)}
      />

      <ExplorerContextMenu />

      <AppsLauncherModal
        isOpen={isAppsModalOpen}
        onClose={() => setIsAppsModalOpen(false)}
      />

      <AppTour />
    </div>
  );
}

export default function App() {
  return (
    <DisboxProvider>
      <DisboxMain />
    </DisboxProvider>
  );
}
