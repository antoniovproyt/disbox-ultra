import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Loader2,
  Plus,
  Save,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import { parseCsv, stringifyCsv } from './csv';
import type { EditorSavePayload } from './EditorModal';

export interface SheetEditorProps {
  fileName: string;
  initialContent: string;
  folderId: string | null;
  isExisting?: boolean;
  onClose: () => void;
  onSave: (payload: EditorSavePayload) => Promise<void>;
}

const DEFAULT_NAME = 'Hoja de cálculo sin título.csv';

/** A -> Z, AA, AB, ... */
function columnLabel(index: number): string {
  let label = '';
  let value = index;
  do {
    label = String.fromCharCode(65 + (value % 26)) + label;
    value = Math.floor(value / 26) - 1;
  } while (value >= 0);
  return label;
}

/** Garantiza al menos una fila y una columna, todas del mismo ancho. */
function normalizeGrid(parsed: string[][]): string[][] {
  if (parsed.length === 0) return [['']];
  const width = Math.max(1, ...parsed.map(row => row.length));
  return parsed.map(row => {
    const normalized = row.slice(0, width);
    while (normalized.length < width) normalized.push('');
    return normalized;
  });
}

export const SheetEditor: React.FC<SheetEditorProps> = ({
  fileName,
  initialContent,
  folderId,
  isExisting,
  onClose,
  onSave,
}) => {
  const [title, setTitle] = useState(fileName || DEFAULT_NAME);
  const [rows, setRows] = useState<string[][]>(() => normalizeGrid(parseCsv(initialContent)));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const width = rows[0]?.length ?? 1;

  const updateCell = (rowIndex: number, colIndex: number, value: string): void => {
    setRows(previous =>
      previous.map((row, r) =>
        r === rowIndex ? row.map((cell, c) => (c === colIndex ? value : cell)) : row,
      ),
    );
  };

  const addRow = (): void => {
    setRows(previous => [...previous, Array<string>(previous[0]?.length ?? 1).fill('')]);
  };

  const addColumn = (): void => {
    setRows(previous => previous.map(row => [...row, '']));
  };

  const removeRow = (rowIndex: number): void => {
    setRows(previous =>
      previous.length <= 1
        ? [Array<string>(previous[0]?.length ?? 1).fill('')]
        : previous.filter((_, index) => index !== rowIndex),
    );
  };

  const removeColumn = (colIndex: number): void => {
    setRows(previous => {
      if ((previous[0]?.length ?? 1) <= 1) return previous.map(() => ['']);
      return previous.map(row => row.filter((_, index) => index !== colIndex));
    });
  };

  const handleTitleChange = (event: React.ChangeEvent<HTMLInputElement>): void => {
    setTitle(event.target.value);
  };

  const handleSave = async (): Promise<void> => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const typedName = title.trim() || DEFAULT_NAME;
      const name = /\.csv$/i.test(typedName) ? typedName : `${typedName}.csv`;
      await onSave({
        name,
        content: stringifyCsv(rows),
        mimeType: 'text/csv',
        folderId,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la hoja de cálculo.');
    } finally {
      setSaving(false);
    }
  };

  // Ctrl/Cmd + S guarda desde cualquier celda.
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

  const cellCount = rows.reduce((total, row) => total + row.length, 0);

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Título y herramientas */}
      <div className="px-6 pt-5 pb-3 border-b border-neutral-800 shrink-0 space-y-3">
        <div className="flex items-center gap-3">
          <Table2 className="w-5 h-5 text-indigo-400 shrink-0" />
          <input
            type="text"
            value={title}
            onChange={handleTitleChange}
            placeholder={DEFAULT_NAME}
            aria-label="Nombre de la hoja de cálculo"
            className="flex-1 min-w-0 bg-transparent border border-transparent focus:outline-none focus:border-indigo-500 rounded-lg px-2 py-1 text-base font-semibold text-white placeholder-neutral-600"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={addRow}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />Añadir fila
          </button>
          <button
            type="button"
            onClick={addColumn}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />Añadir columna
          </button>
          <span className="ml-auto text-[11px] text-neutral-500">
            {rows.length} filas · {width} columnas
          </span>
        </div>
      </div>

      {/* Rejilla con scroll horizontal */}
      <div className="flex-1 min-h-0 overflow-auto bg-neutral-950/40">
        <table className="w-max min-w-full border-collapse text-xs">
          <thead className="sticky top-0 z-20">
            <tr>
              <th className="sticky left-0 top-0 z-30 w-12 min-w-12 border border-neutral-800 bg-neutral-900 px-1.5 py-1.5 text-center font-mono text-[11px] font-normal text-neutral-500">
                #
              </th>
              {Array.from({ length: width }, (_, colIndex) => (
                <th
                  key={colIndex}
                  className="min-w-[150px] border border-neutral-800 bg-neutral-900 px-2 py-1.5 font-normal"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-neutral-400">
                      {columnLabel(colIndex)}
                    </span>
                    <button
                      type="button"
                      title={`Eliminar columna ${columnLabel(colIndex)}`}
                      aria-label={`Eliminar columna ${columnLabel(colIndex)}`}
                      onClick={() => removeColumn(colIndex)}
                      disabled={width <= 1}
                      className="p-1 rounded text-neutral-500 hover:text-red-400 hover:bg-neutral-800 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex} className={rowIndex === 0 ? 'bg-indigo-950/20' : undefined}>
                <th className="sticky left-0 z-10 w-12 min-w-12 border border-neutral-800 bg-neutral-900 px-1.5 py-1 font-mono text-[11px] font-normal text-neutral-500">
                  <div className="flex items-center justify-between gap-1">
                    <span className="pl-1">{rowIndex + 1}</span>
                    <button
                      type="button"
                      title={`Eliminar fila ${rowIndex + 1}`}
                      aria-label={`Eliminar fila ${rowIndex + 1}`}
                      onClick={() => removeRow(rowIndex)}
                      disabled={rows.length <= 1}
                      className="p-1 rounded text-neutral-500 hover:text-red-400 hover:bg-neutral-800 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </th>
                {row.map((cell, colIndex) => (
                  <td key={colIndex} className="border border-neutral-800 p-0">
                    <input
                      type="text"
                      value={cell}
                      onChange={event => updateCell(rowIndex, colIndex, event.target.value)}
                      placeholder={rowIndex === 0 ? 'Encabezado' : undefined}
                      aria-label={`Celda ${columnLabel(colIndex)}${rowIndex + 1}`}
                      className={`w-full h-9 bg-transparent border border-transparent px-2 text-neutral-100 placeholder-neutral-600 focus:outline-none focus:border-indigo-500 ${
                        rowIndex === 0 ? 'font-semibold text-indigo-100' : ''
                      }`}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {error && (
        <div className="flex items-center gap-2 px-6 py-2 text-xs text-red-400 bg-red-500/5 border-t border-red-500/20 shrink-0">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Pie de acciones */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3 border-t border-neutral-800 shrink-0">
        <div className="flex items-center gap-2 text-[11px] text-neutral-500">
          <span>{cellCount} celdas</span>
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
