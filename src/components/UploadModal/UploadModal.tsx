import React, { useEffect, useRef, useState } from 'react';
import {
  CloudUpload,
  X,
  Cpu,
  Server,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { useDisbox } from '../../context/DisboxContext';
import { formatBytes } from '../../utils/crypto';
import { isRealDiscordWebhookUrl } from '../../services/storageEngine';

export const UploadModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
}> = ({ isOpen, onClose }) => {
  const {
    uploadFileList,
    settings,
    updateSettings,
    servers,
    isUploading,
    uploadQueue,
    clearCompletedUploads,
  } = useDisbox();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [chunkSizeMb, setChunkSizeMb] = useState(settings.defaultChunkSizeMb || 8);
  const [selectedServerId, setSelectedServerId] = useState<string>(
    settings.strategy.preferredServerId || servers[0]?.id || ''
  );
  const [uploadResultNotice, setUploadResultNotice] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setChunkSizeMb(settings.defaultChunkSizeMb || 8);
      setSelectedServerId(settings.strategy.preferredServerId || servers[0]?.id || '');
    }
  }, [isOpen, settings.defaultChunkSizeMb, settings.strategy.preferredServerId, servers]);

  if (!isOpen) return null;

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const addFiles = (incoming: File[]) => {
    if (incoming.length === 0) return;
    setUploadResultNotice(null);
    setSelectedFiles(prev => {
      // NEW-E02: soltar otra tanda no debe descartar la selección anterior.
      const seen = new Set(prev.map(f => `${f.name}|${f.size}|${f.lastModified}`));
      const unique = incoming.filter(f => {
        const key = `${f.name}|${f.size}|${f.lastModified}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      return unique.length > 0 ? [...prev, ...unique] : prev;
    });
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      addFiles(Array.from(e.dataTransfer.files));
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      addFiles(Array.from(e.target.files));
    }
    // NEW-E01: sin limpiar el value, volver a elegir el mismo archivo no dispara onChange.
    e.target.value = '';
  };

  const handleStartUpload = async () => {
    if (selectedFiles.length === 0) return;
    setUploadResultNotice(null);

    if (selectedServerId) {
      updateSettings({
        strategy: {
          ...settings.strategy,
          preferredServerId: selectedServerId,
        },
      });
    }

    const filesToUpload = [...selectedFiles];
    setSelectedFiles([]);
    const result = await uploadFileList(filesToUpload, chunkSizeMb, selectedServerId || undefined);

    if (result.failed > 0) {
      setUploadResultNotice({
        type: 'err',
        text: `${result.failed} archivo(s) no se pudieron confirmar en Discord y se revirtieron para evitar pérdidas: ${result.errors[0]}`,
      });
    } else if (result.succeeded > 0) {
      setUploadResultNotice({
        type: 'ok',
        text: `${result.succeeded} archivo(s) subidos y confirmados en mensajes de texto de Discord.`,
      });
    }
  };

  const totalBytesSelected = selectedFiles.reduce((acc, f) => acc + f.size, 0);
  const targetServer = servers.find(s => s.id === selectedServerId) || servers[0];
  const isRealDiscordWebhook = targetServer?.channels.some(
    c => !c.isSimulated && isRealDiscordWebhookUrl(c.webhookUrl)
  );

  const visibleQueueTasks = uploadQueue.filter(
    t =>
      t.status === 'uploading' ||
      t.status === 'chunking' ||
      t.status === 'retrying' ||
      t.status === 'syncing_metadata' ||
      t.status === 'error'
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-indigo-950/60 text-indigo-400">
              <CloudUpload className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Subir a Discord</h3>
              <p className="text-xs text-neutral-400">
                Cada parte se confirma en Discord antes de dar el archivo por subido · parte actual: {chunkSizeMb} MB
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-4 overflow-y-auto">
          {/* Target Discord Server Selector */}
          <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-neutral-300 flex items-center gap-1.5">
                <Server className="w-4 h-4 text-indigo-400" />
                <span>Servidor donde se guardarán las partes</span>
              </span>
              {isRealDiscordWebhook ? (
                <span className="text-[11px] font-mono text-emerald-400 flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Discord conectado</span>
                </span>
              ) : (
                <span className="text-[11px] font-mono text-neutral-400">
                  Modo demo: no sube a Discord
                </span>
              )}
            </div>

            <select
              value={selectedServerId}
              onChange={e => setSelectedServerId(e.target.value)}
              className="w-full text-xs font-medium bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-indigo-500 cursor-pointer"
            >
              {servers.map(s => {
                const hasReal = s.channels.some(
                  c => !c.isSimulated && isRealDiscordWebhookUrl(c.webhookUrl)
                );
                return (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.channels.length} canales) {hasReal ? '· Webhook Real' : ''}
                  </option>
                );
              })}
            </select>
          </div>

          {/* Dropzone */}
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all ${
              isDragging
                ? 'border-indigo-500 bg-indigo-500/10'
                : 'border-neutral-700 hover:border-neutral-500 bg-neutral-950/50'
            }`}
          >
            <input
              type="file"
              multiple
              ref={fileInputRef}
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="w-12 h-12 rounded-full bg-neutral-800 flex items-center justify-center text-neutral-400 mx-auto mb-2.5">
              <CloudUpload className="w-6 h-6 text-indigo-400" />
            </div>
            <p className="text-sm font-semibold text-white mb-0.5">
              Arrastra archivos aquí o haz clic para explorar
            </p>
            <p className="text-xs text-neutral-400">
              También puedes arrastrar archivos a cualquier parte de la ventana. Se dividirán en partes automáticamente.
            </p>
          </div>

          {/* Selected Files List */}
          {selectedFiles.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-neutral-400">
                <span>Archivos seleccionados ({selectedFiles.length})</span>
                <span className="font-mono tabular-nums">{formatBytes(totalBytesSelected)}</span>
              </div>
              <div className="max-h-36 overflow-y-auto space-y-1 p-2 bg-neutral-950 rounded-lg border border-neutral-800">
                {selectedFiles.map((f, i) => {
                  const estChunks = Math.max(1, Math.ceil(f.size / (chunkSizeMb * 1024 * 1024)));
                  return (
                    <div
                      key={i}
                      className="flex items-center justify-between text-xs py-1 px-2 rounded bg-neutral-900 border border-neutral-800"
                    >
                      <span className="truncate text-neutral-200 max-w-xs">{f.name}</span>
                      <div className="flex items-center gap-2 text-neutral-400 font-mono tabular-nums text-[11px]">
                        <span>{formatBytes(f.size)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-indigo-400">
                          {estChunks} {estChunks === 1 ? 'parte' : 'partes'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Chunking Size Settings */}
          <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-neutral-300 flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-indigo-400" />
                <span>Tamaño de cada parte</span>
              </span>
              <span className="font-mono text-indigo-400 font-bold">{chunkSizeMb} MB</span>
            </div>
            <p className="text-[11px] text-neutral-500">Si dudas, elige 8 MB.</p>

            <div className="grid grid-cols-4 gap-2">
              {[4, 8, 9, 24].map(size => (
                <button
                  key={size}
                  type="button"
                  onClick={() => setChunkSizeMb(size)}
                  className={`py-1.5 text-xs font-mono font-medium rounded-lg border transition-all whitespace-nowrap ${
                    chunkSizeMb === size
                      ? 'bg-indigo-600 text-white border-indigo-500 shadow-sm'
                      : 'bg-neutral-900 text-neutral-400 border-neutral-800 hover:text-white'
                  }`}
                >
                  {size} MB {size === 8 ? '(recomendado)' : size === 24 ? '(Boost alto)' : ''}
                </button>
              ))}
            </div>
            {chunkSizeMb > 9 && (
              <p className="text-[11px] text-amber-300/90">
                Los servidores gratuitos limitan cada archivo a 10 MB. Sin Boost Nivel 2+, usa 8 MB o 4 MB (Astra Drive lo ajustará automáticamente si recibe HTTP 413).
              </p>
            )}
          </div>

          {uploadResultNotice && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                uploadResultNotice.type === 'ok'
                  ? 'bg-emerald-950/30 border-emerald-800/60 text-emerald-300'
                  : 'bg-red-950/40 border-red-800/60 text-red-300'
              }`}
            >
              {uploadResultNotice.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{uploadResultNotice.text}</span>
            </div>
          )}

          {/* Active & Error Upload Tasks Monitor */}
          {visibleQueueTasks.length > 0 && (
            <div className="space-y-2 p-3 rounded-xl bg-neutral-950 border border-neutral-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-indigo-300">
                  {isUploading ? 'Subiendo y confirmando en Discord…' : 'Cola de subidas'}
                </span>
                {!isUploading && (
                  <button
                    type="button"
                    onClick={clearCompletedUploads}
                    className="text-[11px] text-neutral-400 hover:text-white"
                  >
                    Limpiar historial
                  </button>
                )}
              </div>
              {visibleQueueTasks.map((task, idx) => (
                <div key={idx} className="space-y-1">
                  <div className="flex items-center justify-between text-xs text-neutral-300">
                    <span className="truncate max-w-[240px] font-medium">{task.fileName}</span>
                    <span
                      className={`font-mono tabular-nums ${
                        task.status === 'error'
                          ? 'text-red-400'
                          : task.status === 'retrying'
                          ? 'text-amber-400'
                          : 'text-indigo-400'
                      }`}
                    >
                      {task.status === 'error'
                        ? 'Error'
                        : task.status === 'syncing_metadata'
                        ? 'Guardando texto...'
                        : `${task.percent}%`}
                    </span>
                  </div>
                  {task.status !== 'error' && (
                    <div className="w-full bg-neutral-800 h-1.5 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-150 ${
                          task.status === 'retrying' ? 'bg-amber-500' : 'bg-indigo-500'
                        }`}
                        style={{ width: `${task.percent}%` }}
                      />
                    </div>
                  )}
                  <div className="text-[11px] text-neutral-400 flex items-center justify-between gap-2">
                    <span className="truncate max-w-xs">
                      {task.errorMessage ||
                        task.retryInfo ||
                        task.targetChannelName ||
                        'Preparando envío…'}
                    </span>
                    <span className="font-mono tabular-nums shrink-0">
                      Parte {task.currentChunkIndex} de {task.totalChunks}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-neutral-800 bg-neutral-950">
          <div className="text-xs text-neutral-400">
            Se guardará en: <span className="text-white font-mono">{targetServer?.name || 'Servidor'}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-neutral-400 hover:text-white transition-colors"
            >
              Cerrar
            </button>
            <button
              type="button"
              disabled={selectedFiles.length === 0 || isUploading}
              onClick={handleStartUpload}
              className="flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg shadow-sm transition-all"
            >
              <CloudUpload className="w-4 h-4" />
              <span>
                {isUploading
                  ? 'Subiendo…'
                  : selectedFiles.length > 0
                    ? `Subir ${selectedFiles.length} ${selectedFiles.length === 1 ? 'archivo' : 'archivos'}`
                    : 'Subir archivos'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
