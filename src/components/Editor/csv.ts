/**
 * Helpers mínimos de CSV para el editor de hojas de cálculo.
 * Soportan campos entre comillas, comas internas, comillas escapadas ("")
 * y saltos de línea CRLF / LF dentro de un mismo campo.
 */

/** Convierte texto CSV en una matriz de celdas. Nunca pierde celdas vacías. */
export function parseCsv(input: string): string[][] {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let rowStarted = false;

  const endRow = (): void => {
    row.push(field);
    rows.push(row);
    row = [];
    field = '';
    rowStarted = false;
  };

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    rowStarted = true;

    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"' && field.length === 0) {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\r' || char === '\n') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      endRow();
    } else {
      field += char;
    }
  }

  // Solo cerrar la última fila si la entrada tenía contenido (evita una fila extra
  // cuando el CSV termina con salto de línea).
  if (rowStarted || row.length > 0) endRow();

  return rows;
}

/** Escapa un campo individual según las reglas estándar de CSV. */
export function escapeCsvField(value: string): string {
  const needsQuotes = /[",\r\n]/.test(value);
  return needsQuotes ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Serializa la matriz a CSV usando CRLF (compatible con Sheets / Excel). */
export function stringifyCsv(rows: string[][]): string {
  return rows.map(row => row.map(escapeCsvField).join(',')).join('\r\n');
}
