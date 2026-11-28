# Astra Drive

Almacenamiento en la nube sobre canales de Discord: divide archivos en partes y guarda el mensaje de recuperación en el canal. Los archivos se suben en claro; el estado «Cifrado» es solo metadatos, no cifrado de extremo a extremo. Antes se llamaba *Disbox Ultra*.

## Arrancar

```bash
npm install
# Copia .env.example a .env.local y rellena tus claves
npm run dev
```

`npm run dev` levanta Vite y el proxy de Discord (`server.ts`). También puedes `npm run build`, `npm run lint` y `npm run build:server`. `npm run preview` solo sirve el `dist` estático: no ofrece las rutas `/api`, así que la cuenta y los enlaces no funcionan con él.

### Interfaz

La app arranca vacía y empieza por **1 · Conectar un canal** o **2 · Recuperar mi unidad**. La cabecera tiene solo dos secciones: **Mi unidad** y **Almacenamiento** (reúne Servidores, Repartición y Estadísticas en un mismo lugar); **Cuenta** se abre con tu avatar/nombre, sin un botón duplicado. En toda la app se habla de **partes** (antes, «particiones» o «chunks»); «Guardar catálogo en Discord» crea la copia del índice y «Restaurar» reemplaza lo que hay en este dispositivo, sin borrar nada de Discord.

El icono de luna/sol de la cabecera cambia entre **modo oscuro** y **modo claro**. En **Ajustes → Modo de color** también puedes elegir **Sistema** para seguir la preferencia de tu navegador. La elección se guarda y se aplica antes de que cargue la interfaz. Las paletas (Discord Classic, Midnight, Nano Banana y Emerald Matrix) cambian los acentos y funcionan en ambos modos.

Para orientarse rápido, el botón **?** de la cabecera abre una **guía rápida** con los tres pasos básicos, atajos y consejos; desde ella se abre la **guía completa**, una página de 15 secciones con todo lo que hay que saber (webhooks, cuenta Astra, subidas, vistas, editores, multimedia, enlaces/QR, repartición, temas, seguridad, atajos y solución de problemas). También se abre con **g**, desde el selector móvil y desde clic derecho → Ver → Abrir guía completa. Pulsa **/** para buscar, **?** para la guía rápida, **g** para la guía completa y **Esc** para cerrar o limpiar la búsqueda. La unidad vacía indica dónde están **Subir** y **Nuevo**, sin repetir esos botones. **Nuevo** solo crea documentos, hojas y carpetas; para archivos se usa **Subir**.

En pantallas pequeñas **y medianas** (por ejemplo, 816 × 612) la cabecera se compacta hasta los 1023 px: logo, selector de sección y acciones esenciales. La barra lateral se abre como menú deslizable con el botón de la izquierda; la navegación completa de escritorio aparece desde 1024 px. Para evitar solapamientos en pantallas anchas, el selector de servidor se muestra desde 1280 px, el estado de copia y el nombre de cuenta desde 1536 px, y el resumen de uso desde 1700 px. Las vistas Lista y Detallado se desplazan horizontalmente para conservar todas las columnas, y el selector de Almacenamiento también se adapta a pantallas estrechas.

### Navegación tipo Drive

El modo de repartición predeterminado es **Simple (un solo servidor)**: todas las partes van al servidor elegido. Puedes cambiarlo en **Almacenamiento → Repartición**; la elección solo afecta a futuras subidas. La barra lateral incluye **Mi unidad**, **Copias de seguridad**, **Recientes**, **Destacados**, **Compartidos** y **Papelera**. El botón **Nuevo** crea documentos Markdown (`.md`), hojas de cálculo CSV o carpetas; **Subir** mantiene la división automática en partes. El selector de vista ofrece **8 modos**: iconos muy grandes, grandes, normales y pequeños; Lista; Detalles; Mosaicos y Contenido. Las fotos se muestran como miniaturas reales en las vistas de iconos, Mosaicos y Contenido (se descargan una sola vez y se guardan en caché); la vista Detallado añade tipo, origen, partes con SHA-256, servidor/canal, etiquetas, fecha de creación, último acceso y estado; Contenido añade un panel de lectura/reproducción. La elección se recuerda entre recargas y también se cambia desde **clic derecho → Ver**, que marca la vista activa. Las etiquetas internas de Copias de seguridad (`backup:…`) se usan para detectar versiones y verificar restauraciones, pero no aparecen en la barra lateral ni en las tarjetas; las etiquetas del usuario se recortan visualmente y conservan el texto completo al pasar el ratón. Los documentos y hojas se editan dentro de la app y se guardan como archivos en Discord: al editar uno existente, la versión anterior se mueve a la papelera y se puede recuperar. El **clic derecho** abre un menú propio de la app en lugar del del navegador: sobre archivos ofrece **Ver**, previsualizar, descargar, compartir, editar, destacar, ver partes, mover y papelera; sobre carpetas ofrece **Ver**, abrir, renombrar/color y papelera; en el área vacía ofrece **Ver**, crear documento, hoja, carpeta o subir archivos. El submenú **Ver** contiene las ocho vistas y un acceso a la guía completa.

El botón **Copiar carpeta** (junto a **Subir**) abre la **copia de seguridad de una carpeta**: eliges una carpeta local, un destino en Astra y el tamaño de parte; se recrea su estructura de subcarpetas. La detección de cambios compara tamaño y fecha y, si coinciden con un hash SHA-256 guardado en caché, omite la lectura del archivo; si difieren, calcula el hash real del contenido, de modo que un cambio que conserva tamaño y timestamp también se detecta. Puedes excluir patrones (`node_modules`, `.git`, `*.tmp`, etc.) y establecer un tamaño máximo por archivo. Cada ejecución deja en la carpeta destino un manifiesto con la ruta, el tamaño, la fecha y el hash de cada archivo, que sirve para verificar la copia y restaurarla. La versión anterior se mueve a la papelera, así que se puede recuperar.

La sección **Copias de seguridad** de la barra lateral es el panel diario: muestra las copias activas, las pendientes, el progreso en curso y el historial, y permite cambiar la frecuencia (5, 15, 30 y 60 minutos, 3, 12 horas o 1 día), pausar, copiar ahora o cancelar. El asistente permite dos orígenes: una carpeta concreta o **todo el dispositivo** (solo en V3), con vista previa de unidades, exclusiones y avisos. Cada tarjeta ofrece **Restaurar**: en Electron abre un asistente que elige una carpeta local, reconstruye la última versión de los archivos desde Astra y verifica el SHA-256 de cada parte. Puedes activar **No copiar automáticamente con batería** para posponer las copias hasta enchufar el equipo. Los trabajos se guardan por cuenta Astra y sobreviven al cierre del modal y de la ventana: conservan el intervalo, cuántas copias se conservan, la última y la próxima ejecución, el estado de pausa y un historial resumido. El programador sigue corriendo con el modal cerrado. En Electron, **cerrar la ventana la oculta en la bandeja del sistema** y la app sigue copiando en los iconos ocultos; el menú de la bandeja abre directamente esta sección o sale de la app. Las carpetas elegidas con el diálogo nativo quedan autorizadas para futuras sesiones; las unidades de la copia de dispositivo se autorizan solo en memoria durante el escaneo. En el navegador la pestaña debe permanecer abierta y hay que volver a seleccionar la carpeta al recargar.

Borrar un archivo o carpeta los mueve a la papelera; solo **Eliminar definitivamente** y **Vaciar papelera** borran sus partes de Discord. Lo que permanece 30 días en la papelera se purga automáticamente. El panel de almacenamiento muestra espacio usado, archivos y carpetas activos, favoritos, recientes, enlaces activos y coste $0.

Astra no promete almacenamiento ilimitado: Discord gratis limita el tamaño por parte y el número de mensajes/webhooks. La división automática, la caché local y la compresión hacen que el sistema sea gratuito dentro de esos límites reales.

### Reproductor de audio y vídeo

Al hacer clic en un archivo de audio o vídeo se abre un reproductor integrado: Astra reconstruye el archivo desde sus partes (usa la caché local y, si falta, descarga cada parte desde Discord con renovación de enlaces y verificación SHA-256) y lo reproduce con controles de posición, volumen, velocidad, pantalla completa e imagen en imagen. No se guarda una copia en tu disco. El botón **Separar reproductor** lo abre en una ventanita que sigue sonando mientras navegas por la app. Si el navegador no soporta el códec (por ejemplo MKV o AVI), el reproductor lo indica y puedes usar **Descargar**.

### Compartir con enlace o QR

El botón **Compartir** de cualquier archivo abre el generador (estilo Dropbox): puedes elegir **Ambos**, **Solo enlace** o **Solo QR**, y la caducidad (1 hora, 24 horas, 7 días o 30 días). Al abrir o escanear el enlace, se muestra una página de descarga que reconstruye el archivo desde Discord, verifica cada parte con SHA-256 y ofrece el botón **Descargar archivo**.

El manifiesto (URLs de las partes y webhooks) se guarda solo en `.astra-data/shares.json` en tu servidor; quien escanea el QR recibe únicamente el enlace corto. Al crear el enlace se genera un **token de creador** que se guarda en este navegador: solo con él se puede revocar, por lo que un receptor no puede cancelar tu enlace. Los enlaces activos se descartan al caducar o revocarlos. El QR funciona en la LAN solo para las rutas públicas de descarga: las APIs de cuentas, webhooks y creación/borrado de enlaces se aceptan únicamente desde el propio equipo.

**Importante:** el servidor de Astra debe estar encendido y accesible desde el dispositivo que escanea:

- Por defecto el QR usa la **IP de la red local** (`http://192.168.x.x:3000/s/...`): funciona si ambos equipos están en el mismo WiFi y el firewall permite el puerto 3000. También puedes elegir `localhost` para abrirlo en el mismo equipo.
- Para compartir por internet, define `ASTRA_PUBLIC_BASE_URL` en `.env.local` con la URL pública de tu túnel o dominio (por ejemplo `https://astra.tudominio.com`) y reinicia Astra. Esa opción aparecerá en el selector **Dirección del enlace**.

No se pueden compartir con QR los archivos que solo existen en la caché local del navegador o que no tienen un webhook de Discord válido: hay que volver a subirlos.

### Inicio con un clic (Windows)

Haz doble clic en **`INICIAR-ASTRA-DRIVE.bat`**. El menú tiene siete opciones:

1. **Abrir en navegador**: con la estable sirve el `dist` portable incluido en `release\win-unpacked\resources\app` mediante su propio `server.cjs`, sin recompilar. Con la nueva o V3 instala dependencias si faltan, avisa si no existe `.env.local`, abre `http://127.0.0.1:<PORT>` (el valor de `PORT` en `.env.local` o en el entorno; 3000 por defecto) y arranca `npm run dev`. Aunque la activa sea V3, el navegador usa la interfaz **NUEVA**: la copia del dispositivo solo existe en Electron y el lanzador no define `VITE_ASTRA_VERSION=v3` para `npm run dev`. `Ctrl+C` detiene el servidor. Define `ASTRA_NO_BROWSER=1` para no abrir el navegador.
2. **Abrir app de Electron**: con la nueva o V3 compila la interfaz y el servidor con `VITE_ASTRA_VERSION` según la versión activa, y abre Astra Drive en una ventana nativa; con la estable abre directamente `release\win-unpacked\Astra Drive.exe`.
3. **Crear instalador .exe**: genera `release\AstraDrive-Setup-1.0.0-x64.exe` de la versión nueva.
4. **Crear carpeta portable**: genera `release\win-unpacked\Astra Drive.exe` de la versión nueva, sin instalador.
5. **Instalar / actualizar dependencias**: útil la primera vez o si falta Electron.
6. **Gestionar versiones (estable / nueva / v3)**: elige entre **ESTABLE 1.0.0 (sin Copias de seguridad)**, **NUEVA (con Copias de seguridad)** y **V3 (con Copias de seguridad + dispositivo)**; también permite abrir la estable ahora mismo en Electron o en navegador sin cambiar la activa.
7. **Salir**.

La elección de la opción 6 se guarda en `versiones\version.txt`; si el archivo falta o no es válido, se usa la nueva. Las opciones 1 y 2 respetan esa elección, con la salvedad de que la opción 1 con V3 activa abre la interfaz NUEVA (sin copia de dispositivo, que requiere Electron). Las opciones 3 y 4 siempre compilan la nueva. La estable se sirve desde la carpeta portable ya construida, así que no se regenera el instalador ni la carpeta portable al cambiar de versión.

### Copia de dispositivo tipo iCloud (V3)

Con la versión V3 activa y la app abierta desde el lanzador (opción 2), **Copias de seguridad → Copiar este dispositivo** escanea todas las unidades accesibles, autoriza sus raíces solo en memoria y copia **todo salvo la carpeta del sistema operativo** (`C:\Windows` en Windows; sus equivalentes de primer nivel en Linux/macOS) y los archivos bloqueados por el sistema. El asistente muestra las unidades, los archivos encontrados y los avisos antes de activar la copia. La primera pasada sube todo; las siguientes solo suben cambios comparando tamaño, fecha y SHA-256. Puedes elegir cada cuánto se ejecuta y cuántas copias se conservan; sigue funcionando con el modal cerrado y con la ventana en la bandeja. La copia se guarda en Astra Drive (tus webhooks de Discord), nunca en una carpeta local del sistema. Para recuperarla, usa **Restaurar** en la tarjeta de la copia: el asistente recrea la estructura de carpetas en la ubicación que elijas.

La compilación de Electron instala `electron` y `electron-builder` desde npm. La primera vez tarda más porque descarga el runtime de Electron; las siguientes reutilizan la caché.

### App de Electron

Electron abre una ventana que contiene la misma app y arranca internamente el servidor Express en el puerto `4310` (configurable con `ASTRA_ELECTRON_PORT`; si está ocupado, avisa y usa uno libre): no necesitas dejar Vite abierto ni escribir la URL. `PORT` no afecta a este puerto. Antes de mostrar la ventana comprueba que en ese puerto responda realmente Astra Drive, no otro servicio. Usa la **misma cuenta Astra** que la app web: con `npm run electron:dev` lee `.astra-data` del proyecto cuando contiene `accounts.json` o `shares.json`; si no existe, crea `%APPDATA%\Astra Drive\astra-data`, que es también la ruta de la app instalada para cuentas y enlaces compartidos, para que sobrevivan a actualizaciones. El instalador **no incluye** `.astra-data` ni `.env.local`, así que no contiene credenciales ni sesiones: la primera vez inicias sesión con tu correo/PIN o importas tu copia desde Astra. La sesión de Astra se guarda además en `%APPDATA%\Astra Drive\astra-session.json`, así que al cerrar y volver a abrir no hace falta iniciar sesión de nuevo, aunque el servidor tenga que usar otro puerto.

En la app de Windows, **Copiar carpeta** muestra un botón **Elegir carpeta (Electron)** que usa el diálogo nativo. La carpeta elegida queda autorizada de forma persistente en `%APPDATA%\Astra Drive\authorized-folders.json` (solo el proceso principal la escribe), de modo que las sincronizaciones automáticas pueden volver a leerla sin depender de permisos del navegador ni volver a elegirla al reiniciar; los trabajos guardan su ruta nativa y la recuperan al reabrir la app. Cerrar la ventana deja Astra Drive en la bandeja y las copias programadas siguen ejecutándose. Electron solo lista los archivos al elegir la carpeta y lee cada uno cuando va a subirlo, así que no hay límite de tamaño por carpeta ni hace falta cargar toda la carpeta en memoria; el límite es de 350 MiB **por archivo** (el bridge IPC envía base64). Solo se pueden leer archivos dentro de la carpeta elegida con el diálogo (o de las unidades autorizadas en memoria por «Copiar este dispositivo» en V3); al intentar leer otra ruta, la app lo rechaza. La restauración también elige una carpeta local con el diálogo nativo y solo escribe dentro de esa raíz: se validan las rutas relativas y se rechazan `..`, rutas absolutas, UNC y enlaces que salgan de la carpeta.

Si prefieres compilar a mano: `npm run electron:dir` genera la carpeta ejecutable y `npm run electron:build` genera el instalador. `npm run build:server` solo compila el servidor. Para depurar la ventana con `npm run electron:dev`, ejecuta antes `npm run build` y `npm run build:server`.

### Webhook de tu canal

Puedes pegar la URL del webhook directamente en la app, o dejarla preparada en `.env.local`:

```env
VITE_ASTRA_WEBHOOK_URL="https://discord.com/api/webhooks/TU_ID/TU_TOKEN"
```

Con esa variable, el formulario **Cuenta → Webhooks de Discord → Añadir webhook** aparece ya relleno. La URL se guarda en `localStorage` de este navegador y, al sincronizar la cuenta, también en tu cuenta Astra (bajo sesión autenticada) para poder recuperarla en otro dispositivo. No se publica en los espejos de Discord ni se muestra completa en la interfaz. No compartas tu webhook: quien lo tenga puede escribir en tu canal.

### Cuenta Astra y control de Discord

Astra Drive usa el mismo modelo de cuentas que **Pato Maker PRO**: correo + PIN, sesiones y copia en la nube guardada en `.astra-data/accounts.json` (ignorado por git). Tu cuenta de Pato Maker PRO ya fue importada: entra con el mismo correo o código `DBX-XXXXXX` y el mismo PIN (las sesiones antiguas se descartan, así que hay que iniciar sesión de nuevo). La misma cuenta y el mismo PIN funcionan en la app de Electron; no hace falta registrarse otra vez. En **Cuenta** puedes crear otras cuentas, sincronizar y cerrar sesión. La cuenta guarda el perfil, los webhooks y una copia del espacio de trabajo (archivos, carpetas, actividad y ajustes); los bytes de los archivos siguen en Discord. Con solo iniciar sesión en otro dispositivo se recupera la misma vista de biblioteca, siempre que el índice y los webhooks apunte a los mensajes de Discord originales.

Astra es ahora la **cuenta global** de las apps del proyecto: Pato Maker PRO (`3001`) y Pato Maker Next Gen (`3002`) validan aquí correo/PIN y guardan su progreso en espacios separados (`patomaker` y `patomakernextgen`) mediante `/api/astradrive/apps/:key`. Cada app conserva sus niveles, monedas y archivos en su almacenamiento original; Astra solo guarda la cuenta y una copia de sincronía. El panel **Cuenta → Servicios conectados** muestra la última sincronización de cada app. Si Astra está apagado, las apps de Pato siguen funcionando con su servidor local y suben los cambios cuando Astra vuelve.

Los webhooks ya existentes se usan como **espejo en Discord**, sin crear canales nuevos ni pedir el token del bot:

- `CUENTAS-Disbox` (`VITE_ASTRA_WEBHOOK_URL` / `ASTRA_ACCOUNTS_WEBHOOK_URL`): una ficha por cuenta al crearla, actualizarla o borrarla. Nunca incluye PIN, hash ni tokens de sesión.
- `Cuentas de Disbox - Pato Maker` (`ASTRA_PATO_WEBHOOK_URL`): un mensaje con un adjunto JSON por cada copia de `patomaker` y `patomakernextgen`.

El botón **Cuenta → Publicar copias en otros canales → Publicar copias** republica la cuenta y todas las copias de Pato Maker. Un webhook solo puede **escribir**: no lee mensajes antiguos ni puede borrarlos, así que `.astra-data/accounts.json` sigue siendo la autoridad y Discord es una copia de respaldo legible desde el canal. Para restaurar o borrar esos mensajes desde Astra haría falta el bot con permisos de lectura/gestión.

Para gestionar el servidor sin abrir Discord, añade a `.env.local`:

```env
ASTRA_ADMIN_EMAIL="tu@correo.com"
DISCORD_BOT_TOKEN="token_del_bot"
```

El bot necesita solo los permisos **Ver canales** y **Gestionar webhooks**. Con la cuenta administradora iniciada, el panel **Crear webhooks desde el bot** lista servidores/canales y crea webhooks directamente en Astra. El token nunca aparece en el chat ni en el navegador: solo se usa en `server.ts`.

## Pantalla de cuenta

El botón de avatar/nombre de la barra superior abre la pantalla de cuenta, con tres bloques:

- **Perfil**: nombre visible, alias, avatar (emoji) y biografía, editables y guardados en `astra_account_v1`. Se incluye también en el manifiesto exportado.
- **Almacenamiento**: archivos, carpetas, espacio usado, partes guardadas, servidores, canales y webhooks verificados.
- **Cuenta Astra**: registro/login con correo + PIN, código de sincronía, última sincronización, cierre de sesión y borrado de cuenta.
- **Crear webhooks desde el bot**: listado de servidores/canales y creación de webhooks con el bot (solo cuenta administradora).
- **Webhooks y sincronía** (panel de gestión sin abrir Discord):
  - **Añadir webhook** con nombre, servidor destino y categoría; si omites el nombre se consulta a Discord y se usa el del canal.
  - Verificar cada webhook o todos a la vez, renombrar canales, copiar la URL completa (en la lista aparece enmascarada) y quitar webhooks.
  - Ver la clave de recuperación (ID del mensaje), sus páginas y el webhook principal (enmascarado), forzar **Guardar catálogo** y usar **Restaurar desde Astra (reemplaza lo actual)** para recuperar la copia completa (archivos, carpetas, actividad, ajustes, ID y webhook). Al iniciar sesión (o recargar con la sesión activa) los datos se rellenan automáticamente sin sobrescribir cambios locales más recientes; el botón fuerza el reemplazo total. Si la cuenta es antigua y solo trae ID + webhook, la restauración reconstruye archivos y carpetas desde Discord.
  - **Exportar copia (JSON)** y **Cerrar sesión Astra** (vuelve a la pantalla de conexión sin borrar tus datos).

## Estructura

```
src/App.tsx                         Navegación (explorador, servidores, cómo se guarda, estadísticas, cuenta)
src/components/Account/AccountView.tsx  Pantalla de cuenta y panel de webhooks
src/context/DisboxContext.tsx      Estado global y persistencia
src/services/discordSync.ts        Lectura/escritura del índice en Discord
src/services/storageEngine.ts      Subida de fragmentos y test de webhooks
src/services/shareLinks.ts         Creación/revocación de enlaces QR
src/components/ShareModal/ShareModal.tsx  Generador de QR y enlaces
src/components/BackupFolder/BackupFolderModal.tsx  Copia de seguridad y sincronización de carpetas
electron/main.cjs                  Ventana Electron, servidor local y selector nativo
electron/preload.cjs               Puente seguro para elegir y leer carpetas
dist-server/server.cjs             Servidor compilado que usa la app de Electron
INICIAR-ASTRA-DRIVE.bat            Menú de navegador, Electron, versiones y compilación .exe
versiones\version.txt              Versión activa elegida en el gestor del lanzador
server.ts                          Servidor Express local + página pública /s/:id
functions/api/discord/*            Proxy de la API de Discord
```

## Notas

- La sesión de la app (`disbox_has_connected_v2`) sigue siendo local; la **cuenta Astra** es real y se autentica con correo + PIN contra `server.ts`.
- El índice maestro se puede restaurar desde otro dispositivo pegando el ID/enlace del mensaje en la pantalla de conexión.
- No se requiere ninguna clave de IA: Astra Drive funciona solo con webhooks reales de Discord (ver `.env.example`).
- Para conceder permisos de bot en una instalación no local, define `ASTRA_ADMIN_SETUP_KEY` en `.env.local` y envíala como `adminSetupKey` al registrar la cuenta administradora. Sin esa clave, el permiso solo se concede al registrar desde `localhost`.
