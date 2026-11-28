import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  RefreshCw,
  Search,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { useDisbox } from '../../context/DisboxContext';
import { DiscordChannel, DiscordServer } from '../../types/disbox';
import { formatBytes } from '../../utils/crypto';
import { isRealDiscordWebhookUrl } from '../../services/storageEngine';

type HealthFilter = 'all' | 'healthy' | 'warning' | 'untested';

interface ChannelHealthRow {
  server: DiscordServer;
  channel: DiscordChannel;
  isReal: boolean;
  occupiedChunks: number;
  occupiedBytes: number;
  filesUsingChannel: number;
  rateLimitHits: number;
  hasLowQuota: boolean;
  hasRateLimitWarning: boolean;
  isError: boolean;
  isHealthy: boolean;
  isUntested: boolean;
  isProbing: boolean;
}

function formatRelativeTime(timestamp?: number): string {
  if (!timestamp) return 'Sin verificar';
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 10) return 'Hace unos segundos';
  if (diffSec < 60) return `Hace ${diffSec}s`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `Hace ${diffHours} h`;
  return new Date(timestamp).toLocaleDateString('es-ES');
}

function getLatencyLabel(ms?: number): { text: string; className: string } {
  if (ms === undefined || ms === null) {
    return { text: 'Sin medir', className: 'text-neutral-500' };
  }
  if (ms < 250) {
    return { text: 'Óptima', className: 'text-emerald-400' };
  }
  if (ms < 600) {
    return { text: 'Moderada', className: 'text-amber-400' };
  }
  return { text: 'Alta', className: 'text-red-400' };
}

export const ChannelHealthView: React.FC<{
  onSwitchToTopology?: () => void;
}> = ({ onSwitchToTopology }) => {
  const {
    servers,
    files,
    testChannelWebhook,
    checkAllChannelsHealth,
    clearChannelWarnings,
    isCheckingHealth,
    checkingChannelIds,
  } = useDisbox();

  const [statusFilter, setStatusFilter] = useState<HealthFilter>('all');
  const [serverFilter, setServerFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [recheckingAffected, setRecheckingAffected] = useState(false);

  // Compute exact live chunk occupancy per channel from current files
  const liveChunkStats = useMemo(() => {
    const map = new Map<
      string,
      { chunks: number; bytes: number; fileIds: Set<string> }
    >();

    for (const file of files) {
      for (const chunk of file.chunks) {
        const entry = map.get(chunk.channelId) || {
          chunks: 0,
          bytes: 0,
          fileIds: new Set<string>(),
        };
        entry.chunks += 1;
        entry.bytes += chunk.sizeBytes || 0;
        entry.fileIds.add(file.id);
        map.set(chunk.channelId, entry);
      }
    }
    return map;
  }, [files]);

  const rows: ChannelHealthRow[] = useMemo(() => {
    const list: ChannelHealthRow[] = [];
    for (const server of servers) {
      for (const channel of server.channels) {
        const stats = liveChunkStats.get(channel.id);
        const occupiedChunks = stats ? stats.chunks : 0;
        const occupiedBytes = stats ? stats.bytes : 0;
        const filesUsingChannel = stats ? stats.fileIds.size : 0;

        const isReal = !channel.isSimulated && isRealDiscordWebhookUrl(channel.webhookUrl);
        const rateLimitHits = channel.rateLimitHits || 0;
        const hasLowQuota =
          channel.rateLimitRemaining !== undefined && channel.rateLimitRemaining <= 1;
        const hasRateLimitWarning =
          rateLimitHits > 0 ||
          hasLowQuota ||
          Boolean(channel.lastError && channel.lastError.includes('429'));
        const isError = channel.status === 'error';
        const isUntested = channel.status === 'untested' && !hasRateLimitWarning;
        const isHealthy = channel.status === 'online' && !hasRateLimitWarning;
        const isProbing = checkingChannelIds.includes(channel.id);

        list.push({
          server,
          channel,
          isReal,
          occupiedChunks,
          occupiedBytes,
          filesUsingChannel,
          rateLimitHits,
          hasLowQuota,
          hasRateLimitWarning,
          isError,
          isHealthy,
          isUntested,
          isProbing,
        });
      }
    }
    return list;
  }, [servers, liveChunkStats, checkingChannelIds]);

  // Global health summary metrics
  const summary = useMemo(() => {
    const totalChannels = rows.length;
    const onlineCount = rows.filter(r => r.channel.status === 'online').length;
    const warningOrErrorRows = rows.filter(r => r.hasRateLimitWarning || r.isError);
    const rateLimitRows = rows.filter(r => r.hasRateLimitWarning);
    const totalRateLimitHits = rows.reduce((acc, r) => acc + r.rateLimitHits, 0);

    const measuredLatencies = rows
      .map(r => r.channel.lastPingMs)
      .filter((ms): ms is number => typeof ms === 'number' && ms > 0);
    const avgLatencyMs =
      measuredLatencies.length > 0
        ? Math.round(
            measuredLatencies.reduce((acc, ms) => acc + ms, 0) / measuredLatencies.length
          )
        : null;
    const maxLatencyMs =
      measuredLatencies.length > 0 ? Math.max(...measuredLatencies) : null;

    const totalOccupiedChunks = rows.reduce((acc, r) => acc + r.occupiedChunks, 0);
    const totalOccupiedBytes = rows.reduce((acc, r) => acc + r.occupiedBytes, 0);
    const maxChannelChunks = Math.max(1, ...rows.map(r => r.occupiedChunks));

    return {
      totalChannels,
      onlineCount,
      warningCount: warningOrErrorRows.length,
      rateLimitChannelCount: rateLimitRows.length,
      totalRateLimitHits,
      avgLatencyMs,
      maxLatencyMs,
      totalOccupiedChunks,
      totalOccupiedBytes,
      maxChannelChunks,
      rateLimitRows,
    };
  }, [rows]);

  // Los contadores de las pestañas deben reflejar el servidor filtrado, no todos.
  const scopeRows = useMemo(
    () => (serverFilter === 'all' ? rows : rows.filter(r => r.server.id === serverFilter)),
    [rows, serverFilter]
  );

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter(row => {
      if (serverFilter !== 'all' && row.server.id !== serverFilter) return false;
      if (statusFilter === 'healthy' && !row.isHealthy) return false;
      if (statusFilter === 'warning' && !row.hasRateLimitWarning && !row.isError) return false;
      if (statusFilter === 'untested' && !row.isUntested) return false;

      if (q) {
        const matchChannel = row.channel.name.toLowerCase().includes(q);
        const matchServer = row.server.name.toLowerCase().includes(q);
        const matchCategory = row.channel.category.toLowerCase().includes(q);
        if (!matchChannel && !matchServer && !matchCategory) return false;
      }
      return true;
    });
  }, [rows, serverFilter, statusFilter, searchQuery]);

  if (rows.length === 0) {
    return (
      <div className="p-10 rounded-xl bg-neutral-900 border border-neutral-800 text-center space-y-3">
        <div className="w-11 h-11 rounded-xl bg-neutral-800 border border-neutral-700 flex items-center justify-center mx-auto text-neutral-400">
          <Activity className="w-5 h-5" />
        </div>
        <h3 className="text-sm font-semibold text-white">
          No hay canales configurados para monitorear
        </h3>
        <p className="text-xs text-neutral-400 max-w-md mx-auto leading-relaxed">
          Añade al menos un servidor y un canal en «Servidores y canales» para ver latencia, espacio usado y avisos de Discord.
        </p>
        {onSwitchToTopology && (
          <button
            onClick={onSwitchToTopology}
            className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors whitespace-nowrap"
          >
            Ir a servidores y canales
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* 4-column Health KPI Strip (flat single-elevation, tabular numerals) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl bg-neutral-900 border border-neutral-800 space-y-1">
          <span className="text-xs text-neutral-400">Canales Operativos</span>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xl font-bold text-white font-mono tabular-nums">
              {summary.onlineCount}/{summary.totalChannels}
            </span>
            <span
              className={`text-xs font-medium ${
                summary.onlineCount === summary.totalChannels
                  ? 'text-emerald-400'
                  : 'text-amber-400'
              }`}
            >
              {summary.onlineCount === summary.totalChannels
                ? '100% activos'
                : `${summary.totalChannels - summary.onlineCount} sin confirmar`}
            </span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-neutral-900 border border-neutral-800 space-y-1">
          <span className="text-xs text-neutral-400">Latencia Media de Respuesta</span>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xl font-bold text-white font-mono tabular-nums">
              {summary.avgLatencyMs !== null ? `${summary.avgLatencyMs} ms` : '—'}
            </span>
            <span className="text-xs text-neutral-400 font-mono tabular-nums">
              {summary.maxLatencyMs !== null ? `Máx ${summary.maxLatencyMs} ms` : 'Sin probar'}
            </span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-neutral-900 border border-neutral-800 space-y-1">
          <span className="text-xs text-neutral-400">Chunks Ocupados Totales</span>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xl font-bold text-white font-mono tabular-nums">
              {summary.totalOccupiedChunks} chunks
            </span>
            <span className="text-xs text-neutral-400 font-mono tabular-nums">
              {formatBytes(summary.totalOccupiedBytes)}
            </span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-neutral-900 border border-neutral-800 space-y-1">
          <span className="text-xs text-neutral-400">Alertas de Rate-Limit (429)</span>
          <div className="flex items-baseline justify-between gap-2">
            <span
              className={`text-xl font-bold font-mono tabular-nums ${
                summary.rateLimitChannelCount > 0 ? 'text-amber-400' : 'text-emerald-400'
              }`}
            >
              {summary.rateLimitChannelCount} canales
            </span>
            <span className="text-xs text-neutral-400 font-mono tabular-nums">
              {summary.totalRateLimitHits > 0
                ? `${summary.totalRateLimitHits} eventos 429`
                : 'Sin bloqueos'}
            </span>
          </div>
        </div>
      </div>

      {/* Proactive Rate-Limit Warning Callout (subtle hairline border, no left stripe) */}
      {summary.rateLimitRows.length > 0 && (
        <div className="p-4 rounded-xl bg-amber-950/20 border border-amber-700/50 flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h4 className="text-xs font-semibold text-amber-200">
                Advertencia de Rate-Limit detectada en {summary.rateLimitRows.length} webhook(s)
              </h4>
              <p className="text-xs text-amber-200/80 leading-relaxed">
                {summary.rateLimitRows
                  .map(
                    r =>
                      `#${r.channel.name} (${r.rateLimitHits > 0 ? `${r.rateLimitHits}x HTTP 429` : 'cuota restante crítica'})`
                  )
                  .join(' · ')}
                . Aunque Disbox reintenta automáticamente respetando el cooldown de Discord, conviene añadir un canal adicional en otro canal de texto para repartir la carga.
              </p>
            </div>
          </div>

          <button
            onClick={() => {
              const affected = summary.rateLimitRows.filter(
                r => serverFilter === 'all' || r.server.id === serverFilter
              );
              if (!affected.length) return;
              setRecheckingAffected(true);
              void (async () => {
                try {
                  for (const row of affected) {
                    try { await testChannelWebhook(row.server.id, row.channel.id); } catch { /* sigue con el siguiente */ }
                  }
                } finally {
                  setRecheckingAffected(false);
                }
              })();
            }}
            disabled={isCheckingHealth || recheckingAffected}
            className="px-3 py-1.5 text-xs font-semibold text-amber-200 bg-amber-950/60 hover:bg-amber-900/60 border border-amber-700/60 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            Reverificar afectados
          </button>
        </div>
      )}

      {/* Filter & Diagnostic Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-neutral-900 border border-neutral-800">
        <div className="flex flex-wrap items-center gap-2">
          {/* Segmented status filter */}
          <div className="flex items-center gap-1 p-1 bg-neutral-950 border border-neutral-800 rounded-lg">
            {(
              [
                { id: 'all', label: `Todos (${scopeRows.length})` },
                { id: 'healthy', label: `Operativos (${scopeRows.filter(r => r.isHealthy).length})` },
                {
                  id: 'warning',
                  label: `Advertencias (${scopeRows.filter(r => r.hasRateLimitWarning || r.isError).length})`,
                },
                {
                  id: 'untested',
                  label: `Sin probar (${scopeRows.filter(r => r.isUntested).length})`,
                },
              ] as const
            ).map(tab => (
              <button
                key={tab.id}
                onClick={() => setStatusFilter(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === tab.id
                    ? 'bg-neutral-800 text-white shadow-sm'
                    : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Server filter */}
          <select
            value={serverFilter}
            onChange={e => setServerFilter(e.target.value)}
            className="text-xs bg-neutral-950 border border-neutral-800 rounded-lg px-2.5 py-1.5 text-neutral-200 focus:outline-none focus:border-indigo-500"
          >
            <option value="all">Todos los servidores</option>
            {servers.map(s => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          {/* Search box */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Filtrar canal..."
              className="text-xs bg-neutral-950 border border-neutral-800 rounded-lg pl-8 pr-3 py-1.5 text-neutral-200 placeholder:text-neutral-500 focus:outline-none focus:border-indigo-500 w-44"
            />
          </div>
        </div>

        <button
          onClick={() =>
            checkAllChannelsHealth(serverFilter === 'all' ? undefined : serverFilter)
          }
          disabled={isCheckingHealth}
          className="flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isCheckingHealth ? 'animate-spin' : ''}`} />
          <span>
            {isCheckingHealth
              ? `Verificando (${checkingChannelIds.length} activos)...`
              : 'Verificar Todos los Canales'}
          </span>
        </button>
      </div>

      {/* High-Density Channel Health Table */}
      <div className="rounded-xl bg-neutral-900 border border-neutral-800 overflow-hidden">
        {filteredRows.length === 0 ? (
          <div className="p-8 text-center space-y-2.5">
            <p className="text-xs text-neutral-400">
              Ningún canal coincide con los filtros actuales.
            </p>
            <button
              onClick={() => {
                setStatusFilter('all');
                setServerFilter('all');
                setSearchQuery('');
              }}
              className="px-3 py-1.5 text-xs font-medium text-neutral-200 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 rounded-lg transition-colors"
            >
              Limpiar filtros
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-800 bg-neutral-950/60 text-[11px] font-semibold text-neutral-400">
                  <th className="py-3 px-4">Canal y Servidor</th>
                  <th className="py-3 px-4">Estado de Salud</th>
                  <th className="py-3 px-4 text-right">Latencia</th>
                  <th className="py-3 px-4 text-right">Chunks Ocupados</th>
                  <th className="py-3 px-4">Rate-Limit y Diagnóstico</th>
                  <th className="py-3 px-4 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-800/80 text-xs">
                {filteredRows.map(row => {
                  const latencyMeta = getLatencyLabel(row.channel.lastPingMs);
                  const occupancyPercent = Math.round(
                    (row.occupiedChunks / summary.maxChannelChunks) * 100
                  );

                  return (
                    <tr
                      key={`${row.server.id}_${row.channel.id}`}
                      className="hover:bg-neutral-800/35 transition-colors"
                    >
                      {/* Channel & Server */}
                      <td className="py-3 px-4 align-middle">
                        <div className="font-semibold text-white">
                          #{row.channel.name}
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-neutral-400 mt-0.5">
                          <span>{row.server.name}</span>
                          <span aria-hidden="true">·</span>
                          <span className="capitalize">{row.channel.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>{row.isReal ? 'Webhook Discord' : 'Sandbox local'}</span>
                        </div>
                      </td>

                      {/* Health State (icon + explicit label, never color alone) */}
                      <td className="py-3 px-4 align-middle">
                        {row.isProbing ? (
                          <div className="inline-flex items-center gap-1.5 text-indigo-300 font-medium whitespace-nowrap">
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            <span>Verificando...</span>
                          </div>
                        ) : row.hasRateLimitWarning ? (
                          <div className="inline-flex items-center gap-1.5 text-amber-400 font-medium whitespace-nowrap">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {row.rateLimitHits > 0
                                ? `Rate-Limit (429)`
                                : 'Cuota de Webhook baja'}
                            </span>
                          </div>
                        ) : row.isError ? (
                          <div className="inline-flex items-center gap-1.5 text-red-400 font-medium whitespace-nowrap">
                            <XCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>Error de conexión</span>
                          </div>
                        ) : row.isHealthy ? (
                          <div className="inline-flex items-center gap-1.5 text-emerald-400 font-medium whitespace-nowrap">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Operativo</span>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5 text-neutral-400 font-medium whitespace-nowrap">
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            <span>Sin probar</span>
                          </div>
                        )}
                      </td>

                      {/* Latency (right-aligned tabular numerals) */}
                      <td className="py-3 px-4 align-middle text-right">
                        <div className="font-mono tabular-nums text-white font-medium">
                          {row.channel.lastPingMs !== undefined
                            ? `${row.channel.lastPingMs} ms`
                            : '—'}
                        </div>
                        <div className={`text-[11px] ${latencyMeta.className}`}>
                          {latencyMeta.text}
                        </div>
                      </td>

                      {/* Occupied Chunks (right-aligned tabular numerals + occupancy bar) */}
                      <td className="py-3 px-4 align-middle text-right">
                        <div className="font-mono tabular-nums text-neutral-100 font-medium">
                          {row.occupiedChunks} chunks
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-neutral-400">
                          {formatBytes(row.occupiedBytes)} · {row.filesUsingChannel} arch.
                        </div>
                        <div className="mt-1 ml-auto w-24 h-1 rounded-full bg-neutral-800 overflow-hidden">
                          <div
                            className="h-full bg-indigo-500 rounded-full"
                            style={{ width: `${row.occupiedChunks > 0 ? Math.max(8, occupancyPercent) : 0}%` }}
                          />
                        </div>
                      </td>

                      {/* Rate-Limit & Last Diagnostic */}
                      <td className="py-3 px-4 align-middle max-w-xs">
                        {row.hasRateLimitWarning ? (
                          <div className="space-y-0.5">
                            <div className="text-amber-300 font-medium flex items-center gap-1.5">
                              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                              <span className="font-mono tabular-nums">
                                {row.rateLimitHits > 0
                                  ? `${row.rateLimitHits} evento(s) 429`
                                  : `Cuota: ${row.channel.rateLimitRemaining ?? 0}/${row.channel.rateLimitLimit ?? '?'} rest.`}
                              </span>
                            </div>
                            <div className="text-[11px] text-neutral-400 truncate">
                              {row.channel.lastRetryAfterMs
                                ? `Última espera: ${(row.channel.lastRetryAfterMs / 1000).toFixed(1)}s`
                                : row.channel.lastError || 'Reduciendo ráfagas automáticamente'}
                            </div>
                          </div>
                        ) : row.channel.lastError ? (
                          <div className="text-red-300 text-[11px] truncate" title={row.channel.lastError}>
                            {row.channel.lastError}
                          </div>
                        ) : (
                          <div className="space-y-0.5">
                            <div className="text-neutral-300 font-mono tabular-nums text-[11px]">
                              {row.channel.rateLimitRemaining !== undefined &&
                              row.channel.rateLimitLimit !== undefined
                                ? `Cuota: ${row.channel.rateLimitRemaining}/${row.channel.rateLimitLimit} peticiones`
                                : '0 errores 429'}
                            </div>
                            <div className="text-[11px] text-neutral-500">
                              {formatRelativeTime(row.channel.lastCheckedAt)}
                            </div>
                          </div>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 align-middle text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {row.rateLimitHits > 0 && (
                            <button
                              onClick={() => clearChannelWarnings(row.server.id, row.channel.id)}
                              className="px-2.5 py-1 text-[11px] font-medium text-neutral-300 hover:text-white bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                              title="Reiniciar contador de advertencias 429 tras resolver la saturación"
                            >
                              Limpiar aviso
                            </button>
                          )}
                          <button
                            onClick={() => testChannelWebhook(row.server.id, row.channel.id)}
                            disabled={row.isProbing || isCheckingHealth}
                            className="px-3 py-1.5 text-xs font-medium text-neutral-200 hover:text-white bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                          >
                            {row.isProbing ? 'Probando...' : 'Verificar'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
