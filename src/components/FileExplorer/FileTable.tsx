import React, { useState } from 'react';
import {
  Download,
  Eye,
  Network,
  Share2,
  Trash2,
  Tag,
  Plus,
  X,
  FolderInput,
  Star,
  RotateCcw,
} from 'lucide-react';
import { DisboxFile } from '../../types/disbox';
import { formatBytes, formatDate } from '../../utils/crypto';
import { getFileCategoryIcon } from '../../utils/fileIcons';
import { extensionOf } from '../../utils/mediaTypes';
import { formatTagLabel, getUserTags } from '../../utils/tags';
import { useDisbox } from '../../context/DisboxContext';

export const FileTable: React.FC<{
  files: DisboxFile[];
  variant?: 'list' | 'detailed';
}> = ({ files, variant = 'detailed' }) => {
  const {
    downloadFile,
    setPreviewFile,
    setChunkMapFile,
    setShareFile,
    setMovingFile,
    requestConfirm,
    addTagToFile,
    removeTagFromFile,
    selectedTagFilter,
    setSelectedTagFilter,
    selectedFileIds,
    setSelectedFileIds,
    driveView,
    toggleStar,
    trashFile,
    restoreFile,
    deleteFileForever,
  } = useDisbox();

  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [addingTagFileId, setAddingTagFileId] = useState<string | null>(null);
  const [newTagInput, setNewTagInput] = useState('');

  const isTrash = driveView === 'trash';
  const isDetailed = variant === 'detailed';

  const typeLabel = (file: DisboxFile) =>
    (extensionOf(file) || String(file.mimeType || '').split('/').pop() || 'archivo').toUpperCase();

  const originLabel = (file: DisboxFile) =>
    file.origin === 'doc' ? 'Documento' : file.origin === 'sheet' ? 'Hoja' : 'Subida';

  const statusFor = (file: DisboxFile) => {
    if (isTrash) return { label: 'Papelera', className: 'text-red-300 bg-red-950/30 border-red-800/50' };
    if (file.isStarred) return { label: 'Destacado', className: 'text-amber-300 bg-amber-950/30 border-amber-800/50' };
    if (file.isEncrypted) return { label: 'Cifrado (metadatos)', className: 'text-purple-300 bg-purple-950/30 border-purple-800/50' };
    return { label: 'Activo', className: 'text-emerald-300 bg-emerald-950/30 border-emerald-800/50' };
  };

  const handleDownload = async (file: DisboxFile, e: React.MouseEvent) => {
    e.stopPropagation();
    setDownloadingId(file.id);
    try {
      await downloadFile(file);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleTrash = (file: DisboxFile, e: React.MouseEvent) => {
    e.stopPropagation();
    requestConfirm({
      title: `¿Mover "${file.name}" a la papelera?`,
      message: 'Se moverá a la papelera. Podrás restaurarlo desde allí.',
      confirmText: 'Mover a papelera',
      isDestructive: true,
      onConfirm: () => {
        trashFile(file.id);
      },
    });
  };

  const handleDeleteForever = (file: DisboxFile, e: React.MouseEvent) => {
    e.stopPropagation();
    requestConfirm({
      title: `¿Eliminar "${file.name}" definitivamente?`,
      message: `Se eliminará el archivo y sus ${file.chunks.length} ${file.chunks.length === 1 ? 'parte' : 'partes'} en Discord. No se puede deshacer.`,
      confirmText: 'Eliminar definitivamente',
      isDestructive: true,
      onConfirm: () => {
        deleteFileForever(file.id);
      },
    });
  };

  const handleRestore = (file: DisboxFile, e: React.MouseEvent) => {
    e.stopPropagation();
    restoreFile(file.id);
  };

  const handleToggleStar = (file: DisboxFile, e: React.MouseEvent) => {
    e.stopPropagation();
    toggleStar(file.id);
  };

  const handleAddTagSubmit = (fileId: string, e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (newTagInput.trim()) {
      addTagToFile(fileId, newTagInput.trim());
      setNewTagInput('');
      setAddingTagFileId(null);
    }
  };

  return (
    <div className="overflow-x-auto rounded-xl border border-neutral-800 bg-neutral-900">
      <table data-tour="files" className={`w-full text-left text-xs ${isDetailed ? 'min-w-[980px]' : 'min-w-[640px]'}`}>
        <thead className="bg-neutral-950/60 text-neutral-400 font-semibold border-b border-neutral-800 select-none">
          <tr>
            <th className="py-3 px-4 w-10">
              <input
                type="checkbox"
                checked={selectedFileIds.length > 0 && selectedFileIds.length === files.length}
                onChange={(e) => {
                  if (e.target.checked) {
                    setSelectedFileIds(files.map(f => f.id));
                  } else {
                    setSelectedFileIds([]);
                  }
                }}
                className="accent-indigo-600 cursor-pointer"
              />
            </th>
            <th className="py-3 px-4">Nombre del Archivo</th>
            {isDetailed && <th className="py-3 px-3">Tipo</th>}
            <th className="py-3 px-3 text-right">Tamaño</th>
            {isDetailed && <th className="py-3 px-3 text-center">Partes</th>}
            {isDetailed && <th className="py-3 px-3">Servidor / Canal</th>}
            {isDetailed && <th className="py-3 px-3">Etiquetas</th>}
            <th className="py-3 px-3 text-right">{isDetailed ? 'Creado' : 'Fecha'}</th>
            {isDetailed && <th className="py-3 px-3 text-right">Último acceso</th>}
            {isDetailed && <th className="py-3 px-3 text-center">Estado</th>}
            <th className="py-3 px-4 text-right">Acciones</th>
          </tr>
        </thead>
        <tbody className="astra-stagger divide-y divide-neutral-800/60">
          {files.map(file => {
            const uniqueServers = Array.from(new Set(file.chunks.map(c => c.serverName))).join(', ');
            const status = statusFor(file);
            const hashPreview = file.chunks
              .slice(0, 3)
              .map(c => c.hashSha256.slice(0, 12))
              .join('\n');

            return (
              <tr
                key={file.id}
                data-context-file-id={file.id}
                onClick={() => {
                  // UX-35: la papelera sólo ofrece Restaurar / Eliminar definitivamente.
                  if (!file.deletedAt) setPreviewFile(file);
                }}
                title={`${file.name} · ${formatBytes(file.size)} · ${file.chunks.length} ${file.chunks.length === 1 ? 'parte' : 'partes'}`}
                className={`hover:bg-neutral-850 transition-colors group ${file.deletedAt ? '' : 'cursor-pointer'}`}
              >
                {/* Selection Checkbox: el clic no debe abrir la previsualización */}
                <td className="py-3 px-4" onClick={e => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    checked={selectedFileIds.includes(file.id)}
                    onClick={e => e.stopPropagation()}
                    onChange={(e) => {
                      e.stopPropagation();
                      if (e.target.checked) {
                        setSelectedFileIds([...selectedFileIds, file.id]);
                      } else {
                        setSelectedFileIds(selectedFileIds.filter(id => id !== file.id));
                      }
                    }}
                    className="accent-indigo-600 cursor-pointer"
                    aria-label={`Seleccionar ${file.name}`}
                  />
                </td>
                {/* Name & Icon */}
                <td className="py-3 px-4">
                  <div className="flex items-center gap-2.5 max-w-xs md:max-w-sm truncate">
                    <div className="shrink-0">
                      {getFileCategoryIcon(file.mimeType, file.extension)}
                    </div>
                    <span className="font-medium text-neutral-200 group-hover:text-white truncate">
                      {file.name}
                    </span>
                    {file.isStarred && !isTrash && (
                      <Star className="w-3 h-3 text-amber-400 shrink-0" fill="currentColor" />
                    )}
                  </div>
                </td>

                {/* Type */}
                {isDetailed && (
                  <td className="py-3 px-3">
                    <span className="inline-flex items-center rounded-md bg-neutral-800/70 border border-neutral-700/60 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-neutral-300">
                      {typeLabel(file)}
                    </span>
                    <span className="ml-1.5 text-[10px] text-neutral-500">{originLabel(file)}</span>
                  </td>
                )}

                {/* Size */}
                <td className="py-3 px-3 text-right tabular-nums font-mono text-neutral-300 font-medium">
                  {formatBytes(file.size)}
                </td>

                {/* Chunks */}
                {isDetailed && (
                  <td
                    className="py-3 px-3 text-center tabular-nums font-mono text-neutral-400"
                    title={hashPreview || undefined}
                  >
                    {file.chunks.length} {file.chunks.length === 1 ? 'parte' : 'partes'}
                  </td>
                )}

                {/* Discord Servers */}
                {isDetailed && (
                  <td className="py-3 px-3 text-neutral-400 truncate max-w-[180px]" title={uniqueServers}>
                    {uniqueServers}
                  </td>
                )}

                {/* Tags Column */}
                {isDetailed && (
                <td className="py-3 px-3" onClick={e => e.stopPropagation()}>
                  <div className="flex flex-wrap items-center gap-1">
                    {getUserTags(file.tags).map((t, idx) => (
                      <span
                        key={idx}
                        className="inline-flex max-w-[130px] items-center gap-1 px-1.5 py-0.5 rounded bg-neutral-800 text-[10px] text-neutral-300 border border-neutral-700/60"
                      >
                        <span
                          onClick={() => setSelectedTagFilter(selectedTagFilter === t ? null : t)}
                          title={`#${t}`}
                          className="truncate cursor-pointer hover:text-white"
                        >
                          #{formatTagLabel(t, 16)}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeTagFromFile(file.id, t)}
                          className="text-neutral-500 hover:text-red-400"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      </span>
                    ))}

                    {addingTagFileId === file.id ? (
                      <form onSubmit={e => handleAddTagSubmit(file.id, e)} className="inline-flex">
                        <input
                          type="text"
                          autoFocus
                          maxLength={40}
                          placeholder="tag..."
                          value={newTagInput}
                          onChange={e => setNewTagInput(e.target.value)}
                          onBlur={() => {
                            if (!newTagInput.trim()) setAddingTagFileId(null);
                          }}
                          className="w-16 text-[10px] bg-neutral-950 border border-indigo-500 rounded px-1 text-white focus:outline-none"
                        />
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setAddingTagFileId(file.id);
                          setNewTagInput('');
                        }}
                        className="text-[10px] text-neutral-500 hover:text-indigo-400 px-1 py-0.5 rounded border border-dashed border-neutral-700"
                        title="Añadir etiqueta"
                      >
                        <Plus className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>
                </td>
                )}

                {/* Date */}
                <td className="py-3 px-3 text-right tabular-nums font-mono text-neutral-400">
                  {formatDate(file.createdAt)}
                </td>

                {/* Last opened */}
                {isDetailed && (
                  <td className="py-3 px-3 text-right tabular-nums font-mono text-neutral-400">
                    {file.lastOpenedAt ? formatDate(file.lastOpenedAt, true) : '—'}
                  </td>
                )}

                {/* Status */}
                {isDetailed && (
                  <td className="py-3 px-3 text-center">
                    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold ${status.className}`}>
                      {status.label}
                    </span>
                  </td>
                )}

                {/* Actions */}
                <td className="py-3 px-4 text-right">
                  <div className="flex items-center justify-end gap-1" onClick={e => e.stopPropagation()}>
                    {isTrash ? (
                      <>
                        <button
                          onClick={e => handleRestore(file, e)}
                          className="p-1.5 text-neutral-400 hover:text-emerald-400 hover:bg-neutral-800 rounded transition-colors"
                          aria-label="Restaurar"
                          title="Restaurar"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={e => handleDeleteForever(file, e)}
                          className="p-1.5 ml-1 text-red-400/80 hover:text-red-400 hover:bg-red-950/30 border-l border-neutral-800 rounded transition-colors"
                          aria-label="Eliminar definitivamente"
                          title="Eliminar definitivamente"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={e => handleToggleStar(file, e)}
                          className={`p-1.5 rounded transition-colors ${
                            file.isStarred
                              ? 'text-amber-400 hover:bg-neutral-800'
                              : 'text-neutral-500 hover:text-amber-300 hover:bg-neutral-800'
                          }`}
                          aria-label={file.isStarred ? 'Quitar de destacados' : 'Añadir a destacados'}
                          title={file.isStarred ? 'Quitar de destacados' : 'Añadir a destacados'}
                        >
                          <Star className="w-3.5 h-3.5" fill={file.isStarred ? 'currentColor' : 'none'} />
                        </button>

                        {/* UX-35: en papelera tampoco se ofrece «Previsualizar». */}
                        {!file.deletedAt && (
                          <button
                            onClick={() => setPreviewFile(file)}
                            className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded transition-colors"
                            aria-label="Previsualizar"
                            title="Previsualizar"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {isDetailed && (
                          <>
                            <button
                              onClick={() => setChunkMapFile(file)}
                              className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded transition-colors"
                              aria-label="Ver partes en Discord"
                              title="Ver partes en Discord"
                            >
                              <Network className="w-3.5 h-3.5 text-emerald-400" />
                            </button>

                            <button
                              onClick={() => setShareFile(file)}
                              className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded transition-colors"
                              aria-label="Compartir"
                              title="Compartir"
                            >
                              <Share2 className="w-3.5 h-3.5 text-cyan-400" />
                            </button>

                            <button
                              onClick={() => setMovingFile(file)}
                              className="p-1.5 text-neutral-400 hover:text-amber-400 hover:bg-neutral-800 rounded transition-colors"
                              aria-label="Mover a carpeta"
                              title="Mover a carpeta"
                            >
                              <FolderInput className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}

                        <button
                          onClick={e => handleDownload(file, e)}
                          disabled={downloadingId === file.id}
                          className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded transition-colors"
                          aria-label="Descargar"
                          title="Descargar"
                        >
                          <Download className="w-3.5 h-3.5 text-indigo-400" />
                        </button>

                        <button
                          onClick={e => handleTrash(file, e)}
                          className="p-1.5 ml-1 text-red-400/80 hover:text-red-400 hover:bg-red-950/30 border-l border-neutral-800 rounded transition-colors"
                          aria-label="Mover a papelera"
                          title="Mover a papelera"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
