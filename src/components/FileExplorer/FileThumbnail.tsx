import React, { useEffect, useState } from 'react';
import { DisboxFile } from '../../types/disbox';
import { getFileCategoryIcon } from '../../utils/fileIcons';
import { getMediaKind } from '../../utils/mediaTypes';
import { StorageEngine } from '../../services/storageEngine';

type ThumbEntry = {
  url: string | null;
  promise?: Promise<void>;
  failed?: boolean;
  failedAt?: number;
};
const thumbnailCache = new Map<string, ThumbEntry>();
const THUMBNAIL_CONCURRENCY = 3;
// UX-36: un fallo de red es temporal; se reintenta pasado este plazo.
const THUMBNAIL_RETRY_MS = 30_000;
let activeThumbnailLoads = 0;
const thumbnailWaiters: Array<() => void> = [];

const acquireThumbnailSlot = (): Promise<() => void> =>
  new Promise(resolve => {
    const grant = () => {
      activeThumbnailLoads += 1;
      let released = false;
      resolve(() => {
        if (released) return;
        released = true;
        activeThumbnailLoads -= 1;
        thumbnailWaiters.shift()?.();
      });
    };
    if (activeThumbnailLoads < THUMBNAIL_CONCURRENCY) grant();
    else thumbnailWaiters.push(grant);
  });

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => {
    thumbnailCache.forEach(entry => {
      if (entry.url) URL.revokeObjectURL(entry.url);
    });
    thumbnailCache.clear();
  });
}

export const FileThumbnail: React.FC<{
  file: DisboxFile;
  refreshFileChunkUrls: (fileId: string, chunks: DisboxFile['chunks']) => void;
  iconClassName?: string;
  imgClassName?: string;
}> = ({ file, refreshFileChunkUrls, iconClassName = 'h-5 w-5', imgClassName = 'object-cover' }) => {
  const cacheKey = `${file.id}:${file.updatedAt || file.createdAt}`;
  const isImage = getMediaKind(file) === 'image';
  const [url, setUrl] = useState<string | null>(() =>
    isImage ? thumbnailCache.get(cacheKey)?.url ?? null : null
  );
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    if (!isImage) return;

    let active = true;
    let retryTimer: number | undefined;
    const cached = thumbnailCache.get(cacheKey);
    if (cached?.url) {
      setUrl(cached.url);
      return () => { active = false; };
    }
    if (cached?.failed) {
      setUrl(null);
      const elapsed = Date.now() - (cached.failedAt ?? 0);
      if (elapsed < THUMBNAIL_RETRY_MS) {
        retryTimer = window.setTimeout(
          () => setRetryTick(tick => tick + 1),
          THUMBNAIL_RETRY_MS - elapsed
        );
        return () => {
          active = false;
          if (retryTimer !== undefined) window.clearTimeout(retryTimer);
        };
      }
      // Ha pasado el plazo: reintentamos en lugar de quedar rotos para siempre.
      cached.failed = false;
      cached.failedAt = undefined;
    }

    setUrl(null);
    const entry = cached ?? { url: null };
    thumbnailCache.set(cacheKey, entry);

    if (!entry.promise) {
      const source = file;
      entry.failed = false;
      entry.failedAt = undefined;
      entry.promise = (async () => {
        const release = await acquireThumbnailSlot();
        try {
          const blob = await StorageEngine.reassembleAndDownload(
            source,
            undefined,
            chunks => refreshFileChunkUrls(source.id, chunks)
          );
          const objectUrl = URL.createObjectURL(blob);
          const isValidImage = await new Promise<boolean>(resolve => {
            const image = new Image();
            image.onload = () => resolve(true);
            image.onerror = () => resolve(false);
            image.src = objectUrl;
          });
          if (!isValidImage) {
            URL.revokeObjectURL(objectUrl);
            entry.failed = true;
            entry.failedAt = Date.now();
            return;
          }
          entry.url = objectUrl;
        } catch {
          entry.failed = true;
          entry.failedAt = Date.now();
        } finally {
          release();
          entry.promise = undefined;
        }
      })();
    }

    void entry.promise.then(() => {
      if (active) setUrl(entry.url ?? null);
    });

    return () => {
      active = false;
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
    };
  }, [cacheKey, file, isImage, refreshFileChunkUrls, retryTick]);

  if (!isImage || !url) {
    return <>{getFileCategoryIcon(file.mimeType, file.extension, iconClassName)}</>;
  }
  return <img src={url} alt="" className={`h-full w-full ${imgClassName}`} />;
};
