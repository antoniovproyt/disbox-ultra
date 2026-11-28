import React from 'react';
import {
  Sliders,
  Layers,
  Shuffle,
  Shield,
  HardDrive,
  Cpu,
  Zap,
  Check,
} from 'lucide-react';
import { useDisbox } from '../../context/DisboxContext';
import { StorageStrategy } from '../../types/disbox';

export const StrategyView: React.FC = () => {
  const { settings, updateSettings, servers } = useDisbox();

  // Sólo settings.defaultChunkSizeMb se usa al trocear; el valor anidado es legacy.
  const chunkSizeMismatch =
    settings.strategy.defaultChunkSizeMb !== settings.defaultChunkSizeMb;

  const strategies: {
    id: StorageStrategy;
    title: string;
    description: string;
    icon: React.ReactNode;
    badge: string;
  }[] = [
    {
      id: 'round_robin',
      title: 'Repartir por turnos',
      description:
        'Reparte las partes por igual entre tus servidores (Servidor 1 → Servidor 2 → Servidor 3). Es la opción más rápida y evita bloqueos de Discord.',
      icon: <Shuffle className="w-5 h-5 text-indigo-400" />,
      badge: 'Mayor Velocidad',
    },
    {
      id: 'category_routing',
      title: 'Por tipo de archivo',
      description:
        'Envía imágenes y vídeos a servidores multimedia, comprimidos a servidores de respaldo y documentos a servidores de texto.',
      icon: <Layers className="w-5 h-5 text-purple-400" />,
      badge: 'Organización Óptima',
    },
    {
      id: 'mirror_redundancy',
      title: 'Copia doble (seguro)',
      description:
        'Guarda cada parte en dos servidores distintos. Si uno deja de estar disponible, el archivo sigue accesible.',
      icon: <Shield className="w-5 h-5 text-emerald-400" />,
      badge: 'Máxima Seguridad',
    },
    {
      id: 'single_server',
      title: 'Simple (un solo servidor) · predeterminado',
      description:
        'Guarda todas las partes en un único servidor, el que elijas más abajo. Es la opción inicial.',
      icon: <HardDrive className="w-5 h-5 text-amber-400" />,
      badge: 'Predeterminado',
    },
  ];

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="pb-4 border-b border-neutral-800">
        <h2 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
          <Sliders className="w-5 h-5 text-indigo-400" />
          <span>Cómo se guardan tus archivos</span>
        </h2>
        <p className="text-xs text-neutral-400 mt-1">
          Elige cómo repartir las partes entre tus servidores.
        </p>
      </div>

      {/* Strategy Cards */}
      <div className="space-y-3">
        <span className="text-xs font-semibold text-neutral-400 uppercase tracking-wider block">
          Elige la estrategia (se aplica a futuras subidas; no mueve archivos ya guardados)
        </span>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {strategies.map(s => {
            const isSelected = settings.strategy.mode === s.id;

            return (
              <div
                key={s.id}
                onClick={() =>
                  updateSettings({
                    strategy: { ...settings.strategy, mode: s.id },
                  })
                }
                className={`p-4 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                  isSelected
                    ? 'bg-neutral-850 border-indigo-500 shadow-lg ring-1 ring-indigo-500/20'
                    : 'bg-neutral-900 border-neutral-800 hover:border-neutral-700'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2">
                      <div className="p-2 rounded-lg bg-neutral-800">{s.icon}</div>
                      <h4 className="text-sm font-bold text-white">{s.title}</h4>
                    </div>
                    {isSelected && (
                      <div className="w-5 h-5 rounded-full bg-indigo-600 flex items-center justify-center text-white shrink-0">
                        <Check className="w-3 h-3" />
                      </div>
                    )}
                  </div>
                  <p className="text-xs text-neutral-400 leading-relaxed">
                    {s.description}
                  </p>
                </div>

                <div className="pt-3 mt-3 border-t border-neutral-800/80 flex items-center justify-between text-[11px]">
                  <span className="text-neutral-500">{isSelected ? 'Estrategia actual' : ''}</span>
                  <span className="text-indigo-400 font-medium">{s.badge}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Fine-Tuning Parameters */}
      <div className="p-5 rounded-xl bg-neutral-900 border border-neutral-800 space-y-5">
        <h3 className="text-sm font-semibold text-white flex items-center gap-2">
          <Cpu className="w-4 h-4 text-indigo-400" />
          <span>Ajustes de subida</span>
        </h3>

        {/* Chunk Size Slider */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-neutral-300 font-medium">
              Tamaño de cada parte
            </span>
            <span className="font-mono tabular-nums text-indigo-400 font-bold">
              {settings.defaultChunkSizeMb} MB por parte
            </span>
          </div>

          <input
            type="range"
            min={4}
            max={24}
            step={2}
            value={settings.defaultChunkSizeMb}
            onChange={e =>
              updateSettings({ defaultChunkSizeMb: Number(e.target.value) })
            }
            className="w-full accent-indigo-500 cursor-pointer"
          />

          <div className="flex justify-between text-[11px] text-neutral-500 font-mono">
            <span>4 MB</span>
            <span>8 MB · recomendado</span>
            <span>16 MB · Boost 1+</span>
            <span>24 MB · Boost 2+</span>
          </div>

          {chunkSizeMismatch && (
            <p className="text-[11px] text-amber-300 leading-relaxed">
              Aviso: el valor antiguo de la estrategia ({settings.strategy.defaultChunkSizeMb} MB) difiere del
              tamaño usado en las subidas ({settings.defaultChunkSizeMb} MB). Se aplica el que ves aquí.
            </p>
          )}
        </div>

        {/* Subida secuencial: no hay concurrencia configurable */}
        <div className="space-y-1.5 pt-3 border-t border-neutral-800">
          <span className="text-xs font-medium text-neutral-300">
            Subida de partes
          </span>
          <p className="text-[11px] text-neutral-500 leading-relaxed">
            Por seguridad, las partes se suben secuencialmente de una en una. No hay límite de
            concurrencia configurable: evitar así límites de velocidad y pérdida de fragmentos.
          </p>
        </div>

        {/* Preferred Server Selection (if single_server mode) */}
        {settings.strategy.mode === 'single_server' && (
          <div className="space-y-2 pt-3 border-t border-neutral-800">
            <label className="block text-xs text-neutral-300 font-medium">
              Servidor Primario de Destino
            </label>
            <select
              value={settings.strategy.preferredServerId || servers[0]?.id}
              onChange={e =>
                updateSettings({
                  strategy: { ...settings.strategy, preferredServerId: e.target.value },
                })
              }
              className="w-full text-xs bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
            >
              {servers.map(s => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.channels.length} canales disponibles)
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    </div>
  );
};
