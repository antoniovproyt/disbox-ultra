import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Film,
  Loader2,
  Maximize,
  Music2,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { DisboxFile, FileChunk } from '../../types/disbox';
import { StorageEngine } from '../../services/storageEngine';
import { formatBytes } from '../../utils/crypto';
import { getMediaKind, getMediaMime } from '../../utils/mediaTypes';

interface MediaPlayerProps {
  file: DisboxFile;
  compact?: boolean;
  autoPlay?: boolean;
  className?: string;
  onClose?: () => void;
  onRefreshUrls?: (fileId: string, chunks: FileChunk[]) => void;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Reproductor integrado: reconstruye el archivo desde sus particiones (IndexedDB
 * primero, Discord después) y lo sirve como blob: URL sin descargarlo al disco.
 * La URL se revoca al cambiar de archivo o al desmontar el componente.
 */
export const MediaPlayer: React.FC<MediaPlayerProps> = ({
  file,
  compact = false,
  autoPlay = false,
  className = '',
  onClose,
  onRefreshUrls,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mediaRef = useRef<HTMLVideoElement | HTMLAudioElement>(null);
  const objectUrlRef = useRef<string | null>(null);
  const onRefreshUrlsRef = useRef(onRefreshUrls);

  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState(0);
  const [progressText, setProgressText] = useState('Preparando reproductor…');
  const [error, setError] = useState<string | null>(null);
  const [unsupported, setUnsupported] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);

  const kind = getMediaKind(file);
  const isVideo = kind === 'video';
  const mime = getMediaMime(file);

  const releaseUrl = useCallback(() => {
    const media = mediaRef.current;
    if (media) {
      try { media.pause(); } catch { /* noop */ }
    }
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    onRefreshUrlsRef.current = onRefreshUrls;
  }, [onRefreshUrls]);

  useEffect(() => {
    let cancelled = false;
    setBlobUrl(null);
    setLoading(true);
    setProgress(0);
    setProgressText('Preparando reproductor…');
    setError(null);
    setUnsupported(false);
    setPlaying(false);
    setCurrentTime(0);
    setDuration(0);

    const load = async () => {
      try {
        const blob = await StorageEngine.reassembleAndDownload(
          file,
          (percent, msg) => {
            if (cancelled) return;
            setProgress(percent);
            setProgressText(msg);
          },
          updatedChunks => onRefreshUrlsRef.current?.(file.id, updatedChunks)
        );
        if (cancelled) return;

        const typedBlob = blob.type === mime ? blob : new Blob([blob], { type: mime });
        const url = URL.createObjectURL(typedBlob);
        objectUrlRef.current = url;
        setBlobUrl(url);
        setLoading(false);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'No se pudo preparar el archivo para reproducción.');
        setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
      releaseUrl();
    };
  }, [file.id, attempt, mime, releaseUrl]);

  useEffect(() => {
    const onFullscreenChange = () => setFullscreen(document.fullscreenElement === containerRef.current);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const togglePlay = useCallback(async () => {
    const media = mediaRef.current;
    if (!media || !blobUrl) return;
    if (media.paused) {
      try { await media.play(); } catch { /* autoplay puede estar bloqueado */ }
    } else {
      media.pause();
    }
  }, [blobUrl]);

  const seekBy = useCallback((seconds: number) => {
    const media = mediaRef.current;
    if (!media || !Number.isFinite(media.duration)) return;
    media.currentTime = Math.min(Math.max(0, media.currentTime + seconds), media.duration);
  }, []);

  const toggleMute = useCallback(() => {
    const media = mediaRef.current;
    if (!media) return;
    media.muted = !media.muted;
    setMuted(media.muted);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const container = containerRef.current;
    if (!container) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await container.requestFullscreen();
    } catch { /* navegador sin soporte */ }
  }, []);

  const togglePip = useCallback(async () => {
    const media = mediaRef.current;
    if (!media || !isVideo) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else if (document.pictureInPictureEnabled) await (media as HTMLVideoElement).requestPictureInPicture();
    } catch { /* navegador sin soporte */ }
  }, [isVideo]);

  const onKeyDown = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement ||
      target?.isContentEditable
    ) {
      return;
    }
    // UX-42: Space en un botón ya dispara su click nativo; el atajo global
    // provocaría un segundo toggle (play/pausa parece no responder).
    if (
      event.key === ' ' &&
      target?.closest('button, [role="button"], a[href], input, select, textarea, [contenteditable="true"]')
    ) {
      return;
    }
    if (event.key === ' ' || event.key === 'k') {
      event.preventDefault();
      void togglePlay();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      seekBy(-10);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      seekBy(10);
    } else if (event.key.toLowerCase() === 'm') {
      toggleMute();
    } else if (event.key.toLowerCase() === 'f') {
      void toggleFullscreen();
    }
  }, [seekBy, toggleFullscreen, toggleMute, togglePlay]);

  useEffect(() => {
    if (!blobUrl || !autoPlay) return;
    const media = mediaRef.current;
    if (!media) return;
    void media.play().catch(() => undefined);
  }, [blobUrl, autoPlay]);

  useEffect(() => {
    const media = mediaRef.current;
    if (!media) return;
    media.volume = volume;
    media.muted = muted;
    media.playbackRate = rate;
  }, [blobUrl, volume, muted, rate]);

  const checkSupport = useCallback(() => {
    const media = mediaRef.current;
    if (!media) return;
    const can = media.canPlayType(mime);
    setUnsupported(can === '');
  }, [mime]);

  const percent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const Icon = isVideo ? Film : Music2;

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={onKeyDown}
      className={`relative flex flex-col bg-black rounded-xl overflow-hidden border border-neutral-800 outline-none focus:ring-1 focus:ring-indigo-500 ${fullscreen ? 'h-full w-full' : ''} ${className}`}
    >
      {/* Barra superior compacta */}
      {!fullscreen && (
        <div className="flex items-center justify-between gap-3 px-3 py-2 bg-neutral-950/90 border-b border-neutral-800">
          <div className="flex items-center gap-2 min-w-0">
            <Icon className={`w-4 h-4 shrink-0 ${isVideo ? 'text-indigo-400' : 'text-amber-400'}`} />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-white truncate">{file.name}</p>
              {!compact && (
                <p className="text-[9px] text-neutral-500 font-mono tabular-nums">
                  {formatBytes(file.size)} · {file.chunks.length} {file.chunks.length === 1 ? 'parte' : 'partes'}
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {onClose && (
              <button
                onClick={onClose}
                title="Cerrar reproductor"
                className="p-1.5 rounded text-neutral-400 hover:text-white hover:bg-neutral-800"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Carga */}
      {loading && (
        <div className={`flex flex-col items-center justify-center gap-3 ${compact ? 'h-24' : 'min-h-[220px]'} bg-neutral-950`}>
          <Loader2 className="w-6 h-6 text-indigo-400 animate-spin" />
          <p className="text-[11px] text-neutral-300 font-mono tabular-nums">{progressText}</p>
          <div className="w-40 h-1.5 rounded-full bg-neutral-800 overflow-hidden">
            <div className="h-full bg-indigo-500 transition-all" style={{ width: `${progress}%` }} />
          </div>
        </div>
      )}

      {/* Error */}
      {!loading && error && (
        <div className={`flex flex-col items-center justify-center gap-2 px-4 text-center ${compact ? 'h-24' : 'min-h-[220px]'} bg-neutral-950`}>
          <AlertCircle className="w-6 h-6 text-red-400" />
          <p className="text-[11px] text-red-300 max-w-sm">No se pudo preparar el archivo.</p>
          <p className="text-[10px] text-neutral-500 max-w-sm">{error}</p>
          <p className="text-[10px] text-neutral-500">Prueba «Reintentar» o descárgalo desde el visor.</p>
          <button
            onClick={() => setAttempt(value => value + 1)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-[10px] rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-200"
          >
            <RefreshCw className="w-3 h-3" /> Reintentar
          </button>
        </div>
      )}

      {/* Media element */}
      {!loading && !error && blobUrl && (
        <>
          <div className={`relative flex items-center justify-center bg-black ${compact ? 'max-h-[220px]' : 'max-h-[58vh]'}`}>
            {isVideo ? (
              <video
                ref={mediaRef as React.RefObject<HTMLVideoElement>}
                src={blobUrl}
                controls={false}
                playsInline
                preload="metadata"
                className="w-full max-h-[58vh] object-contain"
                onLoadedMetadata={() => {
                  setDuration(mediaRef.current?.duration || 0);
                  checkSupport();
                }}
                onTimeUpdate={() => setCurrentTime(mediaRef.current?.currentTime || 0)}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onEnded={() => setPlaying(false)}
                onVolumeChange={() => setMuted(Boolean(mediaRef.current?.muted))}
                onError={() => setError('Este navegador no puede reproducir el vídeo. Descárgalo y ábrelo con otro reproductor.')}
                onDoubleClick={() => void toggleFullscreen()}
              />
            ) : (
              <div className={`w-full flex flex-col items-center justify-center gap-3 ${compact ? 'py-4' : 'py-8'} px-5`}>
                <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center">
                  <Music2 className="w-7 h-7 text-amber-400" />
                </div>
                {!compact && <p className="text-xs font-semibold text-white truncate max-w-full">{file.name}</p>}
                <audio
                  ref={mediaRef as React.RefObject<HTMLAudioElement>}
                  src={blobUrl}
                  controls={false}
                  preload="metadata"
                  className="w-full max-w-md"
                  onLoadedMetadata={() => {
                    setDuration(mediaRef.current?.duration || 0);
                    checkSupport();
                  }}
                  onTimeUpdate={() => setCurrentTime(mediaRef.current?.currentTime || 0)}
                  onPlay={() => setPlaying(true)}
                  onPause={() => setPlaying(false)}
                  onEnded={() => setPlaying(false)}
                  onVolumeChange={() => setMuted(Boolean(mediaRef.current?.muted))}
                  onError={() => setError('Este navegador no puede reproducir el audio. Descárgalo y ábrelo con otro reproductor.')}
                />
              </div>
            )}
          </div>

          {unsupported && (
            <p className="px-3 py-1.5 text-[10px] text-amber-300 bg-amber-950/30 border-t border-amber-700/30">
              Puede que tu navegador no soporte este formato ({mime || file.extension}). Descárgalo y ábrelo con otro reproductor.
            </p>
          )}

          {/* Controles integrados */}
          <div className="px-3 py-2 bg-neutral-950/95 border-t border-neutral-800 space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="text-[9px] font-mono tabular-nums text-neutral-400 w-9 text-right">{formatTime(currentTime)}</span>
              <input
                type="range"
                min={0}
                max={duration || 0}
                step={0.1}
                value={Math.min(currentTime, duration || 0)}
                onChange={event => {
                  const next = Number(event.target.value);
                  if (mediaRef.current) mediaRef.current.currentTime = next;
                  setCurrentTime(next);
                }}
                className="flex-1 h-1 accent-indigo-500 cursor-pointer"
                aria-label="Posición de reproducción"
              />
              <span className="text-[9px] font-mono tabular-nums text-neutral-500 w-9">{formatTime(duration)}</span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-0.5">
                <button onClick={() => seekBy(-10)} title="Retroceder 10 s" className="p-1.5 rounded text-neutral-300 hover:text-white hover:bg-neutral-800">
                  <SkipBack className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => void togglePlay()}
                  title={playing ? 'Pausar' : 'Reproducir'}
                  className="p-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white"
                >
                  {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                </button>
                <button onClick={() => seekBy(10)} title="Avanzar 10 s" className="p-1.5 rounded text-neutral-300 hover:text-white hover:bg-neutral-800">
                  <SkipForward className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button onClick={toggleMute} title={muted ? 'Activar sonido' : 'Silenciar'} className="p-1.5 rounded text-neutral-300 hover:text-white hover:bg-neutral-800">
                  {muted || volume === 0 ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                </button>
                {!compact && (
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={muted ? 0 : volume}
                    onChange={event => {
                      const next = Number(event.target.value);
                      setVolume(next);
                      setMuted(next === 0);
                    }}
                    className="w-16 h-1 accent-indigo-500 cursor-pointer"
                    aria-label="Volumen"
                  />
                )}
                {!compact && (
                  <select
                    value={rate}
                    onChange={event => setRate(Number(event.target.value))}
                    className="bg-neutral-900 border border-neutral-700 rounded px-1 py-0.5 text-[9px] text-neutral-300 outline-none"
                    aria-label="Velocidad de reproducción"
                  >
                    {[0.5, 0.75, 1, 1.25, 1.5, 2].map(value => (
                      <option key={value} value={value}>{value}×</option>
                    ))}
                  </select>
                )}
                {isVideo && !compact && (
                  <button onClick={() => void togglePip()} title="Imagen en imagen" className="p-1.5 rounded text-neutral-300 hover:text-white hover:bg-neutral-800">
                    <PictureInPicture2 className="w-3.5 h-3.5" />
                  </button>
                )}
                <button onClick={() => void toggleFullscreen()} title="Pantalla completa" className="p-1.5 rounded text-neutral-300 hover:text-white hover:bg-neutral-800">
                  <Maximize className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            {!compact && (
              <div className="flex justify-between text-[10px] text-neutral-600" title="Atajos: Espacio, ←/→, M, F">
                <span>Espacio: play/pausa · ← →: 10 s · M: silenciar · F: pantalla completa</span>
                <span>Reproducción local · sin descargar</span>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
