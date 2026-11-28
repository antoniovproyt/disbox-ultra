import React, { useEffect, useState } from 'react';
import {
  Folder,
  FolderPlus,
  FolderSync,
  Server,
  Layers,
  Plus,
  Trash2,
  HardDrive,
  CheckCircle,
  Tag,
  Edit2,
  History,
  Clock,
  Star,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useDisbox } from '../context/DisboxContext';
import { getActiveCreatedCount, subscribeCreatedShares } from '../services/shareLinks';
import { isRealDiscordWebhookUrl } from '../services/storageEngine';
import { formatBytes } from '../utils/crypto';
import { formatTagLabel, getUserTags } from '../utils/tags';
import { getHiddenBackupFolderIds, isHiddenBackupFile } from '../utils/backupFiles';
import { SidebarContextMenu, ContextMenuState } from './Common/SidebarContextMenu';
import type { DriveView } from '../types/disbox';

export const Sidebar: React.FC<{
  onOpenServerManager: () => void;
  onClose?: () => void;
}> = ({ onOpenServerManager, onClose }) => {
  const {
    servers,
    activeServerId,
    setActiveServerId,
    folders,
    currentFolderId,
    setCurrentFolderId,
    createFolder,
    renameFolder,
    files,
    categoryFilter,
    setCategoryFilter,
    setSearchQuery,
    totalBytesStored,
    totalChunksStored,
    uploadQueue,
    isUploading,
    requestConfirm,
    allUniqueTags,
    selectedTagFilter,
    setSelectedTagFilter,
    setIsFolderModalOpen,
    setEditingFolder,
    setIsActivityModalOpen,
    activities,
    backupJobs,
    driveView,
    setDriveView,
    trashFolder,
  } = useDisbox();

  const [contextMenu, setContextMenu] = useState<ContextMenuState>({
    isOpen: false,
    x: 0,
    y: 0,
    type: 'folder',
    id: '',
    name: '',
  });

  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [activeShareCount, setActiveShareCount] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      getActiveCreatedCount()
        .then(count => { if (!cancelled) setActiveShareCount(count); })
        .catch(() => { if (!cancelled) setActiveShareCount(null); });
    };
    load();
    const unsubscribe = subscribeCreatedShares(load);
    return () => { cancelled = true; unsubscribe(); };
  }, []);

  const activeFiles = files.filter(f => !f.deletedAt && !isHiddenBackupFile(f));
  const hiddenBackupFolderIds = getHiddenBackupFolderIds(backupJobs, folders, files);
  const activeFolders = folders.filter(f => !f.deletedAt && !hiddenBackupFolderIds.has(f.id));
  const trashCount =
    files.filter(f => f.deletedAt).length + folders.filter(f => f.deletedAt).length;

  const clearFilters = () => {
    setCurrentFolderId(null);
    setSearchQuery('');
    setCategoryFilter('all');
    setSelectedTagFilter(null);
  };

  const goToView = (view: DriveView) => {
    setDriveView(view);
    clearFilters();
  };

  const handleCreateFolder = (e: React.FormEvent) => {
    e.preventDefault();
    if (newFolderName.trim()) {
      createFolder(newFolderName.trim());
      setNewFolderName('');
      setIsCreatingFolder(false);
    }
  };

  const confirmTrashFolder = (folderId: string, folderName: string) => {
    requestConfirm({
      title: `¿Mover carpeta "${folderName}" a la papelera?`,
      message: 'La carpeta y sus archivos se moverán a la papelera. Podrás restaurarlos desde allí.',
      confirmText: 'Mover a papelera',
      isDestructive: true,
      onConfirm: () => {
        trashFolder(folderId);
      },
    });
  };

  const handleDeleteFolderPrompt = (folderId: string, folderName: string, e: React.MouseEvent) => {
    e.stopPropagation();
    confirmTrashFolder(folderId, folderName);
  };

  const navItems: Array<{ id: DriveView; label: string; Icon: LucideIcon; count?: number }> = [
    { id: 'drive', label: 'Mi unidad', Icon: HardDrive, count: activeFiles.length },
    { id: 'backups', label: 'Copias de seguridad', Icon: FolderSync, count: backupJobs.length || undefined },
    { id: 'recent', label: 'Recientes', Icon: Clock },
    { id: 'starred', label: 'Destacados', Icon: Star },
    { id: 'shared', label: 'Compartidos', Icon: Users, count: activeShareCount ?? undefined },
    { id: 'trash', label: 'Papelera', Icon: Trash2, count: trashCount },
  ];

  const activeUpload = uploadQueue.find(t => t.status === 'uploading' || t.status === 'chunking');
  const tourNavId: Partial<Record<DriveView, string>> = {
    drive: 'nav-drive',
    backups: 'nav-backups',
    trash: 'nav-trash',
  };

  return (
    <aside data-sidebar-context-menu className="astra-sidebar flex h-full w-64 shrink-0 select-none flex-col border-r border-neutral-800 bg-neutral-900">
      {/* Discord Server Node Switcher Rail */}
      <div className="border-b border-neutral-800 p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
            Servidores
          </span>
          <div className="flex items-center gap-1">
            <button
              onClick={onOpenServerManager}
              className="text-xs font-medium text-indigo-400 hover:text-indigo-300 flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Añadir o gestionar</span>
            </button>
            {onClose && (
              <button
                onClick={onClose}
                className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-800 hover:text-white lg:hidden"
                aria-label="Cerrar menú"
                title="Cerrar menú"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {/* All Servers Node */}
          <button
            onClick={() => setActiveServerId('all')}
            className={`astra-pressable group relative flex items-center justify-center w-10 h-10 rounded-xl transition-all ${
              activeServerId === 'all'
                ? 'bg-indigo-600 text-white rounded-2xl shadow-sm'
                : 'bg-neutral-800 text-neutral-400 hover:text-neutral-200 hover:bg-neutral-700'
            }`}
            title="Todos los servidores"
          >
            <Layers className="w-5 h-5" />
          </button>

          {/* Each Discord Server */}
          {servers.map(server => {
            const isActive = activeServerId === server.id;
            const initials = server.name
              .split(' ')
              .map(w => w[0])
              .join('')
              .substring(0, 2)
              .toUpperCase();

            const isReal = server.channels.some(
              c => !c.isSimulated && isRealDiscordWebhookUrl(c.webhookUrl)
            );

            return (
              <button
                key={server.id}
                data-sidebar-context-item
                onClick={() => setActiveServerId(server.id)}
                onContextMenu={e => {
                  e.preventDefault();
                  setContextMenu({
                    isOpen: true,
                    x: e.clientX,
                    y: e.clientY,
                    type: 'server',
                    id: server.id,
                    name: server.name,
                  });
                }}
                className={`astra-pressable relative flex items-center justify-center w-10 h-10 rounded-xl font-bold text-xs transition-all ${
                  isActive
                    ? 'text-white rounded-2xl ring-2 ring-indigo-500 shadow-md'
                    : 'bg-neutral-800 text-neutral-300 hover:rounded-2xl hover:bg-neutral-700'
                }`}
                style={isActive ? { backgroundColor: server.color } : undefined}
                title={`${server.name} · ${server.channels.length} canales · ${isReal ? 'conectado' : 'demo'} · clic derecho: opciones`}
              >
                {initials}
                <span className={`absolute -bottom-1 -right-1 w-2.5 h-2.5 border-2 border-neutral-900 rounded-full ${isReal ? 'bg-emerald-500' : 'bg-neutral-500'}`} />
              </button>
            );
          })}

          <button
            onClick={onOpenServerManager}
            className="astra-pressable flex items-center justify-center w-10 h-10 rounded-xl border border-dashed border-neutral-700 text-neutral-400 hover:text-white hover:border-indigo-500 hover:bg-neutral-800/60"
            title="Añadir Servidor de Discord"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
        <p className="mt-1.5 text-[10px] text-neutral-500">
          ● conectado · ○ demo · clic derecho: opciones
        </p>
      </div>

      {/* Folders & Navigation Section */}
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* Drive navigation */}
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-neutral-400 px-2 block mb-1">
            Drive
          </span>

          <div className="space-y-0.5">
            {navItems.map(({ id, label, Icon, count }) => {
              const isActive = driveView === id;
              return (
                <button
                  key={id}
                  data-tour={tourNavId[id]}
                  onClick={() => goToView(id)}
                  className={`astra-nav-item group w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium ${
                    isActive
                      ? 'is-active bg-indigo-950/50 text-white'
                      : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800/50'
                  }`}
                  title={label}
                  aria-current={isActive ? 'page' : undefined}
                >
                  <div className="flex items-center gap-2.5">
                    <Icon
                      className={`w-4 h-4 transition-transform duration-200 ${
                        isActive ? 'text-indigo-400 scale-110' : 'text-neutral-500 group-hover:scale-110'
                      }`}
                    />
                    <span>{label}</span>
                  </div>
                  {count !== undefined && (
                    <span
                      className={`tabular-nums font-mono text-[11px] rounded-md px-1.5 py-0.5 ${
                        isActive ? 'bg-indigo-500/15 text-indigo-300' : 'text-neutral-500'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}

            <button
              data-tour="activity"
              onClick={() => setIsActivityModalOpen(true)}
              className="astra-nav-item w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800/50"
            >
              <div className="flex items-center gap-2.5">
                <History className="w-4 h-4 text-indigo-400" />
                <span>Actividad reciente</span>
              </div>
              <span className="tabular-nums font-mono text-neutral-500 text-[11px] bg-neutral-900 px-1.5 py-0.5 rounded">
                {activities.length}
              </span>
            </button>
          </div>
        </div>

        {/* Custom User Folders (only in Mi unidad) */}
        {driveView === 'drive' && (
          <div>
            <div className="flex items-center justify-between px-2 mb-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                Carpetas
              </span>
              <button
                onClick={() => {
                  setEditingFolder(null);
                  setIsFolderModalOpen(true);
                }}
                className="text-neutral-400 hover:text-white transition-colors"
                title="Crear carpeta nueva"
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-0.5">
              {activeFolders.map(folder => {
                const count = activeFiles.filter(f => f.folderId === folder.id).length;
                const isSelected = currentFolderId === folder.id;

                return (
                  <div
                    key={folder.id}
                    data-sidebar-context-item
                    onContextMenu={e => {
                      e.preventDefault();
                      setContextMenu({
                        isOpen: true,
                        x: e.clientX,
                        y: e.clientY,
                        type: 'folder',
                        id: folder.id,
                        name: folder.name,
                      });
                    }}
                    className={`astra-nav-item group flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                      isSelected
                        ? 'bg-neutral-800 text-white'
                        : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800/50'
                    }`}
                    title="Clic derecho: renombrar, color o mover a papelera"
                  >
                    <button
                      onClick={() => {
                        setCurrentFolderId(folder.id);
                        setCategoryFilter('all');
                      }}
                      className="flex items-center gap-2.5 truncate text-left flex-1"
                    >
                      <Folder
                        className="w-4 h-4 shrink-0"
                        style={{ color: folder.color || '#6366F1' }}
                      />
                      <span className="truncate">{folder.name}</span>
                    </button>

                    <div className="flex items-center gap-1">
                      <span className="tabular-nums font-mono text-neutral-400 text-xs">
                        {count}
                      </span>
                      <button
                        onClick={e => {
                          e.stopPropagation();
                          setEditingFolder(folder);
                          setIsFolderModalOpen(true);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-1 text-neutral-400 hover:text-indigo-400 transition-opacity"
                        title="Renombrar y color"
                      >
                        <Edit2 className="w-3 h-3" />
                      </button>
                      <button
                        onClick={e => handleDeleteFolderPrompt(folder.id, folder.name, e)}
                        className="opacity-0 group-hover:opacity-100 p-1 text-neutral-400 hover:text-red-400 transition-opacity"
                        title="Mover carpeta a la papelera"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Tags Section */}
        {allUniqueTags.length > 0 && (
          <div>
            <div className="flex items-center justify-between px-2 mb-1.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-neutral-400 flex items-center gap-1">
                <Tag className="w-3.5 h-3.5" />
                <span>Etiquetas</span>
              </span>
              {selectedTagFilter && (
                <button
                  onClick={() => setSelectedTagFilter(null)}
                  className="text-[10px] text-indigo-400 hover:underline"
                >
                  Limpiar
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1 px-1">
              {allUniqueTags.map(tag => {
                const isSelected = selectedTagFilter === tag;
                const count = activeFiles.filter(f => getUserTags(f.tags).includes(tag)).length;

                return (
                  <button
                    key={tag}
                    onClick={() => setSelectedTagFilter(isSelected ? null : tag)}
                    title={`#${tag} (${count})`}
                    className={`max-w-[150px] truncate text-[11px] px-2 py-0.5 rounded-md font-medium transition-colors ${
                      isSelected
                        ? 'bg-indigo-600 text-white'
                        : 'bg-neutral-800 text-neutral-400 hover:text-neutral-200 hover:bg-neutral-750'
                    }`}
                  >
                    #{formatTagLabel(tag, 18)} ({count})
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Active Upload Live Tracker */}
      {isUploading && activeUpload && (
        <div className="p-3 bg-neutral-950/80 border-t border-neutral-800">
          <div className="flex items-center justify-between text-xs mb-1">
            <span className="font-medium text-neutral-200 truncate pr-2">
              {activeUpload.fileName}
            </span>
            <span className="tabular-nums font-mono text-indigo-400">
              {activeUpload.percent}%
            </span>
          </div>
          <div className="w-full bg-neutral-800 h-1.5 rounded-full overflow-hidden mb-1.5">
            <div
              className="bg-indigo-500 h-full rounded-full transition-all duration-200"
              style={{ width: `${activeUpload.percent}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-neutral-400">
            <span>
              Parte {activeUpload.currentChunkIndex} de {activeUpload.totalChunks}
            </span>
            <span className="font-mono tabular-nums">
              {(activeUpload.speedBps / (1024 * 1024)).toFixed(1)} MB/s
            </span>
          </div>
        </div>
      )}

      {/* Footer Storage Summary */}
      <div className="p-3 bg-neutral-950 border-t border-neutral-800">
        <div className="flex items-center justify-between text-xs text-neutral-400 mb-1.5">
          <span className="flex items-center gap-1.5">
            <Server className="w-3.5 h-3.5 text-indigo-400" />
            <span>Espacio usado</span>
          </span>
          <span className="text-emerald-400 flex items-center gap-1 text-[11px]">
            <CheckCircle className="w-3 h-3" />
            <span>Sin límite fijo</span>
          </span>
        </div>

        <div className="flex items-center justify-between text-[11px] text-neutral-400 tabular-nums font-mono">
          <span>{formatBytes(totalBytesStored)} guardados</span>
          <span>{totalChunksStored} partes</span>
        </div>
      </div>

      <SidebarContextMenu
        menu={contextMenu}
        onClose={() => setContextMenu(prev => ({ ...prev, isOpen: false }))}
        onRenameFolder={(id) => {
          const f = folders.find(x => x.id === id);
          if (f) {
            setEditingFolder(f);
            setIsFolderModalOpen(true);
          }
        }}
        onDeleteFolder={(id, name) => confirmTrashFolder(id, name)}
        onOpenServerManager={onOpenServerManager}
      />
    </aside>
  );
};
