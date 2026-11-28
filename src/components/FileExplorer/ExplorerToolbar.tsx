import React, { useEffect, useRef, useState } from 'react';
import {
  Search,
  Check,
  BookOpen,
  FolderPlus,
  CloudUpload,
  FolderSync,
  ArrowUpDown,
  ChevronRight,
  ChevronDown,
  Home,
  Trash2,
  Tag,
  X,
  Plus,
  FileText,
  Table2,
  Clock,
  Star,
  Users,
  RotateCcw,
} from 'lucide-react';
import { useDisbox } from '../../context/DisboxContext';
import { VIEW_OPTIONS } from './viewOptions';
import { formatTagLabel } from '../../utils/tags';
import { getHiddenBackupFolderIds, isHiddenBackupFile } from '../../utils/backupFiles';

export const ExplorerToolbar: React.FC<{
  onCreateFolderClick?: () => void;
}> = ({ onCreateFolderClick }) => {
  const {
    currentFolderId,
    setCurrentFolderId,
    folders,
    searchQuery,
    setSearchQuery,
    categoryFilter,
    setCategoryFilter,
    selectedTagFilter,
    setSelectedTagFilter,
    viewMode,
    setViewMode,
    sortBy,
    setSortBy,
    sortOrder,
    setSortOrder,
    setIsUploadModalOpen,
    setIsBackupModalOpen,
    activeServerId,
    servers,
    clearAllFiles,
    files,
    requestConfirm,
    selectedFileIds,
    setSelectedFileIds,
    driveView,
    setEditorFile,
    setEditorKind,
    setIsFolderModalOpen,
    setEditingFolder,
    trashFiles,
    restoreFiles,
    deleteFilesForever,
    emptyTrash,
    setIsTutorialOpen,
    backupJobs,
  } = useDisbox();

  const [isNewMenuOpen, setIsNewMenuOpen] = useState(false);
  const newMenuRef = useRef<HTMLDivElement>(null);
  const [isViewMenuOpen, setIsViewMenuOpen] = useState(false);
  const viewMenuRef = useRef<HTMLDivElement>(null);
  const currentView = VIEW_OPTIONS.find(option => option.mode === viewMode) ?? VIEW_OPTIONS[2];
  const hiddenBackupFolderIds = getHiddenBackupFolderIds(backupJobs, folders, files);
  const visibleFileCount = files.filter(f => !f.deletedAt && !isHiddenBackupFile(f)).length;
  const visibleFolderCount = folders.filter(
    f => !f.deletedAt && !hiddenBackupFolderIds.has(f.id)
  ).length;

  useEffect(() => {
    if (!isNewMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (newMenuRef.current && !newMenuRef.current.contains(e.target as Node)) {
        setIsNewMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsNewMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isNewMenuOpen]);

  useEffect(() => {
    if (!isViewMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (viewMenuRef.current && !viewMenuRef.current.contains(e.target as Node)) {
        setIsViewMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsViewMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isViewMenuOpen]);

  const isTrash = driveView === 'trash';
  const trashItemsCount =
    files.filter(f => f.deletedAt).length + folders.filter(f => f.deletedAt).length;

  const currentFolder = folders.find(f => f.id === currentFolderId);
  const activeServer = servers.find(s => s.id === activeServerId);

  // Compute folder hierarchy path from root to currentFolder
  const folderPath = React.useMemo(() => {
    if (!currentFolderId) return [];
    const path = [];
    const visited = new Set<string>(); // UX-24: un ciclo heredado no debe colgar el breadcrumb.
    let curr = folders.find(f => f.id === currentFolderId);
    while (curr && !visited.has(curr.id)) {
      visited.add(curr.id);
      path.unshift(curr);
      curr = curr.parentId ? folders.find(f => f.id === curr!.parentId) : undefined;
    }
    return path;
  }, [currentFolderId, folders]);

  const categories = [
    { id: 'all', label: 'Todos' },
    { id: 'media', label: 'Multimedia' },
    { id: 'documents', label: 'Documentos' },
    { id: 'archives', label: 'Archivos ZIP' },
  ];

  const closeNewMenu = () => setIsNewMenuOpen(false);

  const handleClearAllFilesPrompt = () => {
    requestConfirm({
      title: '¿Vaciar catálogo?',
      message: `Esta acción eliminará definitivamente los ${files.length} archivos y sus partes en Discord. No se puede deshacer. Los canales y carpetas se conservan.`,
      confirmText: 'Sí, vaciar todo',
      isDestructive: true,
      onConfirm: () => {
        clearAllFiles();
      },
    });
  };

  const handleEmptyTrashPrompt = () => {
    requestConfirm({
      title: '¿Vaciar la papelera?',
      message: `Se eliminarán definitivamente ${trashItemsCount} elemento(s) de la papelera y sus partes en Discord. No se puede deshacer.`,
      confirmText: 'Sí, vaciar papelera',
      isDestructive: true,
      onConfirm: () => {
        emptyTrash();
        setSelectedFileIds([]);
      },
    });
  };

  const handleMoveSelectedToTrash = () => {
    requestConfirm({
      title: `¿Mover ${selectedFileIds.length} archivos a la papelera?`,
      message: 'Se moverán a la papelera. Podrás restaurarlos desde allí.',
      confirmText: 'Mover a papelera',
      isDestructive: true,
      onConfirm: () => {
        trashFiles(selectedFileIds);
        setSelectedFileIds([]);
      },
    });
  };

  const handleRestoreSelected = () => {
    restoreFiles(selectedFileIds);
    setSelectedFileIds([]);
  };

  const handleDeleteSelectedForever = () => {
    requestConfirm({
      title: `¿Eliminar ${selectedFileIds.length} archivos definitivamente?`,
      message: 'Se eliminarán definitivamente y no se puede deshacer.',
      confirmText: 'Eliminar definitivamente',
      isDestructive: true,
      onConfirm: () => {
        void deleteFilesForever(selectedFileIds);
        setSelectedFileIds([]);
      },
    });
  };

  const renderTitle = () => {
    if (driveView === 'drive') {
      return (
        <div className="flex items-center gap-1.5 text-sm flex-wrap">
          <button
            onClick={() => {
              setCurrentFolderId(null);
              setSelectedTagFilter(null);
            }}
            className={`flex items-center gap-1 transition-colors ${
              currentFolderId === null ? 'text-white font-medium' : 'text-neutral-400 hover:text-white'
            }`}
          >
            <Home className="w-4 h-4 text-indigo-400" />
            <span>Inicio</span>
          </button>

          {activeServerId !== 'all' && activeServer && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-neutral-600" />
              <span className="text-xs font-mono text-indigo-400 bg-indigo-950/40 px-2 py-0.5 rounded border border-indigo-800/40">
                {activeServer.name}
              </span>
            </>
          )}

          {folderPath.map((folder, idx) => {
            const isLast = idx === folderPath.length - 1;
            return (
              <React.Fragment key={folder.id}>
                <ChevronRight className="w-3.5 h-3.5 text-neutral-600" />
                {isLast ? (
                  <span className="text-white font-medium flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full inline-block"
                      style={{ backgroundColor: folder.color || '#6366F1' }}
                    />
                    <span>{folder.name}</span>
                  </span>
                ) : (
                  <button
                    onClick={() => setCurrentFolderId(folder.id)}
                    className="text-neutral-400 hover:text-white transition-colors"
                  >
                    {folder.name}
                  </button>
                )}
              </React.Fragment>
            );
          })}

          {selectedTagFilter && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-neutral-600" />
              <span className="inline-flex max-w-[180px] items-center gap-1 text-xs font-medium bg-indigo-950 text-indigo-300 px-2 py-0.5 rounded border border-indigo-800/60">
                <Tag className="w-3 h-3 shrink-0" />
                <span title={`#${selectedTagFilter}`} className="truncate">
                  #{formatTagLabel(selectedTagFilter, 20)}
                </span>
                <button
                  onClick={() => setSelectedTagFilter(null)}
                  className="hover:text-white ml-0.5"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </span>
            </>
          )}
        </div>
      );
    }

    const viewInfo = {
      backups: { label: 'Copias de seguridad', Icon: FolderSync },
      recent: { label: 'Recientes', Icon: Clock },
      starred: { label: 'Destacados', Icon: Star },
      shared: { label: 'Compartidos', Icon: Users },
      trash: { label: 'Papelera', Icon: Trash2 },
    }[driveView];
    const { Icon, label } = viewInfo;

    return (
      <div className="flex items-center gap-2 text-sm">
        <Icon className="w-4 h-4 text-indigo-400" />
        <span className="text-white font-semibold">{label}</span>
      </div>
    );
  };

  return (
    <div className="space-y-3 pb-3 border-b border-neutral-800">
      {/* Top row: Title/Breadcrumb + Search + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          {renderTitle()}
          <p className="mt-1 text-[11px] text-neutral-500">
            {driveView === 'drive'
              ? `${visibleFileCount} archivo${visibleFileCount === 1 ? '' : 's'} · ${visibleFolderCount} carpeta${visibleFolderCount === 1 ? '' : 's'} · arrastra archivos o pulsa ? para ayuda`
              : 'Pulsa ? para ver la guía rápida y los atajos'}
          </p>
        </div>

        {/* Search & Actions */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="astra-soft-focus relative w-full rounded-lg transition-shadow sm:w-auto">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500 transition-colors" />
            <input
              data-tour="search"
              id="astra-search"
              type="text"
              placeholder="Buscar archivos y etiquetas…"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full sm:w-52 lg:w-64 pl-9 pr-9 py-1.5 text-xs bg-neutral-900 border border-neutral-800 focus:border-indigo-500 rounded-lg text-white placeholder-neutral-500 focus:outline-none transition-colors"
              title="Pulsa / para buscar, Esc para limpiar"
            />
            {searchQuery ? (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-300 text-xs"
                aria-label="Limpiar búsqueda"
                title="Limpiar búsqueda (Esc)"
              >
                ✕
              </button>
            ) : (
              <span
                className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-neutral-700 bg-neutral-800 px-1.5 py-0.5 font-mono text-[10px] text-neutral-400"
                title="Atajo: /"
              >
                /
              </span>
            )}
          </div>

          {!isTrash && (
            <div className="relative" ref={newMenuRef}>
              <button
                data-tour="new"
                type="button"
                onClick={() => setIsNewMenuOpen(open => !open)}
                className="astra-pressable flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg whitespace-nowrap shadow-sm"
                title="Nuevo"
                aria-haspopup="menu"
                aria-expanded={isNewMenuOpen}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nuevo</span>
                <ChevronDown className="w-3 h-3 opacity-80" />
              </button>

              {isNewMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-full mt-1 w-52 bg-neutral-900 border border-neutral-700 rounded-lg shadow-2xl z-40 py-1 text-xs"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setEditorKind('doc');
                      setEditorFile(null);
                      closeNewMenu();
                    }}
                    className="w-full px-3 py-1.5 text-left text-neutral-300 hover:text-white hover:bg-neutral-800 flex items-center gap-2"
                    title="Crear documento de texto"
                  >
                    <FileText className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Documento</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setEditorKind('sheet');
                      setEditorFile(null);
                      closeNewMenu();
                    }}
                    className="w-full px-3 py-1.5 text-left text-neutral-300 hover:text-white hover:bg-neutral-800 flex items-center gap-2"
                    title="Crear hoja de cálculo"
                  >
                    <Table2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Hoja de cálculo</span>
                  </button>
                  <div className="my-1 border-t border-neutral-800" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      if (onCreateFolderClick) {
                        onCreateFolderClick();
                      } else {
                        setEditingFolder(null);
                        setIsFolderModalOpen(true);
                      }
                      closeNewMenu();
                    }}
                    className="w-full px-3 py-1.5 text-left text-neutral-300 hover:text-white hover:bg-neutral-800 flex items-center gap-2"
                    title="Crear carpeta"
                  >
                    <FolderPlus className="w-3.5 h-3.5 text-amber-400" />
                    <span>Carpeta</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {isTrash ? (
            <>
              {trashItemsCount > 0 && (
                <button
                  onClick={handleEmptyTrashPrompt}
                  className="astra-pressable flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-red-400 hover:text-red-300 bg-red-950/20 hover:bg-red-950/40 rounded-lg border border-red-900/50"
                  title="Vaciar papelera"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Vaciar papelera</span>
                </button>
              )}
              {selectedFileIds.length > 0 && (
                <>
                  <button
                    onClick={handleRestoreSelected}
                    className="astra-pressable flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-neutral-300 hover:text-white bg-neutral-800 hover:bg-neutral-700/80 rounded-lg border border-neutral-700/60"
                    title="Restaurar archivos seleccionados"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-indigo-400" />
                    <span className="hidden sm:inline">Restaurar</span>
                  </button>
                  <button
                    onClick={handleDeleteSelectedForever}
                    className="astra-pressable flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-red-400 hover:text-red-300 bg-red-950/20 hover:bg-red-950/40 rounded-lg border border-red-900/50"
                    title="Eliminar definitivamente los archivos seleccionados"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Eliminar definitivamente</span>
                  </button>
                </>
              )}
            </>
          ) : (
            <>
              {selectedFileIds.length > 0 && (
                <button
                  onClick={handleMoveSelectedToTrash}
                  className="astra-pressable flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-neutral-300 hover:text-white bg-neutral-800 hover:bg-neutral-700/80 rounded-lg border border-neutral-700/60"
                  title="Mover archivos seleccionados a la papelera"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Mover a papelera ({selectedFileIds.length})</span>
                </button>
              )}

              {files.length > 0 && (
                <button
                  onClick={handleClearAllFilesPrompt}
                  className="astra-pressable flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-neutral-400 hover:text-red-400 bg-neutral-900 hover:bg-neutral-800 rounded-lg border border-neutral-800"
                  title="Eliminar todos los archivos definitivamente"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Vaciar catálogo</span>
                </button>
              )}

              <button
                data-tour="backup-toolbar"
                onClick={() => setIsBackupModalOpen(true)}
                title="Sincronizar una carpeta local como copia de seguridad"
                className="astra-pressable flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-cyan-300 hover:text-white bg-cyan-950/30 hover:bg-cyan-950/60 rounded-lg border border-cyan-900/50 whitespace-nowrap"
              >
                <FolderSync className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Copiar carpeta</span>
                <span className="xl:hidden">Carpeta</span>
              </button>

              <button
                data-tour="upload"
                onClick={() => setIsUploadModalOpen(true)}
                className="astra-pressable flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg whitespace-nowrap shadow-sm"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                <span>Subir</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Bottom row: Filter Tabs + Sort + View Mode */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        {/* Interactive Segmented Filter Tabs */}
        <div className="flex items-center gap-1 p-1 bg-neutral-900 rounded-lg border border-neutral-800">
          {categories.map(cat => (
            <button
              key={cat.id}
              onClick={() => {
                setCategoryFilter(cat.id);
                setSelectedTagFilter(null);
              }}
              className={`astra-segment-item px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                categoryFilter === cat.id && !selectedTagFilter
                  ? 'is-active bg-neutral-800 text-white shadow-sm'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
              aria-pressed={categoryFilter === cat.id && !selectedTagFilter}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* View mode & Sorting */}
        <div className="flex items-center gap-2">
          {/* Sort selector */}
          <div className="flex items-center gap-1 text-xs text-neutral-400 bg-neutral-900 px-2 py-1 rounded-lg border border-neutral-800">
            <ArrowUpDown className="w-3.5 h-3.5 text-neutral-500" />
            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value as any)}
              aria-label="Ordenar por"
              className="bg-transparent text-neutral-300 text-xs focus:outline-none cursor-pointer"
            >
              <option value="date" className="bg-neutral-900 text-white">Fecha</option>
              <option value="name" className="bg-neutral-900 text-white">Nombre</option>
              <option value="size" className="bg-neutral-900 text-white">Tamaño</option>
              <option value="chunks" className="bg-neutral-900 text-white">Partes</option>
            </select>
            <button
              onClick={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
              className="inline-flex min-h-[24px] min-w-[24px] items-center justify-center hover:text-white px-1 font-mono text-[11px]"
              title={sortOrder === 'asc' ? 'Clic: orden descendente' : 'Clic: orden ascendente'}
            >
              {sortOrder === 'asc' ? '↑' : '↓'}
            </button>
          </div>

          {/* View Mode Picker */}
          <div className="relative" ref={viewMenuRef}>
            <button
              data-tour="view-mode"
              onClick={() => setIsViewMenuOpen(open => !open)}
              className="astra-view-button flex items-center gap-1.5 rounded-lg border border-neutral-800 bg-neutral-900 px-2 py-1 text-xs font-medium text-neutral-300 transition-colors hover:bg-neutral-800 hover:text-white"
              title={`${currentView.short} — cambiar vista`}
              aria-label={`${currentView.short} — cambiar vista`}
              aria-expanded={isViewMenuOpen}
            >
              <currentView.Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">{currentView.short}</span>
              <ChevronDown className="h-3 w-3 shrink-0 opacity-70" />
            </button>

            {isViewMenuOpen && (
              <div
                role="menu"
                aria-label="Modos de vista"
                className="absolute right-0 top-full z-40 mt-1.5 w-60 rounded-xl border border-neutral-700/80 bg-neutral-900/95 p-1.5 text-xs text-neutral-200 shadow-2xl backdrop-blur-md"
              >
                <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                  Ver como
                </div>
                {VIEW_OPTIONS.map((option, index) => (
                  <React.Fragment key={option.mode}>
                    {index === 4 && <div className="my-1 border-t border-neutral-800" />}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setViewMode(option.mode);
                        setIsViewMenuOpen(false);
                      }}
                      className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition-colors ${
                        viewMode === option.mode
                          ? 'bg-indigo-600/20 text-white'
                          : 'text-neutral-300 hover:bg-neutral-800/80 hover:text-white'
                      }`}
                    >
                      <option.Icon className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400" />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{option.label}</span>
                        <span className="block text-[10px] leading-snug text-neutral-500">
                          {option.description}
                        </span>
                      </span>
                      {viewMode === option.mode && <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-400" />}
                    </button>
                  </React.Fragment>
                ))}
                <div className="my-1 border-t border-neutral-800" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsViewMenuOpen(false);
                    setIsTutorialOpen(true);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-neutral-400 transition-colors hover:bg-neutral-800/80 hover:text-white"
                >
                  <BookOpen className="h-4 w-4 shrink-0 text-amber-400" />
                  <span>Guía completa de vistas</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
