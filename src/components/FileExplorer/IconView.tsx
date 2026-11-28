import React from 'react';
import { Star } from 'lucide-react';
import { DisboxFile } from '../../types/disbox';
import { formatBytes } from '../../utils/crypto';
import { useDisbox } from '../../context/DisboxContext';
import { FileThumbnail } from './FileThumbnail';

export type IconSize = 'xl' | 'lg' | 'md' | 'sm';

const SIZE_CONFIG: Record<
  IconSize,
  { min: number; box: string; icon: string; name: string; gap: string }
> = {
  xl: { min: 190, box: 'h-36 w-36', icon: 'h-24 w-24', name: 'text-sm', gap: 'gap-6 p-4' },
  lg: { min: 150, box: 'h-28 w-28', icon: 'h-20 w-20', name: 'text-[13px]', gap: 'gap-5 p-3.5' },
  md: { min: 116, box: 'h-20 w-20', icon: 'h-14 w-14', name: 'text-xs', gap: 'gap-4 p-3' },
  sm: { min: 90, box: 'h-12 w-12', icon: 'h-9 w-9', name: 'text-[11px]', gap: 'gap-3 p-2.5' },
};

export const IconView: React.FC<{ files: DisboxFile[]; size: IconSize }> = ({ files, size }) => {
  const { setPreviewFile, refreshFileChunkUrls, driveView } = useDisbox();
  const config = SIZE_CONFIG[size];
  const isTrash = driveView === 'trash';

  return (
    <div
      className="astra-stagger grid"
      style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${config.min}px, 1fr))` }}
    >
      {files.map(file => (
        <button
          key={file.id}
          type="button"
          data-context-file-id={file.id}
          onClick={() => {
            // UX-35: en papelera el clic no abre preview.
            if (!file.deletedAt) setPreviewFile(file);
          }}
          title={`${file.name} · ${formatBytes(file.size)}`}
          className={`astra-file-card group flex min-w-0 flex-col items-center text-center ${config.gap} rounded-xl border border-transparent transition-all hover:border-neutral-700 hover:bg-neutral-850`}
        >
          <div className={`relative flex ${config.box} shrink-0 items-center justify-center rounded-2xl border border-neutral-700/50 bg-neutral-800/70 p-2 shadow-inner`}>
            <FileThumbnail
              file={file}
              refreshFileChunkUrls={refreshFileChunkUrls}
              iconClassName={config.icon}
              imgClassName="astra-thumb-zoom rounded-xl object-cover"
            />
            {file.isStarred && !isTrash && (
              <Star
                className="absolute -right-1.5 -top-1.5 h-5 w-5 text-amber-400 drop-shadow"
                fill="currentColor"
              />
            )}
          </div>
          <div className="w-full min-w-0">
            <p className={`truncate font-medium text-neutral-200 group-hover:text-white ${config.name}`}>
              {file.name}
            </p>
            {size !== 'sm' && (
              <p className="mt-0.5 truncate text-[10px] text-neutral-500">
                {formatBytes(file.size)} · {file.chunks.length}{' '}
                {file.chunks.length === 1 ? 'parte' : 'partes'}
              </p>
            )}
          </div>
        </button>
      ))}
    </div>
  );
};
