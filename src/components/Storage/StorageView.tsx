import React, { useState } from 'react';
import { Server, Sliders, BarChart2 } from 'lucide-react';
import { ServerManagerView } from '../ServersManager/ServerManagerView';
import { StrategyView } from '../Strategy/StrategyView';
import { AnalyticsView } from '../Analytics/AnalyticsView';

type StorageSection = 'servers' | 'strategy' | 'analytics';

const sections: Array<{
  id: StorageSection;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'servers', label: 'Servidores', Icon: Server },
  { id: 'strategy', label: 'Repartición', Icon: Sliders },
  { id: 'analytics', label: 'Estadísticas', Icon: BarChart2 },
];

/** Una sola sección para todo lo relacionado con el almacenamiento. */
export const StorageView: React.FC = () => {
  const [section, setSection] = useState<StorageSection>('servers');

  return (
    <div className="space-y-5 max-w-7xl">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-neutral-800">
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight">Almacenamiento</h2>
          <p className="text-xs text-neutral-400 mt-1">
            Canales, modo de repartición y uso real de tu unidad.
          </p>
        </div>

        <div className="astra-view-switch flex max-w-full items-center gap-0.5 overflow-x-auto rounded-lg border border-neutral-800 bg-neutral-900 p-0.5">
          {sections.map(({ id, label, Icon }) => (
            <button
              key={id}
              onClick={() => setSection(id)}
              className={`astra-view-button flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors sm:px-3 ${
                section === id
                  ? 'bg-neutral-800 text-white shadow-sm'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
              aria-pressed={section === id}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {section === 'servers' && <ServerManagerView />}
      {section === 'strategy' && <StrategyView />}
      {section === 'analytics' && <AnalyticsView />}
    </div>
  );
};
