import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cloud,
  CloudUpload,
  Download,
  FolderSync,
  HardDrive,
  History,
  Info,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  StopCircle,
  Trash2,
} from 'lucide-react';
import { useDisbox } from '../../context/DisboxContext';
import { formatBytes } from '../../utils/crypto';
import { DEVICE_BACKUP_ENABLED } from '../../config/version';
import { RestoreBackupModal } from './RestoreBackupModal';
import { BackupExplorer } from './BackupExplorer';

const INTERVAL_OPTIONS = [
  { minutes: 5, label: 'Cada 5 minutos' },
  { minutes: 15, label: 'Cada 15 minutos' },
  { minutes: 30, label: 'Cada 30 minutos' },
  { minutes: 60, label: 'Cada hora' },
  { minutes: 180, label: 'Cada 3 horas' },
  { minutes: 720, label: 'Cada 12 horas' },
  { minutes: 1440, label: 'Cada día' },
];

const PHASE_LABELS: Record<string, string> = {
  scanning: 'Analizando carpeta',
  hashing: 'Calculando cambios',
  uploading: 'Subiendo',
  verifying: 'Verificando',
  done: 'Completada',
  error: 'Error',
};

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    ok: 'border-emerald-800/60 bg-emerald-950/40 text-emerald-300',
    partial: 'border-amber-800/60 bg-amber-950/40 text-amber-300',
    error: 'border-red-800/60 bg-red-950/40 text-red-300',
    cancelled: 'border-neutral-700 bg-neutral-800/60 text-neutral-300',
  };
  const labels: Record<string, string> = {
    ok: 'Correcta',
    partial: 'Parcial',
    error: 'Fallida',
    cancelled: 'Cancelada',
  };
  return (
    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${styles[status] || styles.cancelled}`}>
      {labels[status] || status}
    </span>
  );
}

/**
 * Panel de copias automáticas. Las copias se programan aquí, pero el motor y
 * sus handles viven en BackupFolderModal (siempre montado), así que siguen
 * ejecutándose con el modal cerrado y con la ventana oculta en la bandeja.
 */
export const BackupsView: React.FC = () => {
  const {
    backupJobs,
    backupRuntime,
    updateBackupJob,
    deleteBackupJob,
    requestBackupRun,
    requestBackupCancel,
    isBackupJobRunnable,
    setIsBackupModalOpen,
    setBackupModalMode,
    requestConfirm,
  } = useDisbox();

  const [restoreJobId, setRestoreJobId] = useState<string | null>(null);
  const [section, setSection] = useState<'explorer' | 'jobs'>('explorer');
  const isElectron = typeof window !== 'undefined' && !!window.astraDesktop?.isElectron;
  const restoreJob = backupJobs.find(job => job.id === restoreJobId) || null;
  const now = Date.now();
  const pending = backupJobs.filter(
    job =>
      !job.paused &&
      isBackupJobRunnable(job) &&
      !backupRuntime[job.id]?.running &&
      (job.nextRunAt || 0) <= now
  );
  const runningCount = backupJobs.filter(job => backupRuntime[job.id]?.running).length;
  const deviceJob = backupJobs.find(job => job.sourceKind === 'device');
  const folderJobs = backupJobs.filter(job => job.sourceKind !== 'device');
  const attentionJobs = backupJobs.filter(job => {
    const history = job.history || [];
    const last = history[history.length - 1];
    return (
      !!job.error ||
      (!job.paused && !isBackupJobRunnable(job)) ||
      last?.status === 'error' ||
      last?.status === 'partial'
    );
  });

  const openModal = (mode: 'folder' | 'device') => {
    setBackupModalMode(mode);
    setIsBackupModalOpen(true);
  };

  const setFrequency = (jobId: string, minutes: number) => {
    updateBackupJob(jobId, {
      intervalMinutes: minutes,
      nextRunAt: Date.now() + minutes * 60_000,
    });
  };

  const togglePause = (jobId: string, paused: boolean) => {
    updateBackupJob(jobId, {
      paused,
      nextRunAt: paused ? undefined : Date.now(),
    });
  };

  const confirmDelete = (jobId: string, name: string) => {
    requestConfirm({
      title: `¿Eliminar la copia de «${name}»?`,
      message: 'Se dejará de copiar esa carpeta. Los archivos ya subidos a Astra Drive no se borrarán.',
      confirmText: 'Eliminar copia',
      isDestructive: true,
      onConfirm: () => deleteBackupJob(jobId),
    });
  };

  return (
    <div className="space-y-5 max-w-7xl">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-neutral-800">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold tracking-tight text-white">
            <FolderSync className="h-5 w-5 text-cyan-400" />
            Copias de seguridad
          </h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-neutral-400">
            Como iCloud, pero para Windows con Astra: copia automática, incremental y en segundo
            plano. Tus archivos copiados se exploran aquí y no se mezclan con Mi unidad.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => openModal('folder')}
            className="flex items-center gap-1.5 rounded-lg border border-cyan-800/60 bg-cyan-950/40 px-3 py-2 text-xs font-medium text-cyan-200 transition-colors hover:bg-cyan-950/70"
          >
            <Plus className="h-3.5 w-3.5" />
            Añadir carpeta
          </button>
        </div>
      </div>

      <div className="flex items-center gap-1 rounded-xl border border-neutral-800 bg-neutral-900/60 p-1" role="tablist" aria-label="Secciones de copias">
        <button
          type="button"
          role="tab"
          aria-selected={section === 'explorer'}
          onClick={() => setSection('explorer')}
          className={`astra-nav-pill astra-pressable flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium ${
            section === 'explorer' ? 'is-active text-white' : 'text-neutral-400 hover:text-neutral-200'
          }`}
        >
          <FolderSync className="h-3.5 w-3.5" />
          Explorador de copias
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'jobs'}
          onClick={() => setSection('jobs')}
          className={`astra-nav-pill astra-pressable px-3 py-1.5 text-xs font-medium ${
            section === 'jobs' ? 'is-active text-white' : 'text-neutral-400 hover:text-neutral-200'
          }`}
        >
          Copias programadas ({backupJobs.length})
        </button>
      </div>

      {section === 'explorer' ? (
        <BackupExplorer onOpenJobs={() => setSection('jobs')} />
      ) : (
        <>
      {DEVICE_BACKUP_ENABLED && (
        <section className="rounded-2xl border border-cyan-800/50 bg-gradient-to-br from-cyan-950/40 via-neutral-900 to-neutral-900 p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-cyan-700/50 bg-cyan-950/60 text-cyan-300">
                <Cloud className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-white">Copia de este dispositivo</h3>
                  <span className="rounded-full border border-cyan-700/60 bg-cyan-950/60 px-2 py-0.5 text-[10px] text-cyan-300">
                    V3 · tipo iCloud
                  </span>
                  {deviceJob?.paused && (
                    <span className="rounded-full border border-neutral-700 bg-neutral-800 px-2 py-0.5 text-[10px] text-neutral-300">
                      Desactivada
                    </span>
                  )}
                  {deviceJob && backupRuntime[deviceJob.id]?.running && (
                    <span className="rounded-full border border-cyan-700/60 bg-cyan-950/60 px-2 py-0.5 text-[10px] text-cyan-200">
                      Copiando…
                    </span>
                  )}
                </div>
                <p className="mt-1 max-w-xl text-[11px] leading-relaxed text-neutral-400">
                  Todo lo accesible del equipo salvo la carpeta del sistema y los archivos bloqueados.
                  La primera copia sube todo; las siguientes solo los cambios.
                </p>
                {deviceJob && (
                  <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-400">
                    <span>
                      Última: {deviceJob.lastRunAt ? new Date(deviceJob.lastRunAt).toLocaleString() : 'nunca'}
                    </span>
                    <span>
                      Próxima: {deviceJob.paused
                        ? 'desactivada'
                        : deviceJob.nextRunAt
                          ? new Date(deviceJob.nextRunAt).toLocaleString()
                          : 'pendiente'}
                    </span>
                    <span>
                      Conserva {deviceJob.retentionCopies || 3} copia{(deviceJob.retentionCopies || 3) === 1 ? '' : 's'}
                    </span>
                  </p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {deviceJob ? (
                <>
                  <button
                    disabled={!isBackupJobRunnable(deviceJob)}
                    onClick={() => requestBackupRun(deviceJob.id)}
                    className="flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Copiar ahora
                  </button>
                  <button
                    onClick={() => togglePause(deviceJob.id, !deviceJob.paused)}
                    className="flex items-center gap-1.5 rounded-lg border border-neutral-700 px-3 py-2 text-xs font-medium text-neutral-300 hover:bg-neutral-800"
                  >
                    {deviceJob.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                    {deviceJob.paused ? 'Activar automática' : 'Desactivar'}
                  </button>
                  {isElectron && (
                    <button
                      onClick={() => setRestoreJobId(deviceJob.id)}
                      title="Restaurar la última copia en una carpeta local"
                      className="flex items-center gap-1.5 rounded-lg border border-emerald-800/60 bg-emerald-950/30 px-3 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-950/50"
                    >
                      <Download className="h-3.5 w-3.5" /> Restaurar
                    </button>
                  )}
                  <button
                    onClick={() => openModal('device')}
                    className="rounded-lg border border-neutral-700 px-3 py-2 text-xs font-medium text-neutral-300 hover:bg-neutral-800"
                  >
                    Opciones
                  </button>
                </>
              ) : (
                <button
                  onClick={() => openModal('device')}
                  className="flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-cyan-500"
                >
                  <CloudUpload className="h-3.5 w-3.5" /> Configurar copia
                </button>
              )}
            </div>
          </div>
          {!isElectron && (
            <p className="mt-3 flex items-center gap-1.5 text-[11px] text-amber-300">
              <Info className="h-3.5 w-3.5" />
              La copia del dispositivo necesita la app de Electron v3; en el navegador solo podrás
              configurar copias de carpetas.
            </p>
          )}
        </section>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/70 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-neutral-500">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            Copias activas
          </div>
          <p className="mt-2 text-2xl font-semibold text-white">
            {backupJobs.filter(job => !job.paused).length}
            <span className="ml-1 text-xs font-normal text-neutral-500">de {backupJobs.length}</span>
          </p>
        </div>
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/70 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-neutral-500">
            <CloudUpload className="h-3.5 w-3.5 text-cyan-400" />
            En curso
          </div>
          <p className="mt-2 text-2xl font-semibold text-white">{runningCount}</p>
        </div>
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/70 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-neutral-500">
            <HardDrive className="h-3.5 w-3.5 text-indigo-400" />
            Modo de ejecución
          </div>
          <p className="mt-2 text-sm font-medium text-white">
            {isElectron ? 'Bandeja del sistema' : 'Pestaña del navegador'}
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-neutral-500">
            {isElectron
              ? 'Puedes cerrar la ventana: las copias siguen con la app en los iconos ocultos.'
              : 'Mantén esta pestaña abierta para que se cumplan los intervalos.'}
          </p>
        </div>
      </div>

      {attentionJobs.length > 0 && (
        <section className="rounded-xl border border-red-900/50 bg-red-950/20 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-300" />
              <div>
                <h3 className="text-xs font-semibold text-red-200">
                  {attentionJobs.length === 1
                    ? 'Una copia necesita atención'
                    : `${attentionJobs.length} copias necesitan atención`}
                </h3>
                <ul className="mt-1 space-y-0.5 text-[11px] text-red-200/80">
                  {attentionJobs.slice(0, 4).map(job => (
                    <li key={job.id} className="truncate">
                      {job.name}: {job.error || 'la última ejecución terminó con incidencias'}
                    </li>
                  ))}
                  {attentionJobs.length > 4 && <li>… y {attentionJobs.length - 4} más</li>}
                </ul>
              </div>
            </div>
            <button
              onClick={() => openModal(attentionJobs[0].sourceKind === 'device' ? 'device' : 'folder')}
              className="rounded-lg border border-red-800/60 bg-red-900/30 px-3 py-1.5 text-[11px] font-medium text-red-100 hover:bg-red-900/50"
            >
              Revisar la primera
            </button>
          </div>
        </section>
      )}

      {pending.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-800/50 bg-amber-950/25 p-3">
          <p className="flex items-center gap-2 text-xs text-amber-200">
            <AlertTriangle className="h-4 w-4" />
            {pending.length === 1
              ? 'Hay 1 copia pendiente de su intervalo.'
              : `Hay ${pending.length} copias pendientes de su intervalo.`}
          </p>
          <button
            onClick={() => pending.forEach(job => requestBackupRun(job.id))}
            className="rounded-lg border border-amber-700/60 bg-amber-900/40 px-3 py-1.5 text-xs font-medium text-amber-100 hover:bg-amber-900/60"
          >
            Ejecutar pendientes
          </button>
        </div>
      )}

      {backupJobs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-neutral-700 bg-neutral-900/40 px-6 py-14 text-center">
          <FolderSync className="mx-auto h-10 w-10 text-neutral-600" />
          <h3 className="mt-3 text-base font-semibold text-neutral-200">Todavía no hay copias automáticas</h3>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-neutral-500">
            Configura la copia de todo el dispositivo o elige una carpeta local, un destino en Astra
            y cada cuánto se debe copiar. La primera sube todo y las siguientes solo lo nuevo. Usa
            «Añadir carpeta» para empezar.
          </p>
        </div>
      ) : folderJobs.length > 0 ? (
        <div className="space-y-3">
          {folderJobs.map(job => {
            const runtime = backupRuntime[job.id];
            const progress = runtime?.progress;
            const percent = progress?.bytesTotal
              ? Math.min(100, Math.round((progress.bytesDone / progress.bytesTotal) * 100))
              : progress?.total
                ? Math.min(100, Math.round((progress.index / progress.total) * 100))
                : 0;
            const runnable = isBackupJobRunnable(job);
            const due = !job.paused && (job.nextRunAt || 0) <= now;
            const eta = progress?.etaMs && progress.etaMs > 0
              ? ` · ${Math.ceil(progress.etaMs / 60000)} min restantes`
              : '';

            return (
              <section key={job.id} className="rounded-xl border border-neutral-800 bg-neutral-900/70 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate text-sm font-semibold text-white">{job.name}</h3>
                      {job.sourceKind === 'device' && (
                        <span className="rounded-full border border-cyan-800/60 bg-cyan-950/40 px-2 py-0.5 text-[10px] text-cyan-300">
                          Dispositivo
                        </span>
                      )}
                      {job.paused && (
                        <span className="rounded-full border border-neutral-700 bg-neutral-800/60 px-2 py-0.5 text-[10px] text-neutral-300">
                          Pausada
                        </span>
                      )}
                      {due && !job.paused && (
                        <span className="rounded-full border border-amber-800/60 bg-amber-950/40 px-2 py-0.5 text-[10px] text-amber-300">
                          Pendiente
                        </span>
                      )}
                      {runtime?.running && (
                        <span className="rounded-full border border-cyan-800/60 bg-cyan-950/40 px-2 py-0.5 text-[10px] text-cyan-300">
                          Copiando…
                        </span>
                      )}
                    </div>
                    <p className="mt-1 truncate text-[11px] text-neutral-500" title={job.nativePath || undefined}>
                      {job.sourceKind === 'device'
                        ? 'Todo el dispositivo salvo la carpeta del sistema'
                        : job.sourceKind === 'native-path' && job.nativePath
                          ? job.nativePath
                          : job.sourceKind === 'web-handle'
                            ? job.needsReselect
                              ? 'Carpeta del navegador · vuelve a elegirla en Opciones avanzadas'
                              : 'Carpeta del navegador'
                            : 'Archivos seleccionados manualmente'}
                      {' → '}
                      <span className="text-neutral-400">{job.targetFolderName || 'Mi unidad (raíz)'}</span>
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 text-[11px] text-neutral-500">
                      <Clock className="h-3 w-3" />
                      {job.paused
                        ? 'Sin programación mientras esté pausada'
                        : job.nextRunAt
                          ? `Próxima copia: ${new Date(job.nextRunAt).toLocaleString()}${due ? ' (pendiente)' : ''}`
                          : 'A la espera de la primera copia'}
                      {job.lastRunAt ? ` · Última: ${new Date(job.lastRunAt).toLocaleString()}` : ''}
                    </p>
                    {!runnable && (
                      <p className="mt-1 flex items-center gap-1.5 text-[11px] text-amber-300">
                        <AlertTriangle className="h-3 w-3" />
                        Esta copia no puede ejecutarse aquí. Ábrela desde el lanzador de Astra o
                        vuelve a elegir la carpeta en Opciones avanzadas.
                      </p>
                    )}
                    {job.error && (
                      <p className="mt-1 flex items-start gap-1.5 text-[11px] text-red-300">
                        <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                        <span className="break-words">{job.error}</span>
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1.5 text-[11px] text-neutral-400">
                      Frecuencia
                      <select
                        value={job.intervalMinutes}
                        onChange={event => setFrequency(job.id, Number(event.target.value))}
                        className="rounded-md border border-neutral-700 bg-neutral-800 px-2 py-1 text-[11px] text-neutral-200"
                      >
                        {INTERVAL_OPTIONS.map(option => (
                          <option key={option.minutes} value={option.minutes}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <span className="text-[10px] text-neutral-500">
                      Conserva {job.retentionCopies || 3}
                    </span>
                    {runtime?.running ? (
                      <button
                        onClick={() => requestBackupCancel(job.id)}
                        className="flex items-center gap-1.5 rounded-lg border border-red-800/60 bg-red-950/30 px-2.5 py-1.5 text-[11px] font-medium text-red-300 hover:bg-red-950/50"
                      >
                        <StopCircle className="h-3.5 w-3.5" />
                        Cancelar
                      </button>
                    ) : (
                      <button
                        disabled={!runnable}
                        onClick={() => requestBackupRun(job.id)}
                        className="flex items-center gap-1.5 rounded-lg border border-cyan-800/60 bg-cyan-950/30 px-2.5 py-1.5 text-[11px] font-medium text-cyan-200 hover:bg-cyan-950/50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Copiar ahora
                      </button>
                    )}
                    <button
                      onClick={() => togglePause(job.id, !job.paused)}
                      className="flex items-center gap-1.5 rounded-lg border border-neutral-700 px-2.5 py-1.5 text-[11px] font-medium text-neutral-300 hover:bg-neutral-800"
                    >
                      {job.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                      {job.paused ? 'Reanudar' : 'Pausar'}
                    </button>
                    {isElectron && (
                      <button
                        onClick={() => setRestoreJobId(job.id)}
                        title="Restaurar la última copia en una carpeta local"
                        className="flex items-center gap-1.5 rounded-lg border border-emerald-800/60 bg-emerald-950/30 px-2.5 py-1.5 text-[11px] font-medium text-emerald-200 hover:bg-emerald-950/50"
                      >
                        <Download className="h-3.5 w-3.5" /> Restaurar
                      </button>
                    )}
                    <button
                      onClick={() => openModal(job.sourceKind === 'device' ? 'device' : 'folder')}
                      className="rounded-lg border border-neutral-700 px-2.5 py-1.5 text-[11px] font-medium text-neutral-300 hover:bg-neutral-800"
                    >
                      Opciones avanzadas
                    </button>
                    <button
                      onClick={() => confirmDelete(job.id, job.name)}
                      title="Eliminar copia"
                      className="rounded-lg border border-neutral-800 p-1.5 text-neutral-500 hover:border-red-800/60 hover:text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {progress && (
                  <div className="mt-3 rounded-lg border border-neutral-800 bg-neutral-950/50 p-3">
                    <div className="flex items-center justify-between gap-3 text-[11px] text-neutral-400">
                      <span className="truncate">
                        {PHASE_LABELS[progress.phase] || progress.phase}
                        {progress.file ? ` · ${progress.file}` : ''}
                      </span>
                      <span className="shrink-0 tabular-nums">
                        {percent}%{eta}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-neutral-800">
                      <div
                        className={`h-full rounded-full transition-all ${
                          progress.phase === 'error' ? 'bg-red-500' : 'bg-cyan-500'
                        }`}
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                    {progress.bytesTotal > 0 && (
                      <p className="mt-1.5 text-[10px] text-neutral-500">
                        {formatBytes(progress.bytesDone)} de {formatBytes(progress.bytesTotal)}
                        {progress.total > 0 ? ` · ${progress.index}/${progress.total} archivos` : ''}
                      </p>
                    )}
                  </div>
                )}

                {(job.history || []).length > 0 && (
                  <details className="mt-3 group">
                    <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[11px] font-medium text-neutral-400 hover:text-neutral-200">
                      <History className="h-3.5 w-3.5" />
                      Últimas ejecuciones ({(job.history || []).length})
                      <span className="text-neutral-600 transition-transform group-open:rotate-90">›</span>
                    </summary>
                    <div className="mt-2 space-y-1">
                      {[...(job.history || [])].reverse().slice(0, 5).map(entry => (
                        <div
                          key={entry.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-neutral-950/40 px-2.5 py-1.5 text-[10px] text-neutral-500"
                        >
                          <span className="flex items-center gap-2">
                            <StatusBadge status={entry.status} />
                            {new Date(entry.finishedAt).toLocaleString()}
                          </span>
                          <span className="tabular-nums">
                            {entry.uploaded} subidos · {entry.updated} actualizados · {entry.skipped} sin cambios
                            {entry.bytesUploaded ? ` · ${formatBytes(entry.bytesUploaded)}` : ''}
                          </span>
                          {(entry.status === 'error' || entry.status === 'partial') && (
                            <span className="w-full truncate text-red-300" title={entry.errorText || undefined}>
                              {entry.errorText
                                ? `Error: ${entry.errorText}`
                                : entry.status === 'error'
                                  ? 'La copia no se pudo completar.'
                                  : `${entry.errors} archivo(s) con errores.`}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </details>
                )}

                {job.lastSummary && (
                  <p className="mt-2 flex items-center gap-1.5 text-[10px] text-neutral-500">
                    <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                    {job.lastSummary}
                  </p>
                )}
              </section>
            );
          })}
        </div>
      ) : null}

      <p className="pb-4 text-[10px] leading-relaxed text-neutral-600">
        Las copias se ejecutan mientras la app esté abierta (en Electron también con la ventana
        oculta en la bandeja). No hay ejecución con la app completamente cerrada ni cifrado de
        extremo a extremo.
      </p>
        </>
      )}

      {restoreJob && (
        <RestoreBackupModal job={restoreJob} onClose={() => setRestoreJobId(null)} />
      )}
    </div>
  );
};
