import React, { useEffect } from 'react';
import {
  CircleHelp,
  BookOpen,
  X,
  CloudUpload,
  FolderSync,
  Share2,
  Trash2,
  Search,
  Keyboard,
  Lightbulb,
} from 'lucide-react';
import { useDisbox } from '../../context/DisboxContext';
import { startAppTour } from './AppTour';

const Kbd: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <kbd className="inline-flex min-w-[1.6rem] items-center justify-center rounded-md border border-neutral-700 bg-neutral-800 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-neutral-200 shadow-sm">
    {children}
  </kbd>
);

export const HelpModal: React.FC = () => {
  const {
    isHelpModalOpen,
    setIsHelpModalOpen,
    setIsUploadModalOpen,
    setIsTutorialOpen,
    setDriveView,
  } = useDisbox();

  useEffect(() => {
    if (!isHelpModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsHelpModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isHelpModalOpen, setIsHelpModalOpen]);

  if (!isHelpModalOpen) return null;

  const steps = [
    {
      Icon: CloudUpload,
      title: 'Sube o arrastra archivos',
      text: 'Se dividen en partes y se guardan en tus canales de Discord. Tú eliges el tamaño máximo por parte.',
    },
    {
      Icon: Search,
      title: 'Encuentra lo que necesitas',
      text: 'Busca por nombre o etiqueta, filtra por tipo y elige entre 8 vistas desde la barra o el clic derecho.',
    },
    {
      Icon: Share2,
      title: 'Comparte con un enlace',
      text: 'Genera un enlace o QR con caducidad. El enlace no expone los webhooks ni las URLs de Discord.',
    },
  ];

  const shortcuts = [
    { keys: ['/'], label: 'Buscar archivos' },
    { keys: ['?'], label: 'Abrir esta ayuda' },
    { keys: ['g'], label: 'Abrir la guía completa' },
    { keys: ['Esc'], label: 'Cerrar o limpiar búsqueda' },
    { keys: ['Arrastrar'], label: 'Subir archivos desde el escritorio' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/80 p-4 backdrop-blur-sm"
      onMouseDown={e => {
        if (e.target === e.currentTarget) setIsHelpModalOpen(false);
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Ayuda de Astra Drive"
        className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-neutral-700/70 bg-neutral-900 p-4 shadow-2xl sm:p-6"
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-950/60 text-indigo-300">
              <CircleHelp className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">Guía rápida</h2>
              <p className="text-xs text-neutral-400">
                Todo lo que necesitas para moverte por Astra Drive.
              </p>
            </div>
          </div>
          <button
            onClick={() => setIsHelpModalOpen(false)}
            className="rounded-lg p-1.5 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-white"
            aria-label="Cerrar ayuda"
            title="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          {steps.map(({ Icon, title, text }, i) => (
            <div
              key={title}
              className="rounded-xl border border-neutral-800 bg-neutral-950/50 p-3.5"
            >
              <div className="mb-2 flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-bold text-white">
                  {i + 1}
                </span>
                <Icon className="h-4 w-4 text-indigo-400" />
              </div>
              <h3 className="mb-1 text-xs font-semibold text-neutral-100">{title}</h3>
              <p className="text-[11px] leading-relaxed text-neutral-400">{text}</p>
            </div>
          ))}
        </div>

        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <div>
            <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-neutral-400">
              <Keyboard className="h-3.5 w-3.5 text-indigo-400" />
              Atajos
            </h3>
            <div className="space-y-1.5">
              {shortcuts.map(({ keys, label }) => (
                <div
                  key={label}
                  className="flex items-center justify-between gap-3 rounded-lg bg-neutral-950/50 px-2.5 py-1.5"
                >
                  <span className="text-xs text-neutral-300">{label}</span>
                  <span className="flex items-center gap-1">
                    {keys.map(k => (
                      <Kbd key={k}>{k}</Kbd>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-neutral-400">
              <Lightbulb className="h-3.5 w-3.5 text-amber-400" />
              Consejos
            </h3>
            <ul className="space-y-2 text-[11px] leading-relaxed text-neutral-400">
              <li className="flex gap-2">
                <Trash2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-neutral-500" />
                <span>
                  Borrar mueve a la papelera; solo <strong className="text-neutral-200">Eliminar definitivamente</strong> borra las partes de Discord.
                </span>
              </li>
              <li className="flex gap-2">
                <span className="mt-0.5 h-3.5 w-3.5 shrink-0 text-center text-[11px] text-neutral-500">✦</span>
                <span>
                  Pulsa la estrella para destacar, o usa el menú de cualquier archivo para compartir, mover y etiquetar.
                </span>
              </li>
              <li className="flex gap-2">
                <span className="mt-0.5 h-3.5 w-3.5 shrink-0 text-center text-[11px] text-neutral-500">↔</span>
                <span>
                  En la cabecera puedes cambiar el modo claro/oscuro y los servidores activos.
                </span>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
          <button
            onClick={() => {
              setIsHelpModalOpen(false);
              setIsTutorialOpen(true);
            }}
            className="flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-600/10 px-3.5 py-2 text-xs font-semibold text-indigo-300 transition-colors hover:bg-indigo-600/20"
          >
            <BookOpen className="h-3.5 w-3.5" />
            Guía completa
          </button>
          <button
            onClick={() => {
              setIsHelpModalOpen(false);
              startAppTour();
            }}
            className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3.5 py-2 text-xs font-semibold text-cyan-200 transition-colors hover:bg-cyan-500/20"
          >
            <CircleHelp className="h-3.5 w-3.5" />
            Tutorial interactivo
          </button>
          <button
            onClick={() => setIsHelpModalOpen(false)}
            className="rounded-lg border border-neutral-700 px-3.5 py-2 text-xs font-medium text-neutral-300 transition-colors hover:bg-neutral-800"
          >
            Entendido
          </button>
          <button
            onClick={() => {
              setIsHelpModalOpen(false);
              setDriveView('backups');
            }}
            className="flex items-center gap-1.5 rounded-lg border border-cyan-700/60 bg-cyan-950/30 px-3 py-2 text-xs font-semibold text-cyan-200 transition-colors hover:bg-cyan-950/60"
          >
            <FolderSync className="h-3.5 w-3.5" />
            Ver copias
          </button>
          <button
            onClick={() => {
              setIsHelpModalOpen(false);
              setIsUploadModalOpen(true);
            }}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-500"
          >
            <CloudUpload className="h-3.5 w-3.5" />
            Subir un archivo
          </button>
        </div>
      </div>
    </div>
  );
};
