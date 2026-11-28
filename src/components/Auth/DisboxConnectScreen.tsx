import React, { useState } from 'react';
import {
  Server,
  ArrowRight,
  ShieldCheck,
  Zap,
  HelpCircle,
  HardDrive,
  DownloadCloud,
  Copy,
  Check,
} from 'lucide-react';
import { useDisbox } from '../../context/DisboxContext';
import { isRealDiscordWebhookUrl, StorageEngine } from '../../services/storageEngine';
import { DiscordBoostTier, DiscordServer } from '../../types/disbox';
import brandLogo from '../../assets/images/disbox_brand_logo_1794413500675.jpg';

/** UX-41: validación estricta de URL (no simple búsqueda de substring). */
function isValidDiscordWebhookUrl(value: string): boolean {
  if (!isRealDiscordWebhookUrl(value)) return false;
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.toLowerCase();
    return (
      parsed.protocol === 'https:' &&
      !parsed.username &&
      !parsed.password &&
      !parsed.port &&
      !parsed.search &&
      !parsed.hash &&
      ['discord.com', 'discordapp.com', 'canary.discord.com', 'ptb.discord.com'].includes(host) &&
      /^\/api\/webhooks\/\d+\/[^/]+$/.test(parsed.pathname)
    );
  } catch {
    return false;
  }
}

export const DisboxConnectScreen: React.FC<{
  onConnected: () => void;
}> = ({ onConnected }) => {
  const {
    addServer,
    deleteServer,
    setActiveServerId,
    activeServerId,
    servers,
    initializeDiscordSync,
    syncAllToDiscord,
    restoreFromDiscordIndex,
    clearDemoData,
  } = useDisbox();

  const [mode, setMode] = useState<'connect' | 'restore'>('connect');

  // Connect new webhook state
  const [webhookUrl, setWebhookUrl] = useState('');
  const [serverName, setServerName] = useState('');
  const [boostTier, setBoostTier] = useState<DiscordBoostTier>(0);
  const [isTesting, setIsTesting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showGuide, setShowGuide] = useState(true);

  // Restore from Discord Index Message ID state
  const [restoreWebhook, setRestoreWebhook] = useState('');
  const [restoreMessageId, setRestoreMessageId] = useState('');
  const [isRestoring, setIsRestoring] = useState(false);

  // Created Index confirmation before entering
  const [createdIndexId, setCreatedIndexId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  const handleConnectRealWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMessage(null);

    const cleanUrl = webhookUrl.trim();
    if (!cleanUrl) {
      setErrorMsg('Por favor introduce la URL del Webhook de Discord.');
      return;
    }

    if (!isValidDiscordWebhookUrl(cleanUrl)) {
      setErrorMsg('La URL debe tener el formato: https://discord.com/api/webhooks/{id}/{token}');
      return;
    }

    setIsTesting(true);
    setStatusMessage('Verificando Webhook con Discord...');
    try {
      const test = await StorageEngine.testWebhook(cleanUrl);
      if (!test.ok) {
        setErrorMsg(test.error || 'No se pudo verificar el Webhook en Discord.');
        setStatusMessage(null);
        setIsTesting(false);
        return;
      }

      const derivedName =
        serverName.trim() || test.channelName?.replace('#', '') || 'Servidor Discord Principal';
      const maxSizes = { 0: 25, 1: 50, 2: 100, 3: 500 };
      const previousActiveServerId = activeServerId;

      // El índice guarda el ID del servidor: se añade el canal real antes de
      // inicializarlo para que ambos IDs coincidan. Si falla, se revierte el
      // servidor y se conservan los datos demo (UX-41).
      const newSrv = addServer({
        name: derivedName,
        color: '#5865F2',
        tier: boostTier,
        maxChunkSizeMb: maxSizes[boostTier],
        channels: [
          {
            id: 'chn_' + Math.random().toString(36).substring(2, 9),
            name: test.channelName?.replace('#', '') || 'almacen-disbox',
            webhookUrl: cleanUrl,
            category: 'general',
            isSimulated: false,
            status: 'online',
            lastPingMs: test.latencyMs || 25,
            totalChunksStored: 0,
            totalBytesStored: 0,
          },
        ],
      });
      setActiveServerId(newSrv.id);
      setStatusMessage('Creando Mensaje Índice Maestro en tu canal...');

      const cleanServerList: DiscordServer[] = [newSrv];
      const syncInit = await initializeDiscordSync(cleanUrl, cleanServerList);

      if (!syncInit.ok || !syncInit.indexMessageId) {
        deleteServer(newSrv.id);
        setActiveServerId(previousActiveServerId);
        setErrorMsg(
          syncInit.error ||
            'Webhook conectado, pero no se pudo crear el mensaje índice en Discord.'
        );
        setStatusMessage(null);
        return;
      }

      // Sólo tras confirmar el índice se limpian los datos de demostración.
      try {
        await clearDemoData();
      } catch {
        /* la limpieza de demo no invalida el canal real recién creado */
      }
      // El índice inicial se creó antes de limpiar la demo: se refresca sin bloquear la entrada.
      void syncAllToDiscord().catch(() => undefined);
      setCreatedIndexId(syncInit.indexMessageId);
      setStatusMessage(null);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al conectar con Discord');
      setStatusMessage(null);
    } finally {
      setIsTesting(false);
    }
  };

  const handleRestoreFromDiscord = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMessage('Leyendo índice y registros de texto en Discord...');
    setIsRestoring(true);

    try {
      const res = await restoreFromDiscordIndex(
        restoreWebhook,
        restoreMessageId,
        msg => setStatusMessage(msg)
      );

      if (!res.ok) {
        setErrorMsg(res.error || 'No se pudo restaurar la biblioteca desde Discord.');
        setStatusMessage(null);
        return;
      }

      onConnected();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al restaurar desde Discord.');
      setStatusMessage(null);
    } finally {
      setIsRestoring(false);
    }
  };

  const handleUseDemoServer = () => {
    // El modo demo debe activar un servidor simulado, nunca el primero real.
    let demoServer = servers.find(s => s.channels.some(c => c.isSimulated));
    if (!demoServer) {
      demoServer = addServer({
        name: 'Servidor demo',
        color: '#6366F1',
        tier: 0,
        maxChunkSizeMb: 25,
        channels: [
          {
            id: 'chn_' + Math.random().toString(36).substring(2, 9),
            name: 'general-storage',
            webhookUrl: 'https://discord.com/api/webhooks/simulated/' + Math.random().toString(36).substring(2, 7),
            category: 'general',
            isSimulated: true,
            status: 'online',
            lastPingMs: 22,
            totalChunksStored: 0,
            totalBytesStored: 0,
          },
        ],
      });
    }
    setActiveServerId(demoServer.id);
    onConnected();
  };

  return (
    <div className="astra-app flex min-h-screen flex-col items-center justify-center relative overflow-hidden bg-neutral-950 p-4 font-sans text-neutral-100 sm:p-6">
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-indigo-600/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-80 h-80 bg-purple-600/10 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-xl z-10 space-y-6">
        {/* Brand Lockup */}
        <div className="text-center space-y-2">
          <div className="w-16 h-16 rounded-2xl overflow-hidden bg-neutral-900 border border-indigo-500/30 flex items-center justify-center mx-auto shadow-xl">
            <img
              src={brandLogo}
              alt="Astra Drive Logo"
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Astra Drive</h1>
          <p className="text-xs text-neutral-400 max-w-md mx-auto leading-relaxed">
            Tu unidad en Discord. Sube archivos grandes y nosotros los dividimos en partes. Empieza en 1 minuto.
          </p>
        </div>

        {/* Main Connection Box */}
        <div className="space-y-5 rounded-2xl border border-neutral-800 bg-neutral-900 p-4 shadow-2xl sm:p-6">
          {/* Mode Switcher Tabs */}
          {!createdIndexId && (
            <div className="flex items-center gap-1 p-1 bg-neutral-950 rounded-xl border border-neutral-800">
              <button
                type="button"
                onClick={() => {
                  setMode('connect');
                  setErrorMsg(null);
                  setStatusMessage(null);
                }}
                className={`flex-1 py-2 px-3 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  mode === 'connect'
                    ? 'bg-neutral-800 text-white shadow-sm'
                    : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                <Server className="w-3.5 h-3.5 text-indigo-400" />
                <span>1 · Conectar un canal</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('restore');
                  setErrorMsg(null);
                  setStatusMessage(null);
                }}
                className={`flex-1 py-2 px-3 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  mode === 'restore'
                    ? 'bg-neutral-800 text-white shadow-sm'
                    : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                <DownloadCloud className="w-3.5 h-3.5 text-emerald-400" />
                <span>2 · Recuperar mi unidad</span>
              </button>
            </div>
          )}
          {!createdIndexId && (
            <p className="text-[11px] text-neutral-500 text-center -mt-2">
              ¿Es la primera vez? Conecta un canal. ¿Ya tenías archivos? Recupéralos desde Discord.
            </p>
          )}

          {/* Post-connect Index Key Confirmation Screen */}
          {createdIndexId ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-emerald-400 text-sm font-bold">
                <ShieldCheck className="w-5 h-5" />
                <span>Listo: tu unidad ya está conectada</span>
              </div>
              <p className="text-xs text-neutral-300 leading-relaxed">
                Copia este ID y fija en Discord el mensaje que se creó en tu canal. Con él y tu webhook podrás recuperar la unidad en otro navegador:
              </p>

              <div className="flex items-center gap-2">
                <code className="flex-1 px-3.5 py-2.5 rounded-xl bg-neutral-950 border border-neutral-700 font-mono text-xs text-indigo-300 select-all">
                  {createdIndexId}
                </code>
                <button
                  type="button"
                  onClick={async () => {
                    let ok = false;
                    try {
                      if (navigator.clipboard?.writeText && window.isSecureContext) {
                        await navigator.clipboard.writeText(createdIndexId);
                        ok = true;
                      }
                    } catch { /* se prueba el método clásico */ }
                    if (!ok) {
                      try {
                        const helper = document.createElement('textarea');
                        helper.value = createdIndexId;
                        helper.style.position = 'fixed';
                        helper.style.opacity = '0';
                        document.body.appendChild(helper);
                        helper.select();
                        ok = document.execCommand('copy');
                        document.body.removeChild(helper);
                      } catch { ok = false; }
                    }
                    if (!ok) {
                      setErrorMsg('No se pudo copiar al portapapeles.');
                      return;
                    }
                    setCopiedId(true);
                    setTimeout(() => setCopiedId(false), 2000);
                  }}
                  className="flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-white bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 rounded-xl transition-colors whitespace-nowrap"
                >
                  {copiedId ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedId ? 'Copiado' : 'Copiar ID'}</span>
                </button>
              </div>

              <p className="text-[11px] text-neutral-400">
                1) Copia el ID · 2) Fija el mensaje en Discord · 3) Entra a tu unidad
              </p>
              <button
                type="button"
                onClick={onConnected}
                className="w-full py-2.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl shadow-lg transition-all flex items-center justify-center gap-2"
              >
                <span>Entrar a mi unidad</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : mode === 'connect' ? (
            <form onSubmit={handleConnectRealWebhook} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-300 mb-1.5">
                  URL del webhook de Discord
                </label>
                <input
                  type="url"
                  required
                  placeholder="https://discord.com/api/webhooks/..."
                  value={webhookUrl}
                  onChange={e => setWebhookUrl(e.target.value)}
                  className="w-full text-xs font-mono bg-neutral-950 border border-neutral-700 focus:border-indigo-500 rounded-xl px-3.5 py-2.5 text-white placeholder-neutral-500 focus:outline-none transition-colors"
                />
                <p className="mt-1.5 text-[11px] text-neutral-500 leading-relaxed">
                  En Discord: Ajustes del canal › Integraciones › Webhooks › Copiar URL.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-300 mb-1">
                    Nombre del Servidor (Opcional)
                  </label>
                  <input
                    type="text"
                    placeholder="Mi Servidor Privado"
                    value={serverName}
                    onChange={e => setServerName(e.target.value)}
                    className="w-full text-xs bg-neutral-950 border border-neutral-700 focus:border-indigo-500 rounded-xl px-3 py-2 text-white placeholder-neutral-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-300 mb-1">
                    Tamaño máximo por parte
                  </label>
                  <select
                    value={boostTier}
                    onChange={e => setBoostTier(Number(e.target.value) as DiscordBoostTier)}
                    className="w-full text-xs bg-neutral-950 border border-neutral-700 focus:border-indigo-500 rounded-xl px-3 py-2 text-white focus:outline-none"
                  >
                    <option value={0}>Gratuito · hasta 25 MB por parte</option>
                    <option value={1}>Boost 1 · hasta 50 MB por parte</option>
                    <option value={2}>Boost 2 · hasta 100 MB por parte</option>
                    <option value={3}>Boost 3 · hasta 500 MB por parte</option>
                  </select>
                  <p className="mt-1 text-[11px] text-neutral-500">Si no sabes cuál elegir, deja Gratuito.</p>
                </div>
              </div>

              {statusMessage && (
                <div className="p-3 rounded-xl bg-indigo-950/30 border border-indigo-500/30 text-indigo-300 text-xs font-mono">
                  {statusMessage}
                </div>
              )}

              {errorMsg && (
                <div className="p-3 rounded-xl bg-red-950/40 border border-red-500/40 text-red-300 text-xs">
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={isTesting}
                className="w-full py-2.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 active:scale-[0.99] rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Zap className="w-4 h-4" />
                <span>{isTesting ? 'Conectando...' : 'Conectar y crear copia'}</span>
              </button>
              <p className="text-[11px] text-neutral-500 text-center">
                Crea un mensaje en tu canal para poder recuperar la unidad después.
              </p>
            </form>
          ) : (
            <form onSubmit={handleRestoreFromDiscord} className="space-y-4">
              <p className="text-xs text-neutral-400 leading-relaxed">
                Pega la URL de tu webhook y el ID o enlace del mensaje de recuperación. Se recuperarán archivos, carpetas y servidores.
              </p>

              <div>
                <label className="block text-xs font-medium text-neutral-300 mb-1.5">
                  URL del Webhook de Discord
                </label>
                <input
                  type="url"
                  required
                  placeholder="https://discord.com/api/webhooks/1234567890/token..."
                  value={restoreWebhook}
                  onChange={e => setRestoreWebhook(e.target.value)}
                  className="w-full text-xs font-mono bg-neutral-950 border border-neutral-700 focus:border-indigo-500 rounded-xl px-3.5 py-2.5 text-white placeholder-neutral-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-300 mb-1.5">
                  ID o enlace del mensaje de recuperación
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej: 1307381928371928319 o https://discord.com/channels/..."
                  value={restoreMessageId}
                  onChange={e => setRestoreMessageId(e.target.value)}
                  className="w-full text-xs font-mono bg-neutral-950 border border-neutral-700 focus:border-indigo-500 rounded-xl px-3.5 py-2.5 text-white placeholder-neutral-500 focus:outline-none"
                />
              </div>

              {statusMessage && (
                <div className="p-3 rounded-xl bg-indigo-950/30 border border-indigo-500/30 text-indigo-300 text-xs font-mono">
                  {statusMessage}
                </div>
              )}

              {errorMsg && (
                <div className="p-3 rounded-xl bg-red-950/40 border border-red-500/40 text-red-300 text-xs">
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={isRestoring}
                className="w-full py-2.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 active:scale-[0.99] rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <DownloadCloud className="w-4 h-4" />
                <span>{isRestoring ? 'Recuperando...' : 'Recuperar mi unidad'}</span>
              </button>
            </form>
          )}

          {/* Quick Sandbox / Demo Button */}
          {!createdIndexId && (
            <div className="pt-3 border-t border-neutral-800 text-center">
              <button
                type="button"
                onClick={handleUseDemoServer}
                className="w-full py-2 text-xs font-medium text-neutral-300 hover:text-white bg-neutral-800 hover:bg-neutral-750 border border-neutral-700/80 rounded-xl transition-colors flex items-center justify-center gap-2"
              >
                <HardDrive className="w-3.5 h-3.5 text-indigo-400" />
                <span>Probar sin conectar (modo demo)</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <p className="mt-1.5 text-[11px] text-neutral-500">
                No sube nada a Discord; puedes conectarte después.
              </p>
            </div>
          )}
        </div>

        {/* Step-by-step Guide Accordion */}
        <div className="bg-neutral-900/60 border border-neutral-800 rounded-xl overflow-hidden text-xs">
          <button
            type="button"
            onClick={() => setShowGuide(!showGuide)}
            className="w-full p-3.5 text-left font-medium text-neutral-300 hover:text-white flex items-center justify-between"
          >
            <span className="flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-indigo-400" />
              <span>Primera vez: 4 pasos para crear tu webhook (≈2 min)</span>
            </span>
            <span className="font-mono text-neutral-500">{showGuide ? '▲' : '▼'}</span>
          </button>

          {showGuide && (
            <div className="p-4 pt-1 border-t border-neutral-800/60 text-neutral-400 space-y-2 text-[11px] leading-relaxed">
              <ol className="list-decimal list-inside space-y-1.5">
                <li>Crea un servidor de Discord privado o entra en uno donde seas administrador.</li>
                <li>Haz clic derecho en un canal de texto &gt; <b>Ajustes del canal</b> &gt; <b>Integraciones</b> &gt; <b>Webhooks</b>.</li>
                <li>Pulsa <b>Crear Webhook</b> y haz clic en <b>Copiar URL del Webhook</b>.</li>
                <li>Pega la URL arriba. Astra Drive creará un mensaje en ese canal y te dará su ID para recuperar la unidad desde cualquier lugar.</li>
              </ol>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
