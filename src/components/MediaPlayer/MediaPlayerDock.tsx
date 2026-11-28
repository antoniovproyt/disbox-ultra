import React, { useState } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { useDisbox } from '../../context/DisboxContext';
import { MediaPlayer } from './MediaPlayer';

/**
 * Reproductor flotante: mantiene el audio/vídeo activo mientras navegas por
 * Astra Drive. Se abre desde el visor de archivos con "Reproductor flotante".
 */
export const MediaPlayerDock: React.FC = () => {
  const { nowPlaying, setNowPlaying, refreshFileChunkUrls } = useDisbox();
  const [expanded, setExpanded] = useState(true);

  if (!nowPlaying) return null;

  return (
    <div className="astra-dock-enter fixed bottom-4 right-4 z-40 w-[360px] max-w-[calc(100vw-2rem)] shadow-2xl rounded-xl">
      <div className="flex items-center justify-between px-3 py-1.5 bg-neutral-900 border border-neutral-800 rounded-t-xl">
        <p className="text-[10px] font-semibold text-neutral-300 truncate" title="Reproductor flotante">
          Reproduciendo: {nowPlaying.name}
        </p>
        <div className="flex items-center gap-0.5">
          <button
            onClick={() => setExpanded(value => !value)}
            aria-label={expanded ? 'Minimizar reproductor' : 'Expandir reproductor'}
            title={expanded ? 'Minimizar reproductor' : 'Expandir reproductor'}
            className="p-1 rounded text-neutral-400 hover:text-white hover:bg-neutral-800"
          >
            {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
          <button
            onClick={() => setNowPlaying(null)}
            aria-label="Cerrar y detener reproducción"
            title="Cerrar y detener reproducción"
            className="p-1 rounded text-neutral-400 hover:text-white hover:bg-neutral-800"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
      {expanded && (
        <MediaPlayer
          file={nowPlaying}
          compact
          autoPlay
          onClose={() => setNowPlaying(null)}
          onRefreshUrls={refreshFileChunkUrls}
          className="rounded-t-none border-t-0"
        />
      )}
    </div>
  );
};
