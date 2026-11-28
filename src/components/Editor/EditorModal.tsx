import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, FileText, Loader2, Table2, X } from 'lucide-react';
import type { DisboxFile } from '../../types/disbox';
import { DocEditor } from './DocEditor';
import { SheetEditor } from './SheetEditor';

export interface EditorSavePayload {
  name: string;
  content: string;
  mimeType: string;
  folderId: string | null;
}

export interface EditorModalProps {
  kind: 'doc' | 'sheet' | null;
  file?: DisboxFile | null;
  initialContent?: string;
  folderId?: string | null;
  onClose: () => void;
  onLoad?: (file: DisboxFile) => Promise<string>;
  onSave: (payload: EditorSavePayload) => Promise<void>;
}

interface LoadState {
  key: string;
  content: string;
  error: string | null;
}

const DOC_DEFAULT_NAME = 'Documento sin título.md';
const SHEET_DEFAULT_NAME = 'Hoja de cálculo sin título.csv';

export const EditorModal: React.FC<EditorModalProps> = ({
  kind,
  file,
  initialContent,
  folderId,
  onClose,
  onLoad,
  onSave,
}) => {
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loadState, setLoadState] = useState<LoadState | null>(null);
  const onLoadRef = useRef(onLoad);

  useEffect(() => {
    onLoadRef.current = onLoad;
  }, [onLoad]);

  const contentKey = initialContent === undefined ? 'load' : `given:${initialContent}`;
  const stateKey = `${kind ?? 'none'}|${file?.id ?? 'new'}|${loadAttempt}|${contentKey}`;

  useEffect(() => {
    if (kind === null) return;

    if (initialContent !== undefined) {
      setLoadState({ key: stateKey, content: initialContent, error: null });
      return;
    }

    const loader = onLoadRef.current;
    if (!file || !loader) {
      setLoadState({ key: stateKey, content: '', error: null });
      return;
    }

    let cancelled = false;
    setLoadState(null);
    loader(file).then(
      content => {
        if (!cancelled) setLoadState({ key: stateKey, content, error: null });
      },
      err => {
        if (!cancelled) {
          setLoadState({
            key: stateKey,
            content: '',
            error: err instanceof Error ? err.message : 'No se pudo cargar el contenido del archivo.',
          });
        }
      },
    );
    return () => { cancelled = true; };
  }, [kind, file?.id, initialContent, loadAttempt, stateKey]);

  if (kind === null) return null;

  const isDoc = kind === 'doc';
  const fileName = file?.name || (isDoc ? DOC_DEFAULT_NAME : SHEET_DEFAULT_NAME);
  const displayFileName = file?.name
    ? file.name
    : isDoc
      ? 'Nuevo documento'
      : 'Nueva hoja de cálculo';
  const effectiveFolderId = file?.folderId ?? folderId ?? null;
  const readyState = loadState && loadState.key === stateKey ? loadState : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={isDoc ? 'Editor de documento' : 'Editor de hoja de cálculo'}
    >
      <div className="w-full max-w-6xl h-[92vh] bg-neutral-900 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
        {/* Cabecera del modal */}
        <div className="flex items-center justify-between px-6 py-3.5 border-b border-neutral-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-lg bg-indigo-950/60 text-indigo-400 shrink-0">
              {isDoc ? <FileText className="w-5 h-5" /> : <Table2 className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-white">
                {isDoc ? 'Editor de documento' : 'Editor de hoja de cálculo'}
              </h3>
              <p className="text-xs text-neutral-400 truncate">
                {displayFileName} · Ctrl/Cmd + S para guardar
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar editor"
            className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded-lg transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Contenido: carga, error o editor */}
        <div className="flex-1 min-h-0 overflow-hidden">
          {!readyState ? (
            <div className="h-full flex flex-col items-center justify-center gap-3 text-neutral-400">
              <Loader2 className="w-6 h-6 animate-spin text-indigo-400" />
              <span className="text-xs">Cargando contenido…</span>
            </div>
          ) : readyState.error ? (
            <div className="h-full flex flex-col items-center justify-center gap-3 px-6 text-center">
              <AlertTriangle className="w-6 h-6 text-red-400" />
              <p className="text-xs text-red-400 max-w-md">{readyState.error}</p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setLoadAttempt(attempt => attempt + 1)}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
                >
                  Reintentar
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 transition-colors"
                >
                  Cerrar
                </button>
              </div>
            </div>
          ) : isDoc ? (
            <DocEditor
              key={stateKey}
              fileName={fileName}
              initialContent={readyState.content}
              folderId={effectiveFolderId}
              isExisting={Boolean(file)}
              onClose={onClose}
              onSave={onSave}
            />
          ) : (
            <SheetEditor
              key={stateKey}
              fileName={fileName}
              initialContent={readyState.content}
              folderId={effectiveFolderId}
              isExisting={Boolean(file)}
              onClose={onClose}
              onSave={onSave}
            />
          )}
        </div>
      </div>
    </div>
  );
};
