/**
 * Canal en memoria entre la sección «Copias de seguridad» y el motor que vive
 * en BackupFolderModal. No se persiste: sólo transporta órdenes de la sesión
 * actual (copiar ahora / cancelar).
 */

export type BackupCommand =
  | { type: 'run'; jobId: string }
  | { type: 'cancel'; jobId: string }
  | { type: 'remove'; jobId: string };

type Listener = (command: BackupCommand) => void;

const listeners = new Set<Listener>();

export function subscribeBackupCommands(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function emitBackupCommand(command: BackupCommand): void {
  listeners.forEach(listener => {
    try {
      listener(command);
    } catch (error) {
      console.warn('[Astra Drive] Orden de copia no procesada:', error);
    }
  });
}
