import React, { useRef, useState } from 'react';
import {
  Sliders,
  X,
  Palette,
  Download,
  Upload,
  RefreshCw,
  Check,
  CheckCircle,
  Database,
  Sparkles,
  Monitor,
  Sun,
  Moon,
} from 'lucide-react';
import { useDisbox } from '../../context/DisboxContext';
import { ColorMode, ThemePreset } from '../../types/disbox';
import { clearAllChunks } from '../../utils/chunkStorage';
import { getTourMode, setTourMode, startAppTour } from '../Common/AppTour';

export const SettingsModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
}> = ({ isOpen, onClose }) => {
  const {
    settings,
    updateSettings,
    exportManifestJson,
    importManifestJson,
    requestConfirm,
  } = useDisbox();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [resetDone, setResetDone] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [tourMode, setTourModeState] = useState(getTourMode());

  if (!isOpen) return null;

  const themes: {
    id: ThemePreset;
    name: string;
    description: string;
    previewColors: string[];
  }[] = [
    {
      id: 'discord',
      name: 'Discord Classic',
      description: 'Acentos azul blurple emblemáticos sobre tu modo de color.',
      previewColors: ['#1e1f22', '#2b2d31', '#5865f2'],
    },
    {
      id: 'midnight',
      name: 'Midnight OLED',
      description: 'Acentos índigo luminosos sobre fondos neutros.',
      previewColors: ['#09090b', '#18181b', '#6366f1'],
    },
    {
      id: 'nanobanana',
      name: 'Nano Banana (Tema Especial)',
      description: 'Reflejos oro y ámbar plátano con alta personalidad.',
      previewColors: ['#17130e', '#292218', '#f59e0b'],
    },
    {
      id: 'emerald',
      name: 'Emerald Matrix',
      description: 'Acentos menta y esmeralda de alta legibilidad.',
      previewColors: ['#061a14', '#0f291e', '#10b981'],
    },
  ];

  const colorModes: {
    id: ColorMode;
    name: string;
    Icon: typeof Sun;
  }[] = [
    { id: 'dark', name: 'Oscuro', Icon: Moon },
    { id: 'light', name: 'Claro', Icon: Sun },
    { id: 'system', name: 'Sistema', Icon: Monitor },
  ];

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      // UX-33: limpiar el input permite volver a elegir el mismo archivo.
      e.target.value = '';
      setImportError(null);
      const reader = new FileReader();
      reader.onerror = () => setImportError('No se pudo leer el archivo seleccionado.');
      reader.onload = ev => {
        const text = ev.target?.result as string;
        if (!text) return;
        try {
          JSON.parse(text);
        } catch {
          setImportError('El archivo no contiene un JSON válido.');
          return;
        }
        importManifestJson(text);
        onClose();
      };
      reader.readAsText(file);
    }
  };

  const handleClearCache = () => {
    requestConfirm({
      title: 'Limpiar Memoria Caché',
      message: '¿Borrar las copias temporales de este navegador? Tus archivos siguen en Discord.',
      confirmText: 'Limpiar Caché',
      isDestructive: false,
      onConfirm: async () => {
        await clearAllChunks();
        setResetDone(true);
        setTimeout(() => setResetDone(false), 2500);
      },
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-indigo-950/60 text-indigo-400">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Ajustes</h3>
              <p className="text-xs text-neutral-400">
                Tema, copias de seguridad y opciones locales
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
        <div className="p-6 overflow-y-auto space-y-6">
          {/* Interactive tour */}
          <section
            data-app-tour="true"
            className="rounded-xl border border-cyan-400/25 bg-cyan-500/[0.06] p-3.5 space-y-3"
            aria-label="Guía interactiva"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h4 className="text-xs font-bold text-cyan-200">Guía interactiva</h4>
                <p className="mt-1 text-[11px] text-neutral-400">
                  Recorre los controles reales de Astra Drive con un foco luminoso y explicaciones breves.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  startAppTour();
                }}
                className="min-h-[40px] rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-3 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25"
              >
                Reproducir tutorial
              </button>
            </div>
            <div
              className="inline-flex rounded-lg border border-neutral-800 bg-neutral-950 p-1"
              role="radiogroup"
              aria-label="Tipo de recorrido"
            >
              {(['full', 'essential'] as const).map(mode => (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={tourMode === mode}
                  onClick={() => {
                    setTourMode(mode);
                    setTourModeState(mode);
                  }}
                  className={`rounded-md px-3 py-1.5 text-[11px] font-bold transition-colors ${
                    tourMode === mode
                      ? 'bg-cyan-500/20 text-cyan-200'
                      : 'text-neutral-400 hover:bg-white/5 hover:text-neutral-200'
                  }`}
                >
                  {mode === 'full' ? 'Recorrido completo' : 'Solo esencial'}
                </button>
              ))}
            </div>
          </section>

          {/* Color mode */}
          <div className="space-y-3">
            <span className="text-xs font-semibold text-neutral-400 uppercase tracking-wider block flex items-center gap-2">
              <Sun className="w-4 h-4 text-indigo-400" />
              <span>Modo de color</span>
            </span>
            <div className="grid grid-cols-3 gap-2">
              {colorModes.map(({ id, name, Icon }) => {
                const isSelected = (settings.colorMode ?? 'dark') === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => updateSettings({ colorMode: id })}
                    className={`flex flex-col items-center gap-1.5 py-3 rounded-xl border text-xs font-semibold transition-all ${
                      isSelected
                        ? 'bg-indigo-600 text-white border-indigo-500 shadow-md'
                        : 'bg-neutral-950 text-neutral-300 border-neutral-800 hover:border-indigo-500/60 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {name}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-neutral-500 leading-relaxed">
              «Sistema» sigue la preferencia de tu navegador o sistema operativo. El cambio se guarda automáticamente.
            </p>
          </div>

          {/* Themes Section */}
          <div className="space-y-3">
            <span className="text-xs font-semibold text-neutral-400 uppercase tracking-wider block flex items-center gap-2">
              <Palette className="w-4 h-4 text-indigo-400" />
              <span>Tema</span>
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="radiogroup" aria-label="Tema de la interfaz">
              {themes.map(t => {
                const isSelected = settings.theme === t.id;

                return (
                  <div
                    key={t.id}
                    role="radio"
                    aria-checked={isSelected}
                    aria-label={`Tema: ${t.name}`}
                    tabIndex={0}
                    onClick={() => updateSettings({ theme: t.id })}
                    onKeyDown={e => {
                      if (e.key === ' ' || e.key === 'Spacebar' || e.key === 'Enter') {
                        e.preventDefault();
                        updateSettings({ theme: t.id });
                      }
                    }}
                    className={`p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                      isSelected
                        ? 'bg-neutral-850 border-indigo-500 shadow-md ring-1 ring-indigo-500/30'
                        : 'bg-neutral-950 border-neutral-800 hover:border-neutral-700'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xs font-bold text-white">{t.name}</span>
                        {isSelected && (
                          <div className="w-4 h-4 rounded-full bg-indigo-600 flex items-center justify-center text-white">
                            <Check className="w-2.5 h-2.5" />
                          </div>
                        )}
                      </div>
                      <p className="text-[11px] text-neutral-400 leading-tight mb-3">
                        {t.description}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {t.previewColors.map((color, idx) => (
                        <div
                          key={idx}
                          className="w-5 h-5 rounded-md border border-neutral-700/60 shadow-sm"
                          style={{ backgroundColor: color }}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Backup & Restore Library Manifest */}
          <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 space-y-3">
            <h4 className="text-xs font-semibold text-white flex items-center gap-2">
              <Database className="w-4 h-4 text-indigo-400" />
              <span>Copia de seguridad (JSON)</span>
            </h4>
            <p className="text-[11px] text-neutral-400 leading-relaxed">
              Descarga nombres y ubicación de las partes. El contenido de los archivos sigue en Discord.
            </p>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                onClick={exportManifestJson}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Descargar copia (JSON)</span>
              </button>

              <button
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-300 hover:text-white bg-neutral-800 hover:bg-neutral-750 border border-neutral-700 rounded-lg transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Restaurar desde JSON (reemplaza el catálogo)</span>
              </button>

              <input
                type="file"
                accept=".json"
                ref={fileInputRef}
                onChange={handleImportFile}
                className="hidden"
              />
              {importError && (
                <p className="w-full text-[11px] text-red-400">{importError}</p>
              )}
            </div>
          </div>

          {/* Electron Desktop App Engine */}
          <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold text-white flex items-center gap-2">
                <Monitor className="w-4 h-4 text-cyan-400" />
                <span>Opcional: app de escritorio (solo en local)</span>
              </h4>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950/80 border border-cyan-800/60 text-cyan-300">
                electron/main.cjs listo
              </span>
            </div>
            <p className="text-[11px] text-neutral-400 leading-relaxed">
              Si ejecutas el proyecto en tu equipo, también puedes abrirlo como aplicación de escritorio.
            </p>
            <div className="bg-neutral-900 rounded-lg p-2.5 font-mono text-[11px] text-neutral-300 space-y-1 border border-neutral-800">
              <p className="text-neutral-400 text-[10px]"># Comando para iniciar en modo escritorio local:</p>
              <p className="text-cyan-300">npm run electron:dev</p>
            </div>
          </div>

          {/* Maintenance & Cache */}
          <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-xs font-semibold text-white">Caché local</h4>
                <p className="text-[11px] text-neutral-400">
                  Borra copias temporales de este navegador; tus archivos siguen en Discord. La próxima reproducción será más lenta.
                </p>
              </div>

              <button
                onClick={handleClearCache}
                className="px-3 py-1.5 text-xs text-neutral-300 hover:text-white bg-neutral-800 hover:bg-neutral-700 rounded-lg border border-neutral-700 transition-colors"
              >
                {resetDone ? 'Caché limpiada' : 'Limpiar caché'}
              </button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-neutral-800 bg-neutral-950 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-white bg-neutral-800 hover:bg-neutral-750 rounded-lg transition-colors"
          >
            Listo
          </button>
        </div>
      </div>
    </div>
  );
};
