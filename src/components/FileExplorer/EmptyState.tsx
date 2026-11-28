import React from 'react';
import {
  CloudUpload,
  HardDrive,
  RefreshCw,
  Clock,
  Star,
  Users,
  Trash2,
  FolderSync,
  ArrowRight,
  CircleHelp,
  type LucideIcon,
} from 'lucide-react';
import { useDisbox } from '../../context/DisboxContext';

export const EmptyState: React.FC<{
  hasFilters: boolean;
  onClearFilters: () => void;
}> = ({ hasFilters, onClearFilters }) => {
  const {
    driveView,
    setDriveView,
    setCurrentFolderId,
    setSearchQuery,
    setCategoryFilter,
    setSelectedTagFilter,
    setIsHelpModalOpen,
  } = useDisbox();

  const goToDrive = () => {
    setDriveView('drive');
    setCurrentFolderId(null);
    setSearchQuery('');
    setCategoryFilter('all');
    setSelectedTagFilter(null);
  };

  if (driveView !== 'drive') {
    const viewInfo: Record<
      'recent' | 'starred' | 'shared' | 'trash' | 'backups',
      { title: string; description: string; Icon: LucideIcon; cta?: string }
    > = {
      backups: {
        title: 'Todavía no hay copias automáticas',
        description: 'Abre «Copias de seguridad» para elegir una carpeta y su frecuencia.',
        Icon: FolderSync,
        cta: 'Ir a Mi unidad',
      },
      recent: {
        title: 'Aún no has abierto archivos',
        description: 'Abre un archivo desde Mi unidad y aparecerá aquí para acceder rápidamente.',
        Icon: Clock,
        cta: 'Ir a Mi unidad',
      },
      starred: {
        title: 'Marca archivos con la estrella para verlos aquí',
        description: 'Pulsa la estrella junto a cualquier archivo para añadirlo a Destacados.',
        Icon: Star,
        cta: 'Ir a Mi unidad',
      },
      shared: {
        title: 'Cuando compartas un archivo aparecerá aquí',
        description: 'Genera un enlace desde la opción Compartir de cualquier archivo.',
        Icon: Users,
        cta: 'Ir a Mi unidad',
      },
      trash: {
        title: 'La papelera está vacía',
        description: 'Los archivos y carpetas que muevas a la papelera aparecerán aquí.',
        Icon: Trash2,
      },
    };
    const { title, description, Icon, cta } = viewInfo[driveView];

    return (
      <div className="astra-view-enter flex flex-col items-center justify-center py-20 px-4 text-center border border-dashed border-neutral-800 rounded-2xl bg-neutral-900/30">
        <div className="astra-icon-float w-14 h-14 rounded-2xl bg-indigo-950/60 border border-indigo-500/20 flex items-center justify-center text-indigo-400 mb-4 shadow-inner">
          <Icon className="w-7 h-7" />
        </div>
        <h3 className="text-base font-bold text-white mb-1">{title}</h3>
        <p className="text-xs text-neutral-400 max-w-md mb-6 leading-relaxed">{description}</p>
        {cta && (
          <button
            onClick={goToDrive}
            className="astra-pressable flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg shadow-md"
          >
            <ArrowRight className="w-4 h-4" />
            <span>{cta}</span>
          </button>
        )}
      </div>
    );
  }

  if (hasFilters) {
    return (
      <div className="astra-view-enter flex flex-col items-center justify-center py-16 px-4 text-center border border-dashed border-neutral-800 rounded-2xl bg-neutral-900/40">
        <div className="astra-icon-float w-12 h-12 rounded-xl bg-neutral-800 flex items-center justify-center text-neutral-400 mb-3">
          <HardDrive className="w-6 h-6" />
        </div>
        <h3 className="text-base font-semibold text-white mb-1">
          No se encontraron archivos con los filtros actuales
        </h3>
        <p className="text-xs text-neutral-400 max-w-sm mb-4">
          Prueba a limpiar la búsqueda o cambiar la categoría seleccionada.
        </p>
        <button
          onClick={onClearFilters}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-200 bg-neutral-800 hover:bg-neutral-700 rounded-lg transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Limpiar filtros y búsqueda</span>
        </button>
      </div>
    );
  }

  return (
    <div className="astra-view-enter flex flex-col items-center justify-center py-16 px-4 text-center border border-dashed border-neutral-800 rounded-2xl bg-neutral-900/30">
      <div className="astra-icon-float w-14 h-14 rounded-2xl bg-indigo-950/60 border border-indigo-500/20 flex items-center justify-center text-indigo-400 mb-4 shadow-inner">
        <CloudUpload className="w-7 h-7" />
      </div>
      <h3 className="text-lg font-bold text-white mb-1">
        Tu unidad está lista. ¿Qué quieres hacer?
      </h3>
      <p className="text-xs text-neutral-400 max-w-md mb-6 leading-relaxed">
        Arrastra archivos desde tu escritorio o elige una opción. Todo se guarda en tus canales de Discord en partes pequeñas.
      </p>

      <div className="w-full max-w-xl rounded-xl border border-neutral-800 bg-neutral-900/60 px-4 py-3 text-left text-xs leading-relaxed text-neutral-400">
        Usa <strong className="font-semibold text-neutral-200">Subir</strong> en la barra de
        herramientas para añadir archivos, o{' '}
        <strong className="font-semibold text-neutral-200">Nuevo</strong> para crear documentos,
        hojas y carpetas.
      </div>

      <button
        onClick={() => setIsHelpModalOpen(true)}
        className="mt-4 flex items-center gap-1.5 text-[11px] text-neutral-400 transition-colors hover:text-indigo-300"
      >
        <CircleHelp className="h-3.5 w-3.5" />
        Ver guía rápida y atajos
        <span className="rounded border border-neutral-700 bg-neutral-800 px-1 font-mono text-[10px] text-neutral-400">?</span>
      </button>
    </div>
  );
};
