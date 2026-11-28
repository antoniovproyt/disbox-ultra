import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clock,
  CloudUpload,
  Database,
  Download,
  Eye,
  FileText,
  Folder,
  FolderPlus,
  FolderSync,
  HardDrive,
  Keyboard,
  LayoutGrid,
  Lightbulb,
  Monitor,
  Moon,
  MousePointerClick,
  Network,
  Palette,
  Pencil,
  Play,
  Plus,
  Route,
  RotateCcw,
  Search,
  Settings,
  Share2,
  Star,
  Sun,
  Table2,
  Tag as TagIcon,
  Trash2,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useDisbox } from '../../context/DisboxContext';
import { VIEW_OPTIONS } from '../FileExplorer/viewOptions';
import { startAppTour } from './AppTour';

type SectionId =
  | 'inicio'
  | 'conectar'
  | 'cuenta'
  | 'subir'
  | 'organizar'
  | 'vistas'
  | 'editores'
  | 'multimedia'
  | 'compartir'
  | 'almacenamiento'
  | 'interfaz'
  | 'seguridad'
  | 'atajos'
  | 'problemas'
  | 'checklist'
  | 'botones'
  | 'recorrido';

const SECTIONS: Array<{ id: SectionId; label: string; Icon: LucideIcon; group: string }> = [
  { id: 'inicio', label: 'Empieza aquí', Icon: BookOpen, group: 'Fundamentos' },
  { id: 'conectar', label: 'Conectar Discord', Icon: Network, group: 'Fundamentos' },
  { id: 'cuenta', label: 'Cuenta Astra', Icon: Users, group: 'Fundamentos' },
  { id: 'subir', label: 'Subir archivos', Icon: CloudUpload, group: 'Uso diario' },
  { id: 'organizar', label: 'Organizar la unidad', Icon: Folder, group: 'Uso diario' },
  { id: 'vistas', label: 'Las 8 vistas', Icon: LayoutGrid, group: 'Uso diario' },
  { id: 'editores', label: 'Documentos y hojas', Icon: FileText, group: 'Uso diario' },
  { id: 'multimedia', label: 'Audio y vídeo', Icon: Play, group: 'Uso diario' },
  { id: 'compartir', label: 'Enlaces y QR', Icon: Share2, group: 'Uso diario' },
  { id: 'almacenamiento', label: 'Repartición y datos', Icon: Database, group: 'Avanzado' },
  { id: 'interfaz', label: 'Tema y pantallas', Icon: Palette, group: 'Avanzado' },
  { id: 'seguridad', label: 'Seguridad y límites', Icon: Settings, group: 'Avanzado' },
  { id: 'atajos', label: 'Atajos y clic derecho', Icon: Keyboard, group: 'Avanzado' },
  { id: 'problemas', label: 'Solución de problemas', Icon: CircleHelp, group: 'Avanzado' },
  { id: 'checklist', label: 'Lista final', Icon: Check, group: 'Avanzado' },
  { id: 'botones', label: 'Todos los botones', Icon: MousePointerClick, group: 'Tutorial interactivo' },
  { id: 'recorrido', label: 'Recorrido guiado', Icon: Route, group: 'Tutorial interactivo' },
];

const Kbd: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <kbd className="inline-flex min-w-[1.8rem] items-center justify-center rounded-md border border-neutral-700 bg-neutral-800 px-2 py-0.5 font-mono text-[11px] font-semibold text-neutral-200 shadow-sm">
    {children}
  </kbd>
);

const Section: React.FC<{
  id: SectionId;
  index: number;
  Icon: LucideIcon;
  title: string;
  lead: string;
  children: React.ReactNode;
}> = ({ id, index, Icon, title, lead, children }) => (
  <section
    id={`tutorial-${id}`}
    className="scroll-mt-24 rounded-2xl border border-neutral-800 bg-neutral-900/60 p-5 shadow-sm sm:p-7"
  >
    <div className="mb-5 flex items-start gap-4">
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-950/50 text-indigo-300">
        <Icon className="h-6 w-6" />
      </div>
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-indigo-400">
          Sección {String(index).padStart(2, '0')}
        </p>
        <h2 className="mt-0.5 text-xl font-bold text-white sm:text-2xl">{title}</h2>
        <p className="mt-1 max-w-3xl text-sm leading-relaxed text-neutral-400">{lead}</p>
      </div>
    </div>
    <div className="space-y-4 text-sm leading-relaxed text-neutral-300">{children}</div>
  </section>
);

const H3: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <h3 className="pt-2 text-sm font-semibold uppercase tracking-wider text-neutral-400">{children}</h3>
);

const Bullets: React.FC<{ items: React.ReactNode[] }> = ({ items }) => (
  <ul className="space-y-2">
    {items.map((item, i) => (
      <li key={i} className="flex gap-2.5">
        <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
        <span>{item}</span>
      </li>
    ))}
  </ul>
);

const Note: React.FC<{ tone?: 'info' | 'warn' | 'tip'; title: string; children: React.ReactNode }> = ({
  tone = 'info',
  title,
  children,
}) => {
  const styles = {
    info: 'border-sky-500/30 bg-sky-950/30 text-sky-200',
    warn: 'border-amber-500/30 bg-amber-950/25 text-amber-200',
    tip: 'border-emerald-500/30 bg-emerald-950/25 text-emerald-200',
  }[tone];
  const Icon = tone === 'warn' ? Lightbulb : tone === 'tip' ? Check : CircleHelp;
  return (
    <div className={`flex gap-3 rounded-xl border p-3.5 ${styles}`}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0">
        <p className="text-xs font-bold uppercase tracking-wide">{title}</p>
        <div className="mt-1 text-xs leading-relaxed opacity-90">{children}</div>
      </div>
    </div>
  );
};

const MiniGrid: React.FC<{ items: Array<{ Icon: LucideIcon; title: string; text: string }> }> = ({
  items,
}) => (
  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
    {items.map(({ Icon, title, text }) => (
      <div key={title} className="rounded-xl border border-neutral-800 bg-neutral-950/50 p-3.5">
        <div className="mb-2 flex items-center gap-2">
          <Icon className="h-4 w-4 text-indigo-400" />
          <h4 className="text-xs font-bold text-neutral-100">{title}</h4>
        </div>
        <p className="text-xs leading-relaxed text-neutral-400">{text}</p>
      </div>
    ))}
  </div>
);

const BUTTON_CATEGORIES = [
  'Cabecera',
  'Menú lateral',
  'Explorador',
  'Archivos y carpetas',
  'Copias de seguridad',
  'Visor y edición',
  'Multimedia',
  'Cuenta y servidores',
  'Ajustes y ayuda',
  'Subida y movimiento',
  'Menús contextuales',
  'Diálogos y estado',
  'Servidores y sincronía',
  'Conexión',
  'Bandeja del sistema',
] as const;

type ButtonCategory = (typeof BUTTON_CATEGORIES)[number];

type ButtonEntry = {
  id: string;
  cat: ButtonCategory;
  Icon: LucideIcon;
  label: string;
  where: string;
  does: string;
  tip?: string;
};

type ButtonTuple = [ButtonCategory, LucideIcon, string, string, string, string?];

/**
 * Catálogo único de controles. Cada fila es un botón real de la interfaz; se usa
 * tanto en el índice interactivo como en el recorrido guiado.
 */
const RAW_BUTTONS: ButtonTuple[] = [
  ['Cabecera', HardDrive, 'Inicio / logo', 'Cabecera, izquierda', 'Vuelve a «Mi unidad» y limpia búsqueda, filtros y carpeta actual.'],
  ['Cabecera', MousePointerClick, 'Abrir o cerrar menú', 'Cabecera, móvil', 'Despliega el menú lateral en pantallas pequeñas.'],
  ['Cabecera', LayoutGrid, 'Ir a una sección', 'Cabecera, móvil', 'Selector único para cambiar entre unidad, copias, recientes, papelera, cuenta y ayuda.'],
  ['Cabecera', HardDrive, 'Mi unidad', 'Navegación principal', 'Abre el explorador de archivos y carpetas normales.'],
  ['Cabecera', FolderSync, 'Copias de seguridad', 'Navegación principal', 'Abre el explorador de copias y la gestión de trabajos.'],
  ['Cabecera', Database, 'Almacenamiento', 'Navegación principal', 'Muestra el reparto de partes por servidor y los enlaces activos.'],
  ['Cabecera', Users, 'Mi cuenta', 'Navegación principal', 'Abre el perfil Astra, webhooks, índice maestro y sesión.'],
  ['Cabecera', Network, 'Servidor activo', 'Cabecera', 'Filtra la unidad por servidor de Discord; «Todos» muestra todo.'],
  ['Cabecera', CloudUpload, 'Estado de copia / índice maestro', 'Cabecera', 'Indica si la sincronización está al día y abre su estado detallado.'],
  ['Cabecera', Palette, 'Cambiar entre modo claro y oscuro', 'Cabecera', 'Cicla claro → oscuro → sistema.'],
  ['Cabecera', CircleHelp, 'Abrir guía rápida', 'Cabecera', 'Muestra la ayuda corta y los atajos de teclado.'],
  ['Cabecera', Settings, 'Abrir ajustes', 'Cabecera', 'Abre ajustes de tema, copias y comportamiento de la app.'],
  ['Cabecera', LayoutGrid, 'Más apps', 'Cabecera', 'Abre el lanzador para añadir sitios web y abrirlos en ventanas aparte.'],

  ['Menú lateral', Network, 'Todos los servidores', 'Barra lateral', 'Quita el filtro de servidor y vuelve a mostrar todos los canales.'],
  ['Menú lateral', FolderPlus, 'Añadir Servidor de Discord', 'Barra lateral', 'Abre el formulario para registrar un webhook nuevo.'],
  ['Menú lateral', Users, 'Servidor de Discord', 'Barra lateral', 'Selecciona ese servidor y filtra archivos y estadísticas.'],
  ['Menú lateral', X, 'Cerrar menú', 'Barra lateral, móvil', 'Cierra el panel lateral sin cambiar de vista.'],
  ['Menú lateral', FolderPlus, 'Crear carpeta nueva', 'Barra lateral', 'Crea una carpeta en la ubicación actual.'],
  ['Menú lateral', Folder, 'Carpeta', 'Barra lateral', 'Entra en esa carpeta; el punto activo indica dónde estás.'],
  ['Menú lateral', Pencil, 'Renombrar y color', 'Menú ⋯ de una carpeta', 'Cambia el nombre y el color de la carpeta.'],
  ['Menú lateral', Trash2, 'Mover carpeta a la papelera', 'Menú ⋯ de una carpeta', 'Marca la carpeta y su contenido como eliminado; se puede restaurar.'],

  ['Explorador', Search, 'Buscar archivos', 'Barra del explorador', 'Busca por nombre. El atajo «/» enfoca este campo.'],
  ['Explorador', X, 'Limpiar búsqueda', 'Campo de búsqueda', 'Borra el texto buscado; también funciona con «Esc».'],
  ['Explorador', FolderPlus, 'Nuevo', 'Barra del explorador', 'Abre el menú para crear documento, hoja o carpeta.'],
  ['Explorador', FileText, 'Crear documento de texto', 'Menú Nuevo', 'Abre el editor de texto y guarda el archivo en Astra.'],
  ['Explorador', Table2, 'Crear hoja de cálculo', 'Menú Nuevo', 'Abre el editor de celdas y guarda la hoja en Astra.'],
  ['Explorador', Folder, 'Crear carpeta', 'Menú Nuevo', 'Crea una carpeta en la carpeta actual.'],
  ['Explorador', CloudUpload, 'Subir', 'Barra del explorador', 'Sube archivos desde el dispositivo; también puedes arrastrarlos a la ventana.'],
  ['Explorador', FolderSync, 'Sincronizar una carpeta local', 'Barra del explorador', 'Abre el asistente de copias para elegir una carpeta y su destino.'],
  ['Explorador', Trash2, 'Vaciar papelera', 'Barra del explorador (Papelera)', 'Elimina definitivamente todo lo que lleva en la papelera.'],
  ['Explorador', RotateCcw, 'Restaurar seleccionados', 'Acciones en lote', 'Devuelve a su ubicación los archivos marcados.'],
  ['Explorador', Trash2, 'Eliminar definitivamente seleccionados', 'Acciones en lote', 'Borra del todo los archivos marcados y sus partes en Discord.'],
  ['Explorador', Trash2, 'Mover a papelera (seleccionados)', 'Acciones en lote', 'Mueve los archivos marcados a la papelera.'],
  ['Explorador', Trash2, 'Vaciar catálogo', 'Barra del explorador', 'Elimina todos los archivos visibles; conserva canales y carpetas.'],
  ['Explorador', Clock, 'Ordenar por', 'Barra del explorador', 'Ordena por fecha, nombre, tamaño o número de partes.'],
  ['Explorador', ChevronRight, 'Cambiar sentido de orden', 'Junto a Ordenar', 'Invierte entre ascendente y descendente.'],
  ['Explorador', LayoutGrid, 'Cambiar vista', 'Barra del explorador', 'Abre el menú con los 8 modos de visualización.'],
  ['Explorador', Star, 'Filtros de categoría', 'Barra del explorador', 'Filtra entre todos, multimedia, documentos y ZIP.'],
  ['Explorador', TagIcon, 'Filtrar por etiqueta', 'Etiquetas de archivo', 'Pulsa una etiqueta para ver solo los archivos con esa etiqueta.'],
  ['Explorador', HardDrive, 'Ruta / carpeta actual', 'Barra del explorador', 'Cada tramo del breadcrumb vuelve a esa carpeta.'],

  ['Archivos y carpetas', Check, 'Seleccionar archivo', 'Casilla de cada fila', 'Marca el archivo para actions en lote. No abre la vista previa.'],
  ['Archivos y carpetas', Eye, 'Abrir archivo', 'Nombre, icono o fila', 'Abre la vista previa del archivo.'],
  ['Archivos y carpetas', Plus, 'Añadir etiqueta', 'Fila o tarjeta del archivo', 'Añade una etiqueta visible; varias etiquetas se guardan en una sola ficha.'],
  ['Archivos y carpetas', X, 'Quitar etiqueta', 'Etiqueta del archivo', 'Elimina esa etiqueta del archivo.'],
  ['Archivos y carpetas', Star, 'Destacar / quitar destacado', 'Estrella del archivo', 'Añade o quita el archivo de la vista «Destacados».'],
  ['Archivos y carpetas', Eye, 'Previsualizar', 'Acciones del archivo', 'Abre el visor de imagen, vídeo, audio o texto.'],
  ['Archivos y carpetas', Network, 'Ver partes en Discord', 'Acciones del archivo', 'Abre el mapa de partes: servidor, canal, mensaje y SHA-256.'],
  ['Archivos y carpetas', Share2, 'Compartir', 'Acciones del archivo', 'Genera un enlace/QR público con caducidad.'],
  ['Archivos y carpetas', Folder, 'Mover a carpeta', 'Acciones del archivo', 'Cambia la carpeta del archivo sin salir de la vista.'],
  ['Archivos y carpetas', Download, 'Descargar', 'Acciones del archivo', 'Reensambla las partes y descarga el archivo original.'],
  ['Archivos y carpetas', Trash2, 'Mover a papelera', 'Acciones del archivo', 'Eliminación normal: se puede restaurar.'],
  ['Archivos y carpetas', RotateCcw, 'Restaurar', 'Acciones del archivo en Papelera', 'Devuelve el archivo a su carpeta original.'],
  ['Archivos y carpetas', Trash2, 'Eliminar definitivamente', 'Acciones del archivo en Papelera', 'Borra el archivo y sus partes en Discord; no se puede deshacer.'],
  ['Archivos y carpetas', MousePointerClick, 'Opciones ( ⋯ )', 'Tarjetas y filas', 'Abre el menú contextual con todas las acciones del archivo.'],
  ['Archivos y carpetas', LayoutGrid, 'Submenú Ver', 'Menú contextual', 'Cambia la vista desde el clic derecho del escritorio.'],
  ['Archivos y carpetas', FileText, 'Panel de contenido', 'Vista Contenido', 'Lista de archivos a la izquierda y lector/reproductor a la derecha.'],
  ['Archivos y carpetas', Play, 'Reproductor flotante', 'Vista Contenido / visor', 'Separa audio o vídeo en una ventana flotante mientras navegas.'],

  ['Copias de seguridad', FolderSync, 'Explorador de copias', 'Pestañas de Copias', 'Muestra los archivos copiados por carpeta, sin mezclarlos con Mi unidad.'],
  ['Copias de seguridad', Clock, 'Copias programadas', 'Pestañas de Copias', 'Gestiona trabajos, intervalos, historial y restauraciones.'],
  ['Copias de seguridad', Plus, 'Añadir carpeta', 'Vista Copias', 'Elige una carpeta local y crea una copia.'],
  ['Copias de seguridad', FolderSync, 'Copia que explorar', 'Explorador de copias', 'Selecciona qué trabajo quieres recorrer.'],
  ['Copias de seguridad', Settings, 'Gestionar copias', 'Explorador de copias', 'Salta a la pestaña de trabajos programados.'],
  ['Copias de seguridad', Search, 'Buscar en la copia', 'Explorador de copias', 'Filtra los archivos de la copia por nombre.'],
  ['Copias de seguridad', Eye, 'Ver archivo copiado', 'Explorador de copias', 'Abre el archivo copiado en el visor.'],
  ['Copias de seguridad', Download, 'Descargar archivo copiado', 'Explorador de copias', 'Descarga esa versión guardada en Astra.'],
  ['Copias de seguridad', CloudUpload, 'Copiar esta carpeta', 'Asistente de copias', 'Ejecuta la copia ahora.'],
  ['Copias de seguridad', Clock, 'Guardar como automática', 'Asistente de copias', 'Programa la copia con intervalo y retención.'],
  ['Copias de seguridad', Check, 'Verificar esta carpeta', 'Asistente de copias', 'Comprueba que los archivos copiados siguen accesibles.'],
  ['Copias de seguridad', Pencil, 'Pausar / reanudar', 'Trabajo programado', 'Detiene o reanuda las ejecuciones automáticas.'],
  ['Copias de seguridad', CloudUpload, 'Sincronizar ahora', 'Trabajo programado', 'Fuerza una ejecución inmediata.'],
  ['Copias de seguridad', X, 'Cancelar ejecución', 'Trabajo programado', 'Detiene la copia en curso.'],
  ['Copias de seguridad', Trash2, 'Quitar sincronización', 'Trabajo programado', 'Elimina el trabajo; los archivos ya copiados no se borran.'],
  ['Copias de seguridad', RotateCcw, 'Restaurar copia', 'Historial', 'Devuelve una versión de la copia a una carpeta local.'],
  ['Copias de seguridad', RotateCcw, 'Restaurar última copia', 'Trabajo programado', 'Restaura la versión más reciente a la carpeta elegida.'],
  ['Copias de seguridad', Trash2, 'Eliminar copia', 'Trabajo programado', 'Borra el trabajo y su historial local.'],
  ['Copias de seguridad', Database, 'Conservar N copias', 'Trabajo automático', 'Define cuántas versiones se mantienen antes de descartar las antiguas.'],
  ['Copias de seguridad', Moon, 'No copiar con batería', 'Trabajo automático (Electron)', 'Evita ejecutar copias cuando el equipo funciona con batería.'],

  ['Visor y edición', X, 'Cerrar vista previa', 'Visor', 'Cierra el visor sin modificar el archivo.'],
  ['Visor y edición', Pencil, 'Editar archivo', 'Visor', 'Abre el documento o la hoja en el editor.'],
  ['Visor y edición', X, 'Cerrar editor', 'Editor', 'Cierra el editor; guarda antes si quieres conservar cambios.'],
  ['Visor y edición', Check, 'Guardar', 'Editor', 'Sube el contenido editado y actualiza el archivo en Astra.'],
  ['Visor y edición', FileText, 'Título y contenido', 'Editor de documento', 'Campos editables del documento de texto.'],
  ['Visor y edición', Table2, 'Celdas, filas y columnas', 'Editor de hojas', 'Edita celdas y usa los botones de eliminar fila o columna.'],
  ['Visor y edición', X, 'Cerrar mapa de partes', 'Chunk inspector', 'Cierra el detalle de las partes del archivo.'],
  ['Visor y edición', Eye, 'Ver payload en Discord CDN', 'Chunk inspector', 'Abre la parte almacenada en el canal de Discord.'],
  ['Visor y edición', Check, 'Copiar SHA-256', 'Chunk inspector', 'Copia el hash de esa parte al portapapeles.'],

  ['Multimedia', Play, 'Reproducir / pausar', 'Reproductor', 'Inicia o detiene audio y vídeo.'],
  ['Multimedia', RotateCcw, 'Retroceder 10 s', 'Reproductor', 'Salta diez segundos hacia atrás.'],
  ['Multimedia', ChevronRight, 'Avanzar 10 s', 'Reproductor', 'Salta diez segundos hacia delante.'],
  ['Multimedia', Settings, 'Volumen', 'Reproductor', 'Ajusta el volumen y silencia con un clic.'],
  ['Multimedia', Clock, 'Velocidad', 'Reproductor', 'Cambia la velocidad de reproducción.'],
  ['Multimedia', Monitor, 'Imagen en imagen', 'Reproductor', 'Mantiene el vídeo en una ventana pequeña.'],
  ['Multimedia', LayoutGrid, 'Pantalla completa', 'Reproductor', 'Ocupa toda la pantalla con el vídeo.'],
  ['Multimedia', X, 'Cerrar reproductor', 'Reproductor', 'Detiene la reproducción y cierra el reproductor.'],
  ['Multimedia', ChevronDown, 'Minimizar / expandir dock', 'Reproductor flotante', 'Contrae o despliega la barra del reproductor flotante.'],
  ['Multimedia', X, 'Cerrar y detener reproducción', 'Reproductor flotante', 'Quita el dock y detiene el archivo.'],

  ['Cuenta y servidores', Check, 'Verificar webhook', 'Mi cuenta', 'Comprueba que el webhook responde y actualiza su estado.'],
  ['Cuenta y servidores', Network, 'Copiar URL completa', 'Mi cuenta', 'Copia el webhook al portapapeles; guárdalo solo en un lugar seguro.'],
  ['Cuenta y servidores', Pencil, 'Renombrar canal', 'Mi cuenta', 'Cambia el nombre visible del canal.'],
  ['Cuenta y servidores', Check, 'Guardar nombre', 'Mi cuenta', 'Confirma el nuevo nombre del canal.'],
  ['Cuenta y servidores', Trash2, 'Quitar webhook', 'Mi cuenta', 'Elimina el canal de la configuración.'],
  ['Cuenta y servidores', Check, 'Copiar ID del índice maestro', 'Mi cuenta', 'Copia el identificador usado para recuperar la unidad desde Discord.'],
  ['Cuenta y servidores', Plus, 'Añadir servidor', 'Mi cuenta', 'Registra un servidor y sus canales.'],
  ['Cuenta y servidores', Trash2, 'Eliminar servidor', 'Mi cuenta', 'Quita el servidor de la configuración local.'],
  ['Cuenta y servidores', Network, 'Probar latencia', 'Mi cuenta', 'Mide conectividad con Discord.'],
  ['Cuenta y servidores', CircleHelp, 'Ver advertencias 429', 'Salud de canales', 'Muestra los avisos de saturación de la API de Discord.'],
  ['Cuenta y servidores', RotateCcw, 'Reiniciar contador 429', 'Salud de canales', 'Limpia el contador de advertencias tras resolver la saturación.'],
  ['Cuenta y servidores', Download, 'Descargar copia JSON', 'Mi cuenta', 'Guarda una copia local adicional de la configuración.'],
  ['Cuenta y servidores', Users, 'Quitar servidores demo', 'Mi cuenta', 'Elimina los servidores precargados para quedarte solo con los tuyos.'],
  ['Cuenta y servidores', Check, 'Iniciar sesión Astra', 'Pantalla de conexión', 'Entra con tu cuenta o código de sincronía DBX-XXXXXX.'],
  ['Cuenta y servidores', HardDrive, 'Recuperar desde índice', 'Pantalla de conexión', 'Restaura biblioteca y webhook desde el mensaje índice de Discord.'],
  ['Cuenta y servidores', Settings, 'Cerrar sesión', 'Mi cuenta', 'Sales de la cuenta sin borrar archivos ni claves locales.'],
  ['Cuenta y servidores', Clock, 'Actividad', 'Cabecera / cuenta', 'Abre el historial de acciones recientes.'],
  ['Cuenta y servidores', CloudUpload, 'Estado de sincronía', 'Cabecera / cuenta', 'Muestra progreso, última sincronización y errores.'],

  ['Ajustes y ayuda', Palette, 'Tema de la interfaz', 'Ajustes', 'Elige claro, oscuro o seguir el sistema.'],
  ['Ajustes y ayuda', X, 'Cerrar ayuda', 'Guía rápida', 'Cierra la ventana de ayuda.'],
  ['Ajustes y ayuda', X, 'Cerrar guía', 'Guía completa', 'Sale del manual y vuelve a la app.'],
  ['Ajustes y ayuda', LayoutGrid, 'Ir a una sección de la guía', 'Guía completa', 'Selector móvil para saltar a cualquier capítulo.'],
  ['Ajustes y ayuda', X, 'Cancelar', 'Confirmación', 'Cierra la confirmación sin ejecutar la acción.'],
  ['Ajustes y ayuda', Check, 'Confirmar acción', 'Confirmación', 'Ejecuta la acción destructiva o sensible que se acaba de revisar.'],
  ['Ajustes y ayuda', Monitor, 'Instalar aplicación de escritorio', 'Ajustes / descarga', 'Abre las instrucciones o el instalador de Electron.'],
  ['Ajustes y ayuda', Network, 'Copiar comando de escritorio', 'Ajustes / descarga', 'Copia el comando para ejecutar Astra Drive como app local.'],

  // --- Controles añadidos desde el inventario completo de la interfaz ---
  ['Cabecera', Star, 'Recientes', 'Selector móvil / navegación', 'Abre los archivos usados más recientemente.'],
  ['Cabecera', Star, 'Destacados', 'Selector móvil / navegación', 'Muestra solo los archivos marcados con estrella.'],
  ['Cabecera', Share2, 'Compartidos', 'Selector móvil / navegación', 'Lista los enlaces públicos generados desde esta cuenta.'],
  ['Cabecera', Trash2, 'Papelera', 'Selector móvil / navegación', 'Muestra los archivos y carpetas eliminados temporalmente.'],
  ['Cabecera', Clock, 'Actividad reciente', 'Cabecera / barra lateral', 'Abre el historial de acciones de la unidad.'],

  ['Menú lateral', FolderPlus, 'Añadir o gestionar', 'Barra lateral', 'Abre el gestor de servidores y canales de Discord.'],
  ['Menú lateral', Keyboard, 'Limpiar filtro de etiqueta', 'Barra lateral', 'Quita la etiqueta activa y vuelve a mostrar todos los archivos.'],
  ['Menú lateral', TagIcon, '#tag (n)', 'Barra lateral', 'Pulsa una etiqueta para filtrar; el número indica cuántos archivos la usan.'],
  ['Menú lateral', Network, 'Clic derecho en servidor', 'Barra lateral', 'Abre el menú para gestionar ese servidor.'],

  ['Explorador', HardDrive, 'Inicio (migas)', 'Barra del explorador', 'Vuelve a la raíz de la carpeta actual.'],
  ['Explorador', X, 'Limpiar chip de etiqueta', 'Barra del explorador', 'Quita solo el filtro de etiqueta sin borrar la búsqueda.'],
  ['Explorador', FileText, 'Documento', 'Menú Nuevo', 'Crea un documento de texto editable.', 'También aparece como «Crear documento de texto».'],
  ['Explorador', Table2, 'Hoja de cálculo', 'Menú Nuevo', 'Crea una hoja de cálculo con celdas editables.', 'También aparece como «Crear hoja de cálculo».'],
  ['Explorador', FolderSync, 'Copiar carpeta', 'Barra del explorador', 'Abre el asistente para elegir una carpeta local y copiarla a Astra.'],
  ['Explorador', LayoutGrid, 'Ver como', 'Selector de vista', 'Abre el menú con los ocho modos de visualización.'],
  ['Explorador', BookOpen, 'Guía completa de vistas', 'Menú Ver como', 'Abre el capítulo de la guía que explica las ocho vistas.'],
  ['Explorador', Search, 'Buscar archivos y etiquetas', 'Campo #astra-search', 'Busca por nombre o etiqueta; el atajo «/» lo enfoca.'],
  ['Explorador', Clock, 'Ordenar por fecha', 'Select Ordenar por', 'Ordena los archivos por fecha de creación o modificación.'],
  ['Explorador', FileText, 'Ordenar por nombre', 'Select Ordenar por', 'Ordena alfabéticamente por nombre.'],
  ['Explorador', Database, 'Ordenar por tamaño', 'Select Ordenar por', 'Ordena por tamaño de archivo.'],
  ['Explorador', Share2, 'Ordenar por partes', 'Select Ordenar por', 'Ordena por número de partes en Discord.'],

  ['Archivos y carpetas', Check, 'Seleccionar todos', 'Checkbox del encabezado', 'Marca o desmarca todos los archivos visibles de una vez.'],
  ['Archivos y carpetas', Folder, 'Opciones de carpeta', 'Tarjeta de carpeta', 'Abre el menú con Abrir, Editar / Color y Eliminar.'],
  ['Archivos y carpetas', Folder, 'Abrir carpeta', 'Menú de carpeta', 'Entra en la carpeta seleccionada.'],
  ['Archivos y carpetas', Pencil, 'Editar / Color', 'Menú de carpeta', 'Cambia el nombre y el color identificativo de la carpeta.'],
  ['Archivos y carpetas', Trash2, 'Eliminar carpeta', 'Menú de carpeta', 'Mueve la carpeta a la papelera; su contenido se puede restaurar.'],
  ['Archivos y carpetas', FileText, 'Ver', 'Vista Contenido', 'Selecciona un archivo de la lista para mostrarlo en el panel derecho.'],
  ['Archivos y carpetas', Play, 'Reproducir desde contenido', 'Vista Contenido', 'Reproduce un archivo de audio o vídeo desde el panel de contenido.'],
  ['Archivos y carpetas', Eye, 'Abrir previsualización', 'Vista Contenido', 'Abre el visor cuando no se pudo mostrar el contenido textual.'],
  ['Archivos y carpetas', Check, 'Copiar contenido', 'Visor de texto', 'Copia todo el contenido del archivo al portapapeles.'],
  ['Archivos y carpetas', Download, 'Descargar Archivo Completo', 'Visor de archivos binarios', 'Descarga el archivo original reensamblado desde sus partes.'],

  ['Copias de seguridad', CloudUpload, 'Copiar ahora', 'Copia de dispositivo / trabajo', 'Ejecuta una copia inmediata sin esperar al intervalo.'],
  ['Copias de seguridad', Moon, 'Activar automática', 'Copia de dispositivo', 'Activa las copias automáticas en segundo plano.'],
  ['Copias de seguridad', Moon, 'Desactivar automática', 'Copia de dispositivo', 'Detiene las copias automáticas sin borrar las ya realizadas.'],
  ['Copias de seguridad', Settings, 'Configurar copia', 'Copia de dispositivo', 'Abre las opciones de la copia de todo el dispositivo.'],
  ['Copias de seguridad', Eye, 'Revisar la primera', 'Copias por carpeta', 'Abre la primera copia pendiente para revisarla.'],
  ['Copias de seguridad', CloudUpload, 'Ejecutar pendientes', 'Copias por carpeta', 'Lanza todas las copias que quedaron pendientes.'],
  ['Copias de seguridad', Settings, 'Opciones avanzadas', 'Trabajo programado', 'Muestra intervalo, retención, exclusiones y manifest.'],
  ['Copias de seguridad', Check, 'Verificar copia', 'Trabajo programado', 'Comprueba que las partes de la copia siguen disponibles.'],
  ['Copias de seguridad', Download, 'Descargar versión', 'Historial de copias', 'Descarga una versión concreta guardada en Astra.'],
  ['Copias de seguridad', HardDrive, 'Restaurar en carpeta local', 'Historial de copias', 'Restaura la versión elegida a una carpeta del equipo.'],
  ['Copias de seguridad', Clock, 'Frecuencia', 'Trabajo programado', 'Intervalo entre ejecuciones: 5 min, 15 min, 30 min, 1 h, 3 h, 6 h, 12 h o 1 día.'],
  ['Copias de seguridad', HardDrive, 'Elegir carpeta (Electron)', 'Asistente de copias', 'Abre el selector nativo de carpeta cuando la app de escritorio está disponible.'],
  ['Copias de seguridad', Folder, 'Elegir carpeta', 'Asistente de copias', 'Selecciona una carpeta local desde el explorador del navegador.'],
  ['Copias de seguridad', Search, 'Elegir con el explorador', 'Asistente de copias', 'Permite escoger la carpeta manualmente en el Explorador de archivos.'],
  ['Copias de seguridad', Database, 'Escanear dispositivo', 'Modo Este dispositivo', 'Enumera las unidades disponibles para copiar.', 'Muestra «Escaneando unidades…» mientras dura.'],

  ['Visor y edición', RotateCcw, 'Reintentar', 'Editor / reproductor / visor', 'Vuelve a cargar el contenido después de un error.'],
  ['Visor y edición', Pencil, 'Negrita', 'Editor de documento', 'Envuelve la selección con ** para ponerla en negrita.'],
  ['Visor y edición', Pencil, 'Cursiva', 'Editor de documento', 'Envuelve la selección con * para ponerla en cursiva.'],
  ['Visor y edición', FileText, 'Título', 'Editor de documento', 'Antepone «# » a la línea para convertirla en encabezado.'],
  ['Visor y edición', Folder, 'Lista', 'Editor de documento', 'Antepone «- » a la línea para crear un elemento de lista.'],
  ['Visor y edición', Plus, 'Añadir fila', 'Editor de hojas', 'Añade una fila nueva al final de la hoja.'],
  ['Visor y edición', Plus, 'Añadir columna', 'Editor de hojas', 'Añade una columna nueva a la derecha.'],
  ['Visor y edición', X, 'Eliminar fila', 'Editor de hojas', 'Quita la fila indicada de la hoja.'],
  ['Visor y edición', X, 'Eliminar columna', 'Editor de hojas', 'Quita la columna indicada de la hoja.'],
  ['Visor y edición', Settings, 'Comprobar partes', 'Mapa de partes', 'Verifica que cada parte sigue accesible en Discord.', 'Muestra «Comprobando…» mientras dura.'],

  ['Multimedia', Play, 'Pausar', 'Reproductor', 'Detiene la reproducción sin cerrar el archivo.'],
  ['Multimedia', Play, 'Reproducir', 'Reproductor', 'Reanuda la reproducción.'],
  ['Multimedia', Settings, 'Silenciar', 'Reproductor', 'Corta el audio temporalmente.'],
  ['Multimedia', Settings, 'Activar sonido', 'Reproductor', 'Restaura el volumen después de silenciar.'],
  ['Multimedia', Clock, 'Posición de reproducción', 'Barra de progreso', 'Arrastra para saltar a cualquier punto del archivo.'],
  ['Multimedia', Settings, 'Volumen', 'Control deslizante', 'Ajusta el nivel de sonido.'],
  ['Multimedia', Table2, 'Velocidad de reproducción', 'Selector del reproductor', 'Elige entre 0.5×, 0.75×, 1×, 1.25×, 1.5× y 2×.'],

  ['Cuenta y servidores', Check, 'Comprobar webhooks', 'Mi cuenta', 'Prueba todos los webhooks configurados.', 'Muestra «Comprobando…» mientras dura.'],
  ['Cuenta y servidores', Users, 'Sincronizar cuenta', 'Mi cuenta', 'Baja perfil, ajustes y servidores desde el servidor Astra.'],
  ['Cuenta y servidores', Users, 'Iniciar sesión', 'Mi cuenta', 'Accede con correo y PIN o con código DBX-XXXXXX.'],
  ['Cuenta y servidores', Users, 'Crear cuenta', 'Mi cuenta', 'Registra una cuenta Astra nueva.'],
  ['Cuenta y servidores', Users, 'Entrar en mi cuenta Astra', 'Mi cuenta', 'Confirma las credenciales y entra.', 'Muestra «Conectando…» mientras dura.'],
  ['Cuenta y servidores', Users, 'Crear cuenta y sincronizar', 'Mi cuenta', 'Crea la cuenta y baja su estado inmediatamente.'],
  ['Cuenta y servidores', Trash2, 'Salir de Astra Drive', 'Mi cuenta', 'Cierra la sesión local sin borrar los archivos.'],
  ['Cuenta y servidores', Trash2, 'Eliminar cuenta Astra', 'Mi cuenta', 'Borra la cuenta en el servidor; pide confirmación.'],
  ['Cuenta y servidores', Network, 'Crear webhook en este canal', 'Mi cuenta', 'Pide a Discord un webhook nuevo para el canal elegido.'],
  ['Cuenta y servidores', Check, 'Guardar perfil', 'Mi cuenta', 'Guarda nombre visible, emoji, alias y biografía.', 'Muestra «Guardado» al terminar.'],
  ['Cuenta y servidores', Plus, 'Añadir webhook', 'Mi cuenta', 'Abre el formulario para registrar un canal nuevo.'],
  ['Cuenta y servidores', Plus, 'Añadir y guardar webhook', 'Mi cuenta', 'Valida y guarda el webhook introducido.'],
  ['Cuenta y servidores', CloudUpload, 'Sincronizar ahora', 'Mi cuenta', 'Publica el estado actual de la unidad en Astra.', 'Muestra «Sincronizando…» mientras dura.'],
  ['Cuenta y servidores', RotateCcw, 'Restaurar desde Astra', 'Mi cuenta', 'Reemplaza la biblioteca local por la guardada en Astra.', 'Muestra «Restaurando…» mientras dura.'],
  ['Cuenta y servidores', CloudUpload, 'Publicar copias', 'Mi cuenta', 'Sube a Astra los archivos pendientes de la copia.', 'Muestra «Publicando…» mientras dura.'],
  ['Cuenta y servidores', Download, 'Exportar copia (JSON)', 'Mi cuenta', 'Descarga una copia adicional de la configuración y el catálogo.'],
  ['Cuenta y servidores', Trash2, 'Cerrar sesión Astra', 'Mi cuenta', 'Sales de la cuenta; los datos siguen en este navegador.'],
  ['Cuenta y servidores', Pencil, 'Nombre visible', 'Mi cuenta', 'Campo para el nombre que ven otros usuarios de Astra.'],
  ['Cuenta y servidores', Pencil, 'Avatar (emoji)', 'Mi cuenta', 'Elige el emoji que representa tu perfil.'],
  ['Cuenta y servidores', Pencil, 'Alias', 'Mi cuenta', 'Alias opcional del perfil Astra.'],
  ['Cuenta y servidores', Pencil, 'Biografía', 'Mi cuenta', 'Texto descriptivo del perfil.'],
  ['Cuenta y servidores', Settings, 'PIN de eliminación', 'Mi cuenta', 'Código que protege las acciones destructivas de la cuenta.'],
  ['Cuenta y servidores', Network, 'URL del webhook', 'Mi cuenta', 'Campo donde pegas la URL del webhook de Discord.'],
  ['Cuenta y servidores', Folder, 'Servidor destino', 'Mi cuenta', 'Elige el servidor donde crear o guardar el webhook.'],
  ['Cuenta y servidores', LayoutGrid, 'Categoría General', 'Mi cuenta', 'Clasifica un canal como General.'],
  ['Cuenta y servidores', LayoutGrid, 'Categoría Multimedia', 'Mi cuenta', 'Clasifica un canal para audio y vídeo.'],
  ['Cuenta y servidores', LayoutGrid, 'Categoría Archivos', 'Mi cuenta', 'Clasifica un canal para archivos sueltos.'],
  ['Cuenta y servidores', LayoutGrid, 'Categoría Documentos', 'Mi cuenta', 'Clasifica un canal para documentos y código.'],
  ['Cuenta y servidores', LayoutGrid, 'Categoría Cifrado', 'Mi cuenta', 'Clasifica un canal para contenido cifrado.'],

  ['Ajustes y ayuda', Palette, 'Oscuro', 'Ajustes / tema', 'Fuerza el tema oscuro.'],
  ['Ajustes y ayuda', Sun, 'Claro', 'Ajustes / tema', 'Fuerza el tema claro.'],
  ['Ajustes y ayuda', Monitor, 'Sistema', 'Ajustes / tema', 'Sigue el tema configurado en Windows, macOS o Linux.'],
  ['Ajustes y ayuda', Palette, 'Discord Classic', 'Ajustes / temas', 'Aplica la paleta clásica oscura parecida a Discord.'],
  ['Ajustes y ayuda', Palette, 'Midnight OLED', 'Ajustes / temas', 'Aplica una paleta negra profunda pensada para pantallas OLED.'],
  ['Ajustes y ayuda', Palette, 'Nano Banana (Tema Especial)', 'Ajustes / temas', 'Aplica el tema especial amarillo de Astra Drive.'],
  ['Ajustes y ayuda', Palette, 'Emerald Matrix', 'Ajustes / temas', 'Aplica la paleta verde matrix.'],
  ['Ajustes y ayuda', Download, 'Descargar copia (JSON)', 'Ajustes', 'Guarda una copia local de la configuración actual.'],
  ['Ajustes y ayuda', RotateCcw, 'Restaurar desde JSON (reemplaza el catálogo)', 'Ajustes', 'Importa un JSON y reemplaza el catálogo actual.'],
  ['Ajustes y ayuda', Trash2, 'Limpiar caché', 'Ajustes', 'Borra las copias temporales de partes ya descargadas.', 'Muestra «Caché limpiada» al terminar.'],
  ['Ajustes y ayuda', Check, 'Listo', 'Ajustes / sincronía', 'Cierra el diálogo después de aplicar los cambios.'],
  ['Ajustes y ayuda', BookOpen, 'Guía completa', 'Ayuda rápida', 'Abre el manual completo desde la ayuda corta.'],
  ['Ajustes y ayuda', Check, 'Entendido', 'Ayuda rápida / instalador', 'Confirma que has leído el mensaje y cierra la ventana.'],
  ['Ajustes y ayuda', FolderSync, 'Ver copias', 'Ayuda rápida / estadísticas', 'Salta directamente a la vista Copias de seguridad.'],
  ['Ajustes y ayuda', Keyboard, 'Atajo /', 'Teclado', 'Enfoca y selecciona la barra de búsqueda.'],
  ['Ajustes y ayuda', Keyboard, 'Atajo ?', 'Teclado', 'Abre la guía rápida y los atajos.'],
  ['Ajustes y ayuda', Keyboard, 'Atajo G', 'Teclado', 'Abre la guía completa.'],
  ['Ajustes y ayuda', Keyboard, 'Atajo Esc', 'Teclado', 'Limpia la búsqueda, cierra menús o cancela un diálogo.'],
  ['Ajustes y ayuda', CloudUpload, 'Arrastrar archivos', 'Ventana de la app', 'Suelta archivos en cualquier zona de la app para subirlos.'],

  ['Subida y movimiento', CloudUpload, '4 MB', 'UploadModal', 'Divide los archivos en partes de 4 MB, ideal para cuentas gratuitas.'],
  ['Subida y movimiento', CloudUpload, '8 MB (recomendado)', 'UploadModal', 'Tamaño de parte recomendado para equilibrar velocidad y límites.'],
  ['Subida y movimiento', CloudUpload, '9 MB', 'UploadModal', 'Usa partes de 9 MB.'],
  ['Subida y movimiento', CloudUpload, '24 MB (Boost alto)', 'UploadModal', 'Usa el máximo permitido por servidores con Boost alto.'],
  ['Subida y movimiento', Trash2, 'Limpiar historial', 'UploadModal', 'Borra el historial de subidas recientes.'],
  ['Subida y movimiento', CloudUpload, 'Subir archivos', 'UploadModal', 'Confirma la subida de los archivos seleccionados.', 'Muestra «Subiendo…» durante el proceso.'],
  ['Subida y movimiento', Network, 'Servidor de subida', 'UploadModal', 'Elige el servidor y sus canales reales para guardar las partes.'],
  ['Subida y movimiento', CloudUpload, 'Arrastra archivos aquí o haz clic para explorar', 'UploadModal', 'Zona para soltar archivos o abrir el selector del sistema.'],
  ['Subida y movimiento', FolderPlus, 'Crear Carpeta', 'FolderModal', 'Confirma la creación de la carpeta con nombre y color elegidos.'],
  ['Subida y movimiento', Check, 'Guardar Cambios', 'FolderModal', 'Guarda el nombre, color o ubicación de una carpeta existente.'],
  ['Subida y movimiento', Palette, 'Muestras de color', 'FolderModal', 'Elige el color que identifica la carpeta.'],
  ['Subida y movimiento', FolderPlus, 'Nueva', 'MoveFileModal', 'Abre el formulario para crear una carpeta y mover el archivo allí.'],
  ['Subida y movimiento', Check, 'Crear y Mover', 'MoveFileModal', 'Crea la carpeta nueva y mueve el archivo en un solo paso.'],
  ['Subida y movimiento', Check, 'Ya está aquí', 'MoveFileModal', 'El archivo ya está en la carpeta destino; cierra el diálogo.', 'Si estás en la raíz aparece como «Mover a Raíz».'],
  ['Subida y movimiento', Folder, 'Mover aquí', 'MoveFileModal', 'Mueve el archivo a la carpeta seleccionada.'],
  ['Subida y movimiento', Search, 'Buscar carpeta...', 'MoveFileModal', 'Filtra la lista de carpetas destino.'],
  ['Subida y movimiento', FolderPlus, 'Nombre de la nueva carpeta...', 'MoveFileModal', 'Campo para escribir el nombre de la carpeta que se creará.'],

  ['Menús contextuales', Eye, 'Previsualizar (clic derecho)', 'Menú contextual del archivo', 'Abre el visor desde el menú del escritorio.'],
  ['Menús contextuales', Download, 'Descargar (clic derecho)', 'Menú contextual del archivo', 'Descarga el archivo desde el menú del escritorio.'],
  ['Menús contextuales', Share2, 'Compartir (clic derecho)', 'Menú contextual del archivo', 'Abre el diálogo de enlace y QR desde el menú.'],
  ['Menús contextuales', Pencil, 'Abrir en editor', 'Menú contextual del archivo', 'Abre archivos md, txt o csv en el editor.'],
  ['Menús contextuales', Star, 'Añadir a destacados (clic derecho)', 'Menú contextual del archivo', 'Marca el archivo con estrella desde el menú.'],
  ['Menús contextuales', Star, 'Quitar de destacados (clic derecho)', 'Menú contextual del archivo', 'Quita la estrella desde el menú.'],
  ['Menús contextuales', Network, 'Ver partes (clic derecho)', 'Menú contextual del archivo', 'Abre el mapa de partes desde el menú.'],
  ['Menús contextuales', Folder, 'Mover a carpeta…', 'Menú contextual del archivo', 'Abre el diálogo para elegir destino.'],
  ['Menús contextuales', Trash2, 'Mover a papelera (clic derecho)', 'Menú contextual del archivo', 'Eliminación normal desde el menú del escritorio.'],
  ['Menús contextuales', RotateCcw, 'Restaurar (clic derecho)', 'Menú contextual en Papelera', 'Devuelve el archivo a su carpeta original.'],
  ['Menús contextuales', Trash2, 'Eliminar definitivamente (clic derecho)', 'Menú contextual en Papelera', 'Borra el archivo sin opción de recuperación.'],
  ['Menús contextuales', Folder, 'Abrir carpeta (clic derecho)', 'Menú contextual de carpeta', 'Entra en la carpeta desde el menú del escritorio.'],
  ['Menús contextuales', Pencil, 'Cambiar nombre y color', 'Menú contextual de carpeta', 'Abre el editor de carpeta.'],
  ['Menús contextuales', FileText, 'Nuevo documento (clic derecho)', 'Menú contextual del fondo', 'Crea un documento desde el escritorio vacío.'],
  ['Menús contextuales', Table2, 'Nueva hoja de cálculo (clic derecho)', 'Menú contextual del fondo', 'Crea una hoja desde el escritorio vacío.'],
  ['Menús contextuales', FolderPlus, 'Nueva carpeta (clic derecho)', 'Menú contextual del fondo', 'Crea una carpeta desde el escritorio vacío.'],
  ['Menús contextuales', CloudUpload, 'Subir archivos (clic derecho)', 'Menú contextual del fondo', 'Abre el selector de subida desde el escritorio vacío.'],
  ['Menús contextuales', LayoutGrid, 'Ver (submenú)', 'Menú contextual del fondo', 'Submenú con las ocho vistas y la guía de vistas.'],
  ['Menús contextuales', BookOpen, 'Abrir guía completa', 'Submenú Ver', 'Abre el manual desde el menú contextual.'],
  ['Menús contextuales', Pencil, 'Cambiar nombre (sidebar)', 'Menú contextual de carpeta', 'Renombra una carpeta desde la barra lateral.'],
  ['Menús contextuales', Trash2, 'Eliminar carpeta (sidebar)', 'Menú contextual de carpeta', 'Mueve la carpeta a la papelera desde la barra lateral.'],
  ['Menús contextuales', Settings, 'Gestionar Servidores', 'Menú contextual de servidor', 'Abre el gestor de servidores desde la barra lateral.'],

  ['Diálogos y estado', Network, 'Copiar ID', 'SyncStatusModal / cuenta', 'Copia el ID del mensaje índice de Discord al portapapeles.'],
  ['Diálogos y estado', CloudUpload, 'Guardar catálogo en Discord', 'SyncStatusModal', 'Publica el índice maestro en el canal elegido.', 'Muestra «Guardando copia…» mientras dura.'],
  ['Diálogos y estado', RotateCcw, 'Recuperar con otro ID', 'SyncStatusModal', 'Permite introducir un ID distinto para restaurar la unidad.'],
  ['Diálogos y estado', RotateCcw, 'Restaurar y reemplazar lo actual', 'SyncStatusModal', 'Sustituye la biblioteca local por la recuperada.', 'Muestra «Restaurando…» mientras dura.'],
  ['Diálogos y estado', Settings, 'URL del Webhook de Discord', 'SyncStatusModal', 'Campo para pegar el webhook durante la recuperación.'],
  ['Diálogos y estado', Settings, 'ID o enlace del Índice Maestro', 'SyncStatusModal', 'Campo con el identificador del mensaje índice.'],
  ['Diálogos y estado', Trash2, 'Vaciar historial', 'ActivityModal', 'Pide confirmación y borra el historial de actividad.'],
  ['Diálogos y estado', LayoutGrid, 'Ambos', 'ShareModal', 'Genera enlace y QR a la vez.'],
  ['Diálogos y estado', Share2, 'Solo enlace', 'ShareModal', 'Genera únicamente la URL pública.'],
  ['Diálogos y estado', LayoutGrid, 'Solo QR', 'ShareModal', 'Genera únicamente el código QR.'],
  ['Diálogos y estado', RotateCcw, 'Reintentar configuración', 'ShareModal', 'Vuelve a cargar la configuración de compartir si falló.'],
  ['Diálogos y estado', Share2, 'Generar QR', 'ShareModal', 'Crea el código QR del enlace público.'],
  ['Diálogos y estado', Share2, 'Generar enlace', 'ShareModal', 'Crea la URL pública con la caducidad elegida.'],
  ['Diálogos y estado', Share2, 'Generar enlace y QR', 'ShareModal', 'Crea ambos formatos de una vez.'],
  ['Diálogos y estado', Check, 'Copiar', 'ShareModal', 'Copia la URL generada al portapapeles.', 'Muestra «Copiado» al terminar.'],
  ['Diálogos y estado', Trash2, 'Revocar', 'ShareModal', 'Invalida el enlace público creado.'],
  ['Diálogos y estado', RotateCcw, 'Generar otro enlace', 'ShareModal', 'Crea un enlace nuevo manteniendo el anterior hasta revocarlo.'],
  ['Diálogos y estado', Eye, 'Abrir', 'ShareModal', 'Abre el enlace compartido en una pestaña nueva.'],
  ['Diálogos y estado', Clock, 'Caducidad del enlace', 'ShareModal', 'Elige 1 hora, 24 horas, 7 días o 30 días.'],
  ['Diálogos y estado', Network, 'Dirección del enlace', 'ShareModal', 'Selecciona la base pública disponible para el enlace.'],
  ['Diálogos y estado', HardDrive, 'Elegir carpeta', 'RestoreBackupModal', 'Selecciona la carpeta local donde se restaurará la copia.'],
  ['Diálogos y estado', X, 'Detener', 'RestoreBackupModal', 'Cancela la restauración en curso.'],
  ['Diálogos y estado', RotateCcw, 'Restaurar aquí', 'RestoreBackupModal', 'Restaura la copia en la carpeta elegida.', 'Después aparece «Restaurar de nuevo».'],
  ['Diálogos y estado', CircleHelp, 'n incidencia(s)', 'RestoreBackupModal', 'Despliega el detalle de los archivos que no se pudieron restaurar.'],
  ['Diálogos y estado', Plus, 'Añadir app', 'Más apps', 'Guarda un sitio con nombre, URL e icono; solo admite http:// y https://.'],
  ['Diálogos y estado', Pencil, 'Guardar cambios', 'Más apps', 'Actualiza el sitio que estás editando.'],
  ['Diálogos y estado', Eye, 'Abrir app', 'Más apps', 'Abre el sitio en una ventana nativa de Electron o en un iframe en el navegador.'],
  ['Diálogos y estado', Share2, 'Abrir en el navegador', 'Más apps', 'Abre el sitio en el navegador del sistema si no se puede incrustar.'],
  ['Diálogos y estado', Pencil, 'Editar app', 'Más apps', 'Carga el nombre, URL e icono del sitio en el formulario.'],
  ['Diálogos y estado', Trash2, 'Eliminar app', 'Más apps', 'Quita el sitio de tu lanzador personal.'],

  ['Servidores y sincronía', Network, 'Servidores y canales', 'ServerManagerView', 'Pestaña para registrar y editar servidores y canales.'],
  ['Servidores y sincronía', CircleHelp, 'Estado de canales', 'ServerManagerView', 'Pestaña con salud, latencia y avisos 429.'],
  ['Servidores y sincronía', Trash2, 'Dejar solo mi canal', 'ServerManagerView', 'Elimina los servidores de ejemplo; pide confirmación.'],
  ['Servidores y sincronía', Plus, 'Añadir Nuevo Servidor', 'ServerManagerView', 'Abre el formulario de servidor.'],
  ['Servidores y sincronía', CloudUpload, 'Sincronizar Todo a Texto de Discord', 'ServerManagerView', 'Guarda carpetas y archivos como mensajes de texto en Discord.'],
  ['Servidores y sincronía', RotateCcw, 'Restaurar desde ID / Enlace', 'ServerManagerView', 'Recupera la configuración desde un mensaje índice.'],
  ['Servidores y sincronía', Download, 'Exportar .JSON', 'ServerManagerView', 'Descarga la configuración de servidores en JSON.'],
  ['Servidores y sincronía', Network, 'Copiar ID', 'ServerManagerView', 'Copia el ID del mensaje índice.', 'Muestra «Copiado» al terminar.'],
  ['Servidores y sincronía', RotateCcw, 'Restaurar', 'ServerManagerView', 'Aplica el JSON o ID indicado.'],
  ['Servidores y sincronía', Check, 'Guardar Servidor', 'ServerManagerView', 'Guarda el servidor nuevo o editado.'],
  ['Servidores y sincronía', Plus, 'Añadir Canal', 'ServerManagerView', 'Añade un canal al servidor seleccionado.'],
  ['Servidores y sincronía', X, 'Descartar', 'ServerManagerView', 'Cierra el formulario sin guardar.'],
  ['Servidores y sincronía', Check, 'Guardar Canal', 'ServerManagerView', 'Confirma el canal nuevo o editado.'],
  ['Servidores y sincronía', Network, 'Test Ping', 'ServerManagerView', 'Prueba el webhook del canal.', 'Muestra «Probando...» mientras dura.'],
  ['Servidores y sincronía', Trash2, 'Eliminar este Servidor', 'ServerManagerView', 'Quita el servidor seleccionado.'],
  ['Servidores y sincronía', Trash2, 'Eliminar canal', 'ServerManagerView', 'Quita el canal seleccionado.'],
  ['Servidores y sincronía', CircleHelp, '429', 'ServerManagerView / salud', 'Abre el panel de salud de canales y avisos de saturación.'],
  ['Servidores y sincronía', Network, 'Ir a servidores y canales', 'ChannelHealthView', 'Vuelve al gestor cuando no hay canales configurados.'],
  ['Servidores y sincronía', RotateCcw, 'Reverificar afectados', 'ChannelHealthView', 'Vuelve a probar solo los canales con avisos.'],
  ['Servidores y sincronía', Network, 'Todos (n)', 'ChannelHealthView', 'Muestra todos los canales y su contador.'],
  ['Servidores y sincronía', Check, 'Operativos (n)', 'ChannelHealthView', 'Filtra solo los canales que funcionan.'],
  ['Servidores y sincronía', CircleHelp, 'Advertencias (n)', 'ChannelHealthView', 'Filtra canales con avisos 429 u otros problemas.'],
  ['Servidores y sincronía', Clock, 'Sin probar (n)', 'ChannelHealthView', 'Filtra canales que aún no se han verificado.'],
  ['Servidores y sincronía', Network, 'Verificar Todos los Canales', 'ChannelHealthView', 'Prueba todos los canales a la vez.', 'Muestra «Verificando (n activos)...».'],
  ['Servidores y sincronía', X, 'Limpiar filtros', 'ChannelHealthView', 'Quita los filtros de salud y búsqueda.'],
  ['Servidores y sincronía', RotateCcw, 'Limpiar aviso', 'ChannelHealthView', 'Reinicia el contador 429 tras resolver la saturación.'],
  ['Servidores y sincronía', Network, 'Verificar', 'ChannelHealthView', 'Prueba un canal concreto.', 'Muestra «Probando...» mientras dura.'],
  ['Servidores y sincronía', Search, 'Filtrar canal...', 'ChannelHealthView', 'Busca un canal por nombre dentro de la salud.'],
  ['Servidores y sincronía', Database, 'Servidores', 'StorageView', 'Pestaña con el detalle de espacio por servidor.'],
  ['Servidores y sincronía', Database, 'Repartición', 'StorageView', 'Pestaña con la estrategia de reparto de partes.'],
  ['Servidores y sincronía', Database, 'Estadísticas', 'StorageView', 'Pestaña con métricas globales de almacenamiento.'],
  ['Servidores y sincronía', Database, 'Repartir por turnos', 'StrategyView', 'Distribuye las partes por servidor de forma rotativa.'],
  ['Servidores y sincronía', Database, 'Por tipo de archivo', 'StrategyView', 'Elige servidor según el tipo de archivo.'],
  ['Servidores y sincronía', Database, 'Copia doble (seguro)', 'StrategyView', 'Guarda cada parte en dos servidores para más seguridad.'],
  ['Servidores y sincronía', Database, 'Simple (un solo servidor)', 'StrategyView', 'Usa un único servidor; es la opción predeterminada.'],
  ['Servidores y sincronía', Settings, 'Tamaño de cada parte', 'StrategyView', 'Ajusta el tamaño de parte entre 4 y 24 MB.'],
  ['Servidores y sincronía', Network, 'Servidor Primario de Destino', 'StrategyView', 'Elige el servidor preferido para las nuevas subidas.'],
  ['Servidores y sincronía', CloudUpload, 'Subir archivos', 'AnalyticsView', 'Abre el diálogo de subida desde las estadísticas.'],
  ['Servidores y sincronía', FolderSync, 'Ver copias', 'AnalyticsView', 'Salta a la vista de copias de seguridad.'],
  ['Servidores y sincronía', Clock, 'Ver recientes', 'AnalyticsView', 'Abre la vista de archivos recientes.'],
  ['Servidores y sincronía', Star, 'Ver destacados', 'AnalyticsView', 'Abre la vista de destacados.'],
  ['Servidores y sincronía', Trash2, 'Ver papelera', 'AnalyticsView', 'Abre la papelera.'],
  ['Servidores y sincronía', FileText, 'Ver documentos', 'AnalyticsView', 'Abre Mi unidad con el filtro de documentos aplicado.'],

  ['Conexión', Network, '1 · Conectar un canal', 'Pantalla de conexión', 'Pestaña para pegar un webhook y crear la unidad.'],
  ['Conexión', RotateCcw, '2 · Recuperar mi unidad', 'Pantalla de conexión', 'Pestaña para restaurar desde el ID del índice maestro.'],
  ['Conexión', Network, 'URL del webhook de Discord', 'Pantalla de conexión', 'Campo donde pegas la URL del webhook para empezar.'],
  ['Conexión', Pencil, 'Nombre del Servidor (Opcional)', 'Pantalla de conexión', 'Etiqueta libre para reconocer el servidor.'],
  ['Conexión', Settings, 'ID o enlace de recuperación', 'Pantalla de conexión', 'Campo con el ID o enlace del mensaje índice.'],
  ['Conexión', Network, 'Copiar ID', 'Pantalla de conexión', 'Copia el ID del índice al portapapeles.', 'Muestra «Copiado» al terminar.'],
  ['Conexión', HardDrive, 'Entrar a mi unidad', 'Pantalla de conexión', 'Entra con la sesión guardada en este navegador.'],
  ['Conexión', CloudUpload, 'Conectar y crear copia', 'Pantalla de conexión', 'Conecta el webhook y guarda una copia inicial.', 'Muestra «Conectando...» mientras dura.'],
  ['Conexión', RotateCcw, 'Recuperar mi unidad', 'Pantalla de conexión', 'Restaura la biblioteca desde el índice de Discord.', 'Muestra «Recuperando...» mientras dura.'],
  ['Conexión', Play, 'Probar sin conectar (modo demo)', 'Pantalla de conexión', 'Entra en un modo de prueba sin webhook real.'],
  ['Conexión', HardDrive, 'Gratuito · hasta 25 MB por parte', 'Pantalla de conexión', 'Tamaño de parte para cuentas gratuitas de Discord.'],
  ['Conexión', HardDrive, 'Boost 1 · hasta 50 MB', 'Pantalla de conexión', 'Tamaño de parte para servidores con Boost Nivel 1.'],
  ['Conexión', HardDrive, 'Boost 2 · hasta 100 MB', 'Pantalla de conexión', 'Tamaño de parte para servidores con Boost Nivel 2.'],
  ['Conexión', HardDrive, 'Boost 3 · hasta 500 MB', 'Pantalla de conexión', 'Tamaño de parte para servidores con Boost Nivel 3.'],
  ['Conexión', CircleHelp, 'Primera vez: 4 pasos para crear tu webhook', 'Pantalla de conexión', 'Despliega las instrucciones para crear un webhook en Discord.'],

  ['Bandeja del sistema', Monitor, 'Estado y consumo', 'Icono de Astra en la bandeja', 'Abre un panel flotante con CPU, memoria, tiempo activo e impacto de dejarlo encendido.'],
  ['Bandeja del sistema', HardDrive, 'Abrir Astra Drive', 'Icono de Astra en la bandeja', 'Muestra la ventana principal; si estaba cerrada, la recrea sin perder la sesión.'],
  ['Bandeja del sistema', X, 'Salir de Astra Drive', 'Icono de Astra en la bandeja', 'Cierra el servidor local y detiene las copias programadas.'],
];

const BUTTON_CATALOG: ButtonEntry[] = RAW_BUTTONS.map(
  ([cat, Icon, label, where, does, tip], i) => ({
    id: `btn-${i}`,
    cat,
    Icon,
    label,
    where,
    does,
    tip,
  })
);

const LEARNED_BUTTONS_KEY = 'astra_tutorial_learned_v1';

const ButtonCatalog: React.FC = () => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<ButtonCategory | 'Todas'>('Todas');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [learned, setLearned] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem(LEARNED_BUTTONS_KEY);
      return new Set<string>(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      return new Set<string>();
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(LEARNED_BUTTONS_KEY, JSON.stringify([...learned]));
    } catch {
      // Modo privado o cuota agotada: el progreso simplemente no se guarda.
    }
  }, [learned]);

  const visible = BUTTON_CATALOG.filter(button => {
    if (category !== 'Todas' && button.cat !== category) return false;
    if (!query.trim()) return true;
    const haystack = `${button.label} ${button.where} ${button.does} ${button.tip || ''}`.toLowerCase();
    return haystack.includes(query.trim().toLowerCase());
  });

  const toggleLearned = (id: string) => {
    setLearned(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const percent = Math.round((learned.size / BUTTON_CATALOG.length) * 100);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-indigo-900/50 bg-indigo-950/20 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-indigo-300">Tutorial interactivo</p>
            <p className="mt-1 text-sm text-neutral-300">
              Pulsa cualquier tarjeta para ver para qué sirve y márcala cuando la hayas probado.
            </p>
          </div>
          <div className="w-full max-w-xs">
            <div className="mb-1 flex justify-between text-[11px] text-neutral-400">
              <span>Progreso</span>
              <span className="font-mono text-indigo-300">{learned.size}/{BUTTON_CATALOG.length} · {percent}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-neutral-800">
              <div
                className="h-full rounded-full bg-indigo-500 transition-all duration-300"
                style={{ width: `${percent}%` }}
              />
            </div>
          </div>
        </div>

        <div className="relative mt-4">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500" />
          <input
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="Buscar un botón, acción o pantalla…"
            aria-label="Buscar controles en la guía"
            className="w-full rounded-xl border border-neutral-700 bg-neutral-950 py-2.5 pl-10 pr-3 text-sm text-neutral-100 placeholder-neutral-500 focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Categorías de controles">
          {(['Todas', ...BUTTON_CATEGORIES] as const).map(item => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={category === item}
              onClick={() => setCategory(item)}
              className={`astra-pressable rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                category === item
                  ? 'bg-indigo-600 text-white'
                  : 'border border-neutral-700 bg-neutral-900 text-neutral-400 hover:text-white'
              }`}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      <p className="text-[11px] text-neutral-500">
        Mostrando {visible.length} de {BUTTON_CATALOG.length} controles.
      </p>

      <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
        {visible.map(button => {
          const isOpen = expanded === button.id;
          const isLearned = learned.has(button.id);
          return (
            <div
              key={button.id}
              className={`rounded-xl border bg-neutral-950/60 transition-colors ${
                isOpen ? 'border-indigo-500/60' : 'border-neutral-800 hover:border-neutral-700'
              }`}
            >
              <button
                type="button"
                onClick={() => setExpanded(isOpen ? null : button.id)}
                aria-expanded={isOpen}
                className="flex w-full items-center gap-3 px-3.5 py-3 text-left"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-indigo-800/40 bg-indigo-950/50 text-indigo-300">
                  <button.Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-xs font-semibold text-neutral-100">{button.label}</span>
                    {isLearned && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />}
                  </span>
                  <span className="mt-0.5 block truncate text-[10px] text-neutral-500">
                    {button.cat} · {button.where}
                  </span>
                </span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-neutral-500 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                />
              </button>

              {isOpen && (
                <div className="astra-view-enter space-y-2 border-t border-neutral-800 px-3.5 py-3 text-xs leading-relaxed text-neutral-300">
                  <p>
                    <span className="font-semibold text-indigo-300">Para qué sirve: </span>
                    {button.does}
                  </p>
                  {button.tip && (
                    <p className="rounded-lg border border-amber-800/40 bg-amber-950/20 px-2.5 py-2 text-[11px] text-amber-200">
                      <Lightbulb className="mr-1 inline h-3.5 w-3.5" />
                      {button.tip}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => toggleLearned(button.id)}
                    className={`astra-pressable inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                      isLearned
                        ? 'bg-emerald-600/20 text-emerald-300'
                        : 'border border-neutral-700 text-neutral-300 hover:bg-neutral-800'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" />
                    {isLearned ? 'Ya lo probé' : 'Marcar como probado'}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

const TOUR_STEPS: Array<{ title: string; intro: string; labels: string[]; tip: string }> = [
  {
    title: '1. Entrar y orientarse',
    intro: 'Reconoce la cabecera y el menú lateral antes de tocar nada.',
    labels: ['Inicio / logo', 'Ir a una sección', 'Abrir o cerrar menú', 'Cambiar entre modo claro y oscuro'],
    tip: 'En móvil, casi toda la navegación vive en el selector «Ir a una sección».',
  },
  {
    title: '2. Subir tu primer archivo',
    intro: 'Sube, arrastra o crea contenido directamente desde la barra.',
    labels: ['Subir', 'Nuevo', 'Crear documento de texto', 'Crear hoja de cálculo', 'Crear carpeta'],
    tip: 'Los archivos grandes se dividen en partes; verás el número de partes en la fila.',
  },
  {
    title: '3. Encontrar y ordenar',
    intro: 'Busca por nombre, filtra por tipo y elige cómo ver los resultados.',
    labels: ['Buscar archivos', 'Limpiar búsqueda', 'Filtros de categoría', 'Ordenar por', 'Cambiar vista'],
    tip: 'El atajo «/» enfoca la búsqueda y «Esc» la limpia.',
  },
  {
    title: '4. Trabajar con un archivo',
    intro: 'Las acciones principales están en la fila y en el menú de tres puntos.',
    labels: ['Previsualizar', 'Destacar / quitar destacado', 'Compartir', 'Mover a carpeta', 'Descargar', 'Mover a papelera'],
    tip: 'Borrar normal va a la papelera; «Eliminar definitivamente» solo existe allí.',
  },
  {
    title: '5. Selección múltiple',
    intro: 'Marca varias casillas y aplica una sola acción a todo el grupo.',
    labels: ['Seleccionar archivo', 'Restaurar seleccionados', 'Mover a papelera (seleccionados)', 'Eliminar definitivamente seleccionados'],
    tip: 'Pulsar la casilla nunca abre la vista previa.',
  },
  {
    title: '6. Papelera y recuperación',
    intro: 'La papelera es una zona de espera, no un borrado definitivo.',
    labels: ['Restaurar', 'Eliminar definitivamente', 'Vaciar papelera', 'Recuperar desde índice'],
    tip: 'Los elementos se purgan solos a los 30 días.',
  },
  {
    title: '7. Copias de seguridad',
    intro: 'Las copias tienen su propio explorador y no se mezclan con tu unidad.',
    labels: ['Copias de seguridad', 'Explorador de copias', 'Copias programadas', 'Añadir carpeta', 'Copiar esta carpeta', 'Guardar como automática'],
    tip: 'Puedes conservar varias versiones y restaurar cualquiera desde el historial.',
  },
  {
    title: '8. Compartir sin exponer secretos',
    intro: 'Genera enlaces y QR que solo contienen el identificador público.',
    labels: ['Compartir', 'Estado de copia / índice maestro'],
    tip: 'Nunca compartas la URL del webhook: da control total de tus canales.',
  },
  {
    title: '9. Multimedia',
    intro: 'Reproduce sin abandonar el explorador y controla la reproducción.',
    labels: ['Reproductor flotante', 'Reproducir / pausar', 'Avanzar 10 s', 'Velocidad', 'Imagen en imagen', 'Cerrar y detener reproducción'],
    tip: 'Espacio, ←/→, M y F también controlan el reproductor.',
  },
  {
    title: '10. Cuenta, Discord y Ajustes',
    intro: 'Configura canales, verifica webhooks y ajusta la apariencia.',
    labels: ['Mi cuenta', 'Verificar webhook', 'Copiar URL completa', 'Abrir ajustes', 'Tema de la interfaz', 'Cerrar sesión'],
    tip: 'Guarda el ID del índice maestro: es tu salvavidas si pierdes el equipo.',
  },
  {
    title: '11. Modales, enlaces y edición',
    intro: 'Comparte con caducidad, revoca enlaces y edita documentos sin salir de la app.',
    labels: ['Compartir', 'Generar enlace y QR', 'Revocar', 'Editar archivo', 'Guardar', 'Cerrar vista previa'],
    tip: 'El enlace y el QR solo contienen /s/:id; los webhooks nunca salen de la app.',
  },
  {
    title: '12. Servidores, estado y recuperación',
    intro: 'Mantén sanos tus canales y sabe recuperar la unidad desde el índice maestro.',
    labels: ['Servidores y canales', 'Verificar Todos los Canales', 'Guardar catálogo en Discord', 'Recuperar con otro ID', 'Conectar y crear copia', 'Probar sin conectar (modo demo)'],
    tip: 'Publica el catálogo en Discord después de cambios importantes; es tu copia de seguridad maestra.',
  },
];

const GuidedTour: React.FC = () => {
  const [step, setStep] = useState(0);
  const current = TOUR_STEPS[step];
  const related = current.labels
    .map(label => BUTTON_CATALOG.find(button => button.label === label))
    .filter((button): button is ButtonEntry => Boolean(button));

  return (
    <div className="rounded-2xl border border-emerald-900/40 bg-emerald-950/10 p-4 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-300">Recorrido paso a paso</p>
          <p className="mt-1 text-xs text-neutral-400">Paso {step + 1} de {TOUR_STEPS.length}</p>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setStep(value => Math.max(0, value - 1))}
            disabled={step === 0}
            className="astra-pressable rounded-lg border border-neutral-700 px-3 py-1.5 text-xs text-neutral-300 disabled:opacity-40"
          >
            Anterior
          </button>
          <button
            type="button"
            onClick={() => setStep(value => Math.min(TOUR_STEPS.length - 1, value + 1))}
            disabled={step === TOUR_STEPS.length - 1}
            className="astra-pressable rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40 hover:bg-emerald-500"
          >
            Siguiente
          </button>
        </div>
      </div>

      <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-neutral-800">
        <div
          className="h-full rounded-full bg-emerald-400 transition-all duration-300"
          style={{ width: `${((step + 1) / TOUR_STEPS.length) * 100}%` }}
        />
      </div>

      <div key={current.title} className="astra-view-enter mt-5">
        <h3 className="text-xl font-bold text-white sm:text-2xl">{current.title}</h3>
        <p className="mt-1.5 text-sm text-neutral-300">{current.intro}</p>

        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {related.map(button => (
            <div key={button.id} className="flex gap-2.5 rounded-lg border border-neutral-800 bg-neutral-950/60 px-3 py-2.5">
              <button.Icon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-neutral-100">{button.label}</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-neutral-400">{button.does}</p>
              </div>
            </div>
          ))}
        </div>

        <p className="mt-4 rounded-lg border border-amber-800/40 bg-amber-950/20 px-3 py-2.5 text-xs text-amber-200">
          <Lightbulb className="mr-1.5 inline h-3.5 w-3.5" />
          {current.tip}
        </p>
      </div>
    </div>
  );
};

export const TutorialPage: React.FC = () => {
  const { isTutorialOpen, setIsTutorialOpen, setIsHelpModalOpen, setIsUploadModalOpen } = useDisbox();
  const [activeSection, setActiveSection] = useState<SectionId>('inicio');
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!isTutorialOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsTutorialOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isTutorialOpen, setIsTutorialOpen]);

  useEffect(() => {
    if (!isTutorialOpen || !mainRef.current) return;
    const observer = new IntersectionObserver(
      entries => {
        const visible = entries
          .filter(entry => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible) setActiveSection(visible.target.id.replace('tutorial-', '') as SectionId);
      },
      { root: mainRef.current, rootMargin: '-8% 0px -68% 0px', threshold: [0, 0.1, 0.5, 1] }
    );
    SECTIONS.forEach(({ id }) => {
      const node = document.getElementById(`tutorial-${id}`);
      if (node) observer.observe(node);
    });
    return () => observer.disconnect();
  }, [isTutorialOpen]);

  if (!isTutorialOpen) return null;

  const goTo = (id: SectionId) => {
    setActiveSection(id);
    document.getElementById(`tutorial-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const groups = Array.from(new Set(SECTIONS.map(section => section.group)));
  const close = () => setIsTutorialOpen(false);

  return (
    <div className="fixed inset-0 z-[70] flex overflow-hidden bg-neutral-950 text-neutral-200">
      <aside className="hidden w-72 shrink-0 flex-col border-r border-neutral-800 bg-neutral-900/80 lg:flex">
        <div className="border-b border-neutral-800 p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-950/60 text-indigo-300">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-white">Guía de Astra Drive</p>
              <p className="text-[11px] text-neutral-500">Todo lo que hay que saber</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto p-3" aria-label="Índice de la guía">
          {groups.map(group => (
            <div key={group}>
              <p className="mb-1 px-2 text-[10px] font-bold uppercase tracking-[0.2em] text-neutral-600">
                {group}
              </p>
              {SECTIONS.filter(section => section.group === group).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  onClick={() => goTo(id)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                    activeSection === id
                      ? 'bg-indigo-600/20 font-semibold text-white'
                      : 'text-neutral-400 hover:bg-neutral-800/70 hover:text-neutral-200'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className="border-t border-neutral-800 p-3">
          <button
            onClick={close}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-neutral-700 px-3 py-2 text-xs font-medium text-neutral-300 transition-colors hover:bg-neutral-800 hover:text-white"
          >
            <X className="h-4 w-4" /> Cerrar guía
          </button>
        </div>
      </aside>

      <main ref={mainRef} className="relative min-w-0 flex-1 overflow-y-auto">
        <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-neutral-800 bg-neutral-950/90 px-4 py-3 backdrop-blur-md sm:px-6">
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-white">Guía completa · Astra Drive</p>
            <p className="truncate text-[11px] text-neutral-500">
              {SECTIONS.findIndex(s => s.id === activeSection) + 1} de {SECTIONS.length} secciones
            </p>
          </div>
          <select
            value={activeSection}
            onChange={e => goTo(e.target.value as SectionId)}
            className="rounded-lg border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-xs text-neutral-200 lg:hidden"
            aria-label="Ir a una sección de la guía"
          >
            {SECTIONS.map(section => (
              <option key={section.id} value={section.id}>
                {section.label}
              </option>
            ))}
          </select>
          <button
            onClick={close}
            className="rounded-lg p-2 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-white"
            aria-label="Cerrar guía"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
          <div className="overflow-hidden rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-indigo-950/70 via-neutral-900 to-neutral-900 p-6 sm:p-9">
            <div className="mb-4 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-indigo-300">
              <BookOpen className="h-4 w-4" /> Manual de uso
            </div>
            <h1 className="max-w-3xl text-3xl font-black leading-tight text-white sm:text-4xl">
              Tu unidad Drive gratuita, montada sobre webhooks de Discord.
            </h1>
            <p className="mt-4 max-w-3xl text-sm leading-relaxed text-neutral-300 sm:text-base">
              Esta guía cubre desde el primer clic hasta los detalles avanzados: cómo se guardan los
              archivos, cómo se organizan, cómo se comparten, qué límites tiene Discord y cómo
              resolver los problemas habituales. No necesitas sabérte nada de antemano.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              <button
                onClick={() => goTo('inicio')}
                className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-indigo-500"
              >
                Empezar por el principio <ArrowRight className="h-4 w-4" />
              </button>
              <button
                onClick={() => {
                  close();
                  setIsUploadModalOpen(true);
                }}
                className="flex items-center gap-2 rounded-lg border border-neutral-700 px-4 py-2 text-xs font-semibold text-neutral-200 transition-colors hover:bg-neutral-800"
              >
                <CloudUpload className="h-4 w-4" /> Subir un archivo
              </button>
              <button
                onClick={() => goTo('botones')}
                className="flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-emerald-500"
              >
                <MousePointerClick className="h-4 w-4" /> Catálogo de botones
              </button>
              <button
                onClick={() => {
                  close();
                  startAppTour();
                }}
                className="flex items-center gap-2 rounded-lg border border-cyan-500/50 bg-cyan-500/10 px-4 py-2 text-xs font-bold text-cyan-200 transition-colors hover:bg-cyan-500/20"
              >
                <Play className="h-4 w-4" /> Visita guiada por la app
              </button>
              <button
                onClick={() => {
                  close();
                  setIsHelpModalOpen(true);
                }}
                className="rounded-lg border border-neutral-700 px-4 py-2 text-xs font-semibold text-neutral-300 transition-colors hover:bg-neutral-800"
              >
                Ver guía rápida
              </button>
            </div>
          </div>

          <Section
            id="inicio"
            index={1}
            Icon={BookOpen}
            title="Empieza aquí: qué es y qué no es Astra Drive"
            lead="Es una unidad tipo Google Drive que funciona en el navegador y guarda los bytes en canales de Discord mediante webhooks. Es gratis dentro de los límites reales del plan gratuito de Discord."
          >
            <H3>Los tres pasos básicos</H3>
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                {
                  n: 1,
                  title: 'Conecta un canal',
                  text: 'Pega un webhook o recupera tu unidad desde el índice guardado en Discord.',
                },
                {
                  n: 2,
                  title: 'Sube o crea',
                  text: 'Arrastra archivos o usa Nuevo para documentos, hojas y carpetas.',
                },
                {
                  n: 3,
                  title: 'Encuentra y comparte',
                  text: 'Busca, filtra, cambia de vista y genera enlaces o QR con caducidad.',
                },
              ].map(step => (
                <div key={step.n} className="rounded-xl border border-neutral-800 bg-neutral-950/50 p-4">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                    {step.n}
                  </span>
                  <h4 className="mt-3 text-sm font-bold text-neutral-100">{step.title}</h4>
                  <p className="mt-1 text-xs leading-relaxed text-neutral-400">{step.text}</p>
                </div>
              ))}
            </div>

            <H3>Vocabulario que aparece en la app</H3>
            <MiniGrid
              items={[
                {
                  Icon: Network,
                  title: 'Parte',
                  text: 'Cada fragmento de un archivo. Antes se decía «chunk» o «partición». Verás cuántas tiene cada archivo.',
                },
                {
                  Icon: Share2,
                  title: 'Webhook',
                  text: 'La URL que permite escribir en un canal de Discord. Es la llave de tu almacenamiento: no la compartas.',
                },
                {
                  Icon: Database,
                  title: 'Índice / catálogo',
                  text: 'La lista de archivos, carpetas y partes. Se guarda en esta app y se puede copiar a Discord.',
                },
                {
                  Icon: Share2,
                  title: 'Manifiesto',
                  text: 'Datos internos de un enlace compartido. Solo vive en el servidor de Astra; el QR no lo contiene.',
                },
                {
                  Icon: Settings,
                  title: 'Token de creador',
                  text: 'Secreto local que sirve para revocar un enlace. Quien recibe el enlace no puede revocarlo.',
                },
                {
                  Icon: HardDrive,
                  title: 'Caché',
                  text: 'Copia local temporal de partes ya descargadas. Acelera fotos, vídeo y descargas.',
                },
              ]}
            />

            <Note tone="warn" title="No prometemos almacenamiento ilimitado">
              Discord gratis limita el tamaño de cada archivo subido (habitualmente 25 MB por
              mensaje, sujeto a cambios) y el número de mensajes/webhooks. Astra divide
              automáticamente para adaptarse, pero el espacio real es el que te de tu plan.
            </Note>
          </Section>

          <Section
            id="conectar"
            index={2}
            Icon={Network}
            title="Conectar Discord: webhooks y recuperación"
            lead="Todo se guarda como mensajes adjuntos en canales que tú eliges. No hace falta bot para empezar: un webhook con permiso de escritura basta."
          >
            <H3>Formas de empezar</H3>
            <Bullets
              items={[
                <>
                  <strong>1 · Conectar un canal:</strong> abre <em>Cuenta → Webhooks de Discord → Añadir webhook</em>, pega la URL y elige servidor y categoría.
                </>,
                <>
                  <strong>2 · Recuperar mi unidad:</strong> pega el ID o enlace del mensaje índice para reconstruir la biblioteca en otro dispositivo.
                </>,
                <>
                  Si dejaste <code className="rounded bg-neutral-800 px-1">VITE_ASTRA_WEBHOOK_URL</code> en <code className="rounded bg-neutral-800 px-1">.env.local</code>, el formulario aparece relleno.
                </>,
                <>
                  Puedes <strong>verificar</strong> cada webhook o todos a la vez, renombrar canales, copiar la URL enmascarada y quitar webhooks.
                </>,
              ]}
            />

            <H3>Buenas prácticas</H3>
            <Bullets
              items={[
                'Crea un canal exclusivo para Astra para no mezclar mensajes ajenos.',
                'Trata la URL del webhook como una contraseña: quien la tiene puede escribir en tu canal.',
                <>Tras cambiar <code>.env.local</code>, <code>server.ts</code> o <code>vite.config.ts</code>, reinicia el servidor.</>,
                <>Usa <strong>Guardar catálogo en Discord</strong> después de cambios importantes; la restauración reemplaza solo los datos locales, no borra Discord.</>,
              ]}
            />

            <Note tone="tip" title="Si el webhook falla">
              Comprueba que el canal sigue existiendo y que el webhook no se ha regenerado. Un webhook
              solo puede escribir: no lee mensajes antiguos ni borra archivos por sí solo.
            </Note>
          </Section>

          <Section
            id="cuenta"
            index={3}
            Icon={Users}
            title="Cuenta Astra: perfil, sincronía y servicios"
            lead="La cuenta es la misma que usan las apps Pato Maker del proyecto. Guarda perfil, webhooks y una copia del espacio de trabajo; los bytes siguen en Discord."
          >
            <MiniGrid
              items={[
                {
                  Icon: Users,
                  title: 'Perfil',
                  text: 'Nombre visible, alias, emoji de avatar y biografía. Editable desde la pantalla Cuenta.',
                },
                {
                  Icon: RotateCcw,
                  title: 'Sincronía',
                  text: 'Registro/login con correo + PIN o código DBX-XXXXXX. Al iniciar sesión se rellena la biblioteca sin sobrescribir cambios locales más recientes.',
                },
                {
                  Icon: Download,
                  title: 'Copias',
                  text: 'Exporta un JSON con el espacio de trabajo y restaura desde Astra o desde los mensajes de Discord.',
                },
                {
                  Icon: Network,
                  title: 'Espejos',
                  text: 'Las fichas de cuenta y las copias de Pato Maker se publican en canales configurados; Discord es una copia legible, no la autoridad.',
                },
                {
                  Icon: Settings,
                  title: 'Bot administrador',
                  text: 'Con ASTRA_ADMIN_EMAIL y DISCORD_BOT_TOKEN puedes crear webhooks desde Astra sin abrir Discord.',
                },
                {
                  Icon: Monitor,
                  title: 'Servicios conectados',
                  text: 'Pato Maker PRO (3001) y Next Gen (3002) validan aquí la cuenta y guardan su progreso en espacios separados.',
                },
              ]}
            />

            <Note tone="info" title="Cerrar sesión no borra tus archivos">
              Volver a la pantalla de conexión mantiene los datos locales. El botón de borrado de
              cuenta sí elimina la cuenta; úsalo solo cuando quieras empezar de cero.
            </Note>
          </Section>

          <Section
            id="subir"
            index={4}
            Icon={CloudUpload}
            title="Subir archivos: división automática"
            lead="Arrastra archivos a la app o pulsa Subir. Astra los comprime/cifra si procede, los parte según tu estrategia y guarda cada parte en Discord."
          >
            <Bullets
              items={[
                'La división es automática: elige el tamaño máximo por parte en Repartición.',
                'Cada parte lleva su hash SHA-256; al descargar se verifica antes de reconstruir el archivo.',
                'Si falta una parte, se intenta renovar su URL y volver a descargarla desde Discord.',
                'La caché evita descargar dos veces lo mismo; en las fotos se usa una miniatura en memoria.',
                <>Puedes ver el destino exacto de cada parte con <strong>Ver partes en Discord</strong> (clic derecho → Ver partes).</>,
              ]}
            />
            <H3>Qué hacer si una subida se interrumpe</H3>
            <p>
              Revisa los servidores activos, vuelve a subir el archivo y comprueba el panel de
              Almacenamiento. Los archivos que solo existen en caché local o sin webhook válido no se
              pueden compartir hasta que se suban de nuevo.
            </p>
            <H3>Copia de seguridad de una carpeta</H3>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <div className="rounded-xl border border-neutral-800 bg-neutral-950/50 p-3">
                <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-white">
                  <FolderSync className="h-4 w-4 text-cyan-400" /> Copiar carpeta
                </div>
                <p className="text-xs leading-relaxed text-neutral-400">
                  El botón junto a <strong>Subir</strong> abre el asistente. Elige la carpeta local,
                  el destino en Astra y el tamaño de parte; se crea la misma estructura de
                  subcarpetas.
                </p>
              </div>
              <div className="rounded-xl border border-neutral-800 bg-neutral-950/50 p-3">
                <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-white">
                  <RotateCcw className="h-4 w-4 text-emerald-400" /> Solo cambios
                </div>
                <p className="text-xs leading-relaxed text-neutral-400">
                  En cada pasada se suben solo archivos nuevos o modificados: se compara tamaño y
                  fecha y se confirma con SHA-256. La versión anterior se mueve a la papelera.
                </p>
              </div>
            </div>
            <Bullets
              items={[
                <><strong>Subir ahora</strong> hace una copia inmediata.</>,
                <>La nueva sección <strong>Copias de seguridad</strong> de la barra lateral programa cada cuánto se hace y muestra progreso, historial y estado.</>,
                <>Con la app de Electron puedes cerrar la ventana: sigue en los iconos ocultos y las copias continúan; el menú de la bandeja abre directamente la sección.</>,
                <><strong>Elegir carpeta (Electron)</strong> usa el diálogo nativo de Windows y recuerda la carpeta autorizada para futuras pasadas.</>,
                'En el navegador puedes usar el selector del sistema (Chrome/Edge) o el explorador de archivos.',
                'En Electron se pueden listar hasta 50.000 archivos; cada archivo admite hasta 512 MB y no hay límite de tamaño por carpeta.',
              ]}
            />
          </Section>

          <Section
            id="organizar"
            index={5}
            Icon={Folder}
            title="Organizar: carpetas, favoritos, búsqueda y papelera"
            lead="La barra lateral y la barra de herramientas reproducen la lógica de Drive: ubicación, etiquetas, fecha y estado."
          >
            <MiniGrid
              items={[
                {
                  Icon: FolderPlus,
                  title: 'Carpetas',
                  text: 'Crea con Nuevo o clic derecho. Puedes cambiar nombre y color y moverlas a otra carpeta.',
                },
                {
                  Icon: Star,
                  title: 'Destacados',
                  text: 'La estrella añade el archivo a Destacados. Quitar la estrella lo saca de la lista.',
                },
                {
                  Icon: Clock,
                  title: 'Recientes',
                  text: 'Ordena por último acceso, o por fecha de creación/actualización si aún no se ha abierto.',
                },
                {
                  Icon: Share2,
                  title: 'Compartidos',
                  text: 'Muestra los enlaces activos generados desde este navegador.',
                },
                {
                  Icon: Search,
                  title: 'Buscar y filtrar',
                  text: 'Busca por nombre o etiqueta, filtra por tipo y ordena por nombre, fecha, tamaño o partes.',
                },
                {
                  Icon: Trash2,
                  title: 'Papelera',
                  text: 'Borrar mueve a papelera; Restaurar devuelve el elemento. Solo Eliminar definitivamente o Vaciar papelera borran las partes de Discord.',
                },
              ]}
            />
            <Note tone="warn" title="La papelera se purga sola">
              Lo que permanece 30 días en la papelera se elimina definitivamente. Restaura lo que
              quieras conservar antes de ese tiempo.
            </Note>
          </Section>

          <Section
            id="vistas"
            index={6}
            Icon={LayoutGrid}
            title="Las 8 vistas: del icono gigante al panel de contenido"
            lead="Cambia de vista con el selector de la barra de herramientas o con clic derecho → Ver. La elección se guarda y se conserva al recargar."
          >
            <div className="overflow-x-auto rounded-xl border border-neutral-800">
              <table className="w-full min-w-[620px] text-left text-xs">
                <thead className="bg-neutral-950/60 text-[11px] uppercase tracking-wider text-neutral-500">
                  <tr>
                    <th className="px-3 py-2">Vista</th>
                    <th className="px-3 py-2">Para qué sirve</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-800">
                  {VIEW_OPTIONS.map(option => {
                    const Icon = option.Icon;
                    return (
                      <tr key={option.mode}>
                        <td className="px-3 py-2 font-medium text-neutral-200">
                          <span className="flex items-center gap-2">
                            <Icon className="h-4 w-4 text-indigo-400" /> {option.label}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-neutral-400">{option.description}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Bullets
              items={[
                'Las vistas de iconos muestran miniaturas reales de imágenes; si fallan, aparece el icono del tipo de archivo.',
                'Las vistas de iconos son de 4 tamaños: muy grande, grande, normal y pequeño.',
                'Lista y Detallado mantienen todas las columnas y se desplazan horizontalmente en pantallas estrechas.',
                'Mosaicos muestra tarjetas grandes con miniatura y metadatos.',
                'Contenido abre un panel de lectura o reproducción a la derecha; en archivos de texto muestra el contenido.',
                'En clic derecho, el submenú Ver marca con ✔ la vista activa y también tiene un acceso a esta guía.',
              ]}
            />
          </Section>

          <Section
            id="editores"
            index={7}
            Icon={FileText}
            title="Editores: documentos y hojas dentro de la app"
            lead="Puedes crear y editar archivos de texto y CSV sin salir de Astra. El resultado se guarda como un archivo más en Discord."
          >
            <MiniGrid
              items={[
                {
                  Icon: FileText,
                  title: 'Documento',
                  text: 'Archivos .md o .txt. Sirve para notas, listas y texto en Markdown.',
                },
                {
                  Icon: Table2,
                  title: 'Hoja de cálculo',
                  text: 'Archivos .csv con filas y columnas para datos simples.',
                },
                {
                  Icon: Pencil,
                  title: 'Guardar',
                  text: 'Al editar un archivo existente, la versión anterior se mueve a la papelera y se puede recuperar.',
                },
                {
                  Icon: Users,
                  title: 'Sin colaboración',
                  text: 'No es Google Docs: no hay edición simultánea ni comentarios en tiempo real.',
                },
              ]}
            />
            <p>
              Para abrir un archivo existente en el editor, usa clic derecho → <strong>Abrir en
              editor</strong>, o el botón <strong>Nuevo</strong> para crear uno desde cero.
            </p>
          </Section>

          <Section
            id="multimedia"
            index={8}
            Icon={Play}
            title="Reproductor de audio y vídeo"
            lead="Astra reconstruye el archivo desde sus partes y lo reproduce sin guardar una copia en tu disco."
          >
            <Bullets
              items={[
                'Haz clic en un audio o vídeo, o usa clic derecho → Previsualizar.',
                'Controles de posición, volumen, velocidad, pantalla completa e imagen en imagen.',
                'El botón Separar reproductor abre una ventanita que sigue sonando mientras navegas.',
                'Si el navegador no soporta el códec (por ejemplo MKV o AVI), usa Descargar.',
                'Si estás en la vista Contenido, también aparece un botón Reproducir para el archivo seleccionado.',
              ]}
            />
            <Note tone="tip" title="Si el vídeo se queda cargando">
              Comprueba que todos los webhooks siguen válidos. El reproductor necesita todas las
              partes y verifica sus hashes antes de reproducir.
            </Note>
          </Section>

          <Section
            id="compartir"
            index={9}
            Icon={Share2}
            title="Compartir con enlace o QR"
            lead="Genera un enlace corto (/s/:id) con caducidad. Quien lo abre ve una página de descarga, no los webhooks."
          >
            <H3>Qué puedes elegir</H3>
            <MiniGrid
              items={[
                {
                  Icon: Share2,
                  title: 'Ambos',
                  text: 'Muestra el enlace y el QR para que cada persona use lo que prefiera.',
                },
                {
                  Icon: Download,
                  title: 'Solo enlace',
                  text: 'Ideal para pegar en un chat o correo.',
                },
                {
                  Icon: Eye,
                  title: 'Solo QR',
                  text: 'Ideal para escanear desde otro dispositivo.',
                },
                {
                  Icon: Clock,
                  title: 'Caducidad',
                  text: '1 hora, 24 horas, 7 días o 30 días. Después el enlace deja de funcionar.',
                },
              ]}
            />

            <H3>Detalles importantes</H3>
            <Bullets
              items={[
                <>El manifiesto con las URLs de Discord se guarda solo en <code>.astra-data/shares.json</code> en tu servidor.</>,
                'Al crear el enlace se genera un token de creador en este navegador: solo con él se puede revocar.',
                'La página pública verifica cada parte con SHA-256 y ofrece Descargar archivo; no inicia la descarga automáticamente.',
                'Por defecto el QR usa la IP local (http://192.168.x.x:3000): funciona en el mismo WiFi si el puerto 3000 está permitido.',
                <>Para internet, define <code>ASTRA_PUBLIC_BASE_URL</code> en <code>.env.local</code> con tu túnel o dominio y reinicia.</>,
                'No se pueden compartir archivos que solo están en caché local o sin webhook válido: vuelve a subirlos.',
              ]}
            />
            <Note tone="warn" title="El servidor debe estar encendido">
              El enlace apunta a tu servidor de Astra. Si apagas el ordenador o el túnel, nadie podrá
              descargar aunque el enlace no haya caducado.
            </Note>
          </Section>

          <Section
            id="almacenamiento"
            index={10}
            Icon={Database}
            title="Almacenamiento: repartición, estadísticas y enlaces activos"
            lead="La pestaña Almacenamiento reúne servidores, estrategia de guardado y métricas de tu unidad."
          >
            <H3>Modos de repartición</H3>
            <MiniGrid
              items={[
                {
                  Icon: HardDrive,
                  title: 'Simple (un solo servidor)',
                  text: 'Predeterminado. Todas las partes van al servidor elegido. Es lo más fácil de mantener.',
                },
                {
                  Icon: Network,
                  title: 'Rotación',
                  text: 'Reparte las partes entre varios servidores disponibles.',
                },
                {
                  Icon: Database,
                  title: 'Por categoría',
                  text: 'Dirige cada tipo de archivo a un servidor según su categoría.',
                },
                {
                  Icon: RotateCcw,
                  title: 'Espejo / redundancia',
                  text: 'Guarda copias extra para aguantar fallos de un servidor.',
                },
              ]}
            />
            <p>
              Cambiar la estrategia solo afecta a futuras subidas. El panel muestra espacio usado,
              archivos y carpetas activos, favoritos, recientes, distribución por servidor, tipos de
              archivo, enlaces activos y coste $0.
            </p>
            <Note tone="info" title="Los enlaces activos se comprueban">
              El panel consulta el servidor para saber qué enlaces siguen vigentes. Los caducados o
              revocados desaparecen de la lista.
            </Note>
          </Section>

          <Section
            id="interfaz"
            index={11}
            Icon={Palette}
            title="Tema, colores y pantallas pequeñas"
            lead="La interfaz se adapta desde móvil hasta pantallas muy anchas sin perder acciones importantes."
          >
            <MiniGrid
              items={[
                {
                  Icon: Moon,
                  title: 'Oscuro',
                  text: 'Tema predeterminado. Cómodo para sesiones largas.',
                },
                {
                  Icon: Sun,
                  title: 'Claro',
                  text: 'El botón luna/sol de la cabecera alterna entre claro y oscuro.',
                },
                {
                  Icon: Monitor,
                  title: 'Sistema',
                  text: 'En Ajustes → Modo de color puedes seguir la preferencia del navegador.',
                },
                {
                  Icon: Palette,
                  title: 'Paletas',
                  text: 'Discord Classic, Midnight, Nano Banana y Emerald Matrix. Funcionan en ambos modos.',
                },
              ]}
            />
            <H3>Breakpoints y solapes</H3>
            <Bullets
              items={[
                'Por debajo de 1024 px la cabecera se compacta y la barra lateral se abre con el botón de menú.',
                'El selector de servidor aparece desde 1280 px; el nombre de cuenta y el estado de copia desde 1536 px.',
                'El resumen de uso se muestra desde 1700 px para evitar solapes en pantallas medianas.',
                'Las vistas Lista y Detallado tienen desplazamiento horizontal para no recortar columnas.',
                'El menú de clic derecho se coloca cerca del cursor y se ajusta al borde de la pantalla.',
              ]}
            />
            <Note tone="info" title="Sin parpadeo al cargar">
              El modo de color se aplica con un script antes de que cargue la interfaz, guardado en
              <code> disbox_settings_v2</code>.
            </Note>
          </Section>

          <Section
            id="seguridad"
            index={12}
            Icon={Settings}
            title="Seguridad, privacidad y límites reales"
            lead="Saber dónde están los datos evita sorpresas. Astra es gratuito, pero no sustituye a un proveedor de confianza ilimitado."
          >
            <Bullets
              items={[
                'El cifrado se hace en el cliente y cada parte se verifica con SHA-256 al reconstruir.',
                'Los webhooks permiten escribir en tu canal; nadie debería verlos ni copiarlos.',
                'El índice puede estar en este navegador, en tu cuenta Astra y en los mensajes de Discord; son copias, no fuentes distintas de verdad.',
                'Los enlaces compartidos exponen solo el archivo y su caducidad, nunca los webhooks ni el manifiesto.',
                'Discord puede limitar tamaño por parte, número de mensajes y estabilidad del servicio. Conserva copias importantes en otro lugar.',
                'Borrar el almacenamiento local del navegador borra la vista local; conserva el ID del índice o la cuenta Astra para recuperarla.',
              ]}
            />
            <Note tone="warn" title="No compartas tu webhook">
              Es una URL secreta: cualquiera con ella puede publicar en tu canal. Si se filtra,
              regenera el webhook en Discord y actualízalo en Astra.
            </Note>
          </Section>

          <Section
            id="atajos"
            index={13}
            Icon={Keyboard}
            title="Atajos y menú de clic derecho"
            lead="Trabaja más rápido sin memorizar comandos raros."
          >
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                { key: '/', text: 'Ir a la búsqueda y seleccionar el texto' },
                { key: '?', text: 'Abrir la guía rápida' },
                { key: 'g', text: 'Abrir esta guía completa' },
                { key: 'Esc', text: 'Cerrar menús o limpiar la búsqueda' },
                { key: 'Arrastrar', text: 'Subir archivos desde el escritorio' },
                { key: 'Clic derecho', text: 'Abrir el menú propio de Astra' },
              ].map(item => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-3 rounded-lg bg-neutral-950/60 px-3 py-2"
                >
                  <span className="text-xs text-neutral-300">{item.text}</span>
                  <Kbd>{item.key}</Kbd>
                </div>
              ))}
            </div>

            <H3>Qué aparece al clic derecho</H3>
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                {
                  Icon: FileText,
                  title: 'Sobre un archivo',
                  text: 'Ver, previsualizar, descargar, compartir, abrir en editor, destacar, ver partes, mover y papelera.',
                },
                {
                  Icon: Folder,
                  title: 'Sobre una carpeta',
                  text: 'Ver, abrir, cambiar nombre y color, y mover a papelera. En la papelera: restaurar y borrar.',
                },
                {
                  Icon: LayoutGrid,
                  title: 'En el área vacía',
                  text: 'Ver, nuevo documento, nueva hoja, nueva carpeta y subir archivos. En papelera, vaciar papelera.',
                },
              ].map(item => (
                <div key={item.title} className="rounded-xl border border-neutral-800 bg-neutral-950/50 p-3.5">
                  <item.Icon className="mb-2 h-4 w-4 text-indigo-400" />
                  <h4 className="text-xs font-bold text-neutral-100">{item.title}</h4>
                  <p className="mt-1 text-xs leading-relaxed text-neutral-400">{item.text}</p>
                </div>
              ))}
            </div>
            <p>
              El submenú <strong>Ver</strong> contiene las ocho vistas y marca la activa. El menú no
              interrumpe copiar/pegar en campos de texto y el sidebar conserva su propio menú.
            </p>
          </Section>

          <Section
            id="problemas"
            index={14}
            Icon={CircleHelp}
            title="Solución de problemas"
            lead="Síntomas frecuentes y qué hacer en cada caso, sin necesidad de abrir herramientas de desarrollo."
          >
            <div className="overflow-x-auto rounded-xl border border-neutral-800">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="bg-neutral-950/60 text-[11px] uppercase tracking-wider text-neutral-500">
                  <tr>
                    <th className="px-3 py-2">Síntoma</th>
                    <th className="px-3 py-2">Solución</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-800">
                  {[
                    [
                      '“No hay servidores configurados con canales de almacenamiento.”',
                      'Añade y verifica al menos un webhook en Cuenta → Webhooks de Discord.',
                    ],
                    [
                      '“Este archivo tiene partes locales o sin webhook válido.”',
                      'Vuelve a subir el archivo para que sus partes estén en Discord antes de compartirlo.',
                    ],
                    [
                      'Security Error: no se puede cargar file:///',
                      'Abre siempre http://localhost:3000. No abras la app como archivo local ni mixing 127.0.0.1 con localhost en el mismo iframe.',
                    ],
                    [
                      'La cabecera se solapa a 1320 px',
                      'Usa la versión actual: el selector de servidor se oculta hasta 1280 px y el resto de elementos se escalonan.',
                    ],
                    [
                      'El vídeo no suena o no se ve',
                      'Puede ser el códec. Prueba Descargar y ábrelo con reproductor del sistema.',
                    ],
                    [
                      'El enlace compartido no abre',
                      'Comprueba que el servidor de Astra está encendido, que la IP/túnel es correcta y que el enlace no ha caducado.',
                    ],
                    [
                      'La app no muestra cambios del servidor',
                      'Reinicia npm run dev tras editar server.ts o vite.config.ts y recarga la página.',
                    ],
                    [
                      'Desaparecieron archivos de la vista',
                      'Mira en Papelera: borrar no elimina de Discord. Si siguen sin aparecer, Restaurar desde Astra o desde el índice de Discord.',
                    ],
                  ].map(([symptom, solution]) => (
                    <tr key={symptom}>
                      <td className="px-3 py-2 font-medium text-neutral-200">{symptom}</td>
                      <td className="px-3 py-2 text-neutral-400">{solution}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <Section
            id="checklist"
            index={15}
            Icon={Check}
            title="Lista final: ya sabes usar Astra Drive"
            lead="Repasa esta lista la primera vez y tendrás controlada la unidad completa."
          >
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                'Tengo al menos un webhook verificado y un canal propio para Astra.',
                'He guardado el catálogo en Discord y sé dónde está el ID de recuperación.',
                'Sé subir archivos y ver en cuántas partes se dividen.',
                'Puedo copiar una carpeta local como copia de seguridad y mantenerla sincronizada.',
                'Puedo crear carpetas, documentos y hojas de cálculo.',
                'Sé cambiar entre las 8 vistas, incluida la de contenido.',
                'Uso clic derecho para las acciones rápidas y el submenú Ver.',
                'Sé destacar, buscar, filtrar y restaurar desde la papelera.',
                'Sé reproducir multimedia y separar el reproductor.',
                'Sé generar un enlace/QR con caducidad y revocarlo.',
                'Conozco los límites de Discord y mantengo copias de lo importante.',
              ].map((item, i) => (
                <div key={item} className="flex items-start gap-2.5 rounded-lg bg-neutral-950/50 px-3 py-2.5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  <span className="text-xs text-neutral-300">
                    <span className="mr-1 text-neutral-600">{i + 1}.</span> {item}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2 pt-2">
              <button
                onClick={close}
                className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-indigo-500"
              >
                Volver a mi unidad <ArrowRight className="h-4 w-4" />
              </button>
              <button
                onClick={() => goTo('inicio')}
                className="rounded-lg border border-neutral-700 px-4 py-2 text-xs font-semibold text-neutral-300 transition-colors hover:bg-neutral-800"
              >
                Volver arriba
              </button>
            </div>
          </Section>

          <Section
            id="botones"
            index={16}
            Icon={MousePointerClick}
            title="Todos los botones y para qué sirven"
            lead="Catálogo interactivo de los controles de la app. Busca por nombre, filtra por área, abre una tarjeta y márcala cuando la hayas probado. Tu progreso se guarda en este navegador."
          >
            <ButtonCatalog />
            <Note tone="info" title="Cómo usar este catálogo">
              No tienes que seguir el orden. Elige un área, abre la tarjeta de un control y compruébalo
              en la app; cuando sepas usarlo, pulsa «Marcar como probado». El recorrido guiado de la
              siguiente sección agrupa estos mismos controles en tareas concretas.
            </Note>
          </Section>

          <Section
            id="recorrido"
            index={17}
            Icon={Route}
            title="Recorrido guiado: doce pasos para dominar la app"
            lead="Una ruta más corta que el manual: doce pantallas con los botones que importan en cada momento y un consejo para cada etapa."
          >
            <GuidedTour />
          </Section>

          <div className="pb-10 text-center text-[11px] text-neutral-600">
            Astra Drive · guía completa · construida sobre webhooks de Discord
          </div>
        </div>
      </main>
    </div>
  );
};
