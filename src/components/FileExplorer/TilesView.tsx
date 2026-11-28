import React from 'react';
import { Star } from 'lucide-react';
import { DisboxFile } from '../../types/disbox';
import { formatBytes } from '../../utils/crypto';
import { getMediaKind } from '../../utils/mediaTypes';
import { useDisbox } from '../../context/DisboxContext';
import { FileThumbnail } from './FileThumbnail';

const KIND_LABEL: Record<string, string> = {
  image: 'Imagen',
  video: 'Vídeo',
  audio: 'Audio',
};

export const TilesView: React.FC<{ files: DisboxFile[] }> = ({ files }) => {
  const { setPreviewFile, refreshFileChunkUrls, driveView } = useDisbox();
  const isTrash = driveView === 'trash';

  return (
    <div
      className="astra-stagger grid gap-4"
      style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))' }}
    >
      {files.map(file => {
        const kind = getMediaKind(file);
        const date = new Date(file.createdAt).toLocaleDateString('es-ES', {
          day: '2-digit',
          month: 'short',
        });

        return (
          <button
            key={file.id}
            type="button"
            data-context-file-id={file.id}
            onClick={() => {
              // UX-35: en papelera el clic no abre preview.
              if (!file.deletedAt) setPreviewFile(file);
            }}
            title={file.name}
            className="astra-file-card group overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900 text-left transition-all hover:border-neutral-700 hover:bg-neutral-850"
          >
            <div className="relative flex h-32 items-center justify-center overflow-hidden border-b border-neutral-800 bg-neutral-950/60">
              <FileThumbnail
                file={file}
                refreshFileChunkUrls={refreshFileChunkUrls}
                iconClassName="h-14 w-14"
                imgClassName="astra-thumb-zoom object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/80 to-transparent px-3 pb-2 pt-6">
                <span className="rounded bg-black/50 px-1.5 py-0.5 text-[10px] font-medium text-neutral-200 backdrop-blur-sm">
                  {KIND_LABEL[kind || ''] || (file.extension || 'ARCHIVO').toUpperCase()}
                </span>
                {file.isStarred && !isTrash && <Star className="h-4 w-4 text-amber-400" fill="currentColor" />}
              </div>
            </div>
            <div className="p-3">
              <p className="truncate text-sm font-semibold text-neutral-100 group-hover:text-white">
                {file.name}
              </p>
              <div className="mt-1 flex items-center gap-1.5 text-[11px] text-neutral-500">
                <span className="font-mono text-neutral-400">{formatBytes(file.size)}</span>
                <span>·</span>
                <span>{file.chunks.length} {file.chunks.length === 1 ? 'parte' : 'partes'}</span>
                <span>·</span>
                <span>{date}</span>
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
};
