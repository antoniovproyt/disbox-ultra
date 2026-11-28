/** Etiquetas internas generadas por Copias de seguridad; no son visibles para el usuario. */
const INTERNAL_TAG_PREFIXES = ['backup:', 'backup-manifest:'];

export const isInternalBackupTag = (tag: string): boolean => {
  const clean = String(tag).trim().toLowerCase();
  return INTERNAL_TAG_PREFIXES.some(prefix => clean.startsWith(prefix));
};

/** Las etiquetas de manifiesto ya no se escriben ni se conservan. */
export const stripBackupManifestTags = (tags: string[] | null | undefined): string[] =>
  (tags || [])
    .filter((tag): tag is string => typeof tag === 'string' && Boolean(tag.trim()))
    .filter(tag => !tag.trim().toLowerCase().startsWith('backup-manifest:'));

/** Etiquetas que el usuario puede ver, filtrar y borrar. */
export const getUserTags = (tags?: string[] | null): string[] =>
  (tags || []).filter(tag => tag && !isInternalBackupTag(tag));

/** Etiqueta que antes se creaba sola al subir: extensión del archivo o `archivo`. */
export const automaticTagForFileName = (fileName: string): string => {
  const clean = String(fileName || '').trim();
  const dot = clean.lastIndexOf('.');
  return dot > 0 && dot < clean.length - 1
    ? clean.slice(dot + 1).toLowerCase()
    : 'archivo';
};

/**
 * Elimina las etiquetas generadas automáticamente, conservando las internas de
 * copias (`backup:…`) y las que el usuario añadió a mano.
 */
export const stripAutomaticTags = (tags: string[] | null | undefined, fileName: string): string[] => {
  const automatic = automaticTagForFileName(fileName);
  return stripBackupManifestTags(tags)
    .filter(tag => isInternalBackupTag(tag) || tag.trim().toLowerCase() !== automatic);
};

/** Acorta cualquier etiqueta para que no rompa tarjetas ni migas de pan. */
export const formatTagLabel = (tag: string, maxLength = 22): string => {
  const clean = String(tag).trim();
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, Math.max(1, maxLength - 1))}…`;
};
