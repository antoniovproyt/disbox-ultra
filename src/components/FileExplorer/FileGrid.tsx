import React, { useState } from 'react';
import {
  Download,
  Eye,
  Network,
  Share2,
  Trash2,
  MoreVertical,
  Tag,
  Plus,
  X,
  FolderInput,
  Star,
  RotateCcw,
} from 'lucide-react';
import { DisboxFile } from '../../types/disbox';
import { formatBytes } from '../../utils/crypto';
import { formatTagLabel, getUserTags } from '../../utils/tags';
import { useDisbox } from '../../context/DisboxContext';
import { FileThumbnail } from './FileThumbnail';

export const FileGrid: React.FC<{
  files: DisboxFile[];
}> = ({ files }) => {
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
    driveView,
    toggleStar,
    trashFile,
    restoreFile,
    deleteFileForever,
    refreshFileChunkUrls,
  } = useDisbox();

  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [addingTagFileId, setAddingTagFileId] = useState<string | null>(null);
  const [newTagInput, setNewTagInput] = useState('');

  const isTrash = driveView === 'trash';

  const handleDownload = async (file: DisboxFile, e: React.MouseEvent) => {
    e.stopPropagation();
    setDownloadingId(file.id);
    try {
      await downloadFile(file);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleTrashPrompt = (file: DisboxFile, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setActiveMenuId(null);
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

  const handleDeleteForeverPrompt = (file: DisboxFile, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setActiveMenuId(null);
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

  const handleRestore = (file: DisboxFile, e?: React.MouseEvent) => {
    e?.stopPropagation();
    restoreFile(file.id);
    setActiveMenuId(null);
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
    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
      {files.map(file => {
        const isMenuOpen = activeMenuId === file.id;
        const serverNames = Array.from(new Set(file.chunks.map(c => c.serverName))).join(', ');
        const dateStr = new Date(file.createdAt).toLocaleDateString('es-ES', {
          day: '2-digit',
          month: 'short',
        });

        return (
          <div
            key={file.id}
            data-context-file-id={file.id}
            onClick={() => {
              // UX-35: en papelera el clic no abre preview.
              if (!file.deletedAt) setPreviewFile(file);
            }}
            className={`astra-file-card group relative bg-neutral-900 hover:bg-neutral-850 border border-neutral-800 hover:border-neutral-700 rounded-xl p-4 transition-all duration-150 flex flex-col justify-between ${
              file.deletedAt ? '' : 'cursor-pointer'
            }`}
          >
            {/* Top row: Icon + Format tag + Quick options */}
            <div>
              <div className="flex items-start justify-between gap-2 mb-3">
                <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-neutral-700/50 bg-neutral-800/90">
                  <FileThumbnail
                    file={file}
                    refreshFileChunkUrls={refreshFileChunkUrls}
                    iconClassName="h-6 w-6"
                  />
                  {file.isStarred && !isTrash && (
                    <Star
                      className="absolute -top-1.5 -right-1.5 w-3.5 h-3.5 text-amber-400 drop-shadow"
                      fill="currentColor"
                    />
                  )}
                </div>

                <div className="flex items-center gap-1">
                  {!isTrash && (
                    <button
                      onClick={e => handleToggleStar(file, e)}
                      className={`p-1 rounded-md transition-colors ${
                        file.isStarred
                          ? 'text-amber-400 hover:bg-neutral-800'
                          : 'text-neutral-500 hover:text-amber-300 hover:bg-neutral-800'
                      }`}
                      title={file.isStarred ? 'Quitar de destacados' : 'Añadir a destacados'}
                    >
                      <Star className="w-4 h-4" fill={file.isStarred ? 'currentColor' : 'none'} />
                    </button>
                  )}

                  <div className="relative">
                    <button
                      onClick={e => {
                        e.stopPropagation();
                        setActiveMenuId(isMenuOpen ? null : file.id);
                      }}
                      className="p-1 text-neutral-400 hover:text-white rounded-md transition-colors"
                      title="Opciones"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>

                    {isMenuOpen && (
                      <div
                        onClick={e => e.stopPropagation()}
                        className="absolute right-0 top-full mt-1 w-48 bg-neutral-900 border border-neutral-700 rounded-lg shadow-2xl z-30 py-1 text-xs"
                      >
                        {isTrash ? (
                          <>
                            <button
                              onClick={e => handleRestore(file, e)}
                              className="w-full px-3 py-1.5 text-left text-neutral-300 hover:text-white hover:bg-neutral-800 flex items-center gap-2"
                            >
                              <RotateCcw className="w-3.5 h-3.5 text-emerald-400" />
                              <span>Restaurar</span>
                            </button>
                            <div className="my-1 border-t border-neutral-800" />
                            <button
                              onClick={e => handleDeleteForeverPrompt(file, e)}
                              className="w-full px-3 py-1.5 text-left text-red-400 hover:bg-red-500/10 flex items-center gap-2"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Eliminar definitivamente</span>
                            </button>
                          </>
                        ) : (
                          <>
                            {/* UX-35: defensa extra; esta rama ya excluye la papelera. */}
                            {!file.deletedAt && (
                              <button
                                onClick={() => {
                                  setPreviewFile(file);
                                  setActiveMenuId(null);
                                }}
                                className="w-full px-3 py-1.5 text-left text-neutral-300 hover:text-white hover:bg-neutral-800 flex items-center gap-2"
                              >
                                <Eye className="w-3.5 h-3.5 text-indigo-400" />
                                <span>Previsualizar</span>
                              </button>
                            )}
                            <button
                              onClick={() => {
                                setChunkMapFile(file);
                                setActiveMenuId(null);
                              }}
                              className="w-full px-3 py-1.5 text-left text-neutral-300 hover:text-white hover:bg-neutral-800 flex items-center gap-2"
                            >
                              <Network className="w-3.5 h-3.5 text-emerald-400" />
                              <span>Ver partes en Discord</span>
                            </button>
                            <button
                              onClick={() => {
                                setShareFile(file);
                                setActiveMenuId(null);
                              }}
                              className="w-full px-3 py-1.5 text-left text-neutral-300 hover:text-white hover:bg-neutral-800 flex items-center gap-2"
                            >
                              <Share2 className="w-3.5 h-3.5 text-cyan-400" />
                              <span>Compartir</span>
                            </button>
                            <button
                              onClick={() => {
                                setMovingFile(file);
                                setActiveMenuId(null);
                              }}
                              className="w-full px-3 py-1.5 text-left text-neutral-300 hover:text-white hover:bg-neutral-800 flex items-center gap-2"
                            >
                              <FolderInput className="w-3.5 h-3.5 text-amber-400" />
                              <span>Mover a carpeta...</span>
                            </button>
                            <div className="my-1 border-t border-neutral-800" />
                            <button
                              onClick={e => handleTrashPrompt(file, e)}
                              className="w-full px-3 py-1.5 text-left text-red-400 hover:bg-red-500/10 flex items-center gap-2"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Mover a papelera</span>
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* File Title */}
              <h4
                className="text-sm font-semibold text-neutral-200 group-hover:text-white truncate mb-1"
                title={file.name}
              >
                {file.name}
              </h4>

              {/* Clean Metadata */}
              <div className="flex items-center gap-1.5 text-xs text-neutral-400 mb-2.5">
                <span className="tabular-nums font-mono text-neutral-300 font-medium">
                  {formatBytes(file.size)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums font-mono">
                  {file.chunks.length} {file.chunks.length === 1 ? 'parte' : 'partes'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{dateStr}</span>
              </div>

              {/* Tags Section */}
              <div
                className="flex flex-wrap items-center gap-1 mb-3 text-[11px]"
                onClick={e => e.stopPropagation()}
              >
                {getUserTags(file.tags).map((t, idx) => (
                  <span
                    key={idx}
                    className="inline-flex max-w-[130px] items-center gap-1 px-1.5 py-0.5 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-300 border border-neutral-700/60 transition-colors"
                  >
                    <span
                      onClick={() => setSelectedTagFilter(selectedTagFilter === t ? null : t)}
                      title={`#${t}`}
                      className="truncate cursor-pointer"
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
                      placeholder="etiqueta..."
                      value={newTagInput}
                      onChange={e => setNewTagInput(e.target.value)}
                      onBlur={() => {
                        if (!newTagInput.trim()) setAddingTagFileId(null);
                      }}
                      className="w-20 text-[10px] bg-neutral-950 border border-indigo-500 rounded px-1.5 py-0.5 text-white focus:outline-none"
                    />
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setAddingTagFileId(file.id);
                      setNewTagInput('');
                    }}
                    className="inline-flex items-center gap-0.5 text-[10px] text-neutral-500 hover:text-indigo-400 px-1 py-0.5 rounded border border-dashed border-neutral-700 transition-colors"
                    title="Añadir etiqueta"
                  >
                    <Plus className="w-2.5 h-2.5" />
                    <span>Etiqueta</span>
                  </button>
                )}
              </div>
            </div>

            {/* Server Destination & Quick Actions */}
            <div className="pt-3 border-t border-neutral-800/80 flex items-center justify-between text-xs">
              <span className="text-neutral-400 truncate max-w-[130px]" title={serverNames}>
                En: {serverNames}
              </span>

              <div className="flex items-center gap-1">
                {isTrash ? (
                  <>
                    <button
                      onClick={e => handleRestore(file, e)}
                      className="flex items-center gap-1 px-2 py-1 text-xs font-medium text-neutral-300 hover:text-emerald-400 bg-neutral-800 hover:bg-neutral-700 rounded-md transition-colors"
                      title="Restaurar"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Restaurar</span>
                    </button>

                    <button
                      onClick={e => handleDeleteForeverPrompt(file, e)}
                      className="p-1.5 text-red-400/80 hover:text-red-400 hover:bg-red-950/30 rounded-md transition-colors"
                      title="Eliminar definitivamente"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      onClick={e => {
                        e.stopPropagation();
                        setChunkMapFile(file);
                      }}
                      className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded-md transition-colors"
                      title="Ver partes en Discord"
                    >
                      <Network className="w-3.5 h-3.5" />
                    </button>

                    <button
                      onClick={e => handleDownload(file, e)}
                      disabled={downloadingId === file.id}
                      className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-neutral-800 hover:bg-indigo-600 rounded-md transition-colors"
                      title="Descargar"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{downloadingId === file.id ? '...' : 'Descargar'}</span>
                    </button>

                    <button
                      onClick={e => handleTrashPrompt(file, e)}
                      className="p-1.5 text-neutral-500 hover:text-red-400 hover:bg-neutral-800 rounded-md transition-colors"
                      title="Mover a papelera"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
