import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bold,
  FileText,
  Heading1,
  Italic,
  List,
  Loader2,
  Save,
  X,
} from 'lucide-react';
import type { EditorSavePayload } from './EditorModal';

export interface DocEditorProps {
  fileName: string;
  initialContent: string;
  folderId: string | null;
  isExisting?: boolean;
  onClose: () => void;
  onSave: (payload: EditorSavePayload) => Promise<void>;
}

const DEFAULT_TITLE = 'Documento sin título';

/** Separa la extensión para mostrar el título y conservar el formato original. */
function splitFileName(fileName: string): { base: string; extension: string | null } {
  const trimmed = fileName.trim();
  const dot = trimmed.lastIndexOf('.');
  if (dot < 1 || dot === trimmed.length - 1) {
    return { base: trimmed || DEFAULT_TITLE, extension: null };
  }
  return { base: trimmed.slice(0, dot), extension: trimmed.slice(dot + 1) };
}

type ToolbarButtonProps = {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
};

const ToolbarButton: React.FC<ToolbarButtonProps> = ({ label, icon, onClick }) => (
  <button
    type="button"
    title={label}
    onClick={onClick}
    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 transition-colors"
  >
    {icon}
    <span>{label}</span>
  </button>
);

export const DocEditor: React.FC<DocEditorProps> = ({
  fileName,
  initialContent,
  folderId,
  isExisting,
  onClose,
  onSave,
}) => {
  const { base, extension } = splitFileName(fileName || `${DEFAULT_TITLE}.md`);
  const [title, setTitle] = useState(base);
  const [content, setContent] = useState(initialContent);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const restoreSelection = (start: number, end: number): void => {
    const element = textareaRef.current;
    if (!element) return;
    window.requestAnimationFrame(() => {
      element.focus();
      element.setSelectionRange(start, end);
    });
  };

  /** Envuelve la selección (o el punto de inserción) con un marcador Markdown. */
  const wrapSelection = (marker: string): void => {
    const element = textareaRef.current;
    if (!element) return;
    const start = element.selectionStart;
    const end = element.selectionEnd;
    const selected = content.slice(start, end);
    const next = `${content.slice(0, start)}${marker}${selected}${marker}${content.slice(end)}`;
    setContent(next);
    restoreSelection(start + marker.length, end + marker.length);
  };

  /** Añade el prefijo al inicio de cada línea tocada por la selección. */
  const prefixLines = (prefix: string): void => {
    const element = textareaRef.current;
    if (!element) return;
    const start = element.selectionStart;
    const end = element.selectionEnd;
    const lineStart = content.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const segment = content.slice(lineStart, end);
    const replaced = segment
      .split('\n')
      .map(line => (line.startsWith(prefix) ? line : `${prefix}${line}`))
      .join('\n');
    const next = `${content.slice(0, lineStart)}${replaced}${content.slice(end)}`;
    setContent(next);
    const firstAdded = segment.startsWith(prefix) ? 0 : prefix.length;
    restoreSelection(start + firstAdded, end + (replaced.length - segment.length));
  };

  const handleTitleChange = (event: React.ChangeEvent<HTMLInputElement>): void => {
    setTitle(event.target.value);
  };

  const handleContentChange = (event: React.ChangeEvent<HTMLTextAreaElement>): void => {
    setContent(event.target.value);
  };

  const handleSave = async (): Promise<void> => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const typedName = title.trim() || DEFAULT_TITLE;
      const finalExtension = extension ?? 'md';
      const name = typedName.toLowerCase().endsWith(`.${finalExtension.toLowerCase()}`)
        ? typedName
        : `${typedName}.${finalExtension}`;
      await onSave({
        name,
        content,
        mimeType: finalExtension.toLowerCase() === 'md' ? 'text/markdown' : 'text/plain',
        folderId,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el documento.');
    } finally {
      setSaving(false);
    }
  };

  // Ctrl/Cmd + S guarda desde cualquier punto del editor.
  const saveRef = useRef(handleSave);
  useEffect(() => {
    saveRef.current = handleSave;
  }, [handleSave]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void saveRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const trimmed = content.trim();
  const wordCount = trimmed ? trimmed.split(/\s+/).length : 0;

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Título */}
      <div className="flex items-center gap-3 px-6 pt-5 pb-3 border-b border-neutral-800 shrink-0">
        <FileText className="w-5 h-5 text-indigo-400 shrink-0" />
        <input
          type="text"
          value={title}
          onChange={handleTitleChange}
          placeholder={DEFAULT_TITLE}
          aria-label="Título del documento"
          className="flex-1 min-w-0 bg-transparent border border-transparent focus:outline-none focus:border-indigo-500 rounded-lg px-2 py-1 text-lg font-semibold text-white placeholder-neutral-600"
        />
      </div>

      {/* Barra de formato */}
      <div className="flex flex-wrap items-center gap-2 px-6 py-2 border-b border-neutral-800 shrink-0">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500 mr-1">
          Formato
        </span>
        <ToolbarButton label="Negrita" icon={<Bold className="w-3.5 h-3.5" />} onClick={() => wrapSelection('**')} />
        <ToolbarButton label="Cursiva" icon={<Italic className="w-3.5 h-3.5" />} onClick={() => wrapSelection('*')} />
        <ToolbarButton label="Título" icon={<Heading1 className="w-3.5 h-3.5" />} onClick={() => prefixLines('# ')} />
        <ToolbarButton label="Lista" icon={<List className="w-3.5 h-3.5" />} onClick={() => prefixLines('- ')} />
        <span className="ml-auto text-[11px] text-neutral-500">Markdown</span>
      </div>

      {/* Área de texto */}
      <div className="flex-1 min-h-0 px-6 py-4">
        <textarea
          ref={textareaRef}
          value={content}
          onChange={handleContentChange}
          spellCheck={false}
          placeholder="Escribe aquí tu documento…"
          aria-label="Contenido del documento"
          className="w-full h-full resize-none bg-neutral-950 border border-neutral-800 rounded-xl p-4 text-sm leading-relaxed font-mono text-neutral-100 placeholder-neutral-600 focus:outline-none focus:border-indigo-500"
        />
      </div>

      {error && (
        <div className="flex items-center gap-2 px-6 py-2 text-xs text-red-400 bg-red-500/5 border-t border-red-500/20 shrink-0">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Pie de acciones y contadores */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3 border-t border-neutral-800 shrink-0">
        <div className="flex items-center gap-2 text-[11px] text-neutral-500">
          <span>{content.length} caracteres</span>
          <span>·</span>
          <span>{wordCount} palabras</span>
          <span className={`ml-2 inline-flex items-center gap-1.5 ${isExisting ? 'text-emerald-400' : 'text-amber-400'}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${isExisting ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            {isExisting ? 'Guardado en Discord' : 'Nuevo · sin guardar'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 transition-colors"
          >
            <span className="inline-flex items-center gap-1.5"><X className="w-3.5 h-3.5" />Cancelar</span>
          </button>
          <button
            type="button"
            onClick={() => { void handleSave(); }}
            disabled={saving}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            <span className="inline-flex items-center gap-1.5">
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              {saving ? 'Guardando…' : 'Guardar'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
