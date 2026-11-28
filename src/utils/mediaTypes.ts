import { DisboxFile } from '../types/disbox';

export type MediaKind = 'image' | 'video' | 'audio' | null;

const VIDEO_EXTENSIONS: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  ogv: 'video/ogg',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  wmv: 'video/x-ms-wmv',
  flv: 'video/x-flv',
};

const AUDIO_EXTENSIONS: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg; codecs=opus',
  flac: 'audio/flac',
  webm: 'audio/webm',
};

const IMAGE_EXTENSIONS: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  avif: 'image/avif',
};

export function extensionOf(file: Pick<DisboxFile, 'name' | 'extension'>): string {
  return String(file.extension || file.name.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** El MIME explícito manda cuando hay conflicto con la extensión (p. ej. `.webm` de solo audio). */
export function getMediaKind(file: Pick<DisboxFile, 'name' | 'extension' | 'mimeType'>): MediaKind {
  const ext = extensionOf(file);
  const mime = String(file.mimeType || '').toLowerCase();

  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('image/')) return 'image';
  if (AUDIO_EXTENSIONS[ext]) return 'audio';
  if (VIDEO_EXTENSIONS[ext]) return 'video';
  if (IMAGE_EXTENSIONS[ext]) return 'image';
  return null;
}

/** MIME con el que se sirve el Blob al <video>/<audio> para que el navegador lo detecte bien. */
export function getMediaMime(file: Pick<DisboxFile, 'name' | 'extension' | 'mimeType'>): string {
  const ext = extensionOf(file);
  const mime = String(file.mimeType || '').toLowerCase();
  if (mime.startsWith('video/') || mime.startsWith('audio/') || mime.startsWith('image/')) return mime;

  return (
    VIDEO_EXTENSIONS[ext] ||
    AUDIO_EXTENSIONS[ext] ||
    IMAGE_EXTENSIONS[ext] ||
    mime ||
    'application/octet-stream'
  );
}

export function isPlayableMedia(file: Pick<DisboxFile, 'name' | 'extension' | 'mimeType'>): boolean {
  const kind = getMediaKind(file);
  return kind === 'video' || kind === 'audio';
}
