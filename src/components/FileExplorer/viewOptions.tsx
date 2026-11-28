import {
  Columns2,
  Eye,
  Grid2X2,
  Grid3X3,
  LayoutGrid,
  List,
  Maximize2,
  Table2,
  type LucideIcon,
} from 'lucide-react';
import { ViewMode } from '../../types/disbox';

export type ViewOption = {
  mode: ViewMode;
  label: string;
  short: string;
  description: string;
  Icon: LucideIcon;
};

export const VIEW_OPTIONS: ViewOption[] = [
  {
    mode: 'icons-xl',
    label: 'Iconos muy grandes',
    short: 'Muy grandes',
    description: 'Máximo detalle visual para fotos y portadas.',
    Icon: Maximize2,
  },
  {
    mode: 'icons-lg',
    label: 'Iconos grandes',
    short: 'Grandes',
    description: 'Vista de iconos amplia, equilibrada y cómoda.',
    Icon: Grid2X2,
  },
  {
    mode: 'icons-md',
    label: 'Iconos normales',
    short: 'Normales',
    description: 'El tamaño clásico de siempre.',
    Icon: LayoutGrid,
  },
  {
    mode: 'icons-sm',
    label: 'Iconos pequeños',
    short: 'Pequeños',
    description: 'Más archivos visibles en menos espacio.',
    Icon: Grid3X3,
  },
  {
    mode: 'list',
    label: 'Lista',
    short: 'Lista',
    description: 'Filas compactas con nombre, tamaño y ubicación.',
    Icon: List,
  },
  {
    mode: 'detailed',
    label: 'Detalles',
    short: 'Detalles',
    description: 'Todas las columnas, hashes, servidor y etiquetas.',
    Icon: Table2,
  },
  {
    mode: 'tiles',
    label: 'Mosaicos',
    short: 'Mosaicos',
    description: 'Tarjetas grandes con miniatura y metadatos.',
    Icon: Columns2,
  },
  {
    mode: 'content',
    label: 'Contenido',
    short: 'Contenido',
    description: 'Lista + panel de lectura o reproducción.',
    Icon: Eye,
  },
];
