import React, { useEffect, useState } from 'react';
import {
  Download,
  Eye,
  FolderInput,
  Play,
  Share2,
  Star,
} from 'lucide-react';
import { DisboxFile } from '../../types/disbox';
import { formatBytes } from '../../utils/crypto';
import { getMediaKind } from '../../utils/mediaTypes';
import { formatTagLabel, getUserTags } from '../../utils/tags';
import { useDisbox } from '../../context/DisboxContext';
import { FileThumbnail } from './FileThumbnail';

const TEXT_EXTENSIONS = ['md', 'txt', 'csv', 'json', 'js', 'ts', 'tsx', 'jsx', 'html', 'css'];

export const ContentView: React.FC<{ files: DisboxFile[] }> = ({ files }) => {
  const {
    setPreviewFile,
    setShareFile,
    setMovingFile,
    setNowPlaying,
    refreshFileChunkUrls,
    readTextFile,
    downloadFile,
    driveView,
  } = useDisbox();

  const [selectedId, setSelectedId] = useState<string | null>(files[0]?.id ?? null);
  const [text, setText] = useState<string | null>(null);
  const [loadingText, setLoadingText] = useState(false);

  useEffect(() => {
    if (!files.some(f => f.id === selectedId)) {
      setSelectedId(files[0]?.id ?? null);
    }
  }, [files, selectedId]);

  const selected = files.find(f => f.id === selectedId) ?? files[0] ?? null;
  const kind = selected ? getMediaKind(selected) : null;
  const isText =
    !!selected && TEXT_EXTENSIONS.includes(selected.extension?.toLowerCase()) && selected.size < 1024 * 1024;

  useEffect(() => {
    let active = true;
    setText(null);
    if (!selected || !isText) return;

    setLoadingText(true);
    readTextFile(selected)
      .then(content => {
        if (active) setText(content.slice(0, 4000));
      })
      .catch(() => {
        if (active) setText(null);
      })
      .finally(() => {
        if (active) setLoadingText(false);
      });

    return () => { active = false; };
  }, [selected, isText, readTextFile]);

  if (!selected) return null;

  const date = new Date(selected.createdAt).toLocaleString('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const inTrash = !!selected.deletedAt || driveView === 'trash';

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(220px,300px)_minmax(0,1fr)]">
      <div className="max-h-[70vh] overflow-y-auto rounded-xl border border-neutral-800 bg-neutral-900/60 p-1.5">
        {files.map(file => {
          const active = file.id === selected.id;
          return (
            <button
              key={file.id}
              type="button"
              data-context-file-id={file.id}
              onClick={() => setSelectedId(file.id)}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                active
                  ? 'bg-indigo-600/20 text-white ring-1 ring-indigo-500/30'
                  : 'text-neutral-400 hover:bg-neutral-800/70 hover:text-neutral-200'
              }`}
            >
              <div className="h-9 w-9 shrink-0 rounded-lg border border-neutral-700/50 bg-neutral-800/80 p-1.5">
                <FileThumbnail
                  file={file}
                  refreshFileChunkUrls={refreshFileChunkUrls}
                  iconClassName="h-full w-full"
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium">{file.name}</p>
                <p className="truncate text-[10px] text-neutral-500">{formatBytes(file.size)}</p>
              </div>
              {file.isStarred && !inTrash && <Star className="h-3.5 w-3.5 shrink-0 text-amber-400" fill="currentColor" />}
            </button>
          );
        })}
      </div>

      <div className="min-w-0 rounded-xl border border-neutral-800 bg-neutral-900/60">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-neutral-800 p-4">
          <div className="min-w-0">
            <h4 className="truncate text-base font-semibold text-neutral-100">{selected.name}</h4>
            <p className="mt-1 text-xs text-neutral-500">
              {formatBytes(selected.size)} · {selected.chunks.length}{' '}
              {selected.chunks.length === 1 ? 'parte' : 'partes'} · {date}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {/* UX-34: en papelera sólo Restaurar / Eliminar definitivamente. */}
            {!inTrash && (
              <button
                onClick={() => setPreviewFile(selected)}
                className="flex items-center gap-1.5 rounded-lg bg-neutral-800 px-2.5 py-1.5 text-xs font-medium text-neutral-200 transition-colors hover:bg-indigo-600 hover:text-white"
              >
                <Eye className="h-3.5 w-3.5" /> Ver
              </button>
            )}
            {!inTrash && (kind === 'audio' || kind === 'video') && (
              <button
                onClick={() => setNowPlaying(selected)}
                className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-indigo-500"
              >
                <Play className="h-3.5 w-3.5" /> Reproducir
              </button>
            )}
            {!inTrash && (
              <>
                <button
                  onClick={() => setShareFile(selected)}
                  className="rounded-lg p-1.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-white"
                  title="Compartir"
                >
                  <Share2 className="h-4 w-4" />
                </button>
                <button
                  onClick={() => setMovingFile(selected)}
                  className="rounded-lg p-1.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-white"
                  title="Mover a carpeta"
                >
                  <FolderInput className="h-4 w-4" />
                </button>
              </>
            )}
            {!inTrash && (
              <button
                onClick={() => void downloadFile(selected)}
                className="rounded-lg p-1.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-white"
                title="Descargar"
              >
                <Download className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <div className="flex min-h-[320px] items-center justify-center p-4">
          {kind === 'image' ? (
            <div className="flex h-72 w-full items-center justify-center rounded-xl border border-neutral-800 bg-neutral-950/60 p-4">
              <FileThumbnail
                file={selected}
                refreshFileChunkUrls={refreshFileChunkUrls}
                iconClassName="h-20 w-20"
                imgClassName="rounded-lg object-contain"
              />
            </div>
          ) : isText ? (
            <div className="w-full">
              {loadingText ? (
                <p className="text-xs text-neutral-500">Leyendo contenido…</p>
              ) : text ? (
                <pre className="max-h-80 w-full overflow-auto whitespace-pre-wrap rounded-xl border border-neutral-800 bg-neutral-950/70 p-4 font-mono text-xs leading-relaxed text-neutral-300">
                  {text}
                  {text.length >= 4000 ? '\n\n… contenido truncado en esta vista.' : ''}
                </pre>
              ) : (
                <div className="flex h-40 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-neutral-800 text-xs text-neutral-500">
                  <p>No se pudo leer el contenido en esta vista.</p>
                  {!inTrash && (
                    <button onClick={() => setPreviewFile(selected)} className="text-indigo-400 hover:underline">
                      Abrir previsualización
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-4 text-center">
              <div className="flex h-32 w-32 items-center justify-center rounded-2xl border border-neutral-800 bg-neutral-950/60">
                <FileThumbnail
                  file={selected}
                  refreshFileChunkUrls={refreshFileChunkUrls}
                  iconClassName="h-20 w-20"
                />
              </div>
              <div>
                <p className="text-sm font-medium text-neutral-300">
                  {kind === 'video' || kind === 'audio'
                    ? 'Archivo multimedia listo para reproducir'
                    : 'Vista de contenido'}
                </p>
                <p className="mt-1 max-w-md text-xs text-neutral-500">
                  Abre la previsualización para ver los detalles completos, etiquetas y partes en Discord.
                </p>
              </div>
            </div>
          )}
        </div>

        {getUserTags(selected.tags).length > 0 && (
          <div className="flex flex-wrap gap-1.5 border-t border-neutral-800 p-4">
            {getUserTags(selected.tags).map((tag, i) => (
              <span
                key={i}
                title={`#${tag}`}
                className="max-w-[160px] truncate rounded bg-neutral-800 px-2 py-0.5 text-[11px] text-neutral-300"
              >
                #{formatTagLabel(tag, 20)}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
