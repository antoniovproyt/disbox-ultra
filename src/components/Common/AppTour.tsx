import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/** Evento global para relanzar el recorrido desde Ayuda, Ajustes o la guía. */
export const APP_TOUR_EVENT = 'astra_drive_start_app_tour';
export const TOUR_MODE_KEY = 'astra_drive_app_tour_mode_v1';
export const TOUR_SEEN_KEY = 'astra_drive_app_tour_seen_v1';

export type TourMode = 'full' | 'essential';

export const getTourMode = (): TourMode => {
  try {
    return localStorage.getItem(TOUR_MODE_KEY) === 'essential' ? 'essential' : 'full';
  } catch {
    return 'full';
  }
};

export const setTourMode = (mode: TourMode) => {
  try {
    localStorage.setItem(TOUR_MODE_KEY, mode);
  } catch {
    /* almacenamiento no disponible */
  }
};

export const startAppTour = () => {
  window.dispatchEvent(new Event(APP_TOUR_EVENT));
};

interface TourStep {
  id: string;
  selector: string;
  fallbackSelector?: string;
  icon: string;
  title: string;
  body: string;
  tip?: string;
  essential?: boolean;
  optional?: boolean;
}

const ALL_STEPS: TourStep[] = [
  {
    id: 'welcome',
    selector: '[data-tour="header"]',
    icon: '👋',
    title: 'Bienvenido a Astra Drive',
    body: 'Tu unidad tipo Drive funciona con webhooks reales de Discord. Esta visita guiada señala los controles de verdad de la interfaz para que sepas dónde está todo.',
    tip: 'Avanza con Siguiente o con las flechas del teclado. Pulsar fuera no cierra la guía.',
    essential: true,
  },
  {
    id: 'drive',
    selector: '[data-tour="nav-drive"]',
    fallbackSelector: '[data-tour="mobile-nav"]',
    icon: '💽',
    title: 'Mi unidad',
    body: 'Aquí vives: archivos, carpetas, búsqueda, filtros y las ocho vistas. Volver a esta sección limpia búsqueda y filtros.',
    tip: 'El atajo G abre la guía completa en cualquier momento.',
    essential: true,
  },
  {
    id: 'backups-nav',
    selector: '[data-tour="nav-backups"]',
    fallbackSelector: '[data-tour="mobile-nav"]',
    icon: '🗂️',
    title: 'Copias de seguridad',
    body: 'Las copias tienen su propio explorador. Los archivos copiados no se mezclan con Mi unidad ni con Recientes.',
    tip: 'Puedes conservar varias versiones y restaurar cualquiera desde el historial.',
    essential: true,
  },
  {
    id: 'search',
    selector: '[data-tour="search"]',
    icon: '🔎',
    title: 'Busca y filtra',
    body: 'Busca por nombre o etiqueta. Debajo puedes filtrar por tipo de archivo y ordenar por fecha, nombre, tamaño o número de partes.',
    tip: 'Pulsa / para enfocar la búsqueda y Esc para limpiarla.',
    essential: true,
  },
  {
    id: 'new',
    selector: '[data-tour="new"]',
    icon: '📝',
    title: 'Crea contenido',
    body: 'Nuevo abre un menú con documento de texto, hoja de cálculo y carpeta. Todo se guarda en Astra y se sincroniza con Discord.',
    tip: 'En el editor, Ctrl/Cmd + S guarda sin cerrar la ventana.',
    essential: true,
  },
  {
    id: 'upload',
    selector: '[data-tour="upload"]',
    icon: '⬆️',
    title: 'Sube tus archivos',
    body: 'Sube desde el dispositivo o arrastra archivos a la ventana. Astra los divide en partes y elige el tamaño de cada una.',
    tip: 'Las partes se guardan en canales reales de Discord; nunca compartas la URL del webhook.',
    essential: true,
  },
  {
    id: 'backup-toolbar',
    selector: '[data-tour="backup-toolbar"]',
    icon: '📀',
    title: 'Copiar una carpeta local',
    body: 'Este botón abre el asistente para copiar una carpeta del equipo a Astra Drive, con destino, intervalo y retención.',
    tip: 'En la app de escritorio puedes elegir carpetas nativas y copiar todo el dispositivo.',
    optional: true,
  },
  {
    id: 'files',
    selector: '[data-tour="files"]',
    icon: '📄',
    title: 'Tus archivos',
    body: 'Cada fila muestra nombre, tamaño, partes y acciones. Pulsar la fila abre la vista previa; los iconos de la derecha hacen el resto.',
    tip: 'Pulsar la casilla nunca abre la vista previa: solo selecciona para acciones en lote.',
    optional: true,
  },
  {
    id: 'view',
    selector: '[data-tour="view-mode"]',
    icon: '🖼️',
    title: 'Ocho formas de ver',
    body: 'Cambia entre iconos de cuatro tamaños, lista, detalles, mosaicos y contenido. El clic derecho sobre el escritorio tiene el mismo menú.',
    tip: 'La vista Contenido separa la lista de archivos del lector o reproductor.',
    essential: true,
  },
  {
    id: 'trash',
    selector: '[data-tour="nav-trash"]',
    fallbackSelector: '[data-tour="mobile-nav"]',
    icon: '🗑️',
    title: 'Papelera y borrado',
    body: 'Borrar normalmente mueve a la papelera. Solo desde aquí puedes restaurar o eliminar definitivamente. Lo antiguo se purga a los 30 días.',
    tip: 'Las confirmaciones destructivas empiezan con el foco en Cancelar.',
    essential: true,
  },
  {
    id: 'activity',
    selector: '[data-tour="activity"]',
    icon: '📜',
    title: 'Actividad reciente',
    body: 'Consulta qué ha pasado en la unidad: subidas, movimientos, borrados y restauraciones.',
    tip: 'El historial se puede vaciar desde el propio diálogo.',
    optional: true,
  },
  {
    id: 'storage',
    selector: '[data-tour="nav-storage"]',
    fallbackSelector: '[data-tour="mobile-nav"]',
    icon: '📊',
    title: 'Almacenamiento',
    body: 'Mira cuánto ocupa cada servidor, cómo se reparten las partes y qué enlaces hay activos.',
    tip: 'Desde aquí también cambias la estrategia de reparto y el tamaño de parte.',
    essential: true,
  },
  {
    id: 'sync',
    selector: '[data-tour="sync"]',
    fallbackSelector: '[data-tour="account"]',
    icon: '☁️',
    title: 'Estado de copia',
    body: 'Este indicador muestra si el índice maestro de Discord está al día y abre su estado detallado.',
    tip: 'Guarda el ID del índice maestro: es tu salvavidas si pierdes el equipo.',
    optional: true,
  },
  {
    id: 'account',
    selector: '[data-tour="account"]',
    icon: '🛰️',
    title: 'Cuenta Astra',
    body: 'Aquí gestionas perfil, webhooks, sincronización, índice maestro y sesión. También puedes verificar canales y medir su latencia.',
    tip: 'Nunca compartas las claves de sesión ni la URL completa del webhook.',
    essential: true,
  },
  {
    id: 'theme',
    selector: '[data-tour="theme"]',
    icon: '🌗',
    title: 'Tema de la interfaz',
    body: 'Cicla entre claro, oscuro y sistema. En Ajustes hay además cuatro paletas completas.',
    tip: 'Las animaciones respetan «prefers-reduced-motion».',
    optional: true,
  },
  {
    id: 'more-apps',
    selector: '[data-tour="more-apps"]',
    icon: '🧩',
    title: 'Más apps',
    body: 'Guarda tus sitios favoritos con nombre, URL e icono. Cada uno se abre en su propia ventana de la app a tamaño completo.',
    tip: 'Si un sitio prohíbe incrustarse, usa ↗ para abrirlo en el navegador.',
    optional: true,
  },
  {
    id: 'help',
    selector: '[data-tour="help"]',
    fallbackSelector: '[data-tour="mobile-nav"]',
    icon: '❓',
    title: 'Ayuda rápida',
    body: 'Abre los atajos de teclado, los consejos esenciales y los accesos directos a la guía, las copias y la subida.',
    tip: 'El atajo ? abre esta misma ventana.',
    optional: true,
  },
  {
    id: 'settings',
    selector: '[data-tour="settings"]',
    icon: '⚙️',
    title: 'Ajustes y este tutorial',
    body: 'Configura tema, copias y datos locales. En la sección «Guía interactiva» puedes elegir el recorrido completo o el esencial y repetirlo cuando quieras.',
    tip: 'Pulsa «Reproducir tutorial» para volver a ver esta visita guiada.',
    essential: true,
  },
];

const buildSteps = (mode: TourMode): TourStep[] => {
  const base = mode === 'essential' ? ALL_STEPS.filter(step => step.essential) : [...ALL_STEPS];
  return base.filter(step => !step.optional || Boolean(document.querySelector(step.selector)));
};

interface Spotlight {
  left: number;
  top: number;
  width: number;
  height: number;
  radius: number;
}

interface CardBox {
  left: number;
  top: number;
  width: number;
}

/**
 * Visita guiada tipo spotlight. Se muestra una vez al entrar por primera vez y
 * se puede relanzar desde Ayuda o Ajustes. Pulsar fuera NO la cierra.
 */
export const AppTour: React.FC = () => {
  const [steps, setSteps] = useState<TourStep[]>(() => buildSteps(getTourMode()));
  const [running, setRunning] = useState(false);
  const [index, setIndex] = useState(0);
  const [spotlight, setSpotlight] = useState<Spotlight | null>(null);
  const [card, setCard] = useState<CardBox>({ left: 0, top: 0, width: 360 });
  const cardRef = useRef<HTMLDivElement>(null);
  const launchedRef = useRef(false);
  const scrolledStepRef = useRef<number | null>(null);

  const start = useCallback(() => {
    launchedRef.current = true;
    scrolledStepRef.current = null;
    const nextSteps = buildSteps(getTourMode());
    if (nextSteps.length === 0) return;
    setSteps(nextSteps);
    setIndex(0);
    setRunning(true);
  }, []);

  const finish = useCallback(() => {
    setRunning(false);
    setSpotlight(null);
    try {
      localStorage.setItem(TOUR_SEEN_KEY, 'done');
    } catch {
      /* almacenamiento no disponible */
    }
  }, []);

  useEffect(() => {
    const onStart = () => start();
    window.addEventListener(APP_TOUR_EVENT, onStart);

    let poll: number | undefined;
    let elapsed = 0;
    try {
      if (localStorage.getItem(TOUR_SEEN_KEY) !== 'done') {
        poll = window.setInterval(() => {
          elapsed += 200;
          if (document.querySelector('[data-tour="header"]')) {
            if (poll !== undefined) window.clearInterval(poll);
            start();
          } else if (elapsed >= 12000) {
            if (poll !== undefined) window.clearInterval(poll);
          }
        }, 200);
      }
    } catch {
      /* almacenamiento no disponible */
    }

    return () => {
      window.removeEventListener(APP_TOUR_EVENT, onStart);
      if (poll !== undefined) window.clearInterval(poll);
    };
  }, [start]);

  // Coloca el foco sobre el elemento real y la tarjeta cerca de él.
  useEffect(() => {
    if (!running) return;

    const update = () => {
      const step = steps[index];
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const cardWidth = Math.min(380, vw - 24);
      const cardHeight = cardRef.current?.offsetHeight || 250;

      const findVisible = (selector?: string): HTMLElement | null => {
        if (!selector) return null;
        for (const element of document.querySelectorAll<HTMLElement>(selector)) {
          const rect = element.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0 && getComputedStyle(element).display !== 'none') {
            return element;
          }
        }
        return null;
      };

      const primary = step ? document.querySelector<HTMLElement>(step.selector) : null;
      const primaryHidden = primary
        ? primary.getBoundingClientRect().width === 0 ||
          primary.getBoundingClientRect().height === 0 ||
          getComputedStyle(primary).display === 'none'
        : true;
      const target = primaryHidden ? findVisible(step?.fallbackSelector) : primary;

      if (target) {
        const rect = target.getBoundingClientRect();
        const offScreen = rect.height > 0 && (rect.bottom > vh - 20 || rect.top < 0);
        if (offScreen && scrolledStepRef.current !== index) {
          scrolledStepRef.current = index;
          const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          target.scrollIntoView({
            block: 'center',
            inline: 'nearest',
            behavior: reduceMotion ? 'auto' : 'smooth',
          });
          window.setTimeout(update, reduceMotion ? 0 : 340);
          return;
        }
        const visible = rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < vh;
        if (visible) {
          const pad = 8;
          setSpotlight({
            left: rect.left - pad,
            top: rect.top - pad,
            width: rect.width + pad * 2,
            height: rect.height + pad * 2,
            radius: 14,
          });
          if (vw < 640) {
            setCard({ left: 12, top: Math.max(12, vh - cardHeight - 12), width: vw - 24 });
          } else {
            let left = rect.left + rect.width / 2 - cardWidth / 2;
            left = Math.max(12, Math.min(left, vw - cardWidth - 12));
            let top = rect.bottom + 16;
            if (top + cardHeight > vh - 12) top = rect.top - cardHeight - 16;
            if (top < 12) top = Math.max(12, Math.min(vh / 2 - cardHeight / 2, vh - cardHeight - 12));
            setCard({ left, top, width: cardWidth });
          }
          return;
        }
      }

      setSpotlight(null);
      const cardHeightNow = cardRef.current?.offsetHeight || 250;
      setCard({
        left: Math.max(12, (vw - cardWidth) / 2),
        top: vw < 640
          ? Math.max(12, vh - cardHeightNow - 12)
          : Math.max(12, (vh - cardHeightNow) / 2),
        width: cardWidth,
      });
    };

    update();
    const raf = requestAnimationFrame(update);
    const delayed = window.setTimeout(update, 240);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(delayed);
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [running, index, steps]);

  useEffect(() => {
    if (!running) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        finish();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        setIndex(current => Math.min(steps.length - 1, current + 1));
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setIndex(current => Math.max(0, current - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [running, finish, steps.length]);

  if (!running) return null;

  const step = steps[index];
  const isLast = index === steps.length - 1;
  const mode = getTourMode();

  return createPortal(
    <>
      <div className="fixed inset-0 z-[9990]" aria-hidden="true" />
      {spotlight && (
        <div
          data-app-tour-spotlight="true"
          className="pointer-events-none fixed z-[9991] border-2 border-cyan-300/90 motion-safe:transition-all"
          style={{
            left: spotlight.left,
            top: spotlight.top,
            width: spotlight.width,
            height: spotlight.height,
            borderRadius: spotlight.radius,
            boxShadow: '0 0 0 9999px rgba(2, 6, 23, 0.74), 0 0 24px rgba(34, 211, 238, 0.45)',
          }}
          aria-hidden="true"
        />
      )}
      <div
        data-app-tour-card="true"
        role="dialog"
        aria-modal="true"
        aria-label="Tutorial interactivo de Astra Drive"
        className="fixed z-[9992] rounded-2xl border border-cyan-400/30 bg-neutral-900/95 p-4 text-white shadow-2xl backdrop-blur-md motion-safe:transition-all"
        style={{ left: card.left, top: card.top, width: card.width, fontSize: '12px', lineHeight: '1rem' }}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wide text-cyan-400">
              {mode === 'full' ? 'Recorrido completo' : 'Recorrido esencial'}
            </p>
            <h3 className="mt-0.5 flex items-center gap-2 text-sm font-extrabold text-cyan-200">
              <span aria-hidden="true">{step.icon}</span>
              <span>{step.title}</span>
            </h3>
          </div>
          <span className="shrink-0 rounded-full border border-white/10 bg-white/5 px-2 py-1 text-[10px] font-bold text-neutral-300">
            {index + 1}/{steps.length}
          </span>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-neutral-300">{step.body}</p>

        {step.tip && (
          <p className="mt-2 rounded-lg border border-amber-400/20 bg-amber-400/10 px-2.5 py-2 text-[11px] leading-snug text-amber-200">
            💡 {step.tip}
          </p>
        )}

        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={finish}
            className="min-h-[40px] rounded-lg border border-white/10 bg-white/5 px-3 text-xs font-bold text-neutral-300 hover:bg-white/10 hover:text-white"
          >
            Omitir
          </button>
          <div className="flex-1" />
          {index > 0 && (
            <button
              type="button"
              onClick={() => setIndex(current => current - 1)}
              className="min-h-[40px] rounded-lg border border-white/10 bg-white/5 px-3 text-xs font-bold text-neutral-200 hover:bg-white/10"
            >
              Anterior
            </button>
          )}
          <button
            type="button"
            autoFocus
            onClick={() => (isLast ? finish() : setIndex(current => current + 1))}
            className="min-h-[40px] rounded-lg bg-cyan-500 px-4 text-xs font-extrabold text-slate-950 hover:bg-cyan-400"
          >
            {isLast ? 'Finalizar' : 'Siguiente'}
          </button>
        </div>

        <div className="no-scrollbar mt-3 flex items-center justify-center gap-1.5 overflow-x-auto">
          {steps.map((item, dotIndex) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setIndex(dotIndex)}
              aria-label={`Ir al paso ${dotIndex + 1}: ${item.title}`}
              className={`h-2.5 shrink-0 rounded-full transition-all ${
                dotIndex === index ? 'w-6 bg-cyan-400' : 'w-2.5 bg-white/20 hover:bg-white/40'
              }`}
            />
          ))}
        </div>
      </div>
    </>,
    document.body
  );
};
