import React, { useEffect, useState } from 'react';
import {
  BarChart2,
  Clock3,
  CloudUpload,
  FileText,
  Folder,
  FolderSync,
  HardDrive,
  Layers,
  Link2,
  Server,
  Star,
  Trash2,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { useDisbox } from '../../context/DisboxContext';
import { DisboxFile, DriveView } from '../../types/disbox';
import { getActiveCreatedCount, subscribeCreatedShares } from '../../services/shareLinks';
import { formatBytes } from '../../utils/crypto';
import { extensionOf, getMediaKind } from '../../utils/mediaTypes';

/** Campos opcionales que el contexto puede hidratar para la papelera / favoritos / recientes. */
type AnalyticsFile = DisboxFile & {
  isStarred?: boolean;
  lastOpenedAt?: number | null;
  deletedAt?: number | null;
};

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const KpiCard: React.FC<{
  label: string;
  value: React.ReactNode;
  detail: string;
  icon: React.ReactNode;
}> = ({ label, value, detail, icon }) => (
  <div className="p-4 rounded-xl bg-neutral-900 border border-neutral-800">
    <div className="flex items-center justify-between text-neutral-400 mb-2">
      <span className="text-xs font-medium">{label}</span>
      {icon}
    </div>
    <div className="text-2xl font-bold text-white font-mono tabular-nums">{value}</div>
    <div className="text-[11px] text-neutral-500 mt-1 font-mono">{detail}</div>
  </div>
);

const MiniKpi: React.FC<{
  label: string;
  value: React.ReactNode;
  icon: React.ReactNode;
}> = ({ label, value, icon }) => (
  <div className="p-3 rounded-xl bg-neutral-900 border border-neutral-800">
    <div className="flex items-center gap-1.5 text-neutral-400 mb-1.5">
      {icon}
      <span className="text-[11px] font-medium">{label}</span>
    </div>
    <div className="text-lg font-bold text-white font-mono tabular-nums">{value}</div>
  </div>
);

export const AnalyticsView: React.FC = () => {
  const {
    files,
    folders,
    servers,
    totalBytesStored,
    totalChunksStored,
    totalFilesCount,
    allUniqueTags,
    setIsUploadModalOpen,
    setDriveView,
    setCategoryFilter,
    setSearchQuery,
    setCurrentFolderId,
    setSelectedTagFilter,
  } = useDisbox();

  const [activeShareCount, setActiveShareCount] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      setActiveShareCount(null);
      getActiveCreatedCount()
        .then(count => { if (!cancelled) setActiveShareCount(count); })
        .catch(() => { if (!cancelled) setActiveShareCount(null); });
    };
    // Si falló sin conexión, reconsultamos en cuanto el navegador vuelve online.
    const retryWhenOnline = () => {
      if (!cancelled && navigator.onLine) load();
    };

    load();
    const unsubscribe = subscribeCreatedShares(load);
    window.addEventListener('online', retryWhenOnline);
    return () => {
      cancelled = true;
      unsubscribe();
      window.removeEventListener('online', retryWhenOnline);
    };
  }, []);

  // El contexto puede marcar archivos en papelera; el resumen siempre cuenta solo los activos.
  const allFiles = files as AnalyticsFile[];
  const activeFiles = allFiles.filter(f => f.deletedAt == null);
  const trashedCount = allFiles.length - activeFiles.length;
  const activeFileCount = activeFiles.length;
  const starredCount = activeFiles.filter(f => f.isStarred).length;
  const weekAgo = Date.now() - WEEK_MS;
  const recentCount = activeFiles.filter(f => {
    const lastActivity = f.lastOpenedAt ?? f.updatedAt ?? f.createdAt;
    return typeof lastActivity === 'number' && lastActivity >= weekAgo;
  }).length;

  const changeView = (view: DriveView) => {
    // Igual que la barra lateral: cambiar de vista limpia filtros y carpeta.
    setCurrentFolderId(null);
    setSearchQuery('');
    setCategoryFilter('all');
    setSelectedTagFilter(null);
    setDriveView(view);
  };

  // Calculate file categories (solo archivos activos; extensiones en minúsculas)
  const mediaBytes = activeFiles
    .filter(f => getMediaKind(f) !== null)
    .reduce((acc, f) => acc + f.size, 0);

  const archiveBytes = activeFiles
    .filter(f => ['zip', 'rar', '7z', 'tar', 'gz'].includes(extensionOf(f)))
    .reduce((acc, f) => acc + f.size, 0);

  const docBytes = activeFiles
    .filter(f => ['pdf', 'doc', 'docx', 'txt', 'md', 'json', 'ts', 'js', 'html', 'css'].includes(extensionOf(f)))
    .reduce((acc, f) => acc + f.size, 0);

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="pb-4 border-b border-neutral-800">
        <h2 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
          <BarChart2 className="w-5 h-5 text-indigo-400" />
          <span>Panel de almacenamiento</span>
        </h2>
        <p className="text-xs text-neutral-400 mt-1">
          Todo se guarda gratis con webhooks de Discord; la división en partes es automática.
        </p>
      </div>

      {totalFilesCount === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border border-dashed border-neutral-800 bg-neutral-900/40">
          <p className="text-xs text-neutral-400">
            Tu unidad está vacía. Sube el primer archivo y verás cómo se reparte automáticamente entre tus servidores.
          </p>
          <button
            onClick={() => setIsUploadModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg"
          >
            <CloudUpload className="w-3.5 h-3.5" /> Subir archivos
          </button>
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Espacio usado"
          value={formatBytes(totalBytesStored)}
          detail="Sin límite fijo"
          icon={<HardDrive className="w-4 h-4 text-indigo-400" />}
        />
        <KpiCard
          label="Archivos activos"
          value={activeFileCount}
          detail={`${trashedCount} en papelera`}
          icon={<FileText className="w-4 h-4 text-sky-400" />}
        />
        <KpiCard
          label="Carpetas"
          value={folders.filter(f => !f.deletedAt).length}
          detail="Organizando tu unidad"
          icon={<Folder className="w-4 h-4 text-amber-400" />}
        />
        <KpiCard
          label="Enlaces activos"
          value={activeShareCount === null ? '—' : activeShareCount}
          detail={
            activeShareCount === null
              ? 'Desconocido (sin conexión con el servidor local)'
              : 'Compartidos desde este dispositivo'
          }
          icon={<Link2 className="w-4 h-4 text-emerald-400" />}
        />
      </div>

      {/* Secondary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <MiniKpi
          label="Favoritos"
          value={starredCount}
          icon={<Star className="w-3.5 h-3.5 text-amber-400" />}
        />
        <MiniKpi
          label="Recientes (7 días)"
          value={recentCount}
          icon={<Clock3 className="w-3.5 h-3.5 text-sky-400" />}
        />
        <MiniKpi
          label="Papelera"
          value={trashedCount}
          icon={<Trash2 className="w-3.5 h-3.5 text-rose-400" />}
        />
        <MiniKpi
          label="Partes en Discord"
          value={totalChunksStored}
          icon={<Layers className="w-3.5 h-3.5 text-purple-400" />}
        />
        <MiniKpi
          label="Servidores"
          value={servers.length}
          icon={<Server className="w-3.5 h-3.5 text-emerald-400" />}
        />
        <MiniKpi
          label="Coste"
          value="$0"
          icon={<Zap className="w-3.5 h-3.5 text-emerald-400" />}
        />
      </div>

      {/* Accesos rápidos */}
      <div className="p-4 rounded-xl bg-neutral-900 border border-neutral-800">
        <h3 className="text-sm font-semibold text-white flex items-center gap-2 mb-3">
          <Zap className="w-4 h-4 text-amber-400" />
          <span>Accesos rápidos</span>
        </h3>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => changeView('backups')}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-200 bg-neutral-800 hover:bg-neutral-700 rounded-lg border border-neutral-700"
          >
            <FolderSync className="w-3.5 h-3.5 text-cyan-400" /> Ver copias
          </button>
          <button
            onClick={() => changeView('recent')}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-200 bg-neutral-800 hover:bg-neutral-700 rounded-lg border border-neutral-700"
          >
            <Clock3 className="w-3.5 h-3.5 text-sky-400" /> Ver recientes
          </button>
          <button
            onClick={() => changeView('starred')}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-200 bg-neutral-800 hover:bg-neutral-700 rounded-lg border border-neutral-700"
          >
            <Star className="w-3.5 h-3.5 text-amber-400" /> Ver destacados
          </button>
          <button
            onClick={() => changeView('trash')}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-200 bg-neutral-800 hover:bg-neutral-700 rounded-lg border border-neutral-700"
          >
            <Trash2 className="w-3.5 h-3.5 text-rose-400" /> Ver papelera
          </button>
          <button
            onClick={() => {
              changeView('drive');
              setCategoryFilter('documents');
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-200 bg-neutral-800 hover:bg-neutral-700 rounded-lg border border-neutral-700"
          >
            <FileText className="w-3.5 h-3.5 text-indigo-400" /> Ver documentos
          </button>
        </div>
      </div>

      {/* Storage bar + Distribution by Server */}
      <div className="p-5 rounded-xl bg-neutral-900 border border-neutral-800 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-indigo-400" />
            <span>Espacio utilizado</span>
          </h3>
          <span className="text-[11px] text-neutral-500 font-mono">Sin límite fijo</span>
        </div>

        <div className="flex items-center justify-between text-xs">
          <span className="text-neutral-200 font-medium">
            {formatBytes(totalBytesStored)} usados
          </span>
          <span className="text-neutral-500 font-mono tabular-nums">
            {totalChunksStored} partes · {servers.length} servidores
          </span>
        </div>

        <div className="w-full bg-neutral-800 h-3 rounded-full overflow-hidden flex">
          {servers.map(server => {
            const serverBytes = server.channels.reduce((acc, c) => acc + (c.totalBytesStored || 0), 0);
            const visualPct = totalBytesStored > 0
              ? Math.min(100, Math.max(0, Math.round((serverBytes / totalBytesStored) * 100)))
              : 0;
            return (
              <div
                key={server.id}
                title={`${server.name}: ${formatBytes(serverBytes)}`}
                className="h-full transition-all duration-300"
                style={{ width: `${visualPct}%`, backgroundColor: server.color }}
              />
            );
          })}
        </div>
        <p className="text-[11px] text-neutral-500">
          Distribución relativa entre servidores. No hay un límite de bytes configurado, así que no mostramos un porcentaje de capacidad.
        </p>

        <div className="pt-2 border-t border-neutral-800 space-y-3">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <Server className="w-4 h-4 text-indigo-400" />
            <span>Distribución de carga por servidor</span>
          </h3>

          {servers.map(server => {
            const serverBytes = server.channels.reduce((acc, c) => acc + (c.totalBytesStored || 0), 0);
            const serverChunks = server.channels.reduce((acc, c) => acc + (c.totalChunksStored || 0), 0);
            const pct = totalBytesStored > 0 ? Math.min(100, Math.round((serverBytes / totalBytesStored) * 100)) : 0;

            return (
              <div key={server.id} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-neutral-200 font-medium flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: server.color }}
                    />
                    <span>{server.name}</span>
                  </span>
                  <span className="text-neutral-400 font-mono tabular-nums">
                    {formatBytes(serverBytes)} ({totalBytesStored > 0 ? `${pct}%` : '—'}) · {serverChunks} partes
                  </span>
                </div>

                <div className="w-full bg-neutral-800 h-2 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: server.color,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Distribution by File Category */}
      <div className="p-5 rounded-xl bg-neutral-900 border border-neutral-800 space-y-4">
        <h3 className="text-sm font-semibold text-white flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-purple-400" />
          <span>Qué ocupa más espacio</span>
        </h3>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3 bg-neutral-850 rounded-lg border border-neutral-800">
            <span className="text-[11px] text-neutral-400 block mb-1">Multimedia</span>
            <span className="text-sm font-bold text-white font-mono tabular-nums">
              {formatBytes(mediaBytes)}
            </span>
          </div>

          <div className="p-3 bg-neutral-850 rounded-lg border border-neutral-800">
            <span className="text-[11px] text-neutral-400 block mb-1">Comprimidos</span>
            <span className="text-sm font-bold text-white font-mono tabular-nums">
              {formatBytes(archiveBytes)}
            </span>
          </div>

          <div className="p-3 bg-neutral-850 rounded-lg border border-neutral-800">
            <span className="text-[11px] text-neutral-400 block mb-1">Documentos & Código</span>
            <span className="text-sm font-bold text-white font-mono tabular-nums">
              {formatBytes(docBytes)}
            </span>
          </div>

          <div className="p-3 bg-neutral-850 rounded-lg border border-neutral-800">
            <span className="text-[11px] text-neutral-400 block mb-1">Etiquetas usadas</span>
            <span className="text-sm font-bold text-indigo-400 font-mono tabular-nums">
              {allUniqueTags.length}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
