import React from 'react';
import { Monitor, Download, Terminal, CheckCircle2, Package, Sparkles, X } from 'lucide-react';

export const DesktopInstallerModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
}> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-neutral-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl w-full max-w-xl flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in duration-200">
        {/* Header */}
        <div className="px-6 py-4 border-b border-neutral-800 flex items-center justify-between bg-neutral-950/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <Monitor className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-white text-base">Instalador de Escritorio (.EXE)</h3>
              <p className="text-xs text-neutral-400">Astra Drive Desktop para Windows, macOS y Linux</p>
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
        <div className="p-6 space-y-6 overflow-y-auto max-h-[75vh]">
          {/* Visual Banner */}
          <div className="p-4 rounded-xl bg-gradient-to-r from-indigo-950/60 via-purple-950/40 to-neutral-900 border border-indigo-500/30 flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-indigo-600 flex items-center justify-center text-white shrink-0 shadow-lg shadow-indigo-600/30">
              <Package className="w-6 h-6" />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-white mb-0.5">Asistente de Instalación Visual</h4>
              <p className="text-xs text-indigo-200">
                Ejecuta <code className="px-1.5 py-0.5 bg-neutral-900 rounded text-indigo-300 font-mono">INICIAR-ASTRA-DRIVE.bat</code> y elige <strong className="text-white">2</strong> para abrir la app de Electron o <strong className="text-white">3</strong> para crear tu instalador <code className="px-1.5 py-0.5 bg-neutral-900 rounded text-indigo-300 font-mono">.exe</code>.
              </p>
            </div>
          </div>

          {/* Steps */}
          <div className="space-y-4">
            <h5 className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
              Opciones del Menú Batch Interactivo
            </h5>

            <div className="grid gap-3">
              <div className="p-3.5 rounded-xl bg-neutral-950/60 border border-neutral-800 flex items-start gap-3">
                <div className="w-7 h-7 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center text-xs font-bold shrink-0 mt-0.5">
                  1
                </div>
                <div>
                  <h6 className="text-xs font-semibold text-white">Abrir en navegador</h6>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    Inicia Vite y el proxy de Discord como siempre, en <code className="text-indigo-300">127.0.0.1:3000</code>.
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-neutral-950/60 border border-neutral-800 flex items-start gap-3">
                <div className="w-7 h-7 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center text-xs font-bold shrink-0 mt-0.5">
                  2
                </div>
                <div>
                  <h6 className="text-xs font-semibold text-white">Abrir aplicación Electron</h6>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    Compila la interfaz y el servidor, y abre Astra Drive en una ventana nativa.
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-neutral-950/60 border border-neutral-800 flex items-start gap-3">
                <div className="w-7 h-7 rounded-lg bg-purple-500/10 border border-purple-500/20 text-purple-400 flex items-center justify-center text-xs font-bold shrink-0 mt-0.5">
                  3
                </div>
                <div>
                  <h6 className="text-xs font-semibold text-white">Crear instalador (.exe)</h6>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    Genera <code className="text-indigo-300">AstraDrive-Setup-1.0.0-x64.exe</code> con <code className="text-indigo-300">electron-builder</code> en <code className="text-indigo-300">\release</code>.
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-neutral-950/60 border border-neutral-800 flex items-start gap-3">
                <div className="w-7 h-7 rounded-lg bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 flex items-center justify-center text-xs font-bold shrink-0 mt-0.5">
                  4
                </div>
                <div>
                  <h6 className="text-xs font-semibold text-white">Crear carpeta ejecutable</h6>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    Compila solo <code className="text-indigo-300">release\win-unpacked\Astra Drive.exe</code>, sin instalador.
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-neutral-950/60 border border-neutral-800 flex items-start gap-3">
                <div className="w-7 h-7 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center text-xs font-bold shrink-0 mt-0.5">
                  5
                </div>
                <div>
                  <h6 className="text-xs font-semibold text-white">Instalar / actualizar dependencias</h6>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    Instala Electron y electron-builder la primera vez. También sirve si falta algún paquete.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Quick command reminder */}
          <div className="p-3 rounded-lg bg-neutral-950 border border-neutral-800 font-mono text-xs text-neutral-300 flex items-center justify-between">
            <span>Doble clic en: <strong className="text-indigo-400">INICIAR-ASTRA-DRIVE.bat</strong></span>
            <span className="text-[10px] bg-neutral-900 px-2 py-1 rounded text-neutral-400 border border-neutral-800">Windows</span>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-neutral-950 border-t border-neutral-800 flex items-center justify-between">
          <div className="text-xs text-neutral-500 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
            <span>Motor Electron 45 + Node.js</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold transition-colors"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
};
