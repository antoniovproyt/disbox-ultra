import React from 'react';
import {
  FileText,
  FileCode,
  FileArchive,
  Image as ImageIcon,
  Video,
  Music,
  File,
} from 'lucide-react';
import { extensionOf, getMediaKind } from './mediaTypes';

export function getFileCategoryIcon(
  mimeType: string,
  extension: string,
  className = 'w-5 h-5'
) {
  const ref = { name: '', extension, mimeType };
  const ext = extensionOf(ref);
  // El MIME explícito manda (p. ej. audio/webm con extensión .webm).
  const kind = getMediaKind(ref);

  if (kind === 'image' || (kind === null && ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'].includes(ext))) {
    return <ImageIcon className={`${className} text-emerald-400`} />;
  }
  if (kind === 'video' || (kind === null && ['mp4', 'mkv', 'webm', 'mov', 'avi'].includes(ext))) {
    return <Video className={`${className} text-indigo-400`} />;
  }
  if (kind === 'audio' || (kind === null && ['mp3', 'wav', 'ogg', 'flac'].includes(ext))) {
    return <Music className={`${className} text-amber-400`} />;
  }
  if (['zip', 'rar', '7z', 'tar', 'gz', 'bz2'].includes(ext)) {
    return <FileArchive className={`${className} text-yellow-400`} />;
  }
  if (['json', 'js', 'ts', 'tsx', 'jsx', 'py', 'html', 'css', 'go', 'rs', 'c', 'cpp'].includes(ext)) {
    return <FileCode className={`${className} text-cyan-400`} />;
  }
  if (['pdf', 'doc', 'docx', 'txt', 'md', 'rtf'].includes(ext)) {
    return <FileText className={`${className} text-blue-400`} />;
  }
  return <File className={`${className} text-neutral-400`} />;
}
