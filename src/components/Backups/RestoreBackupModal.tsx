import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Folder,
  FolderOpen,
  Loader2,
  StopCircle,
  X,
} from 'lucide-react';
import { useDisbox } from '../../context/DisboxContext';
import { StorageEngine } from '../../services/storageEngine';
import type { BackupJobDefinition, DisboxFile } from '../../types/disbox';
import { buildBackupVersionIndex } from '../../utils/backupFiles';
import { formatBytes } from '../../utils/crypto';

type RestoreItem = { file: DisboxFile; relativePath: string };
type Phase = 'choose' | 'restoring' | 'done';

interface RestoreBackupModalProps {
  job: BackupJobDefinition | null;
  onClose: () => void;
}

export const RestoreBackupModal: React.FC<RestoreBackupModalProps> = ({ job, onClose }) => {
  const { files, folders } = useDisbox();
  const bridge = typeof window !== 'undefined' ? window.astraDesktop : undefined;
  const [destination, setDestination] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('choose');
  const [index, setIndex] = useState(0);
  const [current, setCurrent] = useState('');
  const [message, setMessage] = useState('');
  const [restored, setRestored] = useState(0);
  const [failed, setFailed] = useState<string[]>([]);
  const cancelRef = useRef(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const items = useMemo<RestoreItem[]>(() => {
    if (!job) return [];
    const index = buildBackupVersionIndex(job.targetFolderId ?? null, folders, files);
    return [...index.entries()]
      .filter(([, versions]) => versions.length > 0)
      .map(([relativePath, versions]) => ({ relativePath, file: versions[0] }))
      .sort((a, b) => a.relativePath.localeCompare(b.relativePath));
  }, [job, folders, files]);
  const totalBytes = items.reduce((sum, item) => sum + item.file.size, 0);
  const percent = items.length ? Math.min(100, Math.round((index / items.length) * 100)) : 0;

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled])'
        )
      );
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const chooseDestination = async () => {
    if (!bridge?.selectRestoreFolder) return;
    try {
      const picked = await bridge.selectRestoreFolder();
      if (picked) setDestination(picked);
    } catch (error) {
      setFailed([error instanceof Error ? error.message : 'No se pudo elegir la carpeta destino.']);
    }
  };

  const startRestore = async () => {
    if (!destination || !bridge?.ensureRestoreDir || !bridge.writeRestoreFile || phase === 'restoring') return;
    cancelRef.current = false;
    setPhase('restoring');
    setIndex(0);
    setCurrent('');
    setMessage('');
    setRestored(0);
    setFailed([]);

    for (let position = 0; position < items.length; position += 1) {
      if (cancelRef.current) break;
      const item = items[position];
      setIndex(position);
      setCurrent(item.relativePath);
      setMessage('Descargando desde Astra…');
      try {
        const blob = await StorageEngine.reassembleAndDownload(item.file, (pct, detail) => {
          if (!cancelRef.current && pct % 20 < 3) setMessage(detail);
        });
        if (cancelRef.current) break;
        setMessage('Preparando archivo…');
        // Uint8Array via IPC evita convertir archivos grandes a una cadena
        // base64 (100 MB ≈ 133 MB de texto) que podía agotar la memoria.
        const bytes = new Uint8Array(await blob.arrayBuffer());
        if (cancelRef.current) break;
        const separator = item.relativePath.lastIndexOf('/');
        const dir = separator >= 0 ? item.relativePath.slice(0, separator) : '';
        if (dir) await bridge.ensureRestoreDir(destination, dir);
        await bridge.writeRestoreFile(destination, item.relativePath, bytes);
        setRestored(value => value + 1);
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        setFailed(prev => [...prev, `${item.relativePath}: ${detail}`].slice(-50));
      }
    }

    setIndex(items.length);
    setCurrent('');
    setMessage('');
    setPhase(cancelRef.current ? 'choose' : 'done');
  };

  const cancelRestore = () => {
    cancelRef.current = true;
    setMessage('Deteniendo la restauración…');
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-neutral-950/85 p-4 backdrop-blur-sm">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Restaurar copia de seguridad"
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-neutral-800 bg-neutral-900 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-neutral-800 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-950/50 text-emerald-300">
              <Download className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Restaurar última copia</h3>
              <p className="text-xs text-neutral-400">
                {job?.name || 'Copia de seguridad'} ·{' '}
                {job?.targetFolderName || 'Mi unidad (raíz)'}
              </p>
            </div>
          </div>
          <button
            ref={closeRef}
            onClick={onClose}
            className="rounded-lg p-1.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-white"
            aria-label="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-5">
          {phase === 'choose' && (
            <>
              <div className="rounded-xl border border-neutral-800 bg-neutral-950/60 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                  1 · Archivos en la copia
                </p>
                <p className="mt-2 text-sm text-white">
                  {items.length} archivos · {formatBytes(totalBytes)}
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-neutral-500">
                  Se restaura la versión más reciente de cada archivo que el motor guardó en Astra.
                  Se reconstruye la estructura de carpetas y se comprueba el SHA-256 de cada parte.
                </p>
                {items.length === 0 && (
                  <p className="mt-2 flex items-center gap-1.5 text-[11px] text-amber-300">
                    <AlertCircle className="h-3.5 w-3.5" />
                    No hay archivos de esta copia en Astra. Ejecútala al menos una vez.
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-neutral-800 bg-neutral-950/60 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                  2 · Carpeta donde restaurar
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => void chooseDestination()}
                    className="flex items-center gap-2 rounded-lg border border-cyan-700/60 bg-cyan-950/30 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-950/60"
                  >
                    <FolderOpen className="h-4 w-4" /> Elegir carpeta
                  </button>
                  {destination && (
                    <span className="min-w-0 truncate font-mono text-[11px] text-neutral-300" title={destination}>
                      {destination}
                    </span>
                  )}
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-neutral-500">
                  Los archivos se escriben solo dentro de la carpeta elegida; las rutas relativas se validan
                  antes de escribir.
                </p>
              </div>
            </>
          )}

          {phase === 'restoring' && (
            <div className="rounded-xl border border-cyan-800/50 bg-cyan-950/20 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-cyan-200">
                <Loader2 className="h-4 w-4 animate-spin" /> Restaurando… {index}/{items.length}
              </div>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-neutral-800">
                <div className="h-full rounded-full bg-cyan-500 transition-all" style={{ width: `${percent}%` }} />
              </div>
              <p className="mt-3 truncate font-mono text-[11px] text-neutral-300" title={current}>
                {current || 'Preparando…'}
              </p>
              <p className="mt-1 text-[11px] text-neutral-500">{message}</p>
            </div>
          )}

          {phase === 'done' && (
            <div className="rounded-xl border border-emerald-800/50 bg-emerald-950/20 p-4">
              <p className="flex items-center gap-2 text-sm font-semibold text-emerald-200">
                <CheckCircle2 className="h-4 w-4" /> Restauración terminada
              </p>
              <p className="mt-2 text-xs text-neutral-300">
                {restored} de {items.length} archivos restaurados en{' '}
                <span className="break-all font-mono">{destination}</span>.
              </p>
            </div>
          )}

          {failed.length > 0 && (
            <details className="rounded-lg border border-red-900/50 bg-red-950/20 p-2 text-[11px] text-red-300">
              <summary className="cursor-pointer">{failed.length} incidencia(s)</summary>
              <ul className="mt-1 max-h-28 space-y-0.5 overflow-y-auto font-mono">
                {failed.map((error, i) => (
                  <li key={`${error}-${i}`} className="truncate" title={error}>
                    {error}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-neutral-800 px-5 py-3">
          {phase === 'restoring' ? (
            <button
              onClick={cancelRestore}
              className="flex items-center gap-1.5 rounded-lg border border-red-800/60 bg-red-950/30 px-3 py-2 text-xs font-semibold text-red-300 hover:bg-red-950/50"
            >
              <StopCircle className="h-4 w-4" /> Detener
            </button>
          ) : (
            <>
              <button
                onClick={onClose}
                className="flex items-center gap-1.5 rounded-lg border border-neutral-700 px-3 py-2 text-xs font-medium text-neutral-300 hover:bg-neutral-800"
              >
                <Folder className="h-4 w-4" /> Cerrar
              </button>
              <button
                onClick={() => void startRestore()}
                disabled={!destination || items.length === 0}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                {phase === 'done' ? 'Restaurar de nuevo' : 'Restaurar aquí'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
