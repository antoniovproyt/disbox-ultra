import type { DisboxFile, DisboxFolder } from '../types/disbox';

/** El manifiesto es un archivo de control, nunca un archivo a restaurar. */
export const isBackupManifest = (file: DisboxFile): boolean => {
  const name = String(file?.name || '').toLowerCase();
  return name.startsWith('backup-manifest_') && name.endsWith('.json');
};

/** Igual que el bridge de Electron: nada de rutas absolutas ni `..`. */
export const isSafeRelativePath = (value: string): boolean => {
  const normalized = String(value || '').replace(/\\/g, '/');
  if (!normalized || normalized.startsWith('/') || normalized.includes(':')) return false;
  return normalized.split('/').every(part => part && part !== '.' && part !== '..');
};

/**
 * Archivo que pertenece a una copia (no al manifiesto de control).
 * Se usa para separar el explorador de copias del resto de la unidad.
 */
export const isBackupContentFile = (file: DisboxFile): boolean =>
  !isBackupManifest(file) &&
  (file.tags || []).some(tag =>
    typeof tag === 'string' && tag.trim().toLowerCase().startsWith('backup:')
  );

/** Archivos que deben quedar fuera de Mi unidad, Recientes, Destacados, etc. */
export const isHiddenBackupFile = (file: DisboxFile): boolean =>
  isBackupManifest(file) || isBackupContentFile(file);

/**
 * Carpetas que sólo contienen copias y deben quedar fuera de Mi unidad.
 *
 * No dependemos de que el trabajo tenga `targetFolderId`: las copias con destino
 * «Mi unidad (raíz)» también crean carpetas con la estructura original. Por eso
 * detectamos las carpetas a partir de los propios archivos de copia, incluidos
 * sus antecesores, y ocultamos sólo las que no contienen archivos del usuario.
 */
export const getHiddenBackupFolderIds = (
  jobs: Array<{ targetFolderId: string | null }>,
  folders: DisboxFolder[],
  files: DisboxFile[]
): Set<string> => {
  const hidden = new Set<string>();
  const activeFolders = folders.filter(folder => !folder.deletedAt);
  if (activeFolders.length === 0) return hidden;

  const byParent = new Map<string | null, DisboxFolder[]>();
  const activeIds = new Set<string>();
  for (const folder of activeFolders) {
    activeIds.add(folder.id);
    const parent = folder.parentId ?? null;
    const list = byParent.get(parent) || [];
    list.push(folder);
    byParent.set(parent, list);
  }

  // Carpetas explícitamente elegidas como destino, aunque estén todavía vacías.
  const explicitRoots = new Set(
    jobs
      .map(job => job.targetFolderId)
      .filter((id): id is string => typeof id === 'string' && activeIds.has(id))
  );

  const directBackup = new Map<string, number>();
  const directUser = new Map<string, number>();
  const bump = (map: Map<string, number>, id: string) => map.set(id, (map.get(id) || 0) + 1);

  for (const file of files) {
    if (file.deletedAt) continue;
    const folderId = file.folderId;
    if (typeof folderId !== 'string' || !activeIds.has(folderId)) continue;
    bump(isHiddenBackupFile(file) ? directBackup : directUser, folderId);
  }

  // Los contadores se acumulan hacia arriba: una carpeta es de copias cuando en
  // todo su árbol hay copias y no hay ni un archivo del usuario.
  const stats = new Map<string, { backup: number; user: number }>();
  const visiting = new Set<string>();
  const collect = (folderId: string): { backup: number; user: number } => {
    const cached = stats.get(folderId);
    if (cached) return cached;
    if (visiting.has(folderId)) return { backup: 0, user: 0 }; // evita ciclos de parentId
    visiting.add(folderId);
    const acc = {
      backup: directBackup.get(folderId) || 0,
      user: directUser.get(folderId) || 0,
    };
    for (const child of byParent.get(folderId) || []) {
      const childStats = collect(child.id);
      acc.backup += childStats.backup;
      acc.user += childStats.user;
    }
    visiting.delete(folderId);
    stats.set(folderId, acc);
    return acc;
  };

  for (const folder of activeFolders) collect(folder.id);

  for (const folder of activeFolders) {
    const { backup, user } = stats.get(folder.id) || { backup: 0, user: 0 };
    if (user === 0 && (backup > 0 || explicitRoots.has(folder.id))) hidden.add(folder.id);
  }
  return hidden;
};

export type BackupVersionIndex = Map<string, DisboxFile[]>;

/**
 * Índice de archivos de una copia reconstruido desde la estructura de carpetas
 * del destino en Astra, no desde etiquetas. Así la restauración sigue funcionando
 * aunque se hayan borrado todas las etiquetas o la app se haya reinstalado.
 *
 * Si en una misma ruta conviven archivos con etiqueta `backup:` y sin ella, se
 * prefieren los etiquetados: evita restaurar un archivo manual subido al mismo
 * destino. Las versiones se devuelven de más reciente a más antigua.
 */
export const buildBackupVersionIndex = (
  rootFolderId: string | null,
  folders: DisboxFolder[],
  files: DisboxFile[]
): BackupVersionIndex => {
  const byParent = new Map<string | null, DisboxFolder[]>();
  for (const folder of folders) {
    if (folder.deletedAt) continue;
    const key = folder.parentId ?? null;
    const list = byParent.get(key) || [];
    list.push(folder);
    byParent.set(key, list);
  }

  const folderPaths = new Map<string, string>();
  const visited = new Set<string>();
  const walk = (parentId: string | null, prefix: string) => {
    for (const folder of byParent.get(parentId) || []) {
      if (visited.has(folder.id)) continue;
      visited.add(folder.id);
      const next = prefix ? `${prefix}/${folder.name}` : folder.name;
      folderPaths.set(folder.id, next);
      walk(folder.id, next);
    }
  };
  walk(rootFolderId, '');

  const collected = new Map<string, { tagged: DisboxFile[]; untagged: DisboxFile[] }>();
  for (const file of files) {
    if (file.deletedAt || !file.chunks?.length || isBackupManifest(file)) continue;
    const folderPath =
      file.folderId === rootFolderId
        ? ''
        : file.folderId
          ? folderPaths.get(file.folderId)
          : undefined;
    if (folderPath === undefined) continue;
    const relativePath = folderPath ? `${folderPath}/${file.name}` : file.name;
    if (!isSafeRelativePath(relativePath)) continue;
    const bucket = collected.get(relativePath) || { tagged: [], untagged: [] };
    const tagged = (file.tags || []).some(tag => tag.toLowerCase().startsWith('backup:'));
    bucket[tagged ? 'tagged' : 'untagged'].push(file);
    collected.set(relativePath, bucket);
  }

  const index: BackupVersionIndex = new Map();
  for (const [relativePath, bucket] of collected) {
    const versions = (bucket.tagged.length > 0 ? bucket.tagged : bucket.untagged).sort(
      (a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt)
    );
    index.set(relativePath, versions);
  }
  return index;
};
