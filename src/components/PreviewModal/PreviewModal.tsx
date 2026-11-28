import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Download,
  Network,
  FileText,
  Copy,
  Check,
  Server,
  PictureInPicture2,
  Pencil,
} from 'lucide-react';
import { DisboxFile } from '../../types/disbox';
import { formatBytes, formatDate } from '../../utils/crypto';
import { StorageEngine } from '../../services/storageEngine';
import { useDisbox } from '../../context/DisboxContext';
import { extensionOf, getMediaKind } from '../../utils/mediaTypes';
import { formatTagLabel, getUserTags } from '../../utils/tags';
import { MediaPlayer } from '../MediaPlayer/MediaPlayer';

export const PreviewModal: React.FC<{
  file: DisboxFile | null;
  onClose: () => void;
}> = ({ file, onClose }) => {
  const {
    downloadFile,
    setChunkMapFile,
    refreshFileChunkUrls,
    setNowPlaying,
    markFileOpened,
    setEditorFile,
    setEditorKind,
  } = useDisbox();

  const [textContent, setTextContent] = useState<string | null>(null);
  const [imageBlobUrl, setImageBlobUrl] = useState<string | null>(null);
  const imageUrlRef = useRef<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isCopied, setIsCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const openedFileIdRef = useRef<string | null>(null);
  const copyTimerRef = useRef<number | undefined>(undefined);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  const isOpen = Boolean(file);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // UX-29: semántica de diálogo real: foco inicial, Escape y trap de Tab.
  useEffect(() => {
    if (!isOpen) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter(element => element.offsetParent !== null);
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (copyTimerRef.current !== undefined) window.clearTimeout(copyTimerRef.current);
      previouslyFocused?.focus();
    };
  }, [isOpen]);

  const kind = file ? getMediaKind(file) : null;
  const ext = file ? extensionOf(file) : '';
  const isVideo = kind === 'video';
  const isAudio = kind === 'audio';
  const isImage = kind === 'image' || ext === 'svg';
  const isMedia = isVideo || isAudio;
  const isTextLike = textContent !== null;
  const isEditable = Boolean(file && ['txt', 'md', 'csv'].includes(ext));

  const releaseImageUrl = () => {
    if (imageUrlRef.current) {
      URL.revokeObjectURL(imageUrlRef.current);
      imageUrlRef.current = null;
    }
  };

  // "Recientes" se basa en cuándo se abrió cada archivo. El ref evita el bucle
  // porque markFileOpened cambia el objeto file aunque el id sea el mismo.
  useEffect(() => {
    if (file && openedFileIdRef.current !== file.id) {
      openedFileIdRef.current = file.id;
      markFileOpened(file.id);
    }
    // Al cerrar se libera el id: volver a abrir el mismo archivo debe actualizar "Recientes".
    if (!file) openedFileIdRef.current = null;
  }, [file, markFileOpened]);

  useEffect(() => {
    let cancelled = false;
    setTextContent(null);
    setLoadError(null);
    releaseImageUrl();
    setImageBlobUrl(null);

    if (!file || isMedia) {
      setIsLoading(false);
      return () => { cancelled = true; };
    }

    setIsLoading(true);
    const load = async () => {
      try {
        const blob = await StorageEngine.reassembleAndDownload(
          file,
          undefined,
          updatedChunks => refreshFileChunkUrls(file.id, updatedChunks)
        );
        if (cancelled) return;

        const mime = String(file.mimeType || '').toLowerCase();
        if (
          mime.startsWith('text/') ||
          mime.includes('json') ||
          ['md', 'ts', 'js', 'json', 'txt', 'html', 'css', 'py', 'svg', 'csv'].includes(ext)
        ) {
          setTextContent(await blob.text());
        }

        if (isImage) {
          const url = URL.createObjectURL(blob);
          imageUrlRef.current = url;
          setImageBlobUrl(url);
        }
      } catch (err: unknown) {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : 'Error al cargar vista previa');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
      releaseImageUrl();
    };
  }, [file, isMedia, isImage]);

  const handleCopy = async () => {
    if (!textContent) return;
    try {
      await navigator.clipboard.writeText(textContent);
      setIsCopied(true);
      if (copyTimerRef.current !== undefined) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setIsCopied(false), 2000);
    } catch {
      setIsCopied(false);
      setLoadError('No se pudo copiar al portapapeles. Revisa los permisos del navegador.');
    }
  };

  const handleDownload = async () => {
    if (!file) return;
    setDownloading(true);
    try {
      await downloadFile(file);
    } finally {
      setDownloading(false);
    }
  };

  const handleEdit = () => {
    if (!file || !isEditable) return;
    setEditorKind(ext === 'csv' ? 'sheet' : 'doc');
    setEditorFile(file);
    onClose();
  };

  const openFloatingPlayer = () => {
    if (!file) return;
    setNowPlaying(file);
    onClose();
  };

  if (!file) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Vista previa de ${file.name}`}
        className="w-full max-w-4xl bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-neutral-800 text-indigo-400">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white truncate max-w-md">
                {file.name}
              </h3>
              <div className="flex items-center gap-2 text-xs text-neutral-400 mt-0.5">
                <span className="font-mono tabular-nums text-neutral-300">
                  {formatBytes(file.size)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {file.chunks.length} {file.chunks.length === 1 ? 'parte' : 'partes'}
                </span>
                {getUserTags(file.tags).length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      title={getUserTags(file.tags).map(t => `#${t}`).join(' ')}
                      className="inline-block max-w-[180px] truncate text-indigo-400 font-mono text-[11px]"
                    >
                      {getUserTags(file.tags).map(t => `#${formatTagLabel(t, 18)}`).join(' ')}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isEditable && (
              <button
                onClick={handleEdit}
                className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-200 hover:text-white bg-neutral-800 hover:bg-neutral-750 rounded-lg border border-neutral-700 transition-colors"
                title="Editar archivo"
              >
                <Pencil className="w-3.5 h-3.5 text-amber-400" />
                <span>Editar</span>
              </button>
            )}
            {isMedia && (
              <button
                onClick={openFloatingPlayer}
                className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-200 hover:text-white bg-neutral-800 hover:bg-neutral-750 rounded-lg border border-neutral-700 transition-colors"
              >
                <PictureInPicture2 className="w-3.5 h-3.5 text-indigo-400" />
                <span>Separar reproductor</span>
              </button>
            )}
            <button
              onClick={() => {
                setChunkMapFile(file);
                onClose();
              }}
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-300 hover:text-white bg-neutral-800 hover:bg-neutral-750 rounded-lg border border-neutral-700 transition-colors"
            >
              <Network className="w-3.5 h-3.5 text-emerald-400" />
              <span>Ver partes en Discord</span>
            </button>
            <button
              onClick={handleDownload}
              disabled={downloading}
              className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg shadow-sm transition-all"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{downloading ? 'Descargando...' : 'Descargar'}</span>
            </button>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="Cerrar vista previa"
              className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded-lg transition-colors ml-1"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 flex flex-col justify-center items-center min-h-[300px] gap-4">
          {isLoading && (
            <div className="text-center py-12 space-y-3">
              <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-xs font-mono text-neutral-400">
                Uniendo las partes guardadas para la vista previa…
              </p>
            </div>
          )}

          {loadError && !isLoading && (
            <div className="p-4 rounded-xl bg-red-950/40 border border-red-500/40 text-red-300 text-xs text-center max-w-md">
              {loadError}
            </div>
          )}

          {/* Reproductor integrado de audio / vídeo */}
          {isMedia && (
            <div className="w-full max-w-3xl space-y-2">
              <MediaPlayer
                file={file}
                onClose={onClose}
                onRefreshUrls={refreshFileChunkUrls}
              />
              <p className="text-[10px] text-neutral-500 text-center">
                Se reproduce desde las partes guardadas; no se guarda en tu disco.
              </p>
            </div>
          )}

          {/* Image Preview */}
          {!isLoading && imageBlobUrl && isImage && !isMedia && (
            <div className="max-h-[60vh] flex items-center justify-center">
              <img
                src={imageBlobUrl}
                alt={file.name}
                className="max-h-[60vh] max-w-full rounded-lg object-contain shadow-lg"
              />
            </div>
          )}

          {/* Code / Text Preview */}
          {!isLoading && isTextLike && (
            <div className="w-full h-full flex flex-col">
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-neutral-800 text-xs text-neutral-400">
                <span className="font-mono text-[11px]">{ext.toUpperCase()}</span>
                <button
                  onClick={handleCopy}
                  className="flex items-center gap-1.5 px-2 py-1 text-[11px] text-neutral-300 hover:text-white bg-neutral-800 hover:bg-neutral-750 rounded transition-colors"
                >
                  {isCopied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{isCopied ? 'Copiado' : 'Copiar contenido'}</span>
                </button>
              </div>

              <pre className="select-text w-full flex-1 max-h-[55vh] overflow-auto p-4 bg-neutral-950 rounded-xl border border-neutral-800 font-mono text-xs text-neutral-300 leading-relaxed">
                <code>{textContent}</code>
              </pre>
            </div>
          )}

          {/* Binary Preview */}
          {!isLoading && !isImage && !isMedia && !isTextLike && !loadError && (
            <div className="text-center py-12 max-w-sm space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-neutral-800 flex items-center justify-center text-neutral-400 mx-auto">
                <FileText className="w-6 h-6" />
              </div>
              <h4 className="text-sm font-semibold text-white">Archivo ({ext.toUpperCase()})</h4>
              <p className="text-xs text-neutral-400 leading-relaxed">
                Archivo segmentado en {file.chunks.length} partes en Discord. Puedes descargarlo directamente en tu equipo.
              </p>
              <button
                onClick={handleDownload}
                className="mt-2 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Descargar Archivo Completo</span>
              </button>
            </div>
          )}
        </div>

        {/* Footer info bar */}
        <div className="px-6 py-3 border-t border-neutral-800 bg-neutral-950 flex flex-wrap items-center justify-between gap-3 text-xs text-neutral-400">
          <div className="flex items-center gap-2">
            <Server className="w-3.5 h-3.5 text-neutral-500" />
            <span>Guardado en: {Array.from(new Set(file.chunks.map(c => c.serverName))).join(', ')}</span>
          </div>

          <div className="font-mono tabular-nums text-[11px]">
            Subido: {formatDate(file.createdAt, true)}
          </div>
        </div>
      </div>
    </div>
  );
};
