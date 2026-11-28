import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronRight,
  Download,
  Eye,
  Folder,
  FolderSync,
  Home,
  Plus,
  Search,
} from 'lucide-react';
import { useDisbox } from '../../context/DisboxContext';
import type { DisboxFile, DisboxFolder } from '../../types/disbox';
import { isBackupContentFile } from '../../utils/backupFiles';
import { formatBytes } from '../../utils/crypto';
import { FileThumbnail } from '../FileExplorer/FileThumbnail';

/**
 * Explorador exclusivo de Copias de seguridad. Los archivos copiados siguen
 * siendo DisboxFile normales (para poder descargarlos y restaurarlos), pero no
 * se muestran en Mi unidad: su única vista es ésta.
 */
export const BackupExplorer: React.FC<{ onOpenJobs: () => void }> = ({ onOpenJobs }) => {
  const {
    files,
    folders,
    backupJobs,
    setPreviewFile,
    downloadFile,
    refreshFileChunkUrls,
    setIsBackupModalOpen,
    setBackupModalMode,
  } = useDisbox();

  const [jobId, setJobId] = useState('');
  const [folderId, setFolderId] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const selectedId = jobId && backupJobs.some(job => job.id === jobId) ? jobId : backupJobs[0]?.id || '';
  const activeJob = backupJobs.find(job => job.id === selectedId) || null;
  const rootId = activeJob?.targetFolderId ?? null;

  useEffect(() => {
    setFolderId(activeJob?.targetFolderId ?? null);
    setQuery('');
  }, [activeJob?.id, activeJob?.targetFolderId]);

  const folderMap = useMemo(() => {
    const map = new Map<string, DisboxFolder>();
    for (const folder of folders) {
      if (!folder.deletedAt) map.set(folder.id, folder);
    }
    return map;
  }, [folders]);

  /** Ids del destino de la copia y de todos sus subdirectorios. */
  const scopedFolderIds = useMemo(() => {
    if (rootId === null) return null;
    const ids = new Set<string>([rootId]);
    const byParent = new Map<string | null, DisboxFolder[]>();
    for (const folder of folderMap.values()) {
      const parent = folder.parentId ?? null;
      const list = byParent.get(parent) || [];
      list.push(folder);
      byParent.set(parent, list);
    }
    const walk = (parent: string | null) => {
      for (const folder of byParent.get(parent) || []) {
        if (ids.has(folder.id)) continue;
        ids.add(folder.id);
        walk(folder.id);
      }
    };
    walk(rootId);
    return ids;
  }, [folderMap, rootId]);

  const isInScope = (file: DisboxFile) => {
    if (!isBackupContentFile(file) || file.deletedAt) return false;
    if (scopedFolderIds === null) return true;
    return file.folderId === null ? false : scopedFolderIds.has(file.folderId);
  };

  const allScopedFiles = useMemo(() => files.filter(isInScope), [files, scopedFolderIds]);

  const backupFolderIds = useMemo(() => {
    const ids = new Set<string>();
    for (const file of allScopedFiles) {
      let current = file.folderId ? folderMap.get(file.folderId) : undefined;
      while (current && !ids.has(current.id)) {
        ids.add(current.id);
        current = current.parentId ? folderMap.get(current.parentId) : undefined;
      }
    }
    return ids;
  }, [allScopedFiles, folderMap]);

  const subfolders = useMemo(() => {
    return Array.from(folderMap.values()).filter(
      folder =>
        (folder.parentId ?? null) === folderId &&
        backupFolderIds.has(folder.id) &&
        (scopedFolderIds === null || scopedFolderIds.has(folder.id))
    );
  }, [folderMap, folderId, backupFolderIds, scopedFolderIds]);

  const breadcrumb = useMemo(() => {
    const trail: DisboxFolder[] = [];
    let current = folderId ? folderMap.get(folderId) : undefined;
    const seen = new Set<string>();
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      if (rootId !== null && current.id === rootId) break;
      trail.unshift(current);
      current = current.parentId ? folderMap.get(current.parentId) : undefined;
    }
    return trail;
  }, [folderId, folderMap, rootId]);

  const visibleFiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allScopedFiles
      .filter(file => (file.folderId ?? null) === folderId)
      .filter(file => !q || file.name.toLowerCase().includes(q))
      .sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
  }, [allScopedFiles, folderId, query]);

  const versionCount = (file: DisboxFile) =>
    allScopedFiles.filter(
      other => other.name === file.name && (other.folderId ?? null) === (file.folderId ?? null)
    ).length;

  const openNewBackup = () => {
    setBackupModalMode('folder');
    setIsBackupModalOpen(true);
  };

  if (backupJobs.length === 0) {
    return (
      <div className="astra-view-enter rounded-2xl border border-dashed border-neutral-700 bg-neutral-900/40 px-6 py-14 text-center">
        <div className="astra-icon-float mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-cyan-700/40 bg-cyan-950/50 text-cyan-300">
          <FolderSync className="h-6 w-6" />
        </div>
        <h3 className="mt-4 text-base font-semibold text-white">El explorador de copias está vacío</h3>
        <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-neutral-400">
          Elige una carpeta local y un destino en Astra. Aquí aparecerán los archivos copiados,
          separados de tu unidad normal.
        </p>
        <button
          onClick={openNewBackup}
          className="astra-pressable mt-5 inline-flex items-center gap-2 rounded-lg bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500"
        >
          <Plus className="h-3.5 w-3.5" />
          Añadir carpeta
        </button>
      </div>
    );
  }

  return (
    <div className="astra-view-enter space-y-4">
      <section className="rounded-2xl border border-cyan-900/40 bg-neutral-900/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-[11px] text-neutral-400">
            <FolderSync className="h-3.5 w-3.5 text-cyan-400" />
            Copia
            <select
              value={selectedId}
              onChange={event => setJobId(event.target.value)}
              aria-label="Copia que explorar"
              className="astra-soft-focus rounded-lg border border-neutral-700 bg-neutral-950 px-2 py-1 text-xs text-neutral-200 transition-colors"
            >
              {backupJobs.map(job => (
                <option key={job.id} value={job.id}>
                  {job.name}
                </option>
              ))}
            </select>
          </label>
          <button
            onClick={onOpenJobs}
            className="astra-pressable rounded-lg border border-neutral-700 px-3 py-1.5 text-[11px] font-medium text-neutral-300 hover:bg-neutral-800 hover:text-white"
          >
            Gestionar copias
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <button
            onClick={() => setFolderId(rootId)}
            className={`flex items-center gap-1.5 rounded-lg px-2 py-1 transition-colors ${
              folderId === rootId
                ? 'bg-cyan-950/60 font-medium text-cyan-200'
                : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
            }`}
          >
            <Home className="h-3.5 w-3.5" />
            {activeJob?.targetFolderName || 'Mi unidad (raíz)'}
          </button>
          {breadcrumb.map(folder => (
            <React.Fragment key={folder.id}>
              <ChevronRight className="h-3.5 w-3.5 text-neutral-600" />
              <button
                onClick={() => setFolderId(folder.id)}
                className={`rounded-lg px-2 py-1 transition-colors ${
                  folder.id === folderId
                    ? 'bg-cyan-950/60 font-medium text-cyan-200'
                    : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
                }`}
              >
                {folder.name}
              </button>
            </React.Fragment>
          ))}
          <span className="ml-auto text-[11px] tabular-nums text-neutral-500">
            {allScopedFiles.length} archivos copiados
          </span>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-500" />
          <input
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="Buscar en esta copia…"
            aria-label="Buscar en la copia"
            className="astra-soft-focus w-full rounded-lg border border-neutral-800 bg-neutral-900 py-1.5 pl-9 pr-3 text-xs text-neutral-100 placeholder-neutral-500 transition-shadow focus:outline-none"
          />
        </div>
        <p className="text-[11px] text-neutral-500">
          Los archivos copiados no aparecen en Mi unidad.
        </p>
      </div>

      {subfolders.length > 0 && (
        <div className="astra-stagger grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {subfolders.map(folder => (
            <button
              key={folder.id}
              onClick={() => setFolderId(folder.id)}
              className="astra-file-card group flex items-center gap-2.5 rounded-xl border border-neutral-800 bg-neutral-900 px-3 py-2.5 text-left"
            >
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white transition-transform duration-300 group-hover:scale-110"
                style={{ backgroundColor: folder.color || '#6366F1' }}
              >
                <Folder className="h-4 w-4 fill-white/20" />
              </span>
              <span className="min-w-0 truncate text-xs font-medium text-neutral-200">{folder.name}</span>
            </button>
          ))}
        </div>
      )}

      {visibleFiles.length > 0 ? (
        <div className="overflow-x-auto rounded-xl border border-neutral-800 bg-neutral-900">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead className="border-b border-neutral-800 bg-neutral-950/60 font-semibold text-neutral-400">
              <tr>
                <th className="px-4 py-2.5">Archivo copiado</th>
                <th className="px-3 py-2.5 text-right">Tamaño</th>
                <th className="px-3 py-2.5 text-right">Copiado</th>
                <th className="px-4 py-2.5 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="astra-stagger divide-y divide-neutral-800/60">
              {visibleFiles.map(file => {
                const versions = versionCount(file);
                return (
                  <tr key={file.id} className="transition-colors hover:bg-neutral-850">
                    <td className="px-4 py-2.5">
                      <button
                        onClick={() => setPreviewFile(file)}
                        className="flex max-w-md items-center gap-2.5 text-left"
                        title={`Ver ${file.name}`}
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-neutral-700/60 bg-neutral-800/70">
                          <FileThumbnail
                            file={file}
                            refreshFileChunkUrls={refreshFileChunkUrls}
                            iconClassName="h-4 w-4 text-indigo-400"
                            imgClassName="astra-thumb-zoom object-cover"
                          />
                        </span>
                        <span className="truncate font-medium text-neutral-200 hover:text-white">
                          {file.name}
                        </span>
                        {versions > 1 && (
                          <span className="shrink-0 rounded-md border border-cyan-800/50 bg-cyan-950/40 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
                            v{versions}
                          </span>
                        )}
                      </button>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-neutral-300">
                      {formatBytes(file.size)}
                    </td>
                    <td className="px-3 py-2.5 text-right text-neutral-500">
                      {new Date(file.updatedAt || file.createdAt).toLocaleDateString('es-ES', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex justify-end gap-1.5">
                        <button
                          onClick={() => setPreviewFile(file)}
                          className="astra-pressable rounded-lg border border-neutral-700 p-1.5 text-neutral-400 hover:bg-neutral-800 hover:text-white"
                          title="Ver archivo"
                          aria-label={`Ver ${file.name}`}
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => void downloadFile(file)}
                          className="astra-pressable rounded-lg border border-neutral-700 p-1.5 text-neutral-400 hover:bg-neutral-800 hover:text-white"
                          title="Descargar archivo"
                          aria-label={`Descargar ${file.name}`}
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-neutral-800 bg-neutral-900/30 px-4 py-10 text-center">
          <p className="text-sm font-medium text-neutral-300">
            {query.trim() ? 'No hay archivos con ese nombre' : 'Esta carpeta no tiene archivos copiados'}
          </p>
          <p className="mx-auto mt-1 max-w-sm text-[11px] leading-relaxed text-neutral-500">
            {query.trim()
              ? 'Prueba con otro texto o limpia la búsqueda.'
              : 'Cuando la copia se ejecute, los archivos aparecerán aquí sin mezclarse con tu unidad.'}
          </p>
        </div>
      )}
    </div>
  );
};
