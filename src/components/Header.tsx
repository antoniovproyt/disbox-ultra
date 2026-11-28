import React from 'react';
import {
  HardDrive,
  Database,
  Sliders,
  ShieldCheck,
  RefreshCw,
  AlertCircle,
  MessageSquareText,
  Sun,
  Moon,
  Monitor,
  CircleHelp,
  LayoutGrid,
  Menu,
} from 'lucide-react';
import { useDisbox } from '../context/DisboxContext';
import { formatBytes } from '../utils/crypto';
import type { DriveView } from '../types/disbox';
import brandLogo from '../assets/images/disbox_brand_logo_1794413500675.jpg';

export const Header: React.FC<{
  activeTab: 'explorer' | 'storage' | 'account';
  setActiveTab: (tab: 'explorer' | 'storage' | 'account') => void;
  driveView: DriveView;
  setDriveView: (view: DriveView) => void;
  onToggleSidebar?: () => void;
  isSidebarOpen?: boolean;
  onOpenApps?: () => void;
}> = ({ activeTab, setActiveTab, driveView, setDriveView, onToggleSidebar, isSidebarOpen, onOpenApps }) => {
  const {
    account,
    setIsSettingsModalOpen,
    setIsHelpModalOpen,
    setIsTutorialOpen,
    setIsSyncModalOpen,
    discordSyncState,
    totalBytesStored,
    totalFilesCount,
    servers,
    activeServerId,
    setActiveServerId,
    settings,
    updateSettings,
    setSearchQuery,
    setCategoryFilter,
    setSelectedTagFilter,
    setCurrentFolderId,
  } = useDisbox();

  const goToView = (view: DriveView) => {
    setActiveTab('explorer');
    setDriveView(view);
    setCurrentFolderId(null);
    setSearchQuery('');
    setCategoryFilter('all');
    setSelectedTagFilter(null);
  };

  const sectionValue = activeTab === 'explorer' ? `view:${driveView}` : activeTab;

  const colorMode = settings.colorMode ?? 'dark';
  const toggleColorMode = () => {
    // Ciclo completo: claro → oscuro → sistema → claro.
    const next = colorMode === 'light' ? 'dark' : colorMode === 'dark' ? 'system' : 'light';
    updateSettings({ colorMode: next });
  };

  return (
    <header
      data-tour="header"
      className="astra-header sticky top-0 z-30 flex items-center justify-between gap-3 px-3 py-2.5 lg:gap-8 lg:px-6 lg:py-3.5 bg-neutral-900/90 backdrop-blur-md border-b border-neutral-800/80"
    >
      {/* Zone 1: Brand wordmark & Server switcher */}
      <div className="flex shrink-0 items-center gap-2 lg:gap-4">
        {activeTab === 'explorer' && (
          <button
            onClick={onToggleSidebar}
            className="lg:hidden shrink-0 rounded-lg p-2 text-neutral-300 transition-colors hover:bg-neutral-800 hover:text-white"
            aria-label="Abrir o cerrar menú"
            aria-expanded={isSidebarOpen}
            title="Abrir menú"
          >
            <Menu className="h-4 w-4" />
          </button>
        )}
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl overflow-hidden bg-indigo-950/60 border border-indigo-500/30 flex items-center justify-center shadow-inner transition-transform duration-200 hover:scale-105 hover:rotate-3">
            <img
              src={brandLogo}
              alt="Astra Drive Logo"
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
          </div>
          <div className="hidden items-baseline gap-2 lg:flex">
            <span className="astra-brand text-lg font-bold tracking-tight whitespace-nowrap shrink-0">
              Astra Drive
            </span>
          </div>
        </div>

        <div className="hidden xl:flex items-center gap-1.5 pl-3 border-l border-neutral-800">
          <select
            value={activeServerId}
            onChange={e => setActiveServerId(e.target.value)}
            className="astra-soft-focus text-xs font-medium bg-neutral-950 border border-neutral-700/80 rounded-lg px-2.5 py-1 text-neutral-200 focus:outline-none focus:border-indigo-500 cursor-pointer transition-colors"
            aria-label="Servidor activo"
          >
            <option value="all">Todos los servidores</option>
            {servers.map(s => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.channels.length} canales)
              </option>
            ))}
          </select>
        </div>

        {/* Navegación móvil: refleja la vista real, no sólo la pestaña superior. */}
        <select
          data-tour="mobile-nav"
          value={sectionValue}
          onChange={e => {
            const value = e.target.value;
            if (value === 'help') setIsHelpModalOpen(true);
            else if (value === 'guide') setIsTutorialOpen(true);
            else if (value === 'apps') onOpenApps?.();
            else if (value.startsWith('view:')) goToView(value.slice(5) as DriveView);
            else setActiveTab(value as typeof activeTab);
          }}
          className="astra-soft-focus lg:hidden max-w-[9rem] text-xs font-medium bg-neutral-950 border border-neutral-700/80 rounded-lg px-2 py-1 text-neutral-200 focus:outline-none focus:border-indigo-500 cursor-pointer transition-colors"
          aria-label="Ir a una sección"
          title="Ir a una sección"
        >
          <option value="view:drive">Mi unidad</option>
          <option value="view:backups">Copias de seguridad</option>
          <option value="view:recent">Recientes</option>
          <option value="view:starred">Destacados</option>
          <option value="view:shared">Compartidos</option>
          <option value="view:trash">Papelera</option>
          <option value="storage">Almacenamiento</option>
          <option value="account">Mi cuenta</option>
          <option value="help">Ayuda y atajos</option>
          <option value="guide">Guía completa</option>
          <option value="apps">Más apps</option>
        </select>
      </div>

      {/* Zone 2: secciones principales */}
      <nav className="astra-nav hidden shrink-0 lg:flex items-center gap-1 rounded-xl bg-neutral-900/60 p-1 text-sm font-medium text-neutral-400 ring-1 ring-neutral-800/70">
        <button
          data-tour="nav-drive"
          onClick={() => goToView('drive')}
          className={`astra-nav-pill astra-pressable flex items-center gap-2 px-3 py-1.5 whitespace-nowrap shrink-0 ${
            activeTab === 'explorer' ? 'is-active text-white font-semibold' : 'hover:text-neutral-200'
          }`}
          aria-current={activeTab === 'explorer' ? 'page' : undefined}
        >
          <HardDrive className="w-4 h-4" />
          <span>Mi unidad</span>
        </button>

        <button
          data-tour="nav-storage"
          onClick={() => setActiveTab('storage')}
          className={`astra-nav-pill astra-pressable flex items-center gap-2 px-3 py-1.5 whitespace-nowrap shrink-0 ${
            activeTab === 'storage' ? 'is-active text-white font-semibold' : 'hover:text-neutral-200'
          }`}
          aria-current={activeTab === 'storage' ? 'page' : undefined}
        >
          <Database className="w-4 h-4" />
          <span>Almacenamiento</span>
        </button>
      </nav>

      {/* Zone 3: uso, copia en Discord, cuenta y acciones */}
      <div className="flex items-center gap-1.5 lg:gap-3 shrink-0">
        <div className="hidden min-[1700px]:flex items-center gap-2 text-xs text-neutral-400 border-r border-neutral-800 pr-3">
          <span className="text-neutral-500">Uso:</span>
          <span className="tabular-nums font-mono font-medium text-neutral-300">
            {formatBytes(totalBytesStored)}
          </span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums font-mono">{totalFilesCount} archivos</span>
        </div>

        <button
          data-tour="sync"
          onClick={() => setIsSyncModalOpen(true)}
          className={`astra-pressable hidden 2xl:flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 ${
            discordSyncState.status === 'error'
              ? 'text-red-300 bg-red-950/30 border-red-800/60 hover:bg-red-950/50'
              : discordSyncState.status === 'synced'
              ? 'text-emerald-300 bg-neutral-950 border-neutral-800 hover:border-neutral-700'
              : 'text-neutral-300 bg-neutral-950 border-neutral-800 hover:border-neutral-700'
          }`}
          title="Ver estado de respaldo e ID de Índice Maestro en Discord"
        >
          {discordSyncState.status === 'syncing' ? (
            <RefreshCw className="w-3.5 h-3.5 text-indigo-400 animate-spin" />
          ) : discordSyncState.status === 'error' ? (
            <AlertCircle className="w-3.5 h-3.5 text-red-400" />
          ) : discordSyncState.status === 'synced' ? (
            <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
              <span className="astra-live-dot absolute inline-flex h-full w-full rounded-full bg-emerald-400/60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
            </span>
          ) : (
            <MessageSquareText className="w-3.5 h-3.5 text-indigo-400" />
          )}
          <span>
            {discordSyncState.status === 'syncing'
              ? 'Guardando copia'
              : discordSyncState.status === 'error'
              ? 'Error de copia · ver'
              : discordSyncState.status === 'synced'
              ? 'Copia guardada'
              : 'Sin copia · crear'}
          </span>
        </button>

        <button
          data-tour="account"
          onClick={() => setActiveTab('account')}
          className={`astra-pressable flex items-center gap-1.5 px-2 py-1 rounded-lg border ${
            activeTab === 'account'
              ? 'border-indigo-500 bg-indigo-950/40'
              : 'border-neutral-700/70 hover:border-indigo-500 hover:bg-neutral-800/80'
          }`}
          title={`Mi cuenta: ${account.displayName}`}
        >
          <span className="w-5 h-5 rounded-md bg-gradient-to-br from-indigo-600 to-purple-600 flex items-center justify-center text-[11px] transition-transform duration-200 hover:scale-110">
            {account.avatar || '🛰️'}
          </span>
          <span className="hidden 2xl:inline text-[11px] font-medium text-neutral-300 max-w-[90px] truncate">
            {account.displayName}
          </span>
        </button>

        <div className="flex items-center gap-0.5 rounded-xl border border-neutral-800/70 bg-neutral-900/60 p-0.5">
          <button
            data-tour="more-apps"
            onClick={() => onOpenApps?.()}
            className="astra-pressable p-2 text-neutral-400 hover:text-indigo-400 hover:bg-neutral-800/80 rounded-lg"
            title="Más apps: abre sitios web en ventanas aparte"
            aria-label="Abrir más apps"
          >
            <LayoutGrid className="h-4 w-4" />
          </button>

          <button
            data-tour="theme"
            onClick={toggleColorMode}
            className="astra-pressable group p-2 text-neutral-400 hover:text-indigo-400 hover:bg-neutral-800/80 rounded-lg"
            title={`Modo de color: ${colorMode === 'dark' ? 'oscuro' : colorMode === 'light' ? 'claro' : 'sistema'} · clic para cambiar`}
            aria-label="Cambiar entre modo claro y oscuro"
          >
            <span className="block transition-transform duration-300 group-hover:rotate-12">
              {colorMode === 'light' ? (
                <Sun className="w-4 h-4" />
              ) : colorMode === 'system' ? (
                <Monitor className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </span>
          </button>

          <button
            data-tour="help"
            onClick={() => setIsHelpModalOpen(true)}
            className="astra-pressable hidden lg:block p-2 text-neutral-400 hover:text-indigo-400 hover:bg-neutral-800/80 rounded-lg"
            title="Guía rápida y atajos de teclado (?)"
            aria-label="Abrir guía rápida"
          >
            <CircleHelp className="w-4 h-4" />
          </button>

          <button
            data-tour="settings"
            onClick={() => setIsSettingsModalOpen(true)}
            className="astra-pressable group p-2 text-neutral-400 hover:text-white hover:bg-neutral-800/80 rounded-lg"
            title="Ajustes, temas y copias"
            aria-label="Abrir ajustes"
          >
            <Sliders className="w-4 h-4 transition-transform duration-300 group-hover:rotate-[-18deg]" />
          </button>
        </div>

      </div>
    </header>
  );
};
