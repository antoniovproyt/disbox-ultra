import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronRight,
  CloudUpload,
  Download,
  Eye,
  FileText,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Network,
  Palette,
  Pencil,
  RotateCcw,
  Share2,
  Star,
  Table2,
  Trash2,
} from 'lucide-react';
import { useDisbox } from '../../context/DisboxContext';
import { DisboxFile, DisboxFolder } from '../../types/disbox';
import { VIEW_OPTIONS } from '../FileExplorer/viewOptions';

type MenuTarget =
  | { kind: 'file'; id: string }
  | { kind: 'folder'; id: string }
  | { kind: 'blank' };

type MenuState = { x: number; y: number; target: MenuTarget };

type MenuItem = {
  key: string;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
  divider?: boolean;
};

const EDITABLE_SELECTOR =
  'input, textarea, select, [contenteditable="true"], [data-native-context], [role="menu"], [role="menuitem"]';

export const ExplorerContextMenu: React.FC = () => {
  const {
    files,
    folders,
    driveView,
    viewMode,
    setViewMode,
    currentFolderId,
    setCurrentFolderId,
    setDriveView,
    setPreviewFile,
    setChunkMapFile,
    setShareFile,
    setMovingFile,
    setEditorFile,
    setEditorKind,
    setIsFolderModalOpen,
    setEditingFolder,
    setIsUploadModalOpen,
    downloadFile,
    toggleStar,
    trashFile,
    restoreFile,
    deleteFileForever,
    trashFolder,
    restoreFolder,
    deleteFolderForever,
    emptyTrash,
    requestConfirm,
    setIsTutorialOpen,
  } = useDisbox();

  const [menu, setMenu] = useState<MenuState | null>(null);
  const [isViewSubmenuOpen, setIsViewSubmenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const submenuRef = useRef<HTMLDivElement>(null);
  const currentView = VIEW_OPTIONS.find(option => option.mode === viewMode) ?? VIEW_OPTIONS[2];
  const CurrentViewIcon = currentView.Icon;

  useEffect(() => {
    const handleContextMenu = (event: MouseEvent) => {
      const element = event.target as HTMLElement | null;
      if (
        !element ||
        !element.closest('[data-explorer-context-root], [data-sidebar-context-menu]')
      ) {
        return;
      }
      if (element.closest(EDITABLE_SELECTOR) || element.closest('[data-sidebar-context-item]')) return;

      event.preventDefault();
      setIsViewSubmenuOpen(false);

      const fileEl = element.closest('[data-context-file-id]');
      const folderEl = element.closest('[data-context-folder-id]');

      if (fileEl) {
        const id = fileEl.getAttribute('data-context-file-id');
        if (id) setMenu({ x: event.clientX, y: event.clientY, target: { kind: 'file', id } });
        return;
      }

      if (folderEl) {
        const id = folderEl.getAttribute('data-context-folder-id');
        if (id) setMenu({ x: event.clientX, y: event.clientY, target: { kind: 'folder', id } });
        return;
      }

      setMenu({ x: event.clientX, y: event.clientY, target: { kind: 'blank' } });
    };

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || submenuRef.current?.contains(target)) return;
      setMenu(null);
      setIsViewSubmenuOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenu(null);
        setIsViewSubmenuOpen(false);
      }
    };

    const handleScroll = () => setMenu(null);

    document.addEventListener('contextmenu', handleContextMenu);
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);

    return () => {
      document.removeEventListener('contextmenu', handleContextMenu);
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, []);

  if (!menu) return null;

  const run = (action: () => void) => {
    setMenu(null);
    action();
  };

  // El submenú se abría al pasar el ratón pero nunca se cerraba al salir,
  // tapando el contenido hasta un clic fuera o Escape.
  const handleMenuLeave = (event: React.MouseEvent) => {
    const next = event.relatedTarget as Node | null;
    if (next && (menuRef.current?.contains(next) || submenuRef.current?.contains(next))) return;
    setIsViewSubmenuOpen(false);
  };

  let file: DisboxFile | undefined;
  let folder: DisboxFolder | undefined;
  if (menu.target.kind === 'file') {
    const fileId = menu.target.id;
    file = files.find(f => f.id === fileId);
  } else if (menu.target.kind === 'folder') {
    const folderId = menu.target.id;
    folder = folders.find(f => f.id === folderId);
  }

  if (menu.target.kind === 'file' && !file) return null;
  if (menu.target.kind === 'folder' && !folder) return null;

  const items: MenuItem[] = [];

  if (file) {
    const inTrash = !!file.deletedAt || driveView === 'trash';
    const isTextFile = ['md', 'txt', 'csv'].includes(file.extension?.toLowerCase());

    if (inTrash) {
      items.push(
        {
          key: 'restore',
          label: 'Restaurar',
          icon: <RotateCcw className="h-3.5 w-3.5 text-emerald-400" />,
          onClick: () => run(() => restoreFile(file.id)),
        },
        {
          key: 'delete-forever',
          label: 'Eliminar definitivamente',
          icon: <Trash2 className="h-3.5 w-3.5 text-red-400" />,
          danger: true,
          divider: true,
          onClick: () =>
            run(() =>
              requestConfirm({
                title: `¿Eliminar "${file.name}" definitivamente?`,
                message: `Se borrarán sus ${file.chunks.length} ${file.chunks.length === 1 ? 'parte' : 'partes'} de Discord. No se puede deshacer.`,
                confirmText: 'Eliminar definitivamente',
                isDestructive: true,
                onConfirm: () => void deleteFileForever(file.id),
              })
            ),
        }
      );
    } else {
      items.push(
        {
          key: 'preview',
          label: 'Previsualizar',
          icon: <Eye className="h-3.5 w-3.5 text-indigo-400" />,
          onClick: () => run(() => setPreviewFile(file)),
        },
        {
          key: 'download',
          label: 'Descargar',
          icon: <Download className="h-3.5 w-3.5 text-sky-400" />,
          onClick: () => run(() => void downloadFile(file)),
        },
        {
          key: 'share',
          label: 'Compartir',
          icon: <Share2 className="h-3.5 w-3.5 text-cyan-400" />,
          onClick: () => run(() => setShareFile(file)),
        }
      );

      if (isTextFile) {
        items.push({
          key: 'edit',
          label: 'Abrir en editor',
          icon: <Pencil className="h-3.5 w-3.5 text-amber-400" />,
          onClick: () =>
            run(() => {
              setEditorKind(file.extension?.toLowerCase() === 'csv' ? 'sheet' : 'doc');
              setEditorFile(file);
            }),
        });
      }

      items.push(
        {
          key: 'star',
          label: file.isStarred ? 'Quitar de destacados' : 'Añadir a destacados',
          icon: <Star className="h-3.5 w-3.5 text-amber-400" fill={file.isStarred ? 'currentColor' : 'none'} />,
          onClick: () => run(() => toggleStar(file.id)),
        },
        {
          key: 'chunks',
          label: 'Ver partes en Discord',
          icon: <Network className="h-3.5 w-3.5 text-emerald-400" />,
          onClick: () => run(() => setChunkMapFile(file)),
        },
        {
          key: 'move',
          label: 'Mover a carpeta…',
          icon: <FolderInput className="h-3.5 w-3.5 text-amber-400" />,
          onClick: () => run(() => setMovingFile(file)),
        },
        {
          key: 'trash',
          label: 'Mover a papelera',
          icon: <Trash2 className="h-3.5 w-3.5 text-red-400" />,
          danger: true,
          divider: true,
          onClick: () =>
            run(() =>
              requestConfirm({
                title: `¿Mover "${file.name}" a la papelera?`,
                message: 'Podrás restaurarlo desde la papelera.',
                confirmText: 'Mover a papelera',
                isDestructive: true,
                onConfirm: () => trashFile(file.id),
              })
            ),
        }
      );
    }
  } else if (folder) {
    const inTrash = !!folder.deletedAt || driveView === 'trash';

    if (inTrash) {
      items.push(
        {
          key: 'restore-folder',
          label: 'Restaurar carpeta',
          icon: <RotateCcw className="h-3.5 w-3.5 text-emerald-400" />,
          onClick: () => run(() => restoreFolder(folder.id)),
        },
        {
          key: 'delete-folder-forever',
          label: 'Eliminar definitivamente',
          icon: <Trash2 className="h-3.5 w-3.5 text-red-400" />,
          danger: true,
          divider: true,
          onClick: () =>
            run(() =>
              requestConfirm({
                title: `¿Eliminar definitivamente "${folder.name}"?`,
                message: 'La carpeta y los archivos que contiene se borrarán de Discord. No se puede deshacer.',
                confirmText: 'Sí, eliminar',
                isDestructive: true,
                onConfirm: () => void deleteFolderForever(folder.id),
              })
            ),
        }
      );
    } else {
      items.push(
        {
          key: 'open-folder',
          label: 'Abrir carpeta',
          icon: <FolderOpen className="h-3.5 w-3.5 text-indigo-400" />,
          onClick: () =>
            run(() => {
              setDriveView('drive');
              setCurrentFolderId(folder.id);
            }),
        },
        {
          key: 'edit-folder',
          label: 'Cambiar nombre y color',
          icon: <Palette className="h-3.5 w-3.5 text-amber-400" />,
          onClick: () =>
            run(() => {
              setEditingFolder(folder);
              setIsFolderModalOpen(true);
            }),
        },
        {
          key: 'trash-folder',
          label: 'Mover a papelera',
          icon: <Trash2 className="h-3.5 w-3.5 text-red-400" />,
          danger: true,
          divider: true,
          onClick: () =>
            run(() =>
              requestConfirm({
                title: `¿Mover "${folder.name}" a la papelera?`,
                message: 'Podrás restaurarla desde la papelera.',
                confirmText: 'Mover a papelera',
                isDestructive: true,
                onConfirm: () => trashFolder(folder.id),
              })
            ),
        }
      );
    }
  } else if (driveView === 'trash') {
    items.push({
      key: 'empty-trash',
      label: 'Vaciar papelera',
      icon: <Trash2 className="h-3.5 w-3.5 text-red-400" />,
      danger: true,
      onClick: () =>
        run(() =>
          requestConfirm({
            title: '¿Vaciar la papelera?',
            message: 'Se eliminarán definitivamente todos los archivos y carpetas. No se puede deshacer.',
            confirmText: 'Vaciar papelera',
            isDestructive: true,
            onConfirm: () => void emptyTrash(),
          })
        ),
    });
  } else {
    items.push(
      {
        key: 'new-doc',
        label: 'Nuevo documento',
        icon: <FileText className="h-3.5 w-3.5 text-indigo-400" />,
        onClick: () =>
          run(() => {
            setEditorKind('doc');
            setEditorFile(null);
          }),
      },
      {
        key: 'new-sheet',
        label: 'Nueva hoja de cálculo',
        icon: <Table2 className="h-3.5 w-3.5 text-emerald-400" />,
        onClick: () =>
          run(() => {
            setEditorKind('sheet');
            setEditorFile(null);
          }),
      },
      {
        key: 'new-folder',
        label: 'Nueva carpeta',
        icon: <FolderPlus className="h-3.5 w-3.5 text-amber-400" />,
        divider: true,
        onClick: () =>
          run(() => {
            setEditingFolder(null);
            setIsFolderModalOpen(true);
          }),
      },
      {
        key: 'upload',
        label: 'Subir archivos',
        icon: <CloudUpload className="h-3.5 w-3.5 text-cyan-400" />,
        onClick: () => run(() => setIsUploadModalOpen(true)),
      }
    );
  }

  const title =
    file?.name ??
    folder?.name ??
    (driveView === 'trash' ? 'Papelera' : currentFolderId ? 'Esta carpeta' : 'Mi unidad');

  const estimatedHeight = 72 + items.length * 32 + items.filter(item => item.divider).length * 5;
  const menuTop = Math.max(8, Math.min(menu.y, window.innerHeight - estimatedHeight - 8));
  const menuLeft = Math.max(8, Math.min(menu.x, window.innerWidth - 232));
  const style: React.CSSProperties = { top: menuTop, left: menuLeft };

  const submenuHeight = 400;
  const submenuWidth = 248;
  const submenuStyle: React.CSSProperties = {
    top: Math.max(8, Math.min(menu.y, window.innerHeight - submenuHeight - 8)),
    left:
      menuLeft + 232 + submenuWidth + 8 > window.innerWidth
        ? Math.max(8, menuLeft - submenuWidth - 4)
        : menuLeft + 232,
  };

  return (
    <>
      <div
        ref={menuRef}
        role="menu"
        aria-label="Menú contextual"
        className="fixed z-[60] w-56 overflow-hidden rounded-xl border border-neutral-700/80 bg-neutral-900/95 p-1.5 text-xs text-neutral-200 shadow-2xl backdrop-blur-md animate-in fade-in zoom-in-95 duration-100"
        style={style}
        onClick={e => e.stopPropagation()}
        onContextMenu={e => e.preventDefault()}
        onMouseLeave={handleMenuLeave}
      >
        <div className="mb-1 truncate border-b border-neutral-800 px-2.5 py-1.5 text-[11px] font-semibold text-neutral-400">
          {title}
        </div>

        <button
          type="button"
          role="menuitem"
          aria-expanded={isViewSubmenuOpen}
          onMouseEnter={() => setIsViewSubmenuOpen(true)}
          onClick={() => setIsViewSubmenuOpen(open => !open)}
          className={`mb-1 flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left transition-colors ${
            isViewSubmenuOpen
              ? 'bg-indigo-600/20 text-white'
              : 'text-neutral-300 hover:bg-indigo-600/20 hover:text-white'
          }`}
        >
          <CurrentViewIcon className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
          <span className="flex-1">Ver</span>
          <span className="text-[10px] text-neutral-500">{currentView.short}</span>
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-neutral-500" />
        </button>

        {items.map(item => (
          <React.Fragment key={item.key}>
            {item.divider && <div className="my-1 border-t border-neutral-800" />}
            <button
              type="button"
              role="menuitem"
              onClick={item.onClick}
              className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left transition-colors ${
                item.danger
                  ? 'text-red-400 hover:bg-red-500/15 hover:text-red-300'
                  : 'text-neutral-300 hover:bg-indigo-600/20 hover:text-white'
              }`}
            >
              {item.icon}
              <span className="truncate">{item.label}</span>
            </button>
          </React.Fragment>
        ))}
      </div>

      {isViewSubmenuOpen && (
        <div
          ref={submenuRef}
          role="menu"
          aria-label="Vistas"
          className="fixed z-[61] w-60 rounded-xl border border-neutral-700/80 bg-neutral-900/95 p-1.5 text-xs text-neutral-200 shadow-2xl backdrop-blur-md animate-in fade-in duration-100"
          style={submenuStyle}
          onClick={e => e.stopPropagation()}
          onContextMenu={e => e.preventDefault()}
          onMouseLeave={handleMenuLeave}
        >
          <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
            Vistas disponibles
          </div>
          {VIEW_OPTIONS.map(option => {
            const Icon = option.Icon;
            const active = viewMode === option.mode;
            return (
              <button
                key={option.mode}
                type="button"
                role="menuitem"
                onClick={() => run(() => setViewMode(option.mode))}
                className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left transition-colors ${
                  active
                    ? 'bg-indigo-600/20 text-white'
                    : 'text-neutral-300 hover:bg-neutral-800/80 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0 text-indigo-400" />
                <span className="flex-1">{option.label}</span>
                {active && <Check className="h-3.5 w-3.5 shrink-0 text-indigo-400" />}
              </button>
            );
          })}
          <div className="my-1 border-t border-neutral-800" />
          <button
            type="button"
            role="menuitem"
            onClick={() => run(() => setIsTutorialOpen(true))}
            className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-neutral-400 transition-colors hover:bg-neutral-800/80 hover:text-white"
          >
            <Eye className="h-4 w-4 shrink-0 text-amber-400" />
            <span>Abrir guía completa</span>
          </button>
        </div>
      )}
    </>
  );
};
