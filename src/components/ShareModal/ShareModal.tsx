import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  QrCode,
  RefreshCw,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { DisboxFile } from '../../types/disbox';
import { formatBytes } from '../../utils/crypto';
import { CreatedShare, ShareConfig, ShareLinks } from '../../services/shareLinks';

const TTL_OPTIONS = [
  { hours: 1, label: '1 hora' },
  { hours: 24, label: '24 horas' },
  { hours: 168, label: '7 días' },
  { hours: 720, label: '30 días' },
];

type ShareMode = 'both' | 'link' | 'qr';

const MODE_OPTIONS: Array<{ value: ShareMode; label: string }> = [
  { value: 'both', label: 'Ambos' },
  { value: 'link', label: 'Solo enlace' },
  { value: 'qr', label: 'Solo QR' },
];

export const ShareModal: React.FC<{
  file: DisboxFile | null;
  onClose: () => void;
}> = ({ file, onClose }) => {
  const [config, setConfig] = useState<ShareConfig | null>(null);
  const [base, setBase] = useState('');
  const [ttl, setTtl] = useState(168);
  const [share, setShare] = useState<CreatedShare | null>(null);
  const [mode, setMode] = useState<ShareMode>('both');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [configRetry, setConfigRetry] = useState(0);

  useEffect(() => {
    setShare(null);
    setQrDataUrl('');
    setBase('');
    setError(null);
    setCopied(false);
  }, [file?.id]);

  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    setError(null);
    ShareLinks.config()
      .then(cfg => {
        if (cancelled) return;
        setConfig(cfg);
        // UX-30: la opción preseleccionada debe ser la primera visible ("Este equipo").
        setBase(cfg.localBase || cfg.lanBases[0] || '');
        setTtl(TTL_OPTIONS.some(o => o.hours === cfg.expiresInHours) ? cfg.expiresInHours : 168);
      })
      .catch(err => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'No se pudo consultar la configuración.');
      });
    return () => { cancelled = true; };
  }, [file?.id, configRetry]);

  const baseOptions = useMemo(() => {
    if (!config) return [];
    return [
      { value: config.localBase, label: 'Este equipo (localhost)' },
      ...config.lanBases.map(ip => ({ value: ip, label: `Red local · ${ip}` })),
      ...(config.publicBaseUrl ? [{ value: config.publicBaseUrl, label: 'URL pública configurada' }] : []),
    ];
  }, [config]);

  const shareUrl = share && base ? `${base.replace(/\/+$/, '')}/s/${share.id}` : '';

  useEffect(() => {
    if (!shareUrl || mode === 'link') { setQrDataUrl(''); return; }
    let cancelled = false;
    QRCode.toDataURL(shareUrl, {
      width: 320,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0a0a0a', light: '#ffffff' },
    })
      .then(url => { if (!cancelled) setQrDataUrl(url); })
      .catch(() => { if (!cancelled) setError('No se pudo generar el código QR.'); });
    return () => { cancelled = true; };
  }, [shareUrl, mode]);

  if (!file) return null;

  const handleGenerate = async () => {
    setBusy(true);
    setError(null);
    try {
      // Crear primero: revocar antes deja al usuario sin enlace si la creación falla.
      const created = await ShareLinks.create(file, ttl);
      if (share && share.id !== created.id) {
        try { await ShareLinks.revoke(share.id); } catch { /* se conserva el enlace nuevo */ }
      }
      setShare(created);
      setCopied(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el enlace.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async () => {
    if (!share) return;
    setBusy(true);
    setError(null);
    try {
      await ShareLinks.revoke(share.id);
      setShare(null);
      setQrDataUrl('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo revocar el enlace.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async () => {
    if (!shareUrl) return;
    let ok = false;
    try {
      if (navigator.clipboard?.writeText && window.isSecureContext) {
        await navigator.clipboard.writeText(shareUrl);
        ok = true;
      }
    } catch { /* se prueba el método clásico */ }
    if (!ok) {
      try {
        const helper = document.createElement('textarea');
        helper.value = shareUrl;
        helper.style.position = 'fixed';
        helper.style.opacity = '0';
        document.body.appendChild(helper);
        helper.select();
        ok = document.execCommand('copy');
        document.body.removeChild(helper);
      } catch { /*sin fallback */ }
    }
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } else {
      setError('No se pudo copiar. Selecciona el enlace y cópialo manualmente.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg max-h-[92vh] bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-cyan-950/60 text-cyan-400">
              <Share2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Compartir enlace o QR</h3>
              <p className="text-xs text-neutral-400">
                {file.name} ({formatBytes(file.size)})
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

        {/* Content */}
        <div className="p-6 space-y-4 overflow-y-auto">
          <p className="text-xs text-neutral-300 leading-relaxed">
            Genera un enlace corto, un QR o ambos. Al abrirlo, Astra reconstruye el archivo desde
            Discord y lo descarga en el otro dispositivo. El webhook y las URLs de las partes no se comparten.
          </p>

          <div className="flex gap-1 p-1 rounded-lg bg-neutral-950 border border-neutral-800">
            {MODE_OPTIONS.map(option => (
              <button
                key={option.value}
                onClick={() => setMode(option.value)}
                className={`flex-1 px-2 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  mode === option.value
                    ? 'bg-indigo-600 text-white'
                    : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>

          {error && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-red-950/40 border border-red-900/60 text-xs text-red-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="flex-1 space-y-2">
                <span>{error}</span>
                {!config && (
                  <button
                    onClick={() => setConfigRetry(n => n + 1)}
                    className="block text-xs font-semibold text-cyan-300 hover:text-cyan-200"
                  >
                    Reintentar configuración
                  </button>
                )}
              </div>
            </div>
          )}

          {!share ? (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-neutral-400 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" /> Caducidad del enlace
                </label>
                <select
                  value={ttl}
                  onChange={e => setTtl(Number(e.target.value))}
                  className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-3 py-2 text-sm text-neutral-200 focus:outline-none focus:border-cyan-700"
                >
                  {TTL_OPTIONS.map(option => (
                    <option key={option.hours} value={option.hours}>{option.label}</option>
                  ))}
                </select>
              </div>
              <button
                onClick={handleGenerate}
                disabled={busy || !base}
                title={!base ? 'Esperando la configuración del servidor' : undefined}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 rounded-lg transition-colors"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : mode === 'link' ? <Link2 className="w-4 h-4" /> : <QrCode className="w-4 h-4" />}
                {busy
                  ? 'Generando…'
                  : mode === 'qr'
                    ? 'Generar QR'
                    : mode === 'link'
                      ? 'Generar enlace'
                      : 'Generar enlace y QR'}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {mode !== 'link' && (
                <div className="flex flex-col items-center gap-3">
                  <div className="p-3 bg-white rounded-xl shadow-lg">
                    {qrDataUrl ? (
                      <img src={qrDataUrl} alt="Código QR de descarga" className="w-52 h-52" />
                    ) : (
                      <div className="w-52 h-52 flex items-center justify-center text-neutral-500">
                        <Loader2 className="w-6 h-6 animate-spin" />
                      </div>
                    )}
                  </div>
                  <p className="text-[11px] text-neutral-500 text-center">
                    Escanea con la cámara del móvil para descargar el archivo.
                  </p>
                </div>
              )}

              {baseOptions.length > 0 && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-neutral-400 flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5" /> Dirección del enlace
                  </label>
                  <select
                    value={base}
                    onChange={e => setBase(e.target.value)}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-3 py-2 text-sm text-neutral-200 focus:outline-none focus:border-cyan-700"
                  >
                    {baseOptions.map(option => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </div>
              )}

              {mode !== 'qr' && (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-neutral-400">Enlace de descarga</label>
                <div className="relative">
                  <input
                    readOnly
                    value={shareUrl}
                    onFocus={e => e.currentTarget.select()}
                    className="w-full text-xs font-mono bg-neutral-950 border border-neutral-800 rounded-lg py-2.5 pl-3 pr-20 text-cyan-300 focus:outline-none"
                  />
                  <button
                    onClick={handleCopy}
                    className="absolute top-1.5 right-1.5 flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded shadow transition-colors"
                  >
                    {copied ? <Check className="w-3 h-3 text-emerald-300" /> : <Copy className="w-3 h-3" />}
                    {copied ? 'Copiado' : 'Copiar'}
                  </button>
                </div>
              </div>
              )}

              <div className="flex items-center justify-between text-[11px] text-neutral-500">
                <span>Caduca: {new Date(share.expiresAt).toLocaleString()}</span>
                <span>{share.chunks} partes</span>
              </div>

              <div className="flex gap-2">
                {/* UX-31: en «Solo QR» tampoco se expone la URL ni el botón Abrir. */}
                {mode !== 'qr' && (
                  <a
                    href={shareUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-neutral-800 hover:bg-neutral-750 rounded-lg transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> Abrir
                  </a>
                )}
                <button
                  onClick={handleRevoke}
                  disabled={busy}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-red-300 bg-red-950/40 hover:bg-red-950/70 rounded-lg transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Revocar
                </button>
                <button
                  onClick={handleGenerate}
                  disabled={busy}
                  title="Generar otro enlace"
                  className="px-3 py-2 text-neutral-300 bg-neutral-800 hover:bg-neutral-750 rounded-lg transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>

              {!config?.publicBaseUrl && (
                <p className="text-[11px] text-amber-300/80 leading-relaxed">
                  Para compartir fuera de tu WiFi, configura <code className="font-mono">ASTRA_PUBLIC_BASE_URL</code>{' '}
                  en <code className="font-mono">.env.local</code> con una URL pública (túnel o dominio) y reinicia Astra.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-neutral-800 bg-neutral-950 flex justify-end shrink-0">
          <button
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium text-white bg-neutral-800 hover:bg-neutral-750 rounded-lg transition-colors"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
