import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

/**
 * Algunos WebViews antiguos sólo exponen MediaQueryList.addListener/removeListener.
 * DisboxContext usa addEventListener, así que lo polyfilleamos antes de renderizar.
 */
(function installMatchMediaListenerFallback() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;

  let proto: MediaQueryList | null = null;
  try {
    proto = Object.getPrototypeOf(window.matchMedia('(min-width: 0px)')) as MediaQueryList;
  } catch {
    return;
  }

  if (!proto || typeof (proto as any).addEventListener === 'function') return;
  if (typeof (proto as any).addListener !== 'function') return;

  type AnyListener = EventListenerOrEventListenerObject;
  const wrappers = new WeakMap<
    object,
    Map<string, Map<AnyListener, (ev: MediaQueryListEvent) => void>>
  >();

  const wrapperFor = (
    target: object,
    type: string,
    listener: AnyListener
  ): ((ev: MediaQueryListEvent) => void) => {
    let byType = wrappers.get(target);
    if (!byType) {
      byType = new Map();
      wrappers.set(target, byType);
    }
    let byListener = byType.get(type);
    if (!byListener) {
      byListener = new Map();
      byType.set(type, byListener);
    }
    let wrapped = byListener.get(listener);
    if (!wrapped) {
      wrapped = (ev: MediaQueryListEvent) => {
        if (typeof listener === 'function') listener.call(target, ev);
        else listener.handleEvent(ev);
      };
      byListener.set(listener, wrapped);
    }
    return wrapped;
  };

  (proto as any).addEventListener = function (
    this: MediaQueryList,
    type: string,
    listener: AnyListener | null
  ) {
    if (!listener || type !== 'change') return;
    this.addListener(wrapperFor(this, type, listener));
  };

  (proto as any).removeEventListener = function (
    this: MediaQueryList,
    type: string,
    listener: AnyListener | null
  ) {
    if (!listener || type !== 'change') return;
    const wrapped = wrappers.get(this)?.get(type)?.get(listener);
    if (wrapped) this.removeListener(wrapped);
    wrappers.get(this)?.get(type)?.delete(listener);
  };
})();

interface ErrorBoundaryState {
  error: Error | null;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Astra Drive: error al renderizar la interfaz', error, info.componentStack);
  }

  private reload = () => {
    window.location.reload();
  };

  private clearCorruptStorageAndReload = () => {
    try {
      // Sólo tocamos las claves de esta app; no borramos datos de otros sitios.
      Object.keys(window.localStorage)
        .filter(key => key.startsWith('disbox_') || key.startsWith('astra_'))
        .forEach(key => {
          try {
            window.localStorage.removeItem(key);
          } catch {
            /* almacenamiento bloqueado */
          }
        });
    } catch {
      /* localStorage no disponible */
    }
    this.reload();
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="min-h-screen bg-neutral-950 text-neutral-100 flex items-center justify-center p-6">
        <div
          role="alert"
          aria-live="assertive"
          className="w-full max-w-lg rounded-2xl border border-red-900/50 bg-neutral-900 p-6 space-y-4 shadow-2xl"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-950/60 border border-red-500/30 text-red-400 flex items-center justify-center shrink-0">
              <span className="text-xl font-bold" aria-hidden="true">!</span>
            </div>
            <div>
              <h1 className="text-lg font-bold text-white">Algo salió mal</h1>
              <p className="text-xs text-neutral-400">
                La interfaz no pudo cargarse. Guarde una copia de su manifiesto JSON antes de limpiar datos.
              </p>
            </div>
          </div>

          <pre className="max-h-32 overflow-auto rounded-lg bg-neutral-950 border border-neutral-800 p-3 text-[11px] whitespace-pre-wrap text-red-300">
            {error.message || 'Error desconocido'}
          </pre>

          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              onClick={this.reload}
              className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors"
            >
              Recargar
            </button>
            <button
              type="button"
              onClick={this.clearCorruptStorageAndReload}
              className="px-4 py-2 text-xs font-medium text-neutral-200 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 rounded-lg transition-colors"
            >
              Limpiar datos locales y recargar
            </button>
          </div>
          <p className="text-[11px] text-neutral-500">
            La limpieza elimina sólo las claves <code>disbox_*</code> y <code>astra_*</code> de este navegador.
          </p>
        </div>
      </div>
    );
  }
}

/**
 * Vite vuelve a ejecutar este módulo tras cada HMR de `main.tsx`. Crear un root
 * nuevo sobre el mismo contenedor provoca el error de `createRoot()` duplicado
 * y deja huérfanos del árbol anterior (`removeChild`). Reutilizamos el root.
 */
const rootContainer = document.getElementById('root')!;
const rootCacheKey = '__astraDriveRoot' as const;
type RootContainer = HTMLElement & { [rootCacheKey]?: ReturnType<typeof createRoot> };
const container = rootContainer as RootContainer;
const root = container[rootCacheKey] ?? createRoot(container);
container[rootCacheKey] = root;

root.render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
