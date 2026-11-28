import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Check,
  Clock,
  Copy,
  Download,
  FolderOpen,
  HardDrive,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Server,
  ShieldCheck,
  Trash2,
  UserRound,
  Link2,
  Boxes,
  Bot,
  Cloud,
  KeyRound,
  LogIn,
  UserPlus,
  AlertTriangle,
} from 'lucide-react';
import { useDisbox } from '../../context/DisboxContext';
import { DiscordChannel, DiscordServer } from '../../types/disbox';
import { formatBytes } from '../../utils/crypto';
import { isRealDiscordWebhookUrl, StorageEngine } from '../../services/storageEngine';
import { astraAccount } from '../../services/astraDriveAccount';

const ENV_WEBHOOK = String((import.meta as any).env?.VITE_ASTRA_WEBHOOK_URL || '');

function maskWebhook(url: string): string {
  const match = url.match(/^(https:\/\/[^/]+\/api\/webhooks\/[^/]+\/)[^/]+/i);
  return match ? match[1] + '••••••••••••' : url || '—';
}

export const AccountView: React.FC<{ onDisconnect: () => void }> = ({ onDisconnect }) => {
  const {
    account,
    updateAccount,
    astraSession,
    astraSyncing,
    astraSyncError,
    astraLastSyncAt,
    registerAstra,
    loginAstra,
    logoutAstra,
    deleteAstraAccount,
    syncAstra,
    restoreAstraRecovery,
    servers,
    folders,
    files,
    activities,
    addServer,
    addChannel,
    updateChannel,
    deleteChannel,
    testChannelWebhook,
    checkAllChannelsHealth,
    isCheckingHealth,
    checkingChannelIds,
    requestConfirm,
    discordSyncState,
    syncAllToDiscord,
    exportManifestJson,
    getPrimaryRealWebhookUrl,
    totalBytesStored,
    totalChunksStored,
    totalFilesCount,
  } = useDisbox();

  const [draft, setDraft] = useState({
    displayName: account.displayName,
    handle: account.handle,
    avatar: account.avatar,
    bio: account.bio,
  });
  const [profileSaved, setProfileSaved] = useState(false);
  const [showAddWebhook, setShowAddWebhook] = useState(false);
  const [targetServerId, setTargetServerId] = useState('');
  const [newChannelName, setNewChannelName] = useState('');
  const [newWebhookUrl, setNewWebhookUrl] = useState(ENV_WEBHOOK);
  const [newCategory, setNewCategory] = useState<DiscordChannel['category']>('general');
  const [adding, setAdding] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [editingChannelId, setEditingChannelId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authUsername, setAuthUsername] = useState('');
  const [authIdentifier, setAuthIdentifier] = useState('');
  const [authPin, setAuthPin] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [astraMessage, setAstraMessage] = useState<string | null>(null);
  const [astraSyncStatus, setAstraSyncStatus] = useState<{
    astra: { lastSyncedAt: number; servers: number; channels: number };
    apps: Array<{ key: string; updatedAt: number }>;
  } | null>(null);
  const [mirrorStatus, setMirrorStatus] = useState<{
    channels: {
      accounts: { name: string; configured: boolean };
      pato: { name: string; configured: boolean };
    };
    appCount: number;
  } | null>(null);
  const [mirrorBusy, setMirrorBusy] = useState(false);
  const [mirrorMessage, setMirrorMessage] = useState<string | null>(null);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreMessage, setRestoreMessage] = useState<string | null>(null);
  const [deletePin, setDeletePin] = useState('');

  const [botStatus, setBotStatus] = useState<{ configured: boolean; adminConfigured: boolean } | null>(null);
  const [botInfo, setBotInfo] = useState<{ username?: string; id?: string } | null>(null);
  const [guilds, setGuilds] = useState<Array<{ id: string; name: string }>>([]);
  const [selectedGuild, setSelectedGuild] = useState('');
  const [botChannels, setBotChannels] = useState<Array<{ id: string; name: string; type: number }>>([]);
  const [selectedChannel, setSelectedChannel] = useState('');
  const [webhookName, setWebhookName] = useState('Astra Drive');
  const [botBusy, setBotBusy] = useState(false);
  const [botMessage, setBotMessage] = useState<string | null>(null);

  useEffect(() => {
    setDraft({
      displayName: account.displayName,
      handle: account.handle,
      avatar: account.avatar,
      bio: account.bio,
    });
  }, [account]);

  const channels = useMemo(
    () => servers.flatMap(server => server.channels.map(channel => ({ server, channel }))),
    [servers]
  );
  const realChannels = channels.filter(x => !x.channel.isSimulated);
  const healthyChannels = realChannels.filter(x => x.channel.status === 'online');
  const primaryWebhook = getPrimaryRealWebhookUrl();

  const copy = async (text: string, key: string) => {
    let ok = false;
    try {
      if (navigator.clipboard?.writeText && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch { /* se prueba el método clásico */ }
    if (!ok) {
      try {
        const helper = document.createElement('textarea');
        helper.value = text;
        helper.style.position = 'fixed';
        helper.style.opacity = '0';
        document.body.appendChild(helper);
        helper.select();
        ok = document.execCommand('copy');
        document.body.removeChild(helper);
      } catch { ok = false; }
    }
    if (!ok) {
      setFormError('No se pudo copiar al portapapeles.');
      return;
    }
    setCopied(key);
    setTimeout(() => setCopied(null), 1800);
  };

  const saveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.displayName.trim()) return;
    updateAccount({
      displayName: draft.displayName.trim(),
      handle: draft.handle.trim().replace(/^@/, ''),
      avatar: draft.avatar.trim().slice(0, 4) || '🛰️',
      bio: draft.bio.trim(),
    });
    setProfileSaved(true);
    setTimeout(() => setProfileSaved(false), 2000);
  };

  const addWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const url = newWebhookUrl.trim();
    if (!isRealDiscordWebhookUrl(url)) {
      setFormError('Pega una URL válida: https://discord.com/api/webhooks/{id}/{token}');
      return;
    }

    setAdding(true);
    try {
      // Validar antes de mutar: un webhook inválido no debe dejar servidor huérfano.
      const probe = await StorageEngine.testWebhook(url);
      if (!probe.ok) {
        setFormError(probe.error || 'No se pudo verificar el webhook con Discord.');
        return;
      }

      let serverId = targetServerId || servers[0]?.id;
      if (!serverId) {
        const created = addServer({
          name: 'Mi unidad Discord',
          color: '#6366F1',
          tier: 0,
          maxChunkSizeMb: 25,
          channels: [],
        });
        serverId = created.id;
      }

      let name = newChannelName.trim().replace(/^#/, '');
      if (!name) {
        name = (probe.channelName || '').replace(/^#/, '') || 'canal-austral';
      }

      addChannel(serverId, {
        name,
        webhookUrl: url,
        category: newCategory,
        isSimulated: false,
        status: 'untested',
      });

      setNewChannelName('');
      setNewWebhookUrl('');
      setShowAddWebhook(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo añadir el webhook.');
    } finally {
      setAdding(false);
    }
  };

  const verifyChannel = async (server: DiscordServer, channel: DiscordChannel) => {
    await testChannelWebhook(server.id, channel.id);
  };

  const saveChannelName = (server: DiscordServer, channel: DiscordChannel) => {
    if (!editName.trim()) return;
    updateChannel(server.id, { ...channel, name: editName.trim().replace(/^#/, '') });
    setEditingChannelId(null);
  };

  const removeChannel = (server: DiscordServer, channel: DiscordChannel) => {
    requestConfirm({
      title: 'Quitar webhook',
      message: `Se quitará "${channel.name}" de ${server.name}. Los archivos ya subidos no se borran de Discord.`,
      confirmText: 'Quitar',
      isDestructive: true,
      onConfirm: () => deleteChannel(server.id, channel.id),
    });
  };

  const syncNow = async () => {
    setSyncing(true);
    setSyncMessage(null);
    try {
      const res = await syncAllToDiscord();
      setSyncMessage(res.ok ? 'Índice sincronizado en Discord.' : res.error || 'No se pudo sincronizar.');
    } finally {
      setSyncing(false);
    }
  };

  const disconnect = () => {
    requestConfirm({
      title: 'Cerrar sesión',
      message: 'Volverás a la pantalla de conexión. Tus webhooks y archivos se conservan en este dispositivo.',
      confirmText: 'Cerrar sesión',
      isDestructive: true,
      onConfirm: onDisconnect,
    });
  };

  useEffect(() => {
    astraAccount.botStatus().then(setBotStatus).catch(() => setBotStatus(null));
  }, []);

  useEffect(() => {
    if (!astraSession) { setAstraSyncStatus(null); return; }
    astraAccount.syncStatus(astraSession.token).then(setAstraSyncStatus).catch(() => setAstraSyncStatus(null));
  }, [astraSession?.token, astraLastSyncAt]);

  useEffect(() => {
    if (!astraSession) { setMirrorStatus(null); return; }
    astraAccount.mirrorStatus(astraSession.token).then(setMirrorStatus).catch(() => setMirrorStatus(null));
  }, [astraSession?.token, astraLastSyncAt]);

  useEffect(() => {
    if (!astraSession || !botStatus?.configured || !botStatus.adminConfigured) return;
    Promise.all([
      astraAccount.botMe(astraSession.token),
      astraAccount.botGuilds(astraSession.token),
    ])
      .then(([me, list]) => {
        setBotInfo(me);
        setGuilds(list.guilds);
        setSelectedGuild(prev => prev || list.guilds[0]?.id || '');
      })
      .catch(err => setBotMessage(err instanceof Error ? err.message : 'No se pudo consultar el bot.'));
  }, [astraSession?.token, botStatus?.configured, botStatus?.adminConfigured]);

  useEffect(() => {
    if (!astraSession || !selectedGuild || !botStatus?.configured || !botStatus.adminConfigured) return;
    astraAccount
      .botChannels(astraSession.token, selectedGuild)
      .then(res => {
        setBotChannels(res.channels);
        setSelectedChannel(prev => prev || res.channels[0]?.id || '');
      })
      .catch(err => setBotMessage(err instanceof Error ? err.message : 'No se pudieron listar los canales.'));
  }, [astraSession?.token, selectedGuild, botStatus?.configured, botStatus?.adminConfigured]);

  const submitAstraAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAstraMessage(null);
    try {
      if (authMode === 'register') {
        await registerAstra(authEmail.trim(), authUsername.trim(), authPin);
        setAstraMessage('Cuenta Astra creada y sincronizada.');
      } else {
        await loginAstra(authIdentifier.trim(), authPin);
        setAstraMessage('Sesión Astra iniciada.');
      }
      setAuthPin('');
      setAuthEmail('');
      setAuthUsername('');
      setAuthIdentifier('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'No se pudo completar la autenticación.');
    }
  };

  const syncAstraNow = async () => {
    setAstraMessage(null);
    try {
      await syncAstra();
      setAstraMessage('Cuenta Astra sincronizada con este dispositivo.');
    } catch (err) {
      setAstraMessage(err instanceof Error ? err.message : 'No se pudo sincronizar la cuenta.');
    }
  };

  const performRestoreFromAccount = async () => {
    setRestoreBusy(true);
    setRestoreMessage(null);
    try {
      const result = await restoreAstraRecovery({ overwrite: true });
      if (result.ok) {
        const r = result.restored;
        const parts = [
          r.files ? `${r.files} archivo(s)` : null,
          r.folders ? `${r.folders} carpeta(s)` : null,
          r.activities ? `${r.activities} actividad(es)` : null,
          r.indexMessageId ? 'ID' : null,
          r.indexPages ? `${r.indexPages} página(s)` : null,
          r.primaryWebhookUrl ? 'webhook' : null,
        ].filter(Boolean);
        const origin = r.source === 'discord' ? ' desde Discord' : '';
        setRestoreMessage(`Restaurado${origin}: ${parts.join(', ') || 'datos disponibles'}.`);
      } else {
        setRestoreMessage(result.error || 'No hay datos que restaurar en la cuenta.');
      }
    } catch (err) {
      setRestoreMessage(err instanceof Error ? err.message : 'No se pudo restaurar desde la cuenta.');
    } finally {
      setRestoreBusy(false);
    }
  };

  const restoreFromAccountNow = () => {
    if (!astraSession || restoreBusy) return;
    if (files.length || folders.length || activities.length) {
      requestConfirm({
        title: 'Restaurar espacio de trabajo desde la cuenta',
        message: `Esto reemplazará ${files.length} archivo(s), ${folders.length} carpeta(s) y ` +
          `${activities.length} actividad(es) de este dispositivo con la copia guardada en Astra. ` +
          'Los archivos y sus partes siguen en Discord.',
        confirmText: 'Restaurar',
        cancelText: 'Cancelar',
        isDestructive: true,
        onConfirm: () => { void performRestoreFromAccount(); },
      });
      return;
    }
    void performRestoreFromAccount();
  };

  const publishMirrorNow = async () => {
    if (!astraSession || mirrorBusy) return;
    setMirrorBusy(true);
    setMirrorMessage(null);
    try {
      const result = await astraAccount.publishMirror(astraSession.token);
      const posted = Number(result.account.posted) + result.apps.filter(app => app.posted).length;
      const errors = [result.account, ...result.apps]
        .filter(item => item.error)
        .map(item => item.error as string);
      setMirrorMessage(errors.length
        ? `${posted} elemento(s) publicados. Avisos: ${errors.join(' | ')}`
        : `${posted} elemento(s) publicados en los canales de Discord.`);
      setMirrorStatus(await astraAccount.mirrorStatus(astraSession.token));
    } catch (err) {
      setMirrorMessage(err instanceof Error ? err.message : 'No se pudo publicar en Discord.');
    } finally {
      setMirrorBusy(false);
    }
  };

  const logoutAstraNow = async () => {
    await logoutAstra();
    setGuilds([]);
    setBotChannels([]);
    setBotInfo(null);
    setAstraMessage('Sesión Astra cerrada. Tus datos siguen en este dispositivo.');
  };

  const removeAstraNow = () => {
    if (!deletePin.trim()) {
      setAstraMessage('Escribe tu PIN para eliminar la cuenta del servidor.');
      return;
    }
    requestConfirm({
      title: 'Eliminar cuenta Astra',
      message: 'Se borrará la cuenta y su copia en el servidor. Los archivos en Discord no se eliminan.',
      confirmText: 'Eliminar cuenta',
      isDestructive: true,
      onConfirm: async () => {
        try {
          await deleteAstraAccount(deletePin);
          setDeletePin('');
          setAstraMessage('Cuenta Astra eliminada del servidor.');
        } catch (err) {
          setAstraMessage(err instanceof Error ? err.message : 'No se pudo eliminar la cuenta.');
        }
      },
    });
  };

  const createBotWebhook = async () => {
    if (!astraSession || !selectedChannel) return;
    setBotBusy(true);
    setBotMessage(null);
    try {
      const created = await astraAccount.botCreateWebhook(
        astraSession.token,
        selectedChannel,
        webhookName.trim() || 'Astra Drive'
      );
      // El webhook pertenece al gremio elegido: debe ir a ese servidor local,
      // no al primero de la lista (que puede ser un servidor demo ajeno).
      const guild = guilds.find(g => g.id === selectedGuild);
      const guildName = guild?.name?.trim();
      const matchingServer = guildName
        ? servers.find(s => s.name.trim().toLowerCase() === guildName.toLowerCase())
        : undefined;
      let serverId = matchingServer?.id;
      if (!serverId) {
        const createdServer = addServer({
          name: guildName || 'Mi unidad Discord',
          color: '#6366F1',
          tier: 0,
          maxChunkSizeMb: 25,
          channels: [],
        });
        serverId = createdServer.id;
      }
      addChannel(serverId, {
        name: created.name || 'Astra Drive',
        webhookUrl: created.url,
        category: 'general',
        isSimulated: false,
        status: 'untested',
      });
      setBotMessage(`Webhook creado en ${guildName || 'Discord'} y añadido a Astra Drive.`);
    } catch (err) {
      setBotMessage(err instanceof Error ? err.message : 'El bot no pudo crear el webhook.');
    } finally {
      setBotBusy(false);
    }
  };

  const statusLabel = (channel: DiscordChannel) =>
    channel.status === 'online' ? 'Activo' : channel.status === 'error' ? 'Con error' : 'Sin verificar';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-neutral-800">
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
            <UserRound className="w-5 h-5 text-indigo-400" />
            <span>Mi cuenta</span>
          </h2>
          <p className="text-xs text-neutral-400 mt-1">
            Tu perfil, el uso de almacenamiento y tus webhooks de Discord, todo desde Astra Drive.
          </p>
        </div>
        <button
          onClick={() => checkAllChannelsHealth()}
          disabled={isCheckingHealth}
          className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-neutral-900 border border-neutral-800 text-neutral-300 hover:border-indigo-500 hover:text-white transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isCheckingHealth ? 'animate-spin' : ''}`} />
          {isCheckingHealth ? 'Comprobando…' : 'Comprobar webhooks'}
        </button>
      </div>

      <section className="bg-neutral-900 border border-neutral-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Cloud className="w-4 h-4 text-indigo-400" />
              Cuenta Astra Drive
            </h3>
            <p className="text-[11px] text-neutral-400 mt-1">
              Entra con correo y PIN para sincronizar tu unidad entre dispositivos.
            </p>
          </div>
          {astraSession && (
            <div className="flex items-center gap-2">
              <span className="text-[10px] px-2 py-0.5 rounded-full border border-emerald-800/60 bg-emerald-950/30 text-emerald-300">
                Sesión activa
              </span>
              <button
                onClick={syncAstraNow}
                disabled={astraSyncing}
                className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-white bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 rounded-lg disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${astraSyncing ? 'animate-spin' : ''}`} />
                Sincronizar cuenta
              </button>
            </div>
          )}
        </div>

        {!astraSession ? (
          <form onSubmit={submitAstraAuth} className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 space-y-3">
            <div className="flex gap-2">
              {(['login', 'register'] as const).map(mode => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => { setAuthMode(mode); setAuthError(null); }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors ${
                    authMode === mode
                      ? 'bg-indigo-600 border-indigo-500 text-white'
                      : 'bg-neutral-900 border-neutral-700 text-neutral-400 hover:text-white'
                  }`}
                >
                  {mode === 'login' ? <LogIn className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                  {mode === 'login' ? 'Iniciar sesión' : 'Crear cuenta'}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {authMode === 'register' ? (
                <>
                  <label className="block">
                    <span className="block text-[11px] font-medium text-neutral-400 mb-1">Correo</span>
                    <input
                      type="email"
                      required
                      value={authEmail}
                      onChange={e => setAuthEmail(e.target.value)}
                      placeholder="tu@correo.com"
                      className="w-full text-xs bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-[11px] font-medium text-neutral-400 mb-1">Nombre visible</span>
                    <input
                      required
                      value={authUsername}
                      onChange={e => setAuthUsername(e.target.value)}
                      placeholder="Anton"
                      className="w-full text-xs bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                    />
                  </label>
                </>
              ) : (
                <label className="block">
                  <span className="block text-[11px] font-medium text-neutral-400 mb-1">Correo o código Astra</span>
                  <input
                    required
                    value={authIdentifier}
                    onChange={e => setAuthIdentifier(e.target.value)}
                    placeholder="tu@correo.com o código AST/DBX"
                    className="w-full text-xs bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                  />
                </label>
              )}
              <label className="block">
                <span className="block text-[11px] font-medium text-neutral-400 mb-1">PIN (mín. 4 caracteres)</span>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={authPin}
                  onChange={e => setAuthPin(e.target.value)}
                  className="w-full text-xs bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                />
              </label>
            </div>
            {authError && (
              <p className="text-[11px] text-red-300 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5" /> {authError}
              </p>
            )}
            <button
              type="submit"
              disabled={astraSyncing}
              className="w-full py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg disabled:opacity-50"
            >
              {astraSyncing ? 'Conectando…' : authMode === 'login' ? 'Entrar en mi cuenta Astra' : 'Crear cuenta y sincronizar'}
            </button>
          </form>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 space-y-1.5 text-[11px]">
              <p className="text-neutral-500">Correo</p>
              <p className="font-mono text-indigo-300 truncate">{astraSession.email}</p>
              <p className="text-neutral-500 pt-1">Código de sincronía</p>
              <p className="font-mono text-white">{astraSession.syncCode}</p>
              {astraSession.isAdmin && <p className="text-emerald-300 pt-1">Administrador de Discord</p>}
            </div>
            <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 space-y-2">
              <p className="text-[11px] text-neutral-500">
                Última sincronización de la cuenta Astra:{' '}
                <span className="text-neutral-200">
                  {astraLastSyncAt ? new Date(astraLastSyncAt).toLocaleString() : 'Nunca'}
                </span>
              </p>
              <label className="block">
                <span className="block text-[11px] font-semibold text-red-300 mb-1">Zona peligrosa · confirma tu PIN para eliminar la cuenta Astra</span>
                <input
                  type="password"
                  value={deletePin}
                  onChange={e => setDeletePin(e.target.value)}
                  className="w-full text-xs bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={logoutAstraNow}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700"
                >
                  <LogOut className="w-3.5 h-3.5" /> Salir de Astra Drive
                </button>
                <button
                  onClick={removeAstraNow}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded-lg bg-red-950/30 hover:bg-red-950/50 text-red-300 border border-red-900/60"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Eliminar cuenta Astra
                </button>
              </div>
            </div>
          </div>
        )}
        {(astraMessage || astraSyncError) && (
          <p className="text-[11px] text-indigo-300 flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5" /> {astraMessage || astraSyncError}
          </p>
        )}
      </section>

      <section className="bg-neutral-900 border border-neutral-800 rounded-2xl p-5 space-y-4">
        <div>
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Bot className="w-4 h-4 text-indigo-400" />
            Crear webhooks desde el bot
          </h3>
          <p className="text-[11px] text-neutral-400 mt-1">
            Necesitas permisos de administrador en el servidor. Si no los tienes, pídelos al administrador.
          </p>
        </div>

        {botStatus === null ? (
          <p className="text-[11px] text-neutral-500">Comprobando configuración del bot…</p>
        ) : !botStatus.configured ? (
          <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 space-y-2 text-[11px] text-neutral-400">
            <p className="flex items-center gap-1.5 text-amber-300">
              <KeyRound className="w-3.5 h-3.5" /> Falta el token del bot.
            </p>
            <p>
              Añade <code className="font-mono text-indigo-300">DISCORD_BOT_TOKEN</code> a{' '}
              <code className="font-mono text-indigo-300">.env.local</code> y reinicia Astra Drive.
              Permisos mínimos: <strong>Ver canales</strong> y <strong>Gestionar webhooks</strong>.
            </p>
            <p className="text-neutral-500">Nunca pegues el token en el chat ni en un archivo sincronizado.</p>
          </div>
        ) : !botStatus.adminConfigured ? (
          <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 space-y-2 text-[11px] text-neutral-400">
            <p className="flex items-center gap-1.5 text-amber-300">
              <AlertTriangle className="w-3.5 h-3.5" /> Falta definir el administrador.
            </p>
            <p>
              Pon tu correo en <code className="font-mono text-indigo-300">ASTRA_ADMIN_EMAIL</code> en{' '}
              <code className="font-mono text-indigo-300">.env.local</code>, reinicia y entra con esa cuenta.
              Así nadie más podrá gestionar el bot.
            </p>
          </div>
        ) : !astraSession ? (
          <p className="text-[11px] text-neutral-400">
            Inicia sesión en una cuenta Astra para poder gestionar el bot.
          </p>
        ) : (
          <div className="space-y-3">
            {botInfo?.username && (
              <p className="text-[11px] text-neutral-400">
                Bot conectado: <span className="font-mono text-indigo-300">{botInfo.username}</span>
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block">
                <span className="block text-[11px] font-medium text-neutral-400 mb-1">Servidor</span>
                <select
                  value={selectedGuild}
                  onChange={e => { setSelectedGuild(e.target.value); setSelectedChannel(''); }}
                  className="w-full text-xs bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                >
                  <option value="">Selecciona un servidor</option>
                  {guilds.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="block text-[11px] font-medium text-neutral-400 mb-1">Canal</span>
                <select
                  value={selectedChannel}
                  onChange={e => setSelectedChannel(e.target.value)}
                  className="w-full text-xs bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                >
                  <option value="">Selecciona un canal</option>
                  {botChannels.map(c => <option key={c.id} value={c.id}>#{c.name}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="block text-[11px] font-medium text-neutral-400 mb-1">Nombre del webhook</span>
                <input
                  value={webhookName}
                  onChange={e => setWebhookName(e.target.value)}
                  className="w-full text-xs bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                />
              </label>
            </div>
            <button
              onClick={createBotWebhook}
              disabled={botBusy || !selectedChannel}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              {botBusy ? 'Creando…' : 'Crear webhook en este canal'}
            </button>
          </div>
        )}
        {botMessage && (
          <p className="text-[11px] text-indigo-300 flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5" /> {botMessage}
          </p>
        )}
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        {/* Columna izquierda: perfil y almacenamiento */}
        <div className="space-y-5">
          <section className="bg-neutral-900 border border-neutral-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-indigo-600 to-purple-600 border border-indigo-400/40 flex items-center justify-center text-2xl shadow-lg shrink-0">
                {account.avatar || '🛰️'}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-white truncate">{account.displayName}</p>
                <p className="text-xs text-neutral-400 truncate">
                  {account.handle ? '@' + account.handle : 'Sin alias'}
                </p>
                <p className="text-[11px] text-neutral-500 flex items-center gap-1 mt-0.5">
                  <Clock className="w-3 h-3" />
                  Miembro desde {new Date(account.createdAt).toLocaleDateString()}
                </p>
              </div>
            </div>

            <form onSubmit={saveProfile} className="space-y-3">
              <label className="block">
                <span className="block text-[11px] font-medium text-neutral-400 mb-1">Nombre visible</span>
                <input
                  value={draft.displayName}
                  onChange={e => setDraft({ ...draft, displayName: e.target.value })}
                  className="w-full text-xs bg-neutral-950 border border-neutral-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="block text-[11px] font-medium text-neutral-400 mb-1">Avatar (emoji)</span>
                  <input
                    value={draft.avatar}
                    maxLength={4}
                    onChange={e => setDraft({ ...draft, avatar: e.target.value })}
                    className="w-full text-xs bg-neutral-950 border border-neutral-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                  />
                </label>
                <label className="block">
                  <span className="block text-[11px] font-medium text-neutral-400 mb-1">Alias</span>
                  <input
                    value={draft.handle}
                    placeholder="ej. anton"
                    onChange={e => setDraft({ ...draft, handle: e.target.value })}
                    className="w-full text-xs bg-neutral-950 border border-neutral-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                  />
                </label>
              </div>
              <label className="block">
                <span className="block text-[11px] font-medium text-neutral-400 mb-1">Biografía</span>
                <textarea
                  rows={2}
                  value={draft.bio}
                  placeholder="Unidad personal en la nube"
                  onChange={e => setDraft({ ...draft, bio: e.target.value })}
                  className="w-full text-xs bg-neutral-950 border border-neutral-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-indigo-500 resize-none"
                />
              </label>
              <button
                type="submit"
                className="w-full flex items-center justify-center gap-2 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl transition-colors"
              >
                {profileSaved ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                {profileSaved ? 'Guardado' : 'Guardar perfil'}
              </button>
            </form>
          </section>

          <section className="bg-neutral-900 border border-neutral-800 rounded-2xl p-5">
            <h3 className="text-sm font-bold text-white flex items-center gap-2 mb-4">
              <HardDrive className="w-4 h-4 text-indigo-400" />
              Almacenamiento
            </h3>
            <div className="grid grid-cols-2 gap-3">
              {[
                { label: 'Archivos', value: String(totalFilesCount), icon: HardDrive },
                { label: 'Carpetas', value: String(folders.length), icon: FolderOpen },
                { label: 'Espacio usado', value: formatBytes(totalBytesStored), icon: Boxes },
                { label: 'Partes guardadas', value: String(totalChunksStored), icon: Activity },
              ].map(item => (
                <div key={item.label} className="bg-neutral-950 border border-neutral-800 rounded-xl p-3">
                  <item.icon className="w-3.5 h-3.5 text-indigo-400 mb-2" />
                  <p className="text-sm font-bold text-white tabular-nums">{item.value}</p>
                  <p className="text-[10px] text-neutral-500">{item.label}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 pt-3 border-t border-neutral-800 text-[11px] text-neutral-400 space-y-1">
              <p className="flex justify-between"><span>Servidores configurados</span><span className="font-mono text-neutral-200">{servers.length}</span></p>
              <p className="flex justify-between"><span>Canales / webhooks</span><span className="font-mono text-neutral-200">{channels.length}</span></p>
              <p className="flex justify-between"><span>Webhooks verificados</span><span className="font-mono text-emerald-400">{healthyChannels.length}/{realChannels.length}</span></p>
            </div>
          </section>
        </div>

        {/* Columna derecha: webhooks y sincronía */}
        <div className="xl:col-span-2 space-y-5">
          <section className="bg-neutral-900 border border-neutral-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-indigo-400" />
                  Webhooks de Discord
                </h3>
                <p className="text-[11px] text-neutral-400 mt-1">
                  Añade, verifica y quita webhooks sin abrir Discord. Se guardan en este dispositivo y, si inicias sesión, también en tu cuenta Astra.
                </p>
              </div>
              <button
                onClick={() => setShowAddWebhook(v => !v)}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Añadir webhook
              </button>
            </div>

            {showAddWebhook && (
              <form onSubmit={addWebhook} className="bg-neutral-950 border border-neutral-800 rounded-xl p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block">
                    <span className="block text-[11px] font-medium text-neutral-400 mb-1">Servidor destino</span>
                    <select
                      value={targetServerId}
                      onChange={e => setTargetServerId(e.target.value)}
                      className="w-full text-xs bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="">{servers[0] ? `Servidor actual: ${servers[0].name}` : 'Crear uno nuevo'}</option>
                      {servers.slice(1).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </label>
                  <label className="block">
                    <span className="block text-[11px] font-medium text-neutral-400 mb-1">Nombre del canal</span>
                    <input
                      value={newChannelName}
                      placeholder="almacen-principal"
                      onChange={e => setNewChannelName(e.target.value)}
                      className="w-full text-xs bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                    />
                  </label>
                </div>
                <label className="block">
                  <span className="block text-[11px] font-medium text-neutral-400 mb-1">URL del webhook</span>
                  <input
                    type="url"
                    value={newWebhookUrl}
                    placeholder="https://discord.com/api/webhooks/123456789/token..."
                    onChange={e => setNewWebhookUrl(e.target.value)}
                    className="w-full text-xs font-mono bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                  />
                  <span className="block text-[10px] text-neutral-500 mt-1">
                    Puede venir configurada por el servidor; si es así, aparece rellena y puedes sobrescribirla.
                  </span>
                </label>
                <label className="block">
                  <span className="block text-[11px] font-medium text-neutral-400 mb-1">Categoría</span>
                  <select
                    value={newCategory}
                    onChange={e => setNewCategory(e.target.value as DiscordChannel['category'])}
                    className="w-full text-xs bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                  >
                    {([
                      ['general', 'General'],
                      ['media', 'Multimedia'],
                      ['archives', 'Archivos'],
                      ['documents', 'Documentos'],
                      ['encrypted', 'Cifrado'],
                    ] as const).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </label>
                {formError && (
                  <p className="text-[11px] text-red-300 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5" /> {formError}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={adding}
                  className="w-full py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg disabled:opacity-50"
                >
                  {adding ? 'Añadiendo…' : 'Añadir y guardar webhook'}
                </button>
              </form>
            )}

            <div className="space-y-2">
              {channels.length === 0 && (
                <p className="text-xs text-neutral-500 text-center py-6 border border-dashed border-neutral-800 rounded-xl">
                  Todavía no hay webhooks. Añade el primero para empezar a sincronizar.
                </p>
              )}
              {channels.map(({ server, channel }) => {
                const key = channel.id;
                const verifying = checkingChannelIds.includes(channel.id);
                return (
                  <div key={key} className="bg-neutral-950/70 border border-neutral-800 rounded-xl p-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          {editingChannelId === channel.id ? (
                            <span className="flex items-center gap-1">
                              <input
                                autoFocus
                                value={editName}
                                onChange={e => setEditName(e.target.value)}
                                onKeyDown={e => { if (e.key === 'Enter') saveChannelName(server, channel); }}
                                className="text-xs bg-neutral-900 border border-indigo-500 rounded px-2 py-1 text-white focus:outline-none"
                              />
                              <button onClick={() => saveChannelName(server, channel)} className="text-emerald-400 hover:text-emerald-300" title="Guardar nombre">
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            </span>
                          ) : (
                            <span className="text-xs font-semibold text-white">{channel.name}</span>
                          )}
                          <span className={`text-[10px] px-2 py-0.5 rounded-full border ${
                            channel.status === 'online'
                              ? 'text-emerald-300 border-emerald-800/60 bg-emerald-950/30'
                              : channel.status === 'error'
                              ? 'text-red-300 border-red-800/60 bg-red-950/30'
                              : 'text-neutral-400 border-neutral-700 bg-neutral-900'
                          }`}>
                            {statusLabel(channel)}
                          </span>
                          {channel.isSimulated && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full border border-amber-800/60 bg-amber-950/30 text-amber-300">Demo</span>
                          )}
                        </div>
                        <p className="text-[10px] text-neutral-500 mt-1 flex items-center gap-1">
                          <Server className="w-3 h-3" /> {server.name}
                          {channel.lastPingMs !== undefined && <> · {channel.lastPingMs} ms</>}
                          {channel.totalChunksStored > 0 && <> · {channel.totalChunksStored} fragmentos</>}
                        </p>
                        <p className="text-[10px] font-mono text-neutral-500 truncate mt-1">{maskWebhook(channel.webhookUrl)}</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button onClick={() => verifyChannel(server, channel)} disabled={verifying} className="p-1.5 text-neutral-400 hover:text-indigo-300 hover:bg-neutral-800 rounded-lg" title="Verificar webhook">
                          <RefreshCw className={`w-3.5 h-3.5 ${verifying ? 'animate-spin' : ''}`} />
                        </button>
                        <button onClick={() => copy(channel.webhookUrl, key)} className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded-lg" title="Copiar URL completa">
                          {copied === key ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          onClick={() => { setEditingChannelId(channel.id); setEditName(channel.name); }}
                          className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded-lg"
                          title="Renombrar canal"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => removeChannel(server, channel)} className="p-1.5 text-neutral-400 hover:text-red-300 hover:bg-neutral-800 rounded-lg" title="Quitar webhook">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="bg-neutral-900 border border-neutral-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-indigo-400" />
                  Índice maestro y sincronización
                </h3>
                <p className="text-[11px] text-neutral-400 mt-1">
                  El índice se guarda en los mensajes de texto del canal: puedes recuperar la cuenta desde otro dispositivo.
                </p>
              </div>
              <button
                onClick={syncNow}
                disabled={syncing}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 rounded-lg disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                {syncing ? 'Sincronizando…' : 'Sincronizar ahora'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
              <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-3 space-y-1">
                <p className="text-neutral-500">ID del índice maestro</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 font-mono text-indigo-300 truncate text-[10px]">
                    {discordSyncState.indexMessageId || 'Sin índice creado'}
                  </code>
                  {discordSyncState.indexMessageId && (
                    <button onClick={() => copy(discordSyncState.indexMessageId!, 'index')} className="text-neutral-400 hover:text-white" title="Copiar ID">
                      {copied === 'index' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  )}
                </div>
                <p className="text-[10px] text-neutral-600">
                  {(discordSyncState.indexMessageId ? 1 : 0) +
                    (discordSyncState.indexPageMessageIds?.length || 0)}{' '}
                  página(s) de índice (incluye la raíz)
                </p>
              </div>
              <div className="bg-neutral-950 border border-neutral-800 rounded-xl p-3 space-y-1">
                <p className="text-neutral-500">Estado</p>
                <p className="text-neutral-200">
                  {discordSyncState.status === 'synced'
                    ? 'Sincronizado'
                    : discordSyncState.status === 'syncing'
                      ? 'Guardando copia'
                      : discordSyncState.status === 'error'
                        ? 'Con errores'
                        : 'Sin copia'}
                </p>
                <p className="text-neutral-500">
                  {discordSyncState.lastSyncedAt
                    ? 'Última sync del índice en Discord: ' +
                      new Date(discordSyncState.lastSyncedAt).toLocaleString()
                    : 'Sin sincronizaciones'}
                </p>
              </div>
            </div>
            {primaryWebhook && (
              <p className="text-[10px] text-neutral-500 truncate">
                Webhook principal: <span className="font-mono">{maskWebhook(primaryWebhook)}</span>
              </p>
            )}
            {astraSession && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  onClick={restoreFromAccountNow}
                  disabled={restoreBusy}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 text-[10px] rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-200 border border-indigo-500/40 disabled:opacity-50"
                >
                  <Download className={`w-3 h-3 ${restoreBusy ? 'animate-pulse' : ''}`} />
                  {restoreBusy ? 'Restaurando…' : 'Restaurar desde Astra (reemplaza lo actual)'}
                </button>
                <span className="text-[10px] text-neutral-600">
                  Reemplaza la biblioteca actual con la copia de Astra. No borra nada de Discord.
                </span>
              </div>
            )}
            {restoreMessage && <p className="text-[10px] text-indigo-300">{restoreMessage}</p>}
            {syncMessage && <p className="text-[11px] text-indigo-300">{syncMessage}</p>}

            {astraSyncStatus && (
              <div className="pt-3 border-t border-neutral-800 space-y-2">
                <p className="text-[11px] font-semibold text-neutral-300">Servicios conectados a esta cuenta</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="bg-neutral-950 border border-neutral-800 rounded-lg p-3">
                    <p className="text-[11px] text-white">Astra Drive</p>
                    <p className="text-[10px] text-neutral-500">
                      {astraSyncStatus.astra.servers} servidores · {astraSyncStatus.astra.channels} canales
                      {astraSyncStatus.astra.lastSyncedAt
                        ? ' · sync en la nube: ' +
                          new Date(astraSyncStatus.astra.lastSyncedAt).toLocaleString()
                        : ''}
                    </p>
                  </div>
                  {!astraSyncStatus.apps.some(app => app.key === 'patomaker') && (
                    <div className="bg-neutral-950 border border-neutral-800 rounded-lg p-3">
                      <p className="text-[11px] text-neutral-400">Pato Maker PRO</p>
                      <p className="text-[10px] text-neutral-500">Aún no ha sincronizado con esta cuenta.</p>
                    </div>
                  )}
                  {!astraSyncStatus.apps.some(app => app.key === 'patomakernextgen') && (
                    <div className="bg-neutral-950 border border-neutral-800 rounded-lg p-3">
                      <p className="text-[11px] text-neutral-400">Pato Maker Next Gen</p>
                      <p className="text-[10px] text-neutral-500">Aún no ha sincronizado con esta cuenta.</p>
                    </div>
                  )}
                  {astraSyncStatus.apps.map(app => (
                    <div key={app.key} className="bg-neutral-950 border border-neutral-800 rounded-lg p-3">
                      <p className="text-[11px] text-white">
                        {app.key === 'patomaker'
                          ? 'Pato Maker PRO'
                          : app.key === 'patomakernextgen'
                            ? 'Pato Maker Next Gen'
                            : app.key.replace(/_/g, ' ')}
                      </p>
                      <p className="text-[10px] text-neutral-500">
                        Último guardado: {app.updatedAt ? new Date(app.updatedAt).toLocaleString() : '—'}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {mirrorStatus && (
              <div className="pt-3 border-t border-neutral-800 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold text-neutral-300">Publicar copias en otros canales</p>
                  <button
                    onClick={publishMirrorNow}
                    disabled={mirrorBusy}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 text-[10px] rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-200 border border-indigo-500/40 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3 h-3 ${mirrorBusy ? 'animate-spin' : ''}`} />
                    {mirrorBusy ? 'Publicando…' : 'Publicar copias'}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="bg-neutral-950 border border-neutral-800 rounded-lg p-3">
                    <p className="text-[11px] text-white">{mirrorStatus.channels.accounts.name}</p>
                    <p className="text-[10px] text-neutral-500">
                      {mirrorStatus.channels.accounts.configured
                        ? 'Configurado · fichas de cuenta (sin PIN ni hash)'
                        : 'Sin webhook configurado'}
                    </p>
                  </div>
                  <div className="bg-neutral-950 border border-neutral-800 rounded-lg p-3">
                    <p className="text-[11px] text-white">{mirrorStatus.channels.pato.name}</p>
                    <p className="text-[10px] text-neutral-500">
                      {mirrorStatus.channels.pato.configured
                        ? `Configurado · ${mirrorStatus.appCount} copia(s) JSON de Pato Maker`
                        : 'Sin webhook configurado'}
                    </p>
                  </div>
                </div>
                {mirrorMessage && <p className="text-[10px] text-indigo-300">{mirrorMessage}</p>}
                <p className="text-[10px] text-neutral-600">
                  Astra solo escribe: no borra mensajes antiguos sin el bot.
                </p>
              </div>
            )}
          </section>

          <section className="bg-neutral-900 border border-neutral-800 rounded-2xl p-5 flex flex-wrap items-center gap-3">
            <button
              onClick={exportManifestJson}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700"
            >
              <Download className="w-3.5 h-3.5" /> Exportar copia (JSON)
            </button>
            <button
              onClick={disconnect}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-red-950/30 hover:bg-red-950/50 text-red-300 border border-red-900/60"
            >
              <LogOut className="w-3.5 h-3.5" /> Cerrar sesión Astra (tus datos siguen aquí)
            </button>
          </section>
        </div>
      </div>
    </div>
  );
};
