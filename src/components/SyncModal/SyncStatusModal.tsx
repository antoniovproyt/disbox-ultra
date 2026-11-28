import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  RefreshCw,
  Copy,
  Check,
  ShieldCheck,
  AlertCircle,
  DownloadCloud,
  MessageSquareText,
  Pin,
} from 'lucide-react';
import { useDisbox } from '../../context/DisboxContext';

export const SyncStatusModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
}> = ({ isOpen, onClose }) => {
  const {
    discordSyncState,
    getPrimaryRealWebhookUrl,
    syncAllToDiscord,
    restoreFromDiscordIndex,
    files,
    folders,
  } = useDisbox();

  const [copiedId, setCopiedId] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [showRestore, setShowRestore] = useState(false);
  const [restoreWebhook, setRestoreWebhook] = useState(getPrimaryRealWebhookUrl() || '');
  const [restoreMsgId, setRestoreMsgId] = useState('');
  const [restoreProgress, setRestoreProgress] = useState<string | null>(null);
  const wasOpenRef = useRef(false);

  // UX-37: al abrir, el campo debe reflejar el webhook principal vigente.
  // Sólo al abrir: un cambio de contexto posterior no debe borrar lo escrito.
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setRestoreWebhook(getPrimaryRealWebhookUrl() || '');
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, getPrimaryRealWebhookUrl]);

  if (!isOpen) return null;

  const primaryWebhook = getPrimaryRealWebhookUrl();
  const maskedWebhook = primaryWebhook
    ? primaryWebhook.replace(/webhooks\/(\d+)\/(.+)/, 'webhooks/$1/••••••••')
    : 'No hay webhook real configurado';

  const handleCopyIndexId = async () => {
    const id = discordSyncState.indexMessageId;
    if (!id) return;
    let ok = false;
    try {
      if (navigator.clipboard?.writeText && window.isSecureContext) {
        await navigator.clipboard.writeText(id);
        ok = true;
      }
    } catch { /* se prueba el método clásico */ }
    if (!ok) {
      try {
        const helper = document.createElement('textarea');
        helper.value = id;
        helper.style.position = 'fixed';
        helper.style.opacity = '0';
        document.body.appendChild(helper);
        helper.select();
        ok = document.execCommand('copy');
        document.body.removeChild(helper);
      } catch { ok = false; }
    }
    if (!ok) {
      setFeedback({ type: 'err', text: 'No se pudo copiar al portapapeles.' });
      return;
    }
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const handleSyncNow = async () => {
    setIsSyncing(true);
    setFeedback(null);
    try {
      const res = await syncAllToDiscord();
      if (res.ok) {
        setFeedback({
          type: 'ok',
          text: `Catálogo guardado en mensajes de texto de Discord (Índice #${res.indexMessageId}).`,
        });
      } else {
        setFeedback({
          type: 'err',
          text: res.error || 'No se pudo sincronizar con Discord.',
        });
      }
    } catch (err) {
      // UX-38: un rechazo no debe dejar el spinner colgado.
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo sincronizar con Discord.',
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const handleRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restoreWebhook.trim() || !restoreMsgId.trim()) return;
    setIsSyncing(true);
    setFeedback(null);
    setRestoreProgress('Conectando con el canal de Discord...');

    try {
      const res = await restoreFromDiscordIndex(restoreWebhook, restoreMsgId, msg => {
        setRestoreProgress(msg);
      });

      if (res.ok) {
        setFeedback({
          type: 'ok',
          text: `Biblioteca restaurada: ${res.filesCount} archivos y ${res.foldersCount} carpetas recuperados.`,
        });
        setShowRestore(false);
        setRestoreMsgId('');
      } else {
        setFeedback({
          type: 'err',
          text: res.error || 'Error al restaurar desde Discord.',
        });
      }
    } catch (err) {
      // UX-38: mismo criterio que al guardar: el botón se rehabilita siempre.
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error al restaurar desde Discord.',
      });
    } finally {
      setIsSyncing(false);
      setRestoreProgress(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-indigo-950/60 text-indigo-400">
              <MessageSquareText className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">
                Estado de la copia en Discord
              </h3>
              <p className="text-xs text-neutral-400">
                Qué se guarda: archivos, carpetas y dónde está cada parte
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

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {/* Status summary */}
          <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-neutral-400">Estado de Sincronización</span>
              {discordSyncState.status === 'synced' ? (
                <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Sincronizado en Discord</span>
                </span>
              ) : discordSyncState.status === 'syncing' || isSyncing ? (
                <span className="flex items-center gap-1.5 text-indigo-400 font-medium">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Sincronizando...</span>
                </span>
              ) : discordSyncState.status === 'error' ? (
                <span className="flex items-center gap-1.5 text-red-400 font-medium">
                  <AlertCircle className="w-4 h-4" />
                  <span>Error de sincronización</span>
                </span>
              ) : (
                <span className="text-amber-400 font-medium">Aún sin copia · pulsa «Guardar catálogo» para crearla</span>
              )}
            </div>

            <div className="pt-2 border-t border-neutral-800/80 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-neutral-400">Webhook Principal</span>
                <span className="font-mono text-neutral-300 truncate max-w-[280px]">
                  {maskedWebhook}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="text-neutral-400">Con copia en Discord</span>
                <span className="font-mono tabular-nums text-neutral-300">
                  {files.filter(f => f.discordRecordMessageIds?.length).length} archivos ·{' '}
                  {folders.filter(f => f.discordRecordMessageId).length} carpetas
                </span>
              </div>

              {discordSyncState.lastSyncedAt && (
                <div className="flex items-center justify-between text-xs">
                  <span className="text-neutral-400">Última confirmación</span>
                  <span className="font-mono tabular-nums text-neutral-400">
                    {new Date(discordSyncState.lastSyncedAt).toLocaleString('es-ES')}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Index Message ID recovery key */}
          <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Pin className="w-3.5 h-3.5 text-indigo-400" />
                <span>Clave de recuperación (ID del mensaje)</span>
              </span>
            </div>

            {discordSyncState.indexMessageId ? (
              <div className="flex items-center gap-2">
                <code className="flex-1 px-3 py-2 rounded-lg bg-neutral-900 border border-neutral-800 font-mono text-xs text-indigo-300 select-all truncate">
                  {discordSyncState.indexMessageId}
                </code>
                <button
                  onClick={() => { void handleCopyIndexId(); }}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  {copiedId ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedId ? 'Copiado' : 'Copiar ID'}</span>
                </button>
              </div>
            ) : (
              <p className="text-xs text-neutral-400">
                Aún no hay mensaje de recuperación. Pulsa «Guardar catálogo en Discord» para crearlo.
              </p>
            )}

            <p className="text-[11px] text-neutral-400 leading-relaxed">
              Fija este mensaje en Discord. Con él y tu webhook puedes recuperar la unidad en otro navegador. El ID no cambia al subir archivos nuevos.
            </p>
          </div>

          {(discordSyncState.lastError || feedback) && (
            <div
              className={`p-3 rounded-xl border text-xs ${
                feedback?.type === 'ok'
                  ? 'bg-emerald-950/30 border-emerald-800/60 text-emerald-300'
                  : 'bg-red-950/40 border-red-800/60 text-red-300'
              }`}
            >
              {feedback?.text || discordSyncState.lastError}
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={handleSyncNow}
              disabled={isSyncing || !primaryWebhook}
              className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Guardando copia…' : 'Guardar catálogo en Discord'}</span>
            </button>

            <button
              onClick={() => setShowRestore(prev => !prev)}
              className="flex items-center gap-2 px-4 py-2 text-xs font-medium text-neutral-300 hover:text-white bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <DownloadCloud className="w-3.5 h-3.5 text-indigo-400" />
              <span>Recuperar con otro ID</span>
            </button>
          </div>

          {/* Inline Restore Panel */}
          {showRestore && (
            <form
              onSubmit={handleRestore}
              className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 space-y-3"
            >
              <div className="text-xs font-semibold text-white">Recuperar unidad desde Discord</div>
              <p className="text-[11px] text-amber-300">
                Esta acción reemplaza la biblioteca actual. Los archivos de Discord no se borran.
              </p>
              <div>
                <label className="block text-[11px] text-neutral-400 mb-1">
                  URL del Webhook de Discord
                </label>
                <input
                  type="url"
                  required
                  value={restoreWebhook}
                  onChange={e => setRestoreWebhook(e.target.value)}
                  placeholder="https://discord.com/api/webhooks/..."
                  className="w-full text-xs font-mono bg-neutral-900 border border-neutral-700 focus:border-indigo-500 rounded-lg px-3 py-2 text-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-neutral-400 mb-1">
                  ID o enlace del Mensaje Índice en Discord
                </label>
                <input
                  type="text"
                  required
                  value={restoreMsgId}
                  onChange={e => setRestoreMsgId(e.target.value)}
                  placeholder="Ej: 1307381928371928319 o https://discord.com/channels/..."
                  className="w-full text-xs font-mono bg-neutral-900 border border-neutral-700 focus:border-indigo-500 rounded-lg px-3 py-2 text-white focus:outline-none"
                />
              </div>
              {restoreProgress && (
                <p className="text-[11px] font-mono text-indigo-400">{restoreProgress}</p>
              )}
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowRestore(false)}
                  className="px-3 py-1.5 text-xs text-neutral-400 hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSyncing}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg transition-colors"
                >
                  {isSyncing ? 'Restaurando…' : 'Restaurar y reemplazar lo actual'}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-neutral-800 bg-neutral-950 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-white bg-neutral-800 hover:bg-neutral-700 rounded-lg transition-colors"
          >
            Listo
          </button>
        </div>
      </div>
    </div>
  );
};
