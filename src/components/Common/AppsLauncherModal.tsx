import React, { useEffect, useRef, useState } from 'react';
import {
  ExternalLink,
  LayoutGrid,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';

type MiniApp = {
  id: string;
  name: string;
  url: string;
  icon: string;
};

type MiniAppInput = Pick<MiniApp, 'name' | 'url' | 'icon'>;

const STORAGE_KEY = 'astra_more_apps_v1';

const DEFAULT_APPS: MiniApp[] = [
  { id: 'sample-discord', name: 'Discord', url: 'https://discord.com/app', icon: '💬' },
  { id: 'sample-youtube', name: 'YouTube', url: 'https://www.youtube.com', icon: '▶️' },
  { id: 'sample-gmail', name: 'Gmail', url: 'https://mail.google.com', icon: '📮' },
];

function normalizeUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function hostOf(url: string): string {
  try {
    return new URL(normalizeUrl(url) || url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function loadApps(): MiniApp[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_APPS;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_APPS;
    return parsed
      .filter((item): item is MiniApp => Boolean(item && typeof item === 'object'))
      .map(item => ({
        id: typeof item.id === 'string' && item.id ? item.id : `app_${Math.random().toString(36).slice(2)}`,
        name: typeof item.name === 'string' ? item.name.slice(0, 48) : 'Aplicación',
        url: typeof item.url === 'string' ? item.url : '',
        icon: typeof item.icon === 'string' ? item.icon.slice(0, 128) : '🌐',
      }))
      .filter(item => Boolean(normalizeUrl(item.url)))
      .slice(0, 60);
  } catch {
    return DEFAULT_APPS;
  }
}

function saveApps(apps: MiniApp[]) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(apps));
  } catch {
    /* almacenamiento no disponible: la lista sigue viva en memoria */
  }
}

function AppIcon({ icon, name }: { icon: string; name: string }) {
  const value = icon.trim() || '🌐';
  if (/^https?:\/\//i.test(value)) {
    return (
      <img
        src={value}
        alt=""
        className="h-6 w-6 rounded-md object-contain"
        onError={event => {
          event.currentTarget.style.display = 'none';
        }}
      />
    );
  }
  return (
    <span className="text-lg leading-none" aria-hidden="true">
      {value.slice(0, 3) || name.charAt(0).toUpperCase()}
    </span>
  );
}

export const AppsLauncherModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
}> = ({ isOpen, onClose }) => {
  const [apps, setApps] = useState<MiniApp[]>(() => loadApps());
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [icon, setIcon] = useState('🌐');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) window.setTimeout(() => nameRef.current?.focus(), 40);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isElectron = Boolean(window.astraDesktop?.isElectron);

  const resetForm = () => {
    setName('');
    setUrl('');
    setIcon('🌐');
    setEditingId(null);
  };

  const persist = (next: MiniApp[]) => {
    setApps(next);
    saveApps(next);
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const safeUrl = normalizeUrl(url);
    if (!safeUrl) {
      setError('Escribe una URL http:// o https:// válida.');
      return;
    }
    const safeName = name.trim().slice(0, 48) || hostOf(safeUrl);
    const safeIcon = icon.trim().slice(0, 128) || '🌐';

    if (editingId) {
      persist(apps.map(app => (app.id === editingId ? { ...app, name: safeName, url: safeUrl, icon: safeIcon } : app)));
    } else {
      const next: MiniApp = {
        id: `app_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
        name: safeName,
        url: safeUrl,
        icon: safeIcon,
      };
      persist([...apps, next]);
    }
    setError(null);
    resetForm();
  };

  const startEdit = (app: MiniApp) => {
    setEditingId(app.id);
    setName(app.name);
    setUrl(app.url);
    setIcon(app.icon);
    setError(null);
    window.setTimeout(() => nameRef.current?.focus(), 40);
  };

  const removeApp = (id: string) => {
    persist(apps.filter(app => app.id !== id));
    if (editingId === id) resetForm();
  };

  const openExternal = (safeUrl: string) => {
    // En Electron el manejador de ventanas del proceso principal lo abre con
    // shell.openExternal; en el navegador se abre una pestaña normal.
    window.open(safeUrl, '_blank', 'noopener,noreferrer');
  };

  const openApp = async (app: MiniApp) => {
    const safeUrl = normalizeUrl(app.url);
    if (!safeUrl) {
      setError(`La URL de «${app.name}» no es válida.`);
      return;
    }
    const params = new URLSearchParams({
      name: app.name,
      url: safeUrl,
      icon: app.icon || '🌐',
    });
    const frameUrl = `${window.location.origin}/app-window.html?${params.toString()}`;
    const bridge = window.astraDesktop;

    if (bridge?.isElectron && typeof bridge.openAppWindow === 'function') {
      try {
        await bridge.openAppWindow({ id: app.id, name: app.name, url: safeUrl, icon: app.icon });
        return;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No se pudo abrir la ventana nativa.');
        return;
      }
    }

    const opened = window.open(
      frameUrl,
      `astra-app-${encodeURIComponent(app.id)}`,
      'width=1100,height=760,menubar=no,toolbar=no,location=no,status=no'
    );
    if (!opened) setError('El navegador bloqueó la ventana. Permite ventanas emergentes para esta app.');
  };

  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="apps-launcher-title"
        className="animate-in fade-in max-h-[88vh] w-full max-w-lg overflow-hidden rounded-2xl border border-neutral-700 bg-neutral-900 shadow-2xl zoom-in-sm"
      >
        <div className="flex items-center justify-between gap-3 border-b border-neutral-800 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600/20 text-indigo-300">
              <LayoutGrid className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 id="apps-launcher-title" className="truncate text-sm font-bold text-white">
                Más apps
              </h2>
              <p className="truncate text-[11px] text-neutral-500">
                {isElectron
                  ? 'Cada app se abre en una ventana nativa de Electron.'
                  : 'Ventanas del navegador con iframe.'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Cerrar más apps"
            className="rounded-lg p-1.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[calc(88vh-120px)] overflow-y-auto p-4">
          <form onSubmit={handleSubmit} className="space-y-2.5 rounded-xl border border-neutral-800 bg-neutral-950/60 p-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-neutral-500">Nombre de la web</span>
                <input
                  ref={nameRef}
                  value={name}
                  onChange={event => setName(event.target.value)}
                  placeholder="Ej. YouTube"
                  maxLength={48}
                  className="w-full rounded-lg border border-neutral-700 bg-neutral-900 px-2.5 py-1.5 text-xs text-white placeholder-neutral-600 focus:border-indigo-500 focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-neutral-500">Icono (emoji o URL)</span>
                <input
                  value={icon}
                  onChange={event => setIcon(event.target.value)}
                  placeholder="🌐 o https://…/icono.png"
                  maxLength={128}
                  className="w-full rounded-lg border border-neutral-700 bg-neutral-900 px-2.5 py-1.5 text-xs text-white placeholder-neutral-600 focus:border-indigo-500 focus:outline-none"
                />
              </label>
            </div>
            <label className="block">
              <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-neutral-500">URL del sitio</span>
              <input
                value={url}
                onChange={event => setUrl(event.target.value)}
                placeholder="https://ejemplo.com"
                inputMode="url"
                className="w-full rounded-lg border border-neutral-700 bg-neutral-900 px-2.5 py-1.5 text-xs text-white placeholder-neutral-600 focus:border-indigo-500 focus:outline-none"
              />
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-indigo-500"
              >
                {editingId ? <Pencil className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                {editingId ? 'Guardar cambios' : 'Añadir app'}
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="rounded-lg border border-neutral-700 px-3 py-1.5 text-xs font-medium text-neutral-300 transition-colors hover:bg-neutral-800"
                >
                  Cancelar
                </button>
              )}
              <span className="text-[10px] text-neutral-600">Solo http:// y https://</span>
            </div>
          </form>

          {error && (
            <p role="alert" className="mt-2 rounded-lg border border-red-900/60 bg-red-950/30 px-2.5 py-1.5 text-[11px] text-red-300">
              {error}
            </p>
          )}

          <div className="mt-4 flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">Tus aplicaciones</h3>
            <span className="text-[10px] text-neutral-600">{apps.length}</span>
          </div>

          {apps.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-neutral-800 px-3 py-6 text-center text-[11px] text-neutral-500">
              Aún no hay apps. Añade un nombre y una URL para verla aquí.
            </p>
          ) : (
            <div className="mt-2 grid gap-2">
              {apps.map(app => (
                <div
                  key={app.id}
                  className="group flex items-center gap-2 rounded-xl border border-neutral-800 bg-neutral-950/60 px-2.5 py-2 transition-colors hover:border-indigo-500/50"
                >
                  <button
                    type="button"
                    onClick={() => void openApp(app)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    title={isElectron ? `Abrir ${app.name} en una ventana nativa de Electron` : `Abrir ${app.name} en una ventana con iframe`}
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-neutral-800">
                      <AppIcon icon={app.icon} name={app.name} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-semibold text-neutral-100">{app.name}</span>
                      <span className="block truncate text-[10px] text-neutral-500">{hostOf(app.url)}</span>
                    </span>
                    <span className="hidden shrink-0 rounded-md bg-indigo-600/15 px-2 py-1 text-[10px] font-bold text-indigo-300 sm:inline">
                      {isElectron ? 'Abrir ventana' : 'Abrir iframe'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openExternal(normalizeUrl(app.url) || app.url)}
                    aria-label={`Abrir ${app.name} en el navegador`}
                    title="Abrir en el navegador del sistema"
                    className="flex shrink-0 items-center gap-1 rounded-lg border border-neutral-700 px-2 py-1.5 text-[10px] font-semibold text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-indigo-300"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Navegador
                  </button>
                  <button
                    type="button"
                    onClick={() => startEdit(app)}
                    aria-label={`Editar ${app.name}`}
                    title="Editar"
                    className="rounded-lg p-1.5 text-neutral-500 transition-colors hover:bg-neutral-800 hover:text-white"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeApp(app.id)}
                    aria-label={`Eliminar ${app.name}`}
                    title="Eliminar"
                    className="rounded-lg p-1.5 text-neutral-500 transition-colors hover:bg-red-950/40 hover:text-red-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
          <p className="mt-3 text-[10px] leading-relaxed text-neutral-600">
            {isElectron
              ? 'En Electron cada app conserva su cuenta y su caché al cerrar la ventana. El resto de datos se guarda solo en este equipo.'
              : 'En el navegador cada app se abre en una ventana con iframe. Si el sitio prohíbe incrustarse, usa ↗ para abrirlo fuera.'}
          </p>
        </div>

        <div className="flex justify-end border-t border-neutral-800 bg-neutral-950/60 px-4 py-2.5">
          <button
            onClick={onClose}
            className="rounded-lg border border-neutral-700 px-3 py-1.5 text-xs font-semibold text-neutral-300 transition-colors hover:bg-neutral-800"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
