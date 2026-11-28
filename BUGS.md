# Astra Drive — Inventario completo de bugs

**Fecha:** 28/11/2026  
**Origen:** 5 auditorías de código (contexto, servidor/API, almacenamiento/Discord, Electron/bridge, transversal) + verificación en vivo (Lighthouse, consola, red, tema claro/oscuro, QR, `/s/:id`).

## Convenciones

- ✅ **Corregido** en esta sesión (edición directa verificada).
- 🔧 **En corrección** — asignado a un agente por archivo; pendiente de `lint`/`build` y verificación final.
- Las `líneas` son las del momento del hallazgo; pueden haber cambiado ligeramente tras aplicar parches.
- Hay hallazgos con la misma causa raíz (p. ej. MIME de `.webm`, caché de sesión); se mantienen separados por área pero se referencian entre sí.
- **No se incluyen** los problemas ya corregidos antes de esta auditoría: XSS en `/s/:id`, CORS localhost, bloqueo LAN original, reintentos no idempotentes/`retry_after`, conflictos login/sync, secretos en el instalador, waiter del `.bat`, revisión por cuenta, logout, purge de papelera, `clearDemoData`, merge de IDs de Discord, `checkingHealthRef`, rescate desde Discord, `folderOverride`, `pendingId`, bridge por origen, allowlist IPC, `readFolder` stub, puerto 4310, sesión persistida, single instance, tema claro, select móvil, `Esc`, botones masivos, duplicados de Cuenta/Subir/Nuevo y guía de 15 secciones.

---

## 1. Almacenamiento y Discord (`ST`)

### ST-01 — Downshift de tamaño ante cualquier error HTTP
- **Ubicación:** `src/services/storageEngine.ts:634-659`, `:689-698`
- **Código:** `(res.status === 413 || (!res.ok && effectiveChunkMb > 8)) && effectiveChunkMb > 4`
- **Impacto:** un `401`, `403`, `404` o `500` se interpreta como «partición demasiado grande»; se reintentan 3 veces y se enmascara el error real (p. ej. webhook revocado).
- **Reproducción:** revocar un webhook, configurar 16 MB por parte y subir un archivo.
- **Estado:** ✅ Corregido —downshift solo ante 413/límites reales; 401/403/500 ya no se reintentan—.

### ST-02 — Fallo de caché IndexedDB destruye chunks ya confirmados
- **Ubicación:** `src/services/storageEngine.ts:714-721`, `:794-800`
- **Código:** `await storeChunkData(chunkKey, chunkBuffer);` dentro del `try` cuyo `catch` llama a `rollbackUploadedChunks(chunks)`.
- **Impacto:** si IndexedDB está bloqueado o sin cuota, se borran de Discord particiones ya subidas con éxito: pérdida de datos y consumo innecesario de rate limit.
- **Reproducción:** llenar la cuota de IndexedDB y subir un archivo de 3 partes.
- **Estado:** ✅ Corregido —`storeChunkData` envuelto en `try/catch`; un fallo de caché ya no revierte chunks confirmados—.

### ST-03 — Contadores de canal se incrementan antes del commit
- **Ubicación:** `src/services/storageEngine.ts:743-744`
- **Código:** `channel.totalChunksStored = (...) + 1; channel.totalBytesStored = (...) + chunkSizeActual;`
- **Impacto:** tras rollback las estadísticas cuentan chunks inexistentes; además se mutan directamente objetos que alimentan el estado de React.
- **Reproducción:** forzar fallo en la parte 3 de 4 y revisar el canal tras el rollback.
- **Estado:** ✅ Corregido —contadores acumulados en un `Map` local y aplicados solo tras el commit (pendiente de cablear en `DisboxContext.tsx`)—.

### ST-04 — Rollback no limpia la ficha ni el índice de `onBeforeCommit`
- **Ubicación:** `src/services/storageEngine.ts:765-799`, `:502-527`
- **Código:** `disboxFile = await options.onBeforeCommit(disboxFile);` … `catch { await this.rollbackUploadedChunks(chunks); }`
- **Impacto:** quedan mensajes `[DISBOX:FILE]` y entradas del índice apuntando a chunks borrados: archivos fantasma irrecuperables.
- **Reproducción:** devolver 500 en el `PATCH` del índice maestro después de `upsertFileMessages`.
- **Estado:** ✅ Corregido —callbacks `onRollback`/`onAfterCommit`; el rollback limpia también la clave de caché (pendiente de cablear en el contexto)—.

### ST-05 — `deleteFile` ignora un `fallbackWebhookUrl` válido
- **Ubicación:** `src/services/storageEngine.ts:1022-1024`
- **Código:** `const targetWebhook = sanitizeWebhookUrl(chunk.webhookUrl || fallbackWebhookUrl);`
- **Impacto:** con `webhookUrl` vacío se descarta el fallback correcto y el mensaje binario queda abandonado en Discord.
- **Reproducción:** restaurar desde un índice sin mapeo de servidor (`discordSync.ts:334`pone `webhookUrl: ''`) y borrar el archivo.
- **Estado:** ✅ Corregido —usa el fallback saneado para datos y mensajes de ficha—.

### ST-06 — `fetchWithDiscordRetry` sin timeout ni `AbortSignal`
- **Ubicación:** `src/services/storageEngine.ts:254-256`
- **Código:** `res = await fetch(url, init);`
- **Impacto:** una conexión colgada bloquea indefinidamente la cola serializada y la subida queda en `uploading` para siempre.
- **Reproducción:** proxy que acepta la conexión pero nunca responde.
- **Estado:** ✅ Corregido —`AbortSignal.timeout` por intento, respetando una `signal` existente—.

### ST-07 — Cooldown de 429 guardado con clave distinta
- **Ubicación:** `src/services/storageEngine.ts:218`, `:261`, `:306-307`, `:60-62`
- **Código:** `discordQueue.setCooldown(retryAfterMs, queueKey)` vs `keyFor()` → `'default'`.
- **Impacto:** las renovaciones de URL sin `webhookUrl` no respetan el `retry_after` real de Discord.
- **Reproducción:** dos renovaciones consecutivas tras un 429.
- **Estado:** ✅ Corregido —misma clave para `setCooldown` y `enqueue`—.

### ST-08 — `mirror_redundancy` declarado y expuesto pero nunca ejecutado
- **Ubicación:** `src/services/storageEngine.ts:425-497`; `src/types/disbox.ts:120-127`; `src/components/Strategy/StrategyView.tsx:42-48`
- **Código:** `return allChannels[chunkIndex % allChannels.length];`
- **Impacto:** «Copia doble (seguro)» guarda una sola copia por chunk; `redundancyFactor` se ignora. La garantía de supervivencia es falsa.
- **Reproducción:** elegir `mirror_redundancy`, 2 canales reales y subir 4 partes → 4 mensajes, no 8.
- **Estado:** ✅ Corregido —`mirror_redundancy` duplica cada parte en canales distintos según `redundancyFactor` (los espejos no se usan aún como fallback de descarga)—.

### ST-09 — Colisión de clave de caché cuando falta `discordMessageId`
- **Ubicación:** `src/services/discordSync.ts:334`; `src/services/storageEngine.ts:838-844`
- **Código:** ``simulatedDataKey: `disbox_chunk_${discordMessageId}_${chunkIndex}` `` → `disbox_chunk__0`.
- **Impacto:** dos archivos restaurados comparten entrada IndexedDB y se reconstruyen con bytes ajenos si no hay hash.
- **Reproducción:** dejar vacío el ID de mensaje del chunk 0 en dos manifiestos y descargar ambos.
- **Estado:** ✅ Corregido —clave con `fileId`/servidor/canal/mensaje/posición; eliminado `disbox_chunk__0`—.

### ST-10 — Backticks en nombres rompen el parseo del manifiesto
- **Ubicación:** `src/services/discordSync.ts:138-141`, `:281-283`, `:346-348`
- **Código:** `content.match(/```json\s*([\s\S]*?)\s*```/i)` sobre `📁 **Disbox Carpeta** · \`${folder.name.slice(0,60)}\``.
- **Impacto:** un nombre con triple backtick cierra el bloque antes del JSON; la ficha se descarta silenciosamente al restaurar.
- **Reproducción:** crear una carpeta llamada `audit```json`, sincronizar y restaurar.
- **Estado:** ✅ Corregido —cabeceras saneadas y `parsePayload` prueba todos los bloques JSON hacia atrás—.

### ST-11 — Páginas de continuación de archivo huérfanas si falla el mensaje principal
- **Ubicación:** `src/services/discordSync.ts:462-486`
- **Código:** se publican `templates[1..n]` antes de `patchTextMessage(webhookUrl, oldIds[0], primaryContent)`.
- **Impacto:** si el `PATCH` falla, las continuaciones quedan sin referencia; cada reintento añade basura.
- **Reproducción:** archivo con 3 páginas y forzar error en el `PATCH` primario.
- **Estado:** ✅ Corregido —si falla el primario se eliminan las continuaciones publicadas—.

### ST-12 — Páginas nuevas del índice maestro huérfanas si falla la raíz
- **Ubicación:** `src/services/discordSync.ts:663-692`
- **Código:** bucle `postTextMessage` para `pages[1..n]` antes de parchear `rootMessageId`.
- **Impacto:** índice duplicado y páginas abandonadas; el estado local apunta a la cadena antigua.
- **Reproducción:** biblioteca con índice multipágina y error en el `PATCH` raíz.
- **Estado:** ✅ Corregido —si falla la raíz del índice se eliminan las páginas nuevas—.

### ST-13 — Metadatos de cifrado no se serializan ni restauran
- **Ubicación:** `src/services/discordSync.ts:71-91`, `:350-372`, `:914-933`; `src/types/disbox.ts:70-71`; `src/utils/crypto.ts:38-59`
- **Código:** `FileTextPayload` no tiene `enc`/`iv`/`salt`; el restore escribe `isEncrypted: false`.
- **Impacto:** un archivo cifrado vuelve como normal; desaparece la insignia y no se puede derivar la clave.
- **Reproducción:** marcar `isEncrypted: true` + `encryptionIv`, sincronizar y restaurar.
- **Relacionado:** UX-11, ST-17.
- **Estado:** ✅ Corregido —campos aditivos `enc`/`iv`/`salt`/`mc` restaurados en `DisboxFile`—.

### ST-14 — Una página `index_cont` puede aceptarse como índice raíz
- **Ubicación:** `src/services/discordSync.ts:743-769`
- **Código:** `if (!parsed || (parsed.t !== 'index' && parsed.t !== 'index_cont')) { ... }` sin exigir `isRootPage`.
- **Impacto:** restaurar desde el enlace de la página 2 la convierte en raíz; el siguiente `upsertMasterIndex` sobrescribe una continuación.
- **Reproducción:** copiar el enlace de la segunda página del índice y sincronizar.
- **Estado:** ✅ Corregido —una página `index_cont` se rechaza como raíz—.

### ST-15 — Tuples de chunks mal formados producen `NaN`
- **Ubicación:** `src/services/discordSync.ts:304-315`, `:900-911`
- **Código:** desestructuración directa del tuple sin `Array.isArray` ni validación de tipos.
- **Impacto:** `sizeBytes: undefined`, contadores `NaN` y errores opacos en la validación de cobertura.
- **Reproducción:** quitar un elemento a un tuple en el mensaje `[DISBOX:FILE]` y restaurar.
- **Estado:** ✅ Corregido —tuples validados (longitud y tipos); los inválidos se omiten con aviso—.

### ST-16 — El MIME gana sobre la extensión en `getMediaKind`
- **Ubicación:** `src/utils/mediaTypes.ts:44-51`, `:55-60`
- **Código:** `if (VIDEO_EXTENSIONS[ext] || mime.startsWith('video/')) return 'video';`
- **Impacto:** `clip.mp4` con `mimeType: 'audio/mp4'` se reproduce como audio y el vídeo nunca se muestra. El comentario decía lo contrario.
- **Reproducción:** subir/restaurar un `.mp4` con MIME `audio/mp4` y abrir el reproductor.
- **Relacionado:** UX-08 (misma causa raíz, caso `.webm`).
- **Estado:** ✅ Corregido —prioridad explícita de MIME, luego extensiones—.

### ST-17 — AES-GCM sin AAD y salt sin persistencia
- **Ubicación:** `src/utils/crypto.ts:38-59`, `:83-103`; `src/types/disbox.ts:70-71`
- **Código:** `crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, buffer)` sin `additionalData`.
- **Impacto:** intercambiar dos tripletas `(ciphertext, iv, salt)` entre posiciones autentica correctamente pero produce un archivo distinto sin error. Además `DisboxFile` no guarda `saltHex`.
- **Reproducción:** cifrar dos buffers, intercambiar sus tripletas en el manifiesto y descifrar.
- **Relacionado:** ST-13, UX-11.
- **Estado:** ✅ Corregido —AAD con `fileId`/posición y `encryptionSaltHex` persistido—.

### ST-18 — `openDatabase` no manejaba `onblocked`
- **Ubicación:** `src/utils/chunkStorage.ts:18-41`
- **Código:** solo `onsuccess` y `onerror`.
- **Impacto:** otra pestaña con una versión antigua deja la promesa colgada para siempre; combinado con ST-06 cuelga la subida.
- **Reproducción:** pestaña A con la BD abierta, pestaña B con versión superior y cualquier lectura de caché.
- **Estado:** ✅ Corregido —`onblocked` rechaza con mens claro—.

---

## 2. Servidor y API (`API`)

### API-01 — Bypass del bloqueo LAN por barra final
- **Ubicación:** `server.ts:61-62`, `:1395`, `:1534`
- **Código:** `if (/^\/api\/shares\/[^/]+$/.test(route) && req.method !== 'GET') return true;`
- **Impacto:** Express 5 acepta `/api/shares/` y `/api/shares/<id>/`, pero `req.path` conserva la barra: un dispositivo LAN puede crear/revocar shares.
- **Reproducción:** `POST http://<ip>:3000/api/shares/` desde la LAN → `201` en vez de `403`.
- **Estado:** ✅ Corregido —normalización de barras finales en `isLanBlockedEndpoint`—.

### API-02 — Escritura JSON no atómica entre procesos
- **Ubicación:** `server.ts:146-151`, `:454-459`
- **Código:** `const tmp = ACCOUNTS_FILE + '.tmp'; ... fs.renameSync(tmp, ACCOUNTS_FILE);`
- **Impacto:** dos procesos con el mismo `ASTRA_DATA_DIR` se pisan el `.tmp`; uno falla con `ENOENT` y pierde la escritura.
- **Reproducción:** dos servidores con el mismo data dir y `PUT /api/astradrive/apps/:key` simultáneos.
- **Estado:** ✅ Corregido —sufijo único `pid + randomBytes`—.

### API-03 — Corrupción silenciosa → pérdida total de cuentas/shares
- **Ubicación:** `server.ts:137-144`, `:445-452`
- **Código:** `} catch { /* primer arranque o archivo corrupto */ } return { accounts: [] };`
- **Impacto:** un `accounts.json` truncado se interpreta como base vacía y la siguiente escritura borra todas las cuentas sin aviso.
- **Reproducción:** truncar el archivo a 0 bytes y registrar una cuenta nueva.
- **Estado:** ✅ Corregido —copia `.corrupt-<timestamp>` y `console.error`—.

### API-04 — Sin timeout en peticiones a Discord
- **Ubicación:** `server.ts:632-693`; `functions/api/discord/_utils.ts:60-111`
- **Código:** `const res = await fetch(url, init);`
- **Impacto:** una conexión colgada mantiene la petición abierta y agota el pool del servidor.
- **Reproducción:** apuntar el proxy a un host que acepte TCP pero nunca responda.
- **Estado:** ✅ Corregido —timeout de 20 s tanto en `server.ts` como en `functions/`—.

### API-05 — `multer` con 550 MB en memoria
- **Ubicación:** `server.ts:602-607`
- **Código:** `storage: multer.memoryStorage(), limits: { fileSize: 550 * 1024 * 1024 }`
- **Impacto:** una sola petición reserva 550 MB de RAM; varias concurrentes tiran el proceso.
- **Reproducción:** multipart con un fichero de 500 MB al endpoint de webhook.
- **Estado:** ✅ Corregido —32 MB, 1 fichero, 10 campos, 12 parts—.

### API-06 — Buffering completo sin límite en proxies de descarga
- **Ubicación:** `server.ts:1375-1376`, `:1488`; `functions/api/discord/webhook.ts:29`
- **Código:** `const arrayBuffer = await response.arrayBuffer(); res.send(Buffer.from(arrayBuffer));`
- **Impacto:** se duplica el tamaño en RAM y no hay tope de `Content-Length`.
- **Reproducción:** descargar un chunk de cientos de MB por el proxy.
- **Estado:** ✅ Corregido —stream con tope de 64 MB en los proxies y verificación de SHA-256—.

### API-07 — La página `/s/:id` duplica el archivo en memoria
- **Ubicación:** `server.ts:967-997`
- **Código:** `parts.push(new Uint8Array(buffer));` y luego `new Uint8Array(total)`.
- **Impacto:** con 500 partes el móvil se queda sin memoria antes de mostrar «Listo»; tampoco hay timeout en los `fetch`.
- **Reproducción:** compartir un archivo de 4 GB en 500 partes y abrirlo en un móvil.
- **Estado:** ✅ Corregido —una `Blob` por parte sin copia final; timeout de 30 s y topes de 64 MB/550 MB—.

### API-08 — Token de administración del share filtrado en la URL
- **Ubicación:** `server.ts:1537`
- **Código:** `const token = getAuthToken(req) || str(req.query.token, 300);`
- **Impacto:** el secreto de revocación queda en historial, logs y `Referer`.
- **Reproducción:** `DELETE /api/shares/<id>?token=<adminToken>` y revisar los logs.
- **Estado:** ✅ Corregido —solo `Authorization`—.

### API-09 — Rate limit cuenta peticiones inválidas y no libera memoria
- **Ubicación:** `server.ts:404-414`, `:1401-1405`
- **Código:** `allowShareCreation(clientIp)` antes de validar; `shareCreateAttempts` nunca borra entradas.
- **Impacto:** 20 peticiones malformadas bloquean la creación legítima durante una hora; el `Map` crece sin límite.
- **Reproducción:** 20 veces `POST /api/shares` con `{}` y luego un manifiesto válido → `429`.
- **Estado:** ✅ Corregido —contador movido tras validar el manifiesto y `Map` con expiración—.

### API-10 — Registro sin rate limit y validación de email trivial
- **Ubicación:** `server.ts:1570-1581`
- **Código:** `if (!email.includes('@')) { ... }`
- **Impacto:** acepta `@`, `a@`, `@@`; cada registro ejecuta `scryptSync` y escribe hasta 5 MB → DoS por CPU/disco.
- **Reproducción:** bucle de `POST /api/astradrive/register` con `{"email":"@",...}`.
- **Estado:** ✅ Corregido —email validado de verdad y rate limit de 10 intentos/10 min por IP—.

### API-11 — Admin por cadena de email sin verificación de propiedad
- **Ubicación:** `server.ts:188-189`, `:1591`, `:1880-1891`
- **Código:** `isAdmin: Boolean(account.isAdmin || (ADMIN_EMAIL && account.email === ADMIN_EMAIL))`
- **Impacto:** registrar el correo configurado en `ASTRA_ADMIN_EMAIL` concede permisos de bot (guilds, crear webhooks) sin secreto adicional.
- **Reproducción:** registrar esa cuenta y llamar a `GET /api/discord/bot/guilds`.
- **Estado:** ✅ Corregido —`ASTRA_ADMIN_SETUP_KEY` con comparación timing-safe y `hasAdminPrivileges()`—.

### API-12 — Proxy de Discord en Functions con CORS `*` y sin auth
- **Ubicación:** `functions/api/discord/_utils.ts:1-10`
- **Código:** `'Access-Control-Allow-Origin': '*'`
- **Impacto:** cualquier sitio puede usar el worker para publicar spam, leer/editar mensajes y consultar rate limits.
- **Reproducción:** `fetch('https://<worker>/api/discord/webhook', {...webhookUrl arbitrario})` desde cualquier página.
- **Estado:** ✅ Corregido —sin CORS comodín en Functions; solo se devuelve la cabecera de URL renovada donde hace falta—.

### API-13 — Falta validar la URL renovada en el proxy local
- **Ubicación:** `server.ts:1355` (comparar `functions/api/discord/download.ts:53`)
- **Código:** `if (freshUrl) {` frente a `if (freshUrl && isAllowedDiscordHost(freshUrl)) {`.
- **Impacto:** una URL no-CDN devuelta por Discord se descarga igual: SSRF/relay inconsistente entre proxies.
- **Reproducción:** attachments con URL externa y CDN inicial que devuelve 404.
- **Estado:** ✅ Corregido.

### API-14 — `isAllowedDiscordHost` admite `http:`
- **Ubicación:** `server.ts:485-499`; `functions/api/discord/_utils.ts:40-54`
- **Código:** `if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;`
- **Impacto:** MITM puede sustituir los bytes de un chunk; el hash solo se valida en `/api/shares/:id/chunks/...`.
- **Reproducción:** `GET /api/discord/download?url=http://cdn.discordapp.com/...` → `200`.
- **Estado:** ✅ Corregido —HTTPS obligatorio también en `functions/`—.

### API-15 — `sanitizeWorkspace` elimina `webhookUrl` de cada chunk
- **Ubicación:** `server.ts:242-257`
- **Código:** el `.map()` copia `hashSha256` y `discordAttachmentUrl`, pero no `chunk.webhookUrl`.
- **Impacto:** tras restaurar, borrar/renovar/compartir chunks falla si el canal ya no está en la lista de servidores.
- **Reproducción:** login, borrar el canal de Discord, volver a entrar y crear un share.
- **Estado:** ✅ Corregido —`webhookUrl` saneado conservado por chunk—.

### API-16 — `settings` y `servers` se copian sin sanear
- **Ubicación:** `server.ts:320-323`
- **Código:** `const servers = Array.isArray(value?.servers) ? value.servers.slice(0, 200) : [];`
- **Impacto:** estructuras anidadas de hasta 5 MB y webhooks crudos se persisten y se devuelven en cada `/load` y `/sync`; `saveSignature()` incluye secretos.
- **Reproducción:** `POST /api/astradrive/sync` con `settings` de 4 MB y 200 canales con `webhookUrl` arbitrario.
- **Estado:** ✅ Corregido —`servers`/`settings` con allowlist, límites y firma SHA-256 sin secretos—.

### API-17 — El lanzador ignora el `PORT` de `.env.local`
- **Ubicación:** `INICIAR-ASTRA-DRIVE.bat:58-63`
- **Código:** `set "ASTRA_PORT=%PORT%" ... if "%ASTRA_PORT%"=="" set "ASTRA_PORT=3000"`
- **Impacto:** el servidor arranca en 4000 pero el waiter y el navegador miran 3000 → espera de ~50 s y fallo.
- **Reproducción:** poner `PORT=4000` en `.env.local` y elegir opción 1.
- **Estado:** ✅ Corregido —lee `PORT=` de `.env.local` antes que la variable de entorno y el default 3000—.

### API-18 — Inyección de comandos PowerShell desde `%ASTRA_PORT%`
- **Ubicación:** `INICIAR-ASTRA-DRIVE.bat:63`
- **Código:** `powershell -NoProfile -Command "$u='http://127.0.0.1:%ASTRA_PORT%'; ..."`
- **Impacto:** un valor de entorno manipulado ejecuta código arbitrario; además el waiter acepta cualquier status `<500`.
- **Reproducción:** `set PORT=3000'; Start-Process calc; '` y ejecutar la opción 1.
- **Estado:** ✅ Corregido —el puerto se pasa como `$env:ASTRA_PORT` (sin interpolación), validación de dígitos y rango 1-65535, y waiter solo acepta 200-399—.

---

## 3. Cliente de escritorio / Electron (`EL`)

### EL-01 — Límite de 512 MB imposible de cumplir en base64
- **Ubicación:** `electron/main.cjs:26`, `:670-674`
- **Código:** `MAX_FILE_BYTES = 512 * 1024 * 1024` y `return data.toString('base64');`
- **Impacto:** 512 MiB → 715 M caracteres, por encima del techo de V8 (536 M); el usuario ve un error interno crudo y se asignan >1 GB.
- **Reproducción:** archivo de 400 MB en una carpeta elegida con «Elegir carpeta (Electron)» y «Subir ahora».
- **Estado:** ✅ Corregido —límite seguro de 350 MiB con mensaje dinámico (no se implementó lectura por rangos)—.

### EL-02 — `spawn` sin listener de `error`
- **Ubicación:** `electron/main.cjs:467-471`
- **Código:** `serverProcess = spawn(process.execPath, [serverScript], {...})` sin `.on('error')`.
- **Impacto:** si `CreateProcess` falla, Electron lanza `uncaughtException` y se cierra sin diálogo; `startupPromise` nunca se rechaza.
- **Reproducción:** ejecutar desde una ruta sin permisos de ejecución.
- **Estado:** ✅ Corregido —`.on('error')` rechaza el arranque y muestra diálogo sin duplicarlo en `exit`—.

### EL-03 — `second-instance` inactivo durante el arranque
- **Ubicación:** `electron/main.cjs:693-700`, `:534-535`
- **Código:** `if (mainWindow && !mainWindow.isDestroyed()) {...}` con `mainWindow`/`serverPort` aún `null`; `if (creatingWindow) return;`
- **Impacto:** abrir una segunda instancia mientras se espera al servidor no enfoca nada; clics rápidos en el Dock se descartan; en macOS hay `unhandled rejection`.
- **Reproducción:** lanzar el exe dos veces seguidas antes de que termine el health check.
- **Estado:** ✅ Corregido —arranque y creación compartidos como promesas; clics rápidos no se descartan y macOS tiene `.catch()`—.

### EL-04 — Ventana oculta huérfana si falla `loadURL` al reactivar
- **Ubicación:** `electron/main.cjs:539-544`, `:557`, `:562-573`, `:586-589`, `:725-728`
- **Código:** `new BrowserWindow({ show: false })` y `await window.loadURL(...)` cuyo `catch` solo muestra un diálogo.
- **Impacto:** queda una ventana invisible viva; `activate` ya no ve `getAllWindows().length === 0` y la app queda irrecuperable.
- **Reproducción:** en macOS, matar el servidor, cerrar la ventana y volver a pulsar el Dock.
- **Estado:** ✅ Corregido —si falla `loadURL`, se destruye la ventana y se limpia `mainWindow`—.

### EL-05 — `Menu.setApplicationMenu(null)` deja macOS sin salida estándar
- **Ubicación:** `electron/main.cjs:703`, `:733-739`
- **Código:** `Menu.setApplicationMenu(null);` con `window-all-closed` que no hace `quit()` en darwin.
- **Impacto:** no hay Acerca de/Ocultar/Salir ni Cmd+Q; queda un proceso residente sin ventana.
- **Reproducción:** cerrar la ventana en macOS y pulsar Cmd+Q.
- **Estado:** ✅ Corregido —menú mínimo en macOS con Ocultar/Ocultar otros/Salir y Editar—.

### EL-06 — `NODE_ENV=production` sin comprobar `dist/index.html`
- **Ubicación:** `electron/main.cjs:454-462`; `server.ts:1979-1993`
- **Código:** `NODE_ENV: 'production'` + `ASTRA_DIST_DIR: path.join(root, 'dist')`.
- **Impacto:** `electron:dev` sobre un checkout sin `build` pasa la verificación pero carga una página en blanco.
- **Reproducción:** `npm install && npm run electron:dev` sin `npm run build`.
- **Estado:** ✅ Corregido —se comprueba `dist/index.html` antes de forzar `NODE_ENV=production`—.

### EL-07 — `ASTRA_BIND_HOST` no loopback rompe los probes
- **Ubicación:** `electron/main.cjs:289`, `:538`, `:586`; `server.ts:2019`
- **Código:** `host: '127.0.0.1'` / `bridgeOrigin = http://127.0.0.1:${port}` frente a `BIND_HOST` heredado del padre.
- **Impacto:** tras ~24 s aparece «El servidor local de Astra no respondió» aunque esté funcionando en otra IP.
- **Reproducción:** `set ASTRA_BIND_HOST=192.168.1.50 && npm run electron:dev`.
- **Estado:** ✅ Corregido —se fuerza `ASTRA_BIND_HOST=127.0.0.1` en el proceso hijo—.

### EL-08 — `MAX_LISTED_FILES` comprobado solo al entrar en la recursión
- **Ubicación:** `electron/main.cjs:592-605`
- **Código:** `if (collected.length >= MAX_LISTED_FILES) throw ...` fuera del `for`.
- **Impacto:** una carpeta plana con 60.000 archivos inserta los 60.000 y puede bloquear/OOM el proceso principal.
- **Reproducción:** crear 60.000 archivos en la raíz y elegir la carpeta.
- **Estado:** ✅ Corregido —comprobación del límite dentro del bucle, antes de cada `push`—.

### EL-09 — Junctions/symlinks se omiten silenciosamente en el backup
- **Ubicación:** `electron/main.cjs:601-605`
- **Código:** `if (entry.isDirectory()) {...} if (!entry.isFile()) continue;`
- **Impacto:** `isDirectory()` e `isFile()` son `false` para enlaces: se descartan carpetas enteras sin aviso.
- **Reproducción:** `mklink /J` dentro de la carpeta elegida hacia otra con archivos.
- **Estado:** ✅ Corregido —enlaces resueltos con `realpath`, rechazo fuera de raíz, avisos en el payload y prevención de ciclos—.

### EL-10 — Expulsión FIFO de raíces autorizadas
- **Ubicación:** `electron/main.cjs:646-649`
- **Código:** `if (allowedReadRoots.size >= MAX_READ_ROOTS) allowedReadRoots.delete(allowedReadRoots.values().next().value);`
- **Impacto:** al elegir una novena carpeta se retira la autorización de la primera y fallan sus sincronizaciones automáticas.
- **Reproducción:** elegir 9 carpetas y sincronizar la primera.
- **Estado:** ✅ Corregido —error claro en vez de expulsión FIFO; las subcarpetas cubiertas no gastan slot—.

### EL-11 — Errores de FS crudos llegaban al usuario
- **Ubicación:** `electron/main.cjs:645`, `:657-658`
- **Código:** `await fsp.realpath(...)` / `await fsp.stat(resolved)` sin `try/catch`.
- **Impacto:** si la carpeta desaparece entre el diálogo y la validación, se muestra `ENOENT: ...` sin mensaje accionable.
- **Reproducción:** desconectar un pendrive justo al confirmar la selección.
- **Estado:** ✅ Corregido —`safeRealpath`/`safeStat` y mensajes en español—.

### EL-12 — Caché de sesión fire-and-forget: el logout puede no persistirse
- **Ubicación:** `src/services/astraDriveAccount.ts:73-81`; `electron/main.cjs:628-635`
- **Código:** `void bridge(session)` frente a `fs.writeFileSync(...)` / `fs.unlinkSync(...)`.
- **Impacto:** cerrar sesión y salir rápido deja `astra-session.json` con la sesión anterior; al relanzar vuelve autenticado. Errores de escritura quedan como rejections invisibles.
- **Reproducción:** login → logout → Alt+F4 inmediato → relanzar.
- **Relacionado:** CFG-03.
- **Estado:** ✅ Corregido —`saveSession` y el logout esperan `setSessionCache`—.

### EL-13 — Prioridad ciega de la caché en disco sin validar token
- **Ubicación:** `src/services/astraDriveAccount.ts:65-70`
- **Código:** `const cached = bridge?.getSessionCache?.(); if (cached) return cached;`
- **Impacto:** un token antiguo o corrupto gana sobre un localStorage válido; el `/load` devuelve 401 y parece que la cuenta desapareció.
- **Reproducción:** dejar un `astra-session.json` viejo con localStorage válido.
- **Estado:** ✅ Corregido —validación de `token`/`accountId` y fallback a localStorage—.

### EL-14 — Declaraciones de tipos que no coinciden con el preload
- **Ubicación:** `src/types/desktop.d.ts:41`, `:45-46`
- **Código:** `readFile?: (...) => Promise<Uint8Array | string>;` frente a `preload.cjs:40` que siempre devuelve base64.
- **Impacto:** callers escriben ramas muertas y creen que pueden recibir binario; enmascara errores de versión del bridge.
- **Reproducción:** confiar en `Uint8Array` desde TypeScript y ejecutar en Electron.
- **Estado:** ✅ Corregido —tipos ajustados al runtime (`Promise<string>`, `warnings`, etc.)—.

### EL-15 — Sondeo `/api/health` inexistente en el arranque
- **Ubicación:** `electron/main.cjs:283`, `:326-332`
- **Código:** `const ASTRA_PROBES = ['/api/health', '/api/shares/config', '/api/astradrive/load'];`
- **Impacto:** `server.ts` no define esa ruta; en dev responde HTML y `fetchJson` rechaza «no devolvió JSON» en cada comprobación de identidad. Una petición inútil y ruido en consola.
- **Reproducción:** arrancar Electron y observar la primera petición de `checkAstraIdentity`.
- **Estado:** ✅ Corregido —probe muerto eliminado; quedan los dos sondeos con firma fuerte—.

---

## 4. Contexto y sincronización de estado (`CTX`)

### CTX-01 — Cambios de ajustes/perfil/servidores/índice nunca se guardan y se revierten
- **Ubicación:** `src/context/DisboxContext.tsx:590-604`, `:1073-1084`; `server.ts:1706`
- **Código:** `useEffect(..., [files, folders, activities]);` mientras el auto-sync envía también `account`, `servers`, `settings`, `discordSyncState`.
- **Impacto:** el servidor rechaza por revisión y `applyAstraCloudSave` restaura los ajustes antiguos ~1,2 s después. Imposible conservar tema, perfil o canales con sesión Astra iniciada.
- **Reproducción:** login Astra → cambiar tema → esperar 2 s → vuelve al anterior (`conflict: true` en Network).
- **Estado:** ✅ Corregido —revisión del workspace también con ajustes/perfil/servidores; cambios remotos excluidos por firma—.

### CTX-02 — Bucle infinito de auto-sync
- **Ubicación:** `src/context/DisboxContext.tsx:733-788`, `:1050-1084`
- **Código:** `setAccount({ ...prev, updatedAt: Date.now() })`, `setSettings({ ...prev, ...incoming })`, `setDiscordSyncState(nextSync)` sin comparación de cambios.
- **Impacto:** cada respuesta dispara otra sincronización 1,2 s después: tráfico, CPU, batería y posibles 429.
- **Reproducción:** iniciar sesión y observar Network sin tocar nada.
- **Estado:** ✅ Corregido —comparación estable por serialización; sin objetos nuevos si no hay cambios—.

### CTX-03 — El cliente ignora `conflict` y muestra «sincronizado»
- **Ubicación:** `src/context/DisboxContext.tsx:983-1002`, `:1060-1066`; `server.ts:1706-1712`
- **Código:** `applyAstraCloudSave(res.cloudSave); setAstraLastSyncAt(Date.now());` sin leer `res.conflict`.
- **Impacto:** falsa sensación de respaldo: el servidor conservó la copia del otro dispositivo.
- **Reproducción:** dos dispositivos con revisiones distintas y sincronizar el antiguo.
- **Estado:** ✅ Corregido —`res.conflict` muestra `res.message` y no actualiza `astraLastSyncAt`—.

### CTX-04 — `updatedAt` del perfil fabricado en cada lectura
- **Ubicación:** `src/context/DisboxContext.tsx:736-748`; `server.ts:336-341`
- **Código:** `return { ...prev, ..., updatedAt: Date.now() };`
- **Impacto:** el servidor elimina `updatedAt`, así que la protección nunca se ejecuta y un perfil viejo gana la comparación.
- **Reproducción:** A cambia nombre; B con perfil antiguo hace login y edita un archivo; A recarga.
- **Estado:** ✅ Corregido —`updatedAt` remoto preservado o 0; ya no se fabrica—.

### CTX-05 — Borrar el último canal deja un webhook fantasma como primario
- **Ubicación:** `src/context/DisboxContext.tsx:1425-1434` vs `:1383-1387`, `:1086-1095`
- **Código:** `deleteChannel` no limpia `primaryWebhookUrl` cuando `deleteServer` sí lo hace.
- **Impacto:** renombrar/subir/restaurar sigue enviando peticiones al canal eliminado.
- **Reproducción:** eliminar el único canal real y renombrar un archivo.
- **Estado:** ✅ Corregido —`deleteChannel` limpia `primaryWebhookUrl`—.

### CTX-06 — Servidor nuevo: índice y fichas acaban en el webhook antiguo
- **Ubicación:** `src/context/DisboxContext.tsx:284-293`, `:1357-1360`, `:1199`, `:1773-1814`
- **Código:** `findFirstRealWebhook` recorre en orden y el nuevo servidor se añade al final.
- **Impacto:** el índice se crea en el canal nuevo pero las fichas `DISBOX:FILE` van al viejo; restaurar desde el índice no encuentra archivos.
- **Reproducción:** conectar webhook A, luego B, subir un archivo y restaurar desde B.
- **Estado:** ✅ Corregido —`addServer`/`addChannel` usan y actualizan el webhook elegido—.

### CTX-07 — Copia remota con `servers: []` ignorada
- **Ubicación:** `src/context/DisboxContext.tsx:750-754`
- **Código:** `if (Array.isArray(save?.servers) && save.servers.length > 0) { ... }`
- **Impacto:** los servidores borrados legítimamente en otro dispositivo resucitan al hacer login.
- **Reproducción:** A elimina todos los servidores y sincroniza; B hace login.
- **Estado:** ✅ Corregido —`servers: []` se aplica como borrado legítimo—.

### CTX-08 — Contadores de sincronización descartan el `0` remoto
- **Ubicación:** `src/context/DisboxContext.tsx:782-783`
- **Código:** `Number(incoming.syncedFilesCount) || local.syncedFilesCount || 0`
- **Impacto:** tras borrar todo, el modal sigue mostrando los contadores anteriores.
- **Reproducción:** sincronizar 20 archivos, borrarlos y sincronizar desde otro dispositivo.
- **Estado:** ✅ Corregido —comprobación numérica explícita; el 0 remoto ya no se descarta—.

### CTX-09 — Restaurar/importar conserva selección, búsqueda, filtros y vista
- **Ubicación:** `src/context/DisboxContext.tsx:708`, `:1273-1277`, `:2555-2560`; `src/App.tsx:341-351`
- **Código:** se reemplazan bibliotecas pero no se limpian `selectedFileIds`, `searchQuery`, `categoryFilter`, `selectedTagFilter`, `driveView`.
- **Impacto:** barra con «N seleccionados» apuntando a IDs inexistentes o biblioteca que parece vacía por una búsqueda anterior.
- **Reproducción:** buscar, seleccionar, restaurar desde Discord.
- **Estado:** ✅ Corregido —`clearWorkspaceViewState()` limpia selección, búsqueda, filtros y vista—.

### CTX-10 — El backup etiqueta el archivo equivocado al haber duplicado de nombre
- **Ubicación:** `src/context/DisboxContext.tsx:2458-2466`
- **Código:** búsqueda por `folderId + name` sin comprobar que sea el archivo recién subido.
- **Impacto:** falso positivo de integridad: el archivo manual se marca como respaldado y se trashará; el backup real queda sin etiqueta.
- **Reproducción:** crear `report.pdf` manual y hacer backup de una carpeta con otro `report.pdf`.
- **Estado:** ✅ Corregido —se etiqueta el `DisboxFile` devuelto por la subida—.

### CTX-11 — Vaciar la papelera de N archivos genera N+1 PATCHes del índice
- **Ubicación:** `src/context/DisboxContext.tsx:2034-2049`
- **Código:** `syncUpdatedFileToDiscord(file)` por archivo (que ya encola patch) + `scheduleIndexPatch(...)` global.
- **Impacto:** 50 archivos → 51 escrituras secuenciales del índice, lentitud visible y riesgo de 429.
- **Reproducción:** seleccionar 50 archivos y «Mover a papelera».
- **Estado:** ✅ Corregido —un único PATCH global en lotes vía `skipIndexPatch`—.

### CTX-12 — Restaurar con la carpeta aún en papelera pierde la ubicación original
- **Ubicación:** `src/context/DisboxContext.tsx:2060-2069`
- **Código:** `folderId: previousFolder ? previousFolderId : null, previousFolderId: null`
- **Impacto:** el archivo queda huérfano en raíz para siempre; `restoreFolder` ya no puede reasociarlo.
- **Reproducción:** papelera una carpeta, restaurar solo el archivo y luego restaurar la carpeta.
- **Estado:** ✅ Corregido —se conserva `previousFolderId` cuando la carpeta sigue en papelera—.

### CTX-13 — Renovación de URLs descarta el resultado de `upsertFileMessages`
- **Ubicación:** `src/context/DisboxContext.tsx:1317-1334`
- **Código:** `DiscordSyncService.upsertFileMessages(webhookUrl, targetFile).catch(...)` sin aplicar el resultado ni refrescar el índice.
- **Impacto:** el índice puede apuntar a mensajes borrados y la restauración pierde partes.
- **Reproducción:** archivo cerca del límite de 2000 caracteres, renovar enlaces y restaurar.
- **Estado:** ✅ Corregido —se aplica el resultado de `upsertFileMessages` y se refresca el índice—.

### CTX-14 — `exportManifestJson` revoca el blob URL en el mismo tick
- **Ubicación:** `src/context/DisboxContext.tsx:2522-2529`
- **Código:** `a.click(); ... URL.revokeObjectURL(url);`
- **Impacto:** descarga intermitentemente abortada o vacía en Firefox/Safari.
- **Reproducción:** pulsar «Exportar manifiesto» en esos navegadores.
- **Estado:** ✅ Corregido —`URL.revokeObjectURL` diferido 1 s—.

### CTX-15 — Escrituras a `localStorage` sin `try/catch` en los effects
- **Ubicación:** `src/context/DisboxContext.tsx:541-588`
- **Código:** `localStorage.setItem(STORAGE_KEYS.FILES, JSON.stringify(files));`
- **Impacto:** `QuotaExceededError`/`SecurityError` desmonta el árbol de React (no hay Error Boundary, ver UX-01).
- **Reproducción:** llenar la cuota o modo privado restrictivo y cambiar un archivo.
- **Relacionado:** UX-02 (misma causa en `App.tsx`).
- **Estado:** ✅ Corregido —`safeStorageSet`/`safeStorageRemove` con `try/catch`—.

### CTX-16 — `importManifestJson` inyecta datos sin validar
- **Ubicación:** `src/context/DisboxContext.tsx:2532-2560`; `src/App.tsx:388`, `:369`
- **Código:** solo comprueba que existan los arrays; luego `file.tags.some(...)`, `file.chunks.some(...)`.
- **Impacto:** `TypeError` al buscar o filtrar por servidor tras importar un manifiesto antiguo.
- **Reproducción:** importar `{"files":[{"id":"x","name":"a.txt","size":1,"chunks":[]}],...}` sin `tags` y escribir en el buscador.
- **Estado:** ✅ Corregido —normalización y validación de todo el manifiesto importado—.

### CTX-17 — Índice construido con una instantánea anterior al `await`
- **Ubicación:** `src/context/DisboxContext.tsx:1808-1814`, `:1821-1824`
- **Código:** `const nextFilesList = [fileWithRecord, ...filesRef.current]; await scheduleIndexPatch(...)`.
- **Impacto:** una subida que termina mientras tanto no entra en el índice: archivo ausente al restaurar.
- **Reproducción:** subida grande + guardar documento desde el editor antes de que termine.
- **Estado:** ✅ Corregido —el PATCH se construye dentro del mutex con la ref vigente—.

### CTX-18 — `syncAllToDiscord` sobreescribe cambios ocurridos durante el bucle
- **Ubicación:** `src/context/DisboxContext.tsx:1213-1227`
- **Código:** `filesRef.current = updatedFiles; foldersRef.current = updatedFolders;` con copias tomadas al inicio.
- **Impacto:** pérdida real de metadatos: un archivo subido durante la sincronización desaparece de la lista.
- **Reproducción:** «Sincronizar todo» con muchos archivos y soltar uno mientras corre.
- **Estado:** ✅ Corregido —se releen refs tras cada `await` y se fusiona por ID—.

### CTX-19 — `trashPurgeStartedRef` no se reinicia al cambiar de cuenta
- **Ubicación:** `src/context/DisboxContext.tsx:498`, `:2300-2302`, `:2307`
- **Código:** la bandera se mantiene `true` aunque el efecto se recrea con otro token.
- **Impacto:** la purga inicial no se ejecuta para la cuenta nueva; solo el intervalo de 5 min.
- **Reproducción:** cambiar de cuenta y recargar antes de 5 min con elementos de >30 días.
- **Estado:** ✅ Corregido —purga con clave por cuenta; se reinicia al cambiar de token—.

### CTX-20 — `skipAstraAutoSyncRef` global se consume en el re-run equivocado
- **Ubicación:** `src/context/DisboxContext.tsx:1053-1055`, `:713`, `:818`, `:1072`
- **Código:** `if (skipAstraAutoSyncRef.current) { skipAstraAutoSyncRef.current = false; return; }`
- **Impacto:** un cambio local legítimo (p. ej. el commit de una subida) consume el flag y nunca se sincroniza.
- **Reproducción:** iniciar sesión con workspace remoto más reciente mientras termina una subida.
- **Estado:** ✅ Corregido —skip por firma del cambio, no booleano global—.

### CTX-21 — Borrado definitivo no espera al PATCH del índice
- **Ubicación:** `src/context/DisboxContext.tsx:1996-2006`
- **Código:** `(async () => { ... await scheduleIndexPatch(...); })().catch(console.warn);` sin `await` externo.
- **Impacto:** durante segundos el índice sigue apuntando a fichas borradas; si se cierra la app queda corrupto.
- **Reproducción:** «Eliminar definitivamente» y recargar inmediatamente.
- **Estado:** ✅ Corregido —`permanentlyRemove` espera el PATCH del índice—.

---

## 5. UI, accesibilidad e integración (`UX`)

### UX-01 — No hay Error Boundary: un fallo de render deja la app en blanco
- **Ubicación:** `src/main.tsx:5`; `index.html:6-29`
- **Código:** `createRoot(document.getElementById('root')!).render(<App />);`
- **Impacto:** React 19 desmonta todo el árbol; los listeners globales solo registran errores, no muestran fallback.
- **Reproducción:** `localStorage.setItem('disbox_files_v2','{"oops":true}')` y recargar.
- **Estado:** ✅ Corregido —Error Boundary con pantalla de error, recarga y limpieza de claves—.

### UX-02 — `localStorage` sin protección en la ruta crítica de `App.tsx`
- **Ubicación:** `src/App.tsx:46`, `:299`, `:304`
- **Código:** `localStorage.getItem('disbox_has_connected_v2')`, `setItem(...)`, `removeItem(...)` sin `try/catch`.
- **Impacto:** en modo privado o con cuota llena, la app muere al conectar o desconectar.
- **Reproducción:** abrir con `localStorage` bloqueado y pulsar «Conectar».
- **Relacionado:** CTX-15.
- **Estado:** ✅ Corregido —helpers `safeGet`/`safeSet`/`safeRemove`—.

### UX-03 — Sin sincronización entre pestañas
- **Ubicación:** `src/App.tsx:44-47`, `:303-306`; `src/context/DisboxContext.tsx:541-563`
- **Código:** cada pestaña inicializa su estado y escribe el array completo; no hay listener `storage`/`BroadcastChannel`/`visibilitychange`.
- **Impacto:** dos pestañas se sobrescriben; un archivo borrado en A «resucita» por B; desconectar en A no cierra la sesión en B.
- **Reproducción:** borrar un archivo en A y marcar otro en B.
- **Estado:** ✅ Corregido —listener `storage` con comparación de valor y debounce—.

### UX-04 — Drag & drop fantasma en la pantalla de conexión
- **Ubicación:** `src/App.tsx:114-211`, `:453-456`
- **Código:** los `useEffect` de `dragenter/dragover/drop` se registran antes del `if (!isConnected) return ...`.
- **Impacto:** soltar un archivo en la pantalla inicial dispara una subida contra servidores no configurados.
- **Reproducción:** borrar la flag de conexión, recargar y soltar un archivo.
- **Estado:** ✅ Corregido —guardias `!isConnected` en los handlers de drag&drop—.

### UX-05 — «Desconectar» solo borra la flag, no los datos locales
- **Ubicación:** `src/App.tsx:303-306` vs `src/context/DisboxContext.tsx:216-226`, `:541-588`
- **Código:** `localStorage.removeItem('disbox_has_connected_v2');`
- **Impacto:** al reconectar reaparecen archivos, carpetas, actividad y tokens de share (`astra_share_admin_tokens_v1`).
- **Reproducción:** desconectar, volver a conectar.
- **Estado:** ✅ Corregido —se aclara la política: «Cerrar sesión Astra (tus datos siguen aquí)» conserva el catálogo—.

### UX-06 — `formatBytes` devuelve `undefined`/`NaN undefined`
- **Ubicación:** `src/utils/crypto.ts:106-113`
- **Código:** `const i = Math.floor(Math.log(bytes) / Math.log(k)); ... sizes[i]`
- **Impacto:** `formatBytes(1125899906842624)` → `1 undefined`; `formatBytes(-1)` → `NaN undefined`.
- **Reproducción:** importar un manifiesto con `size: -1` o `>= 1024^5`.
- **Estado:** ✅ Corregido —`formatBytes` robusto para negativos, 0, NaN, Infinity y PB+—.

### UX-07 — No existe `formatDate` compartido
- **Ubicación:** `src/components/FileExplorer/FileTable.tsx:51-57`; `Activity/ActivityModal.tsx:34-37`; `PreviewModal/PreviewModal.tsx:322`
- **Código:** `toLocaleDateString('es-ES', ...)`, `toLocaleDateString()` y `toLocaleString('es-ES')` mezclados.
- **Impacto:** la misma fecha se muestra en tres formatos y años de dos dígitos, según el idioma del SO.
- **Reproducción:** comparar fecha de un archivo en Detallado, Vista previa e Historial.
- **Estado:** ✅ Corregido —`formatDate` compartido en es-ES con año de 4 dígitos—.

### UX-08 — `.webm` de audio se clasifica como vídeo
- **Ubicación:** `src/utils/mediaTypes.ts:26`, `:49-51`, `:56-59`; `MediaPlayer.tsx:77-79`, `:121`, `:315-337`
- **Código:** `webm` está en `VIDEO_EXTENSIONS` y en `AUDIO_EXTENSIONS`; antes ganaba la extensión.
- **Impacto:** `<video>` con Blob `audio/webm` → «Este navegador no puede reproducir el vídeo».
- **Reproducción:** subir `voice.webm` con MIME `audio/webm` y reproducir.
- **Relacionado:** ST-16 (misma causa raíz).
- **Estado:** ✅ Corregido —prioridad de MIME antes que extensiones—.

### UX-09 — Tablas de extensiones duplicadas y sensibles a mayúsculas
- **Ubicación:** `src/utils/fileIcons.tsx:17-34`; `mediaTypes.ts:40-52`; `App.tsx:402-406`; `Analytics/AnalyticsView.tsx:107-111`
- **Código:** `['jpg','jpeg','png',...].includes(extension)` frente a `extensionOf()` que sí hace `.toLowerCase()`.
- **Impacto:** `FOTO.JPG` muestra icono genérico y `respaldo.BZ2` no aparece en «Archivos»; listas inconsistentes (`bz2`, `csv`, `xml`, `heic`, `opus`).
- **Reproducción:** importar manifiesto con esos nombres y filtrar.
- **Estado:** ✅ Corregido —extensiones normalizadas con `extensionOf`—.

### UX-10 — `concurrencyLimit` es un ajuste muerto con texto engañoso
- **Ubicación:** `src/types/disbox.ts:147`; `Strategy/StrategyView.tsx:167-196`; `storageEngine.ts:557`
- **Código:** «Cuántas partes se suben a la vez» pero el motor usa `for (...) await fetchWithDiscordRetry(...)`.
- **Impacto:** el usuario baja a 1 para evitar rate limits y no cambia nada.
- **Reproducción:** subir 40 MB con el ajuste en 1 y en 4.
- **Estado:** ✅ Corregido —control de concurrencia sustituido por aviso de subida secuencial—.

### UX-11 — `defaultChunkSizeMb` duplicado; una copia nunca se lee
- **Ubicación:** `src/types/disbox.ts:126`, `:146`; `DisboxContext.tsx:392-395`, `:1750`; `StrategyView.tsx:147-154`
- **Código:** `settings.strategy.defaultChunkSizeMb` solo se escribe; la subida usa `settings.defaultChunkSizeMb`.
- **Impacto:** estados inválidos permitidos: el slider muestra un tamaño y las peticiones usan otro.
- **Reproducción:** importar JSON con ambos valores distintos.
- **Estado:** ✅ Corregido —se usa `settings.defaultChunkSizeMb` y se avisa de discrepancias—.

### UX-12 — Estado «Cifrado» mostrado sin flujo real
- **Ubicación:** `src/types/disbox.ts:70-71`; `crypto.ts:38-103`; `FileTable.tsx:70`
- **Código:** `if (file.isEncrypted) return { label: 'Cifrado', ... }` sin ningún import de `encryptBuffer` en `src/`.
- **Impacto:** importar `isEncrypted: true` muestra la insignia pero los bytes se descargan en claro; comentario «Zero-Knowledge Storage» engañoso.
- **Relacionado:** ST-13, ST-17.
- **Estado:** ✅ Corregido —etiqueta «Cifrado (metadatos)» y texto «zero-knowledge» retirado—.

### UX-13 — Tema «Midnight OLED» no existe en CSS
- **Ubicación:** `src/index.css:31-59`; `types/disbox.ts:130`; `SettingsModal.tsx:50-55`, `:185`
- **Código:** hay reglas para `nanobanana` y `emerald`, pero no para `midnight`.
- **Impacto:** elegir el tema guarda `data-theme="midnight"` y la UI no cambia nada.
- **Reproducción:** Ajustes → Tema → Midnight OLED.
- **Estado:** ✅ Corregido —tema `midnight` añadido en CSS con acentos índigo fríos—.

### UX-14 — `prefers-reduced-motion` solo cubre dos transiciones
- **Ubicación:** `src/index.css:267-272`; `App.tsx:631`; `PreviewModal.tsx:235`; `ConfirmModal.tsx:29`
- **Código:** solo `.rounded-xl, .rounded-2xl { transition: none; }`; persisten `animate-bounce`, `animate-spin`, `animate-in zoom-in`.
- **Impacto:** usuarios con sensibilidad al movimiento siguen viendo rebotes y spinners.
- **Reproducción:** activar «Reducir movimiento» y arrastrar un archivo.
- **Estado:** ✅ Corregido —`prefers-reduced-motion` desactiva animaciones, transiciones y escalados—.

### UX-15 — `ConfirmModal` sin semántica de diálogo
- **Ubicación:** `src/components/Common/ConfirmModal.tsx:28-29`, `:31-32`, `:42-47`
- **Código:** `<div className="fixed inset-0 z-50 ...">` sin `role="dialog"`, `aria-modal`, autofoco ni `Escape`; icono de papelera rojo siempre.
- **Impacto:** lectores de pantalla no anuncian el diálogo, Tab sale al fondo y los avisos no destructivos parecen borrados.
- **Reproducción:** provocar un error de subida y pulsar Escape.
- **Estado:** ✅ Corregido —`role="dialog"`, Escape, autofoco, trap de foco e icono condicional—.

### UX-16 — Selectores de tema con `role="radio"` fuera de un `radiogroup`
- **Ubicación:** `src/components/SettingsModal/SettingsModal.tsx:180-188`
- **Código:** `<div role="radio" ... onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') ... }}>`
- **Impacto:** patrón ARIA inválido, sin navegación por flechas; Space activa el tema y desplaza el contenedor.
- **Reproducción:** Tab hasta un tema y pulsar Espacio.
- **Estado:** ✅ Corregido —`radiogroup`, `aria-label` y `preventDefault()` en Space—.

### UX-17 — Estado offline mostrado como «0 enlaces activos»
- **Ubicación:** `src/services/shareLinks.ts:85-104`; `AnalyticsView.tsx:74-83`, `:161-165`
- **Código:** `try { await request(.../peek); return 1; } catch { return 0; }`
- **Impacto:** sin red el KPI muestra `0`, indistinguible de «todos caducados»; no se reconsulta al recuperar conexión.
- **Reproducción:** crear enlace, desactivar red, entrar en Analytics, reactivar red.
- **Estado:** ✅ Corregido —devuelve `null` en error, UI muestra «—» y reconsulta en `online`—.

### UX-18 — `matchMedia.addEventListener` sin fallback
- **Ubicación:** `src/context/DisboxContext.tsx:571-583`
- **Código:** `media.addEventListener('change', applyColorMode);`
- **Impacto:** en Safari ≤13/WebViews antiguos lanza `TypeError` y, sin Error Boundary, desmonta la app al elegir «Sistema».
- **Reproducción:** WebView antiguo → Ajustes → Modo de color → Sistema.
- **Estado:** ✅ Corregido —polyfill de `MediaQueryList.addEventListener` en `main.tsx`—.

### UX-19 — Entradas IndexedDB heredadas nunca caducaban
- **Ubicación:** `src/utils/chunkStorage.ts:22-41`, `:115-130`
- **Código:** la migración a v2 creaba `chunkMeta` pero no rellenaba `storedAt` de los chunks existentes.
- **Impacto:** esos chunks se leían con la rama legacy pero nunca eran visitados por `pruneOldEntries`: caché sin límite.
- **Reproducción:** BD v1 con `{data: ArrayBuffer}`, actualizar y comprobar `chunkMeta` vacío semanas después.
- **Estado:** ✅ Corregido —`DB_VERSION = 3` con migración y normalización—.

---

## 6. Lanzador, build y configuración (`CFG`)

### CFG-01 — `package.json` sin campo `engines`
- **Ubicación:** `package.json:7-17`
- **Código:** Vite `^8.3.0` (requiere Node ≥20.19/22.12) sin `"engines"`.
- **Impacto:** `npm install` en Node 18 termina bien y `npm run dev` falla en runtime.
- **Reproducción:** instalar con Node 18 y ejecutar `dev`.
- **Estado:** ✅ Corregido —`"engines": { "node": ">=22.12.0" }`—.

### CFG-02 — Capability Gemini falsa y configuración Firebase muerta
- **Ubicación:** `metadata.json:5-7`; `firebase-applet-config.json:1-11`; `package.json:57`
- **Código:** `MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API` sin endpoint ni `GEMINI_API_KEY`; dependencia `firebase` y config con API key real sin ningún `import` en `src/`.
- **Impacto:** documento engañoso, peso innecesario en el instalador y superficie de configuración que nadie usa.
- **Reproducción:** buscar `GEMINI`/`firebase` en `server.ts` y `src/` → sin usos.
- **Estado:** ✅ Corregido —capability eliminada y `firebase-applet-config.json` borrado—. Las dependencias `firebase` y `@google/genai` se conservan porque `package-lock.json` las declara y regenerarlo estaba fuera de alcance; `.env.example` y `README.md` ya no las mencionan como requisito.

### CFG-03 — `request()` ignora `data.error` y no tiene timeout
- **Ubicación:** `src/services/astraDriveAccount.ts:46-58`
- **Código:** `throw new Error(data?.message || \`Error ${res.status} ...\`);`
- **Impacto:** un `413` del parser de Express devuelve `{error: 'request entity too large'}` y el usuario ve el genérico; una petición colgada bloquea la UI.
- **Reproducción:** enviar un `cloudSave` demasiado grande.
- **Relacionado:** EL-12, EL-13.
- **Estado:** ✅ Corregido —timeout de 30 s y fallback a `data.error`—.

### UI-01 — Comando inexistente en Ajustes
- **Ubicación:** `src/components/SettingsModal/SettingsModal.tsx:277`
- **Código:** `npm run electron` cuando `package.json` solo define `electron:dev`, `electron:build`, `electron:dir`.
- **Impacto:** el usuario copia un comando que falla con «Missing script».
- **Reproducción:** Ajustes → copiar el comando y ejecutarlo.
- **Estado:** ✅ Corregido —`npm run electron:dev`—.

### UI-02 — Límites obsoletos en la guía
- **Ubicación:** `src/components/Common/TutorialPage.tsx:542`
- **Código:** «Una lectura admite hasta 5.000 archivos y 512 MB en Electron».
- **Impacto:** contradice `electron/main.cjs:25` (`MAX_LISTED_FILES = 50000`) y el hecho de que el límite es por archivo, no por carpeta.
- **Reproducción:** leer el paso de backup en la guía.
- **Estado:** ✅ Corregido —50.000 archivos, 512 MB por archivo, sin límite por carpeta—.

### UI-03 — Etiquetas HTML literales en la guía
- **Ubicación:** `src/components/Common/TutorialPage.tsx:433`, `:434`, `:505`, `:538`, `:539`, `:540`, `:733`, `:737`
- **Código:** `Bullets` renderiza `<span>{item}</span>`, así que `<code>.env.local</code>` se ve como texto.
- **Impacto:** 11 etiquetas visibles como texto en la guía (verificado en vivo con `g` → Ver).
- **Reproducción:** abrir la guía y buscar `<code>` en el texto de la página.
- **Estado:** ✅ Corregido —fragments JSX con `<code>`/`<strong>` reales—.

### UI-04 — Fallos de accesibilidad detectados por Lighthouse
- **Ubicación:** `src/components/FileExplorer/ExplorerToolbar.tsx:495-510`
- **Código:** `<select>` sin `aria-label`, botón de orden con área táctil pequeña y botón de vista con `aria-label` distinto al texto visible.
- **Impacto:** puntuación de accesibilidad 0.81→0.89; `label-content-name-mismatch`, `select-name`, `target-size`.
- **Reproducción:** Lighthouse sobre `http://127.0.0.1:3000/`.
- **Estado:** ✅ Corregido —`aria-label="Ordenar por"`, `aria-label` de vista con el modo actual y área mínima 24×24—.

### UI-05 — `/robots.txt` devolvía el HTML de la app
- **Ubicación:** `server.ts` (ruta ausente antes de `/api/shares/config`)
- **Código:** cualquier ruta no API caía en el fallback del SPA.
- **Impacto:** Lighthouse marca `robots-txt` como fallo y los crawlers reciben HTML.
- **Reproducción:** `GET http://127.0.0.1:3000/robots.txt` → `200 text/html`.
- **Estado:** ✅ Corregido —endpoint `text/plain` con `Disallow: /`—.

### UI-06 — Contadores y fechas ambiguas en Cuenta
- **Ubicación:** `src/components/Account/AccountView.tsx:337-339`, `:605`, `:1037`, `:1052-1054`, `:1089-1091`
- **Código:** «0 página(s) de índice» con ID de índice presente; tres etiquetas distintas con texto «Última sincronización/sync».
- **Impacto:** parece que no hay índice y es imposible distinguir sync de Astra (nube) de sync del índice en Discord.
- **Reproducción:** abrir Cuenta con un índice de una sola página.
- **Estado:** ✅ Corregido —la raíz cuenta como página y las etiquetas indican el origen—.

### UX-20 — Atajos `?` / `g` pueden apilar modales
- **Ubicación:** `src/App.tsx:295-303`
- **Código:** `if (e.key === '?') setIsHelpModalOpen(true); if (e.key === 'g') setIsTutorialOpen(true);` sin comprobar `hasOpenModal()`.
- **Impacto:** se abren ayuda/guía sobre Ajustes o un preview: diálogos superpuestos, foco ambiguo y estado cruzado.
- **Reproducción:** abrir Ajustes y pulsar `?` o `g`.
- **Estado:** ✅ Corregido —`hasOpenModal()` también protege `?`/`g`—.

### UX-21 — `select-none` global impide copiar texto de previsualizaciones
- **Ubicación:** `src/App.tsx:520`; `PreviewModal.tsx:287`
- **Código:** `<div className="astra-app ... select-none">` con un `<pre>` sin `select-text`.
- **Impacto:** no se puede seleccionar ni copiar el contenido de `.txt`, logs o código.
- **Reproducción:** previsualizar un archivo de texto y arrastrar sobre el `<pre>`.
- **Estado:** ✅ Corregido —`<pre>` del preview con `select-text`—.

### UX-22 — `onDisconnect` es una prop ignorada en el Header
- **Ubicación:** `src/components/Header.tsx:23`, `:26`
- **Código:** `onDisconnect: () => void;` en la firma, pero ningún botón la invoca.
- **Impacto:** API muerta; no hay cierre de sesión desde la barra superior.
- **Reproducción:** revisar el Header: solo existe ruta real en `AccountView.tsx:247-254`.
- **Estado:** ✅ Corregido —prop muerta eliminada; la ruta real sigue en `AccountView`—.

### UX-23 — El menú `Nuevo` no cierra con Escape
- **Ubicación:** `src/components/FileExplorer/ExplorerToolbar.tsx:73-82`
- **Código:** solo registra `handleOutside` para `mousedown`; el menú de vistas sí tiene `handleEscape` en `:91-99`.
- **Impacto:** comportamiento de teclado inconsistente.
- **Reproducción:** abrir `Nuevo` y pulsar Escape.
- **Estado:** ✅ Corregido —Escape cierra el menú «Nuevo»—.

### UX-24 — Ciclo de carpetas/breadcrumb infinito
- **Ubicación:** `src/components/FolderModal/FolderModal.tsx:63`; `ExplorerToolbar.tsx:114-117`
- **Código:** `folders.filter(f => !folderToEdit || f.id !== folderToEdit.id)` solo excluye la carpeta editada, no sus descendientes.
- **Impacto:** se puede crear `A.padre = B`, `B.padre = A` y congelar la UI al calcular migas de pan.
- **Reproducción:** editar `A`, elegir `B` (subcarpeta) como padre, guardar y entrar en `B`.
- **Estado:** ✅ Corregido —se excluyen descendientes y se validan ciclos antes de guardar—.

### UX-25 — El selector de carpeta padre admite carpetas de la papelera
- **Ubicación:** `src/components/FolderModal/FolderModal.tsx:63`
- **Código:** el filtro no comprueba `deletedAt`.
- **Impacto:** una carpeta activa puede quedar hija de una eliminada y dejar de ser navegable.
- **Reproducción:** papelera una carpeta, editar otra y elegirla como padre.
- **Estado:** ✅ Corregido —el selector filtra carpetas en papelera—.

### UX-26 — `onTestServerWebhook` declarado pero nunca usado
- **Ubicación:** `src/components/Common/SidebarContextMenu.tsx:19-20`, `:74-83`
- **Código:** `onTestServerWebhook?: (serverId: string) => void;` no se desestructura ni se muestra.
- **Impacto:** el menú contextual de servidor no permite probar el webhook.
- **Reproducción:** clic derecho sobre un servidor: solo aparece «Gestionar Servidores».
- **Estado:** ✅ Corregido —prop muerta eliminada—.

### UX-27 — Menú contextual del sidebar sin clamp de viewport
- **Ubicación:** `src/components/Common/SidebarContextMenu.tsx:39-40`
- **Código:** `style={{ top: menu.y, left: menu.x }}` sobre un `fixed w-52`.
- **Impacto:** en 816×612 un clic cerca del borde derecho/inferior deja el menú fuera de pantalla.
- **Reproducción:** clic derecho sobre una carpeta junto al borde derecho del sidebar.
- **Estado:** ✅ Corregido —coordenadas clampadas al viewport (816×612 incluido)—.

### UX-28 — Extensión case-sensitive en el preview
- **Ubicación:** `src/components/PreviewModal/PreviewModal.tsx:49`
- **Código:** `['txt', 'md', 'csv'].includes(file.extension)` sin `extensionOf`.
- **Impacto:** `ARCHIVO.TXT`, `NOTAS.MD`, `DATOS.CSV` no muestran «Editar» aunque el visor sí los detecta.
- **Reproducción:** subir un `.TXT` en mayúsculas y abrir el preview.
- **Estado:** ✅ Corregido —ya usaba `extensionOf`; verificado en el parche final—.

### UX-29 — PreviewModal no es accesible ni cierra con Escape
- **Ubicación:** `src/components/PreviewModal/PreviewModal.tsx:152-153`
- **Código:** `<div className="fixed inset-0 z-50 ...">` sin `role="dialog"`, foco inicial ni Escape.
- **Impacto:** lectores de pantalla no lo anuncian; el usuario queda atrapado hasta pulsar la X.
- **Reproducción:** abrir un preview y pulsar Escape.
- **Estado:** ✅ Corregido —diálogo accesible, autofoco, Escape y trap de foco—.

### UX-30 — Base de enlace por defecto incorrecta
- **Ubicación:** `src/components/ShareModal/ShareModal.tsx:67`, `:79`
- **Código:** `setBase(cfg.lanBases[0] || cfg.localBase)` pero la primera opción visible es `config.localBase`.
- **Impacto:** el enlace/QR se genera con la IP LAN aunque la UI parezca seleccionar localhost; puede fallar en el mismo equipo.
- **Reproducción:** configurar LAN bases, abrir «Compartir» y ver el valor preseleccionado.
- **Estado:** ✅ Corregido —base preseleccionada `config.localBase`, la primera visible—.

### UX-31 — Modo «Solo QR» sigue mostrando enlace y botón Abrir
- **Ubicación:** `src/components/ShareModal/ShareModal.tsx:298`, `:324-332`
- **Código:** `{mode !== 'qr' && (...)}` cubre el input, pero el `<a href={shareUrl}>Abrir</a>` queda fuera.
- **Impacto:** contradice la opción elegida y expone la URL aunque se pidiera solo QR.
- **Reproducción:** seleccionar «Solo QR», generar y observar la sección inferior.
- **Estado:** ✅ Corregido —modo «Solo QR» oculta enlace y botón «Abrir»—.

### UX-32 — Temas «Discord Classic» y «Midnight OLED» no aplicaban nada
- **Ubicación:** `src/components/SettingsModal/SettingsModal.tsx:45`, `:51`; `src/index.css:31-59`
- **Código:** solo había overrides para `nanobanana` y `emerald`.
- **Impacto:** seleccionar un tema no cambiaba la interfaz.
- **Reproducción:** Ajustes → Tema → Discord Classic/Midnight.
- **Estado:** ✅ Parcial —`midnight` ya añadido en UX-13; `discord` es el baseline por diseño—.

### UX-33 — Reimportar el mismo JSON no dispara nada
- **Ubicación:** `src/components/SettingsModal/SettingsModal.tsx:80-93`
- **Código:** falta `e.target.value = ''` tras `readAsText(file)`.
- **Impacto:** restaurar dos veces el mismo backup requiere elegir otro archivo.
- **Reproducción:** restaurar `backup.json`, volver a abrir Ajustes y seleccionar el mismo archivo.
- **Estado:** ✅ Corregido —se limpia el input para permitir reimportar el mismo JSON—.

### UX-34 — La papelera ofrece Ver/Reproducir/Descargar
- **Ubicación:** `src/components/FileExplorer/ContentView.tsx:120-158`
- **Código:** `{!inTrash && (...)}` en `:134` solo cubre Compartir/Mover.
- **Impacto:** incoherencia con el menú contextual: archivos eliminados pueden abrirse y descargarse desde el panel de contenido.
- **Reproducción:** Papelera → seleccionar un archivo → comparar con el clic derecho.
- **Estado:** ✅ Corregido —la papelera oculta Ver/Reproducir/Descargar y el enlace de preview—.

### UX-35 — Clic en cualquier vista abre preview de archivos en papelera
- **Ubicación:** `FileTable.tsx:165`, `:348`; `FileGrid.tsx:123`; `IconView.tsx:35`; `TilesView.tsx:36`
- **Código:** `onClick={() => setPreviewFile(file)}` sin comprobar `deletedAt`.
- **Impacto:** contradice el menú contextual, que en papelera solo ofrece Restaurar/Eliminar definitivamente.
- **Reproducción:** abrir Papelera en cualquiera de esas vistas y hacer clic en un archivo.
- **Estado:** ✅ Corregido —clic y preview bloqueados para `file.deletedAt` en las 8 vistas—.

### UX-36 — Miniaturas fallidas quedan rotas permanentemente
- **Ubicación:** `src/components/FileExplorer/FileThumbnail.tsx:59-61`, `:87`, `:92`
- **Código:** `if (cached?.failed) { setUrl(null); return; }` y `entry.failed = true`.
- **Impacto:** un fallo temporal de red marca la caché como fallida y nunca reintenta hasta que cambie `updatedAt`.
- **Reproducción:** forzar un fallo al cargar una miniatura y recuperar la red.
- **Estado:** ✅ Corregido —`failedAt` con reintento a los 30 s y limpieza del timer—.

### UX-37 — Webhook de restauración obsoleto en SyncStatusModal
- **Ubicación:** `src/components/SyncModal/SyncStatusModal.tsx:33`, `:236`
- **Código:** `useState(getPrimaryRealWebhookUrl() || '')` y `if (!restoreWebhook && primaryWebhook) setRestoreWebhook(primaryWebhook)`.
- **Impacto:** si el webhook cambia con el modal cerrado, se conserva el anterior y la restauración usa el canal equivocado.
- **Reproducción:** abrir/cerrar con webhook A, cambiar a B, volver a abrir y pulsar «Recuperar con otro ID».
- **Estado:** ✅ Corregido —webhook de restauración se refresca al abrir el modal—.

### UX-38 — Spinners colgados si falla sincronización/restauración
- **Ubicación:** `src/components/SyncModal/SyncStatusModal.tsx:51-55`, `:69-80`
- **Código:** `setIsSyncing(true); await syncAllToDiscord(); setIsSyncing(false);` sin `try/finally`.
- **Impacto:** si la promesa rechaza, los botones quedan deshabilitados con «Guardando copia…».
- **Reproducción:** provocar un rechazo de red durante «Guardar catálogo en Discord».
- **Estado:** ✅ Corregido —`try/catch/finally` apaga los spinners siempre—.

### UX-39 — Seleccionar servidor en Almacenamiento no cambia el activo
- **Ubicación:** `src/components/ServersManager/ServerManagerView.tsx:541`
- **Código:** `onClick={() => setSelectedServerId(server.id)}`; el componente no desestructura `setActiveServerId`.
- **Impacto:** la tarjeta se resalta pero Mi unidad sigue filtrando por el servidor anterior del Header.
- **Reproducción:** activar A, entrar en Almacenamiento, pulsar B, volver a Mi unidad.
- **Estado:** ✅ Corregido —la selección también llama a `setActiveServerId`—.

### UX-40 — ChunkMapModal no propaga URLs renovadas
- **Ubicación:** `src/components/ChunkInspector/ChunkMapModal.tsx:38`
- **Código:** `await StorageEngine.reassembleAndDownload(file);` sin pasar `onUrlsRefreshed`.
- **Impacto:** la verificación renueva URLs pero el contexto no se actualiza; la siguiente descarga puede usar URLs viejas.
- **Reproducción:** archivo con URLs expiradas, verificar integridad y descargar sin recargar.
- **Estado:** ✅ Corregido —`onUrlsRefreshed` propagado y aplicado con `refreshFileChunkUrls`—.

### UX-41 — Conexión inicial muta estado antes de confirmar el índice
- **Ubicación:** `src/components/Auth/DisboxConnectScreen.tsx:61`, `:83`, `:104`, `:108`
- **Código:** validación por substring; `addServer(...)` y `clearDemoData()` antes de `initializeDiscordSync(...)`.
- **Impacto:** si falla la inicialización, ya se añadió el servidor y se borraron los datos demo aunque se muestre error.
- **Reproducción:** webhook válido pero sin permisos del bot para crear el mensaje índice.
- **Estado:** ✅ Corregido —validación antes de mutar, rollback del servidor y demo solo tras el éxito—.

### UX-42 — Space activa dos veces el botón de play/pausa
- **Ubicación:** `src/components/MediaPlayer/MediaPlayer.tsx:188-192`
- **Código:** `if (event.target instanceof HTMLInputElement) return;` —no excluye `HTMLButtonElement`—.
- **Impacto:** con foco en play/pausa, Space dispara el click nativo y el atajo global; el estado parece no cambiar.
- **Reproducción:** tabular hasta el botón de reproducir y pulsar Space.
- **Estado:** ✅ Corregido —Space ignora botones/enlaces/roles interactivos—.

### UX-43 — `createRoot()` duplicado al recargar `main.tsx` en HMR
- **Ubicación:** `src/main.tsx:168` (antes del parche)
- **Código:** `createRoot(document.getElementById('root')!).render(...)` sin reutilizar el root existente.
- **Impacto:** en desarrollo, cada HMR de `main.tsx` lanza «You are calling ReactDOMClient.createRoot() on a container that has already been passed to createRoot() before» y deja huérfanos del árbol anterior (`NotFoundError: removeChild`), con la Error Boundary interviniendo.
- **Reproducción:** con `npm run dev`, editar y guardar `src/main.tsx` dos veces y mirar la consola del navegador.
- **Estado:** ✅ Corregido —root cacheado en el contenedor (`__astraDriveRoot`) y reutilizado en cada ejecución del módulo—.

> Descartados por la auditoría: `deleteFolder`/`trashFolder` en `FolderGrid` (no es bug, `deleteFolder` ya mueve a papelera), etiquetas HTML literales en `TutorialPage` (ya son JSX real) y `ConfirmModal` (ya tiene Escape/ARIA/foco en la versión actual).

---

## 13. Auditoría nueva — almacenamiento y Discord (`NEW-A`)

> Auditoría excluyente: ninguno de estos hallazgos repite los 124 registros anteriores. Las líneas son las actuales tras aplicar los parches.

### NEW-A01 — Cooldown y reintentos dentro de la cola global
- **Ubicación:** `src/services/storageEngine.ts:137-162`, `:301-314`
- **Código:** `const waitMs = cooldownUntil - Date.now(); if (waitMs > 0) { await sleep(waitMs); }` y `res = await fetch(url, { ...init, signal: timed.signal });`
- **Impacto:** un 429 con `retry_after` bloqueaba toda la cola serializada; un webhook limitado retrasaba subidas a canales sanos. ST-07 corregía la clave del cooldown, no su ámbito.
- **Reproducción:** dos webhooks A y B; forzar 429 con `retry_after: 10000` en A e iniciar subida en B → B espera 10 s.
- **Corrección:** `enqueue` espera el cooldown antes de entrar en la cadena y cada tentativa se encola por separado; los `sleep` de backoff quedan fuera de la cola.
- **Estado:** ✅ Corregido

### NEW-A02 — Webhook real clasificado como sandbox
- **Ubicación:** `src/services/storageEngine.ts:454-469`
- **Código:** `if (cleanUrl.startsWith('simulated://') || cleanUrl.includes('example') || cleanUrl.includes('simulated')) { return { ok: true, latencyMs: 18, channelName: 'Canal Sandbox', rateLimited: false }; }`
- **Impacto:** un webhook real con `example` o `simulated` en el token se daba por sano sin ping, sin detectar rate limit y sin obtener IDs reales.
- **Reproducción:** introducir `https://discord.com/api/webhooks/123456789012345678/AbcExampleTokenXYZ` en «Probar webhook» → responde «Canal Sandbox» en 18 ms.
- **Corrección:** se valida primero `isRealDiscordWebhookUrl(cleanUrl)`; la rama sandbox solo se evalúa si no es un webhook real.
- **Estado:** ✅ Corregido

### NEW-A03 — El ping detecta 429 pero no registra el cooldown
- **Ubicación:** `src/services/storageEngine.ts:488-495`
- **Código:** `const isRateLimited = Boolean(data.rateLimited || res.status === 429); if (isRateLimited) { emitWebhookRateLimit(cleanUrl, data.retryAfterMs || 2000); }`
- **Impacto:** la UI avisaba del límite, pero la siguiente subida golpeaba de nuevo el mismo webhook y encadenaba más 429.
- **Reproducción:** webhook limitado → «Probar webhook» devuelve `rateLimited: true`; subir acto seguido → primer chunk rechazado.
- **Corrección:** se llama a `discordQueue.setCooldown(retryAfterMs, cleanUrl)` antes de emitir el evento.
- **Estado:** ✅ Corregido

### NEW-A04 — `single_server` filtraba a otro servidor
- **Ubicación:** `src/services/storageEngine.ts:549-571`
- **Código:** `const preferred = activeServerPool.find(s => s.id === strategy.preferredServerId); if (preferred) { ... }` y caída final a `allChannels[chunkIndex % allChannels.length]`
- **Impacto:** si el servidor preferido no tenía canales utilizables, las particiones se subían silenciosamente a otro servidor, rompiendo la estrategia elegida.
- **Reproducción:** servidor A simulado preferido, servidor B real; modo `single_server`; subir → chunks en B.
- **Corrección:** se busca también en `servers`; si existe pero no tiene canales válidos, se lanza un error explicativo en vez de caer al pool general.
- **Estado:** ✅ Corregido

### NEW-A05 — Espejos repetidos en el mismo canal
- **Ubicación:** `src/services/storageEngine.ts:652-664`
- **Código:** `for (let i = 0; i < mirrorCount; i++) { mirrors.push(candidates[(chunkIndex + i) % candidates.length]); }`
- **Impacto:** con más copias que canales, el mismo canal se publicaba dos veces: mensajes duplicados, rate limit consumido, redundancia falsa y rollback borrando dos veces el mismo mensaje.
- **Reproducción:** un canal real, `mirror_redundancy` con factor 3, archivo de 2 partes → 6 mensajes con el canal principal repetido.
- **Corrección:** `usableMirrorCount = Math.min(mirrorCount, candidates.length)` con aviso al reducir copias.
- **Estado:** ✅ Corregido

### NEW-A06 — Manifiesto con `file.size` en vez de bytes leídos
- **Ubicación:** `src/services/storageEngine.ts:951-958`
- **Código:** `id: fileId, name: file.name, size: file.size, mimeType: file.type || 'application/octet-stream'`
- **Impacto:** si el `size` declarado quedaba obsoleto frente a `rawBuffer.byteLength`, la validación de cobertura del reensamblado fallaba siempre aunque los bytes fueran correctos.
- **Reproducción:** listar un archivo de Desktop, modificarlo antes de terminar la lectura y descargarlo → error «cubren X de Y bytes».
- **Corrección:** la ficha usa `size: totalBytes`, los bytes realmente leídos y subidos.
- **Estado:** ✅ Corregido

### NEW-A07 — Caché corrupta aceptada sin verificar
- **Ubicación:** `src/services/storageEngine.ts:1082-1115`
- **Código:** `const localData = await getChunkData(key).catch(() => null); if (localData) return localData;`
- **Impacto:** entradas truncadas o de otra versión del chunk se aceptaban; la descarga fallaba por integridad y, como la caché seguía ahí, nunca se reintentaba Discord.
- **Reproducción:** acortar manualmente un `ArrayBuffer` en IndexedDB y descargar → fallo repetido tras recargar.
- **Corrección:** `cachedChunkMatches` exige `byteLength === sizeBytes` y SHA-256 de 64 hex coincidente; si falla, borra la entrada y continúa.
- **Estado:** ✅ Corregido

### NEW-A08 — `totalChunks` sin validar permitía descargas truncadas
- **Ubicación:** `src/services/storageEngine.ts:1205-1214`
- **Código:** `seenChunkIndexes.add(chunk.chunkIndex); if (end < start || (end === start && !(file.size === 0 && total === 1))) { throw new Error(...); }`
- **Impacto:** un manifiesto que perdía sus últimas páginas pero con `size` reescrito pasaba la cobertura y devolvía un archivo incompleto sin aviso; tampoco se detectaban bytes en archivos de 0 bytes.
- **Reproducción:** manifiesto de 3 partes dejando 2, ajustar `size` y conservar `totalChunks: 3` → descarga truncada sin error.
- **Corrección:** se exige `totalChunks === total` entero y se rechaza `file.size === 0` con `end !== start`.
- **Estado:** ✅ Corregido

### NEW-A09 — URLs renovadas solo se notificaban al final
- **Ubicación:** `src/services/storageEngine.ts:1245-1253`
- **Código:** `if (anyUrlRefreshed && onUrlsRefreshed) { onUrlsRefreshed(updatedChunks); }`
- **Impacto:** si fallaba una parte posterior, las renovaciones de las anteriores se perdían y la siguiente descarga volvía a usar URLs caducadas. UX-40 corregía el callback del componente, no su momento de invocación.
- **Reproducción:** 5 chunks con las 3 primeras URLs expiradas y una 4.ª eliminada → se renuevan 3, falla y el contexto conserva las viejas.
- **Corrección:** `onUrlsRefreshed?.(updatedChunks)` se llama en cuanto ocurre cada renovación.
- **Estado:** ✅ Corregido

### NEW-A10 — Hash vacío desactivaba la integridad
- **Ubicación:** `src/services/storageEngine.ts:1262-1273`
- **Código:** `const hash = (chunk.hashSha256 || '').trim(); if (hash) { ... }`
- **Impacto:** `hashSha256: ''` (hueco, importación antigua o edición) permitía ensamblar bytes de otro chunk o CDN obsoleto sin error.
- **Reproducción:** dejar `hashSha256: ""`, sustituir la URL por la de otro chunk y descargar → archivo corrupto marcado como correcto.
- **Corrección:** el hash pasa a ser obligatorio; formato inválido o discrepancia lanzan error antes de añadir el buffer.
- **Estado:** ✅ Corregido

### NEW-A11 — Expiración de caché solo al escribir
- **Ubicación:** `src/utils/chunkStorage.ts:147-181`
- **Código:** `const request = tx.objectStore(STORE_NAME).get(key); request.onsuccess = () => { ... setResult(...) };`
- **Impacto:** en sesiones que solo descargan, las entradas con más de 30 días se seguían sirviendo indefinidamente. UX-19 arreglaba la migración de metadatos, no la rama de lectura.
- **Reproducción:** manipular `chunkMeta.storedAt` a 40 días atrás, recargar y descargar sin escribir → se usa la entrada caducada.
- **Corrección:** la transacción de lectura consulta `chunkMeta`; si `storedAt` falta, no es finito o supera `MAX_ENTRY_AGE_MS`, borra la entrada y devuelve `null`.
- **Estado:** ✅ Corregido

### NEW-A12 — AAD ambiguo con separadores `:`
- **Ubicación:** `src/utils/crypto.ts:42-47`
- **Código:** `return \`disbox:${fileId}:${position}\`;`
- **Impacto:** `("a", "b:c")` y `("a:b", "c")` producían el mismo AAD; un ciphertext de una posición se podía pegar en la otra y descifrarse sin error. ST-17 añadió AAD, no su codificación.
- **Reproducción:** cifrar ambos pares, intercambiar ciphertexts y descifrar con el AAD ajeno → éxito con contenido equivocado.
- **Corrección:** codificación inequívoca `` `disbox:v2:${JSON.stringify([String(fileId), String(position)])}` ``.
- **Estado:** ✅ Corregido

### NEW-A13 — Espejos sin paginar en la ficha principal
- **Ubicación:** `src/services/discordSync.ts:100-104`, `:386-492`
- **Código:** `const mirrorTuples = (file.mirrorChunks || []).map(c => this.toCompactChunk(c));` y `...(mirrorTuples.length > 0 ? { mc: mirrorTuples } : {})`
- **Impacto:** solo se contaban las `c`; todos los `mc` se metían enteros y podían superar los 2000 caracteres, impidiendo publicar el manifiesto. Además, un tuple único que no cabía seguía emitiendo página vacía.
- **Reproducción:** archivo de 1 parte con `redundancyFactor = 8` → error «La ficha … no cabe» antes de publicar nada.
- **Corrección:** `mc` pasa a ser opcional y se pagina junto a `c`; se valida el mensaje vacío y se lanza error claro si un tuple no cabe.
- **Estado:** ✅ Corregido

### NEW-A14 — Tuples con rangos imposibles
- **Ubicación:** `src/services/discordSync.ts:346-358`
- **Código:** `const numeric = [chunkIndex, totalChunks, byteStart, byteEnd, sizeBytes]; if (!numeric.every(value => typeof value === 'number' && Number.isFinite(value))) return null;`
- **Impacto:** ST-15 comprobaba tipos pero no rangos: `chunkIndex: -1`, `totalChunks: 0` o `byteEnd < byteStart` se restauraban como válidos y rompían la descarga con errores opacos.
- **Reproducción:** editar un tuple con `chunkIndex: -1` y `totalChunks: 0`, restaurar → partición imposible.
- **Corrección:** se exigen enteros no negativos, `totalChunks >= 1`, `byteStart >= 0`, `sizeBytes >= 0` y `byteEnd >= byteStart`; los inválidos se omiten con aviso.
- **Estado:** ✅ Corregido

### NEW-A15 — Servidores sin `ch` abortaban toda la restauración
- **Ubicación:** `src/services/discordSync.ts:602-637`
- **Código:** `channels: (s.ch || []).map(c => ({ ... }))`
- **Impacto:** un índice escrito parcialmente con servidor sin `ch`, o con `ch` no array, lanzaba `TypeError` y abortaba toda la recuperación; también se aceptaban tiers y tamaños imposibles.
- **Reproducción:** publicar `{"sv":[{"i":"s1","n":"S"}]}` sin `ch` y restaurar → sin servidores ni archivos.
- **Corrección:** filtrado de entradas y canales válidos, tier normalizado a `DiscordBoostTier`, `maxChunkSizeMb` limitado a `1..500` y defaults seguros.
- **Estado:** ✅ Corregido

### NEW-A16 — IDs de índice duplicados
- **Ubicación:** `src/services/discordSync.ts:871-890`
- **Código:** `if (Array.isArray(parsed.sv)) collectedServers.push(...parsed.sv);` y análogos para `fld`/`fil`
- **Impacto:** páginas repetidas por concurrencia generaban servidores, carpetas y archivos duplicados, con mensajes leídos dos veces y contadores inflados.
- **Reproducción:** dos páginas listando el mismo `fil` y `fld` → archivo duplicado y el doble de bytes en Analytics.
- **Corrección:** `Set`s de IDs; se ignoran repetidos y entradas sin ID de cadena.
- **Estado:** ✅ Corregido

### NEW-A17 — Campos básicos de la ficha sin validar en restore
- **Ubicación:** `src/services/discordSync.ts:992-1008`, `:1072-1095`
- **Código:** `files.push({ id: parsed.id, name: parsed.n, size: parsed.sz, mimeType: parsed.mt || 'application/octet-stream', ... })`
- **Impacto:** `sz: "100"` hacía fallar siempre la validación de cobertura; `mt`/`ext` no cadena rompía la clasificación de medios. CTX-16 cubría el importador local, no este restore.
- **Reproducción:** editar `"sz":"100"` en la ficha, restaurar y descargar → «cubren 100 de 100 bytes».
- **Corrección:** se validan `id`, `n` y `sz` finito no negativo; se normalizan `mt`, `ext`, `folderId`, `iv`, `salt`, `lo`, `del` y `pf`.
- **Estado:** ✅ Corregido

### NEW-A18 — Espejos en páginas de continuación descartados
- **Ubicación:** `src/services/discordSync.ts:1028-1031`, `:1052-1060`
- **Código:** `if (Array.isArray(contParsed.c)) allTuples.push(...contParsed.c); nextContId = contParsed.next;`
- **Impacto:** la restauración solo leía `mc` de la ficha principal; los espejos en `file_cont` desaparecían y `deleteFile` no podía limpiarlos.
- **Reproducción:** manifiesto con 1 espejo en una continuación; restaurar → `mirrorChunks` vacío.
- **Corrección:** se acumulan `allMirrorTuples` de la ficha y de cada `contParsed.mc`.
- **Estado:** ✅ Corregido

### NEW-A19 — Etiquetas no cadena rompían filtros
- **Ubicación:** `src/services/discordSync.ts:1086-1089`
- **Código:** `tags: Array.isArray(parsed.tags) ? parsed.tags : [],`
- **Impacto:** `tags: [1, null, {"x":1}]` se restauraba tal cual; `tag.toLowerCase()` lanzaba `TypeError` al buscar o mostrar. CTX-16 saneaba el importador local, no el restore.
- **Reproducción:** editar `"tags":["ok",42]`, restaurar y buscar `42` → excepción en el filtro.
- **Corrección:** `parsed.tags.filter((tag): tag is string => typeof tag === 'string')`.
- **Estado:** ✅ Corregido

### NEW-A20 — Enlace de canal confundido con ID de mensaje
- **Ubicación:** `src/services/discordSync.ts:129-140`
- **Código:** `const fallbackDigits = trimmed.match(/(\d{17,22})/); return fallbackDigits?.[1] || null;`
- **Impacto:** un enlace `/channels/<guild>/<channel>` sin tercer snowflake devolvía el ID del servidor como `rootMsgId`; la restauración buscaba un mensaje inexistente.
- **Reproducción:** pegar `https://discord.com/channels/123456789012345678/987654321098765432` como índice → «No se encontró el mensaje …».
- **Corrección:** si la cadena contiene `/channels/` y no tiene tercer snowflake, se devuelve `null` antes del fallback.
- **Estado:** ✅ Corregido

---

## 14. Auditoría nueva — Electron, sesión y lanzador (`NEW-C`)

### NEW-C01 — Ventana cargada contra un servidor ya muerto
- **Ubicación:** `electron/main.cjs:589-595`
- **Código:** `await Promise.race([waitForServer(port, () => startupAborted), startupPromise]); serverReady = true;`
- **Impacto:** si el hijo moría justo tras el último probe, se creaba la ventana contra un puerto muerto: pantalla en blanco o error sin diálogo.
- **Reproducción:** terminar `dist-server/server.cjs` entre la respuesta de `/api/astradrive/load` y `createWindow()`.
- **Corrección:** tras el `Promise.race` se comprueba `startupAborted || appQuitting || !serverProcess || serverProcess.killed` antes de fijar `serverReady`.
- **Estado:** ✅ Corregido

### NEW-C02 — Salir durante el arranque deja el sondeo vivo
- **Ubicación:** `electron/main.cjs:423`, `:590`, `:915-920`
- **Código:** `function waitForServer(port, shouldAbort = () => false, attempts = 120)` / `showStartupError(message); app.quit();`
- **Impacto:** `before-quit` mataba al hijo pero `waitForServer` seguía ~24 s y al rechazar abría un diálogo aunque el usuario pidiera salir; el proceso quedaba colgado.
- **Reproducción:** lanzar `electron:dev` y cerrar antes de que aparezca la ventana.
- **Corrección:** el callback de aborto incluye `appQuitting` y el `catch` omite `showStartupError` al salir.
- **Estado:** ✅ Corregido

### NEW-C03 — Timeout del probe era de inactividad, no total
- **Ubicación:** `electron/main.cjs:329-365`
- **Código:** `timeout: 1000,` ... `request.once('timeout', () => { ... request.destroy(error); });`
- **Impacto:** un proceso ajeno que enviara un byte cada 900 ms nunca agotaba el timeout; el arranque se colgaba sin consumir los 120 intentos.
- **Reproducción:** ocupar 4310 con un servidor que escriba trozos de JSON cada 900 ms en `/api/shares/config`.
- **Corrección:** `PROBE_MAX_MS = 1500` con control de tiempo total y `probeTimeoutError()` (`ETIMEDOUT`).
- **Estado:** ✅ Corregido

### NEW-C04 — Segundo probe fallido ocultaba un servidor ajeno
- **Ubicación:** `electron/main.cjs:394-405`
- **Código:** `if (['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'EHOSTUNREACH'].includes(code)) { throw error; }`
- **Impacto:** si el primer probe respondía JSON ajeno y el segundo fallaba, se reintentaba 24 s y el mensaje final era «no respondió» en vez de «puerto ajeno».
- **Reproducción:** servicio en 4310 que responde `/api/shares/config` pero cierra `/api/astradrive/load`.
- **Corrección:** si `sawResponse` es `true`, un error posterior rompe el bucle y conserva `FOREIGN_SERVER`.
- **Estado:** ✅ Corregido

### NEW-C05 — `.astra-data` ignorado si falta solo `accounts.json`
- **Ubicación:** `electron/main.cjs:220`
- **Código:** `if (!app.isPackaged && fs.existsSync(path.join(projectDir, 'accounts.json'))) {`
- **Impacto:** con `shares.json` presente y `accounts.json` borrado, Electron usaba `%APPDATA%` y los enlaces QR creados desde la web desaparecían.
- **Reproducción:** borrar `.astra-data/accounts.json`, conservar `shares.json`, crear enlace desde la web y abrir Electron.
- **Corrección:** la condición acepta `accounts.json` **o** `shares.json`.
- **Estado:** ✅ Corregido

### NEW-C06 — Ruta sibling de desarrollo dos niveles arriba
- **Ubicación:** `electron/main.cjs:218`
- **Código:** `const siblingDir = path.join(root, '..', '..', '.astra-data');`
- **Impacto:** en desarrollo importaba cuentas del abuelo del proyecto en vez del hermano real, pudiendo mezclar cuentas ajenas.
- **Reproducción:** crear `.astra-data/accounts.json` en abuelo y hermano, borrar el local y lanzar Electron → ganaba la copia del abuelo.
- **Corrección:** dos niveles solo en app empaquetada; en desarrollo usa uno.
- **Estado:** ✅ Corregido

### NEW-C07 — `accounts.json` escrito sin atomicidad desde Electron
- **Ubicación:** `electron/main.cjs:183-186`
- **Código:** `fs.writeFileSync(file, JSON.stringify(db, null, 2), 'utf8');`
- **Impacto:** Vite y Electron compartiendo `.astra-data` podían intercalar escrituras y dejar el JSON truncado o perder una cuenta. API-02 cubría `server.ts`, no este proceso.
- **Reproducción:** registrar cuentas simultáneamente desde web y Electron con `npm run dev` abierto.
- **Corrección:** `writeJsonAtomic()` con temporal `pid+randomBytes` y `renameSync`, con limpieza ante error.
- **Estado:** ✅ Corregido

### NEW-C08 — Semilla de `shares.json` descartada si el destino estaba corrupto
- **Ubicación:** `electron/main.cjs:232-236`
- **Código:** `if (fs.existsSync(seedShares) && !fs.existsSync(targetShares)) { fs.copyFileSync(seedShares, targetShares); }`
- **Impacto:** un `shares.json` truncado sobrevivía a actualizaciones y seguían sin verse enlaces aunque la semilla fuera válida.
- **Reproducción:** truncar `%APPDATA%\Astra Drive\astra-data\shares.json`, ejecutar portable con shares válidos y abrir «Compartidos».
- **Corrección:** se valida `Array.isArray(data.shares)`, se guarda `.corrupt-<timestamp>` y se copia la semilla.
- **Estado:** ✅ Corregido

### NEW-C09 — `astra-session.json` escrito directamente
- **Ubicación:** `electron/main.cjs:778-785`
- **Código:** `if (session) fs.writeFileSync(file, JSON.stringify(session, null, 2), 'utf8');`
- **Impacto:** cerrar durante login/logout podía dejar el JSON a medias y forzar un inicio de sesión aunque localStorage tuviera sesión válida.
- **Reproducción:** matar Electron justo al guardar sesión y relanzar.
- **Corrección:** la escritura usa `writeJsonAtomic()`.
- **Estado:** ✅ Corregido

### NEW-C10 — Menú de macOS sin menú «Ventana»
- **Ubicación:** `electron/main.cjs:855-884`
- **Código:** template solo con `label: 'Astra Drive'` y `label: 'Editar'`, seguido de `]));`
- **Impacto:** no existían «Cerrar», «Minimizar» ni «Traer todas al frente»; Cmd+W no cerraba la ventana. EL-05 añadió Ocultar/Salir, no los roles de ventana.
- **Reproducción:** abrir en macOS y pulsar Cmd+W.
- **Corrección:** submenú `Ventana` con roles `close`, `minimize` y `front`.
- **Estado:** ✅ Corregido

### NEW-C11 — `activate` no enfocaba una ventana existente
- **Ubicación:** `electron/main.cjs:925-932`
- **Código:** `if (BrowserWindow.getAllWindows().length === 0 && serverPort) {`
- **Impacto:** clic en el Dock no traía al frente una ventana oculta o tapada; solo creaba una nueva si no había ninguna.
- **Reproducción:** ocultar la app en macOS y pulsar el Dock.
- **Corrección:** se llama a `focusMainWindow()` antes de comprobar si hay que crearla.
- **Estado:** ✅ Corregido

### NEW-C12 — Timeout de `request()` no cubría la lectura del body
- **Ubicación:** `src/services/astraDriveAccount.ts:57-89`
- **Código:** `const data = await res.json().catch(() => ({})) as any;` con `clearTimeout` en `finally`.
- **Impacto:** servidor que envía cabeceras y nunca el JSON colgaba la UI; si abortaba durante `json()`, el catch convertía el timeout en éxito vacío.
- **Reproducción:** proxy que responde 200 con `Content-Length` mayor a los bytes enviados y no cierra; llamar `astraAccount.load(token)`.
- **Corrección:** `res.json()` en `try` propio; si `controller.signal.aborted`, se lanza el error; el temporizador sigue activo hasta `finally`.
- **Estado:** ✅ Corregido

### NEW-C13 — `register()` no podía enviar `adminSetupKey`
- **Ubicación:** `src/services/astraDriveAccount.ts:134-139`; `.env.example:20`
- **Código:** `body: JSON.stringify({ email, username, pin, cloudSave })`
- **Impacto:** con `ASTRA_ADMIN_SETUP_KEY` configurado, `server.ts` exige esa clave pero el único cliente no tenía forma de enviarla: registrar el correo administrador devolvía 403.
- **Reproducción:** definir la clave y registrar `ASTRA_ADMIN_EMAIL` desde la app.
- **Corrección:** quinto parámetro opcional `adminSetupKey?: string` incluido en el body cuando se aporta.
- **Estado:** ✅ Corregido

### NEW-C14 — Caché de escritorio imponía una sesión ya cerrada
- **Ubicación:** `src/services/astraDriveAccount.ts:95-96`, `:115-132`
- **Código:** `if (isAstraSession(cached)) return cached;` y lectura de caché tras borrar localStorage.
- **Impacto:** si fallaba la escritura de `astra-session.json`, el logout borraba localStorage pero la caché vieja ganaba al relanzar: cuenta revocada y `/load` 401.
- **Reproducción:** bloquear escritura en `userData`, iniciar sesión, logout y reiniciar Electron.
- **Corrección:** campo aditivo `cachedAt`, marcador `astra_session_cleared_v1` y detección de fallos de escritura.
- **Estado:** ✅ Corregido

### NEW-C15 — Límite de 50.000 no cubría directorios vacíos
- **Ubicación:** `electron/main.cjs:680-684`, `:701-704`
- **Código:** `if (collected.length >= MAX_LISTED_FILES) { throw ... }` — `collected` solo crece con archivos.
- **Impacto:** un árbol con 100.000 carpetas vacías nunca disparaba el límite; el proceso principal recorría y acumulaba hasta colgarse.
- **Reproducción:** crear 100.000 directorios vacíos y usar «Elegir carpeta (Electron)».
- **Corrección:** `MAX_LISTED_ENTRIES = 50000` y contador por entrada antes de procesarla.
- **Estado:** ✅ Corregido

### NEW-C16 — README presentaba `npm run preview` como arranque funcional
- **Ubicación:** `README.md:13`
- **Código:** «También puedes `npm run build`, `npm run preview` y `npm run lint`.»
- **Impacto:** `vite preview` sirve solo `dist`; no existen `/api`, así que cuenta, shares y webhooks fallan.
- **Reproducción:** `npm run build && npm run preview`, abrir la URL y entrar en Cuenta.
- **Corrección:** se aclara que `preview` es solo estático y que `/api` requiere `npm run dev`/`server.ts`.
- **Estado:** ✅ Corregido

### NEW-C17 — README fijaba el puerto 3000 del lanzador
- **Ubicación:** `README.md:56`
- **Código:** «abre `http://127.0.0.1:3000` y arranca `npm run dev`.»
- **Impacto:** con `PORT=4000` el `.bat` abre el 4000 pero la guía sigue indicando 3000.
- **Reproducción:** poner `PORT=4000` en `.env.local`, elegir opción 1 y comparar URL.
- **Corrección:** se documenta `http://127.0.0.1:<PORT>` con 3000 por defecto.
- **Estado:** ✅ Corregido

### NEW-C18 — README prometía cifrado en el cliente
- **Ubicación:** `README.md:3`
- **Código:** «… guarda el mensaje de recuperación en el canal y cifra en el cliente.»
- **Impacto:** UX-12 retiró «zero-knowledge» de la UI porque los bytes se suben en claro; la doc mantenía una garantía falsa.
- **Reproducción:** buscar usos de `encryptBuffer` en la subida y leer la primera línea del README.
- **Corrección:** se indica explícitamente que los archivos se suben en claro y que «Cifrado» es solo metadatos.
- **Estado:** ✅ Corregido

### NEW-C19 — Ruta `userData` de Windows documentada mal
- **Ubicación:** `README.md:67`
- **Código:** `%APPDATA%\astra-drive\astra-data` y `%APPDATA%\astra-drive\astra-session.json`
- **Impacto:** quien busque cuentas o sesión en esa ruta no las encuentra: `productName: "Astra Drive"` usa `%APPDATA%\Astra Drive`.
- **Reproducción:** instalar y listar `%APPDATA%`.
- **Corrección:** rutas corregidas y se añade que `PORT` no afecta al puerto Electron (`ASTRA_ELECTRON_PORT`).
- **Estado:** ✅ Corregido

### NEW-C20 — `.env.example` atribuía a `PORT` el puerto de Electron
- **Ubicación:** `.env.example:1-3`
- **Código:** «# PORT: puerto del servidor local y del lanzador .bat (1-65535).»
- **Impacto:** un usuario ponía `PORT=4000` esperando que Electron escuchara ahí; Electron usa 4310/`ASTRA_ELECTRON_PORT`.
- **Reproducción:** definir `PORT=4000`, abrir Electron y sondear 4000 → `ECONNREFUSED`.
- **Corrección:** el comentario separa ambos puertos y nombra `ASTRA_ELECTRON_PORT`.
- **Estado:** ✅ Corregido

### Mejoras aditivas de restauración (petición del usuario)

| Elemento | Ubicación | Estado |
|---|---|---|
| `selectRestoreFolder(): Promise<string \| null>` — diálogo con título «Elegir carpeta donde restaurar»; autoriza la raíz igual que `selectFolder`. | `electron/main.cjs:958`, `electron/preload.cjs:42`, `src/types/desktop.d.ts:56` | ✅ Corregido |
| `ensureRestoreDir(folderPath, relativeDir)` — crea subdirectorios dentro de la raíz; rechaza `..`, absolutos, UNC y `realpath` fuera de la raíz. | `electron/main.cjs:962`, `electron/preload.cjs:43`, `src/types/desktop.d.ts:65` | ✅ Corregido |
| `writeRestoreFile(folderPath, relativePath, bytes)` → `{ ok: true, bytes }` — escritura atómica con `rename`, sin sobrescribir symlinks. | `electron/main.cjs:975`, `electron/preload.cjs:45`, `src/types/desktop.d.ts:74` | ✅ Corregido |

Verificado con `node --check electron/main.cjs` y `node --check electron/preload.cjs`.

---

## 15. Auditoría nueva — servidor y Functions (`NEW-B`)

### NEW-B01 — `PORT` inválido tumbaba el servidor al arrancar
- **Ubicación:** `server.ts:20-27`
- **Código:** `const PORT = Number(process.env.PORT) || 3000;`
- **Impacto:** `PORT=abc`, `PORT=0` o `PORT=70000` hacía que `app.listen` lanzara un `RangeError` y el proceso muriera antes de servir `/s/:id`.
- **Reproducción:** `PORT=70000 node server.ts` → `RangeError: options.port should be >= 0 and < 65536`.
- **Corrección:** `envPort()` valida entero 1–65535 con fallback 3000; la misma regla que ya usaba CORS.
- **Estado:** ✅ Corregido

### NEW-B02 — Proxies de Discord expuestos a la LAN
- **Ubicación:** `server.ts:58-78`
- **Código:** `isLanBlockedEndpoint` solo bloqueaba `/api/astradrive*`, `/api/discord/bot*` y administración de shares.
- **Impacto:** cualquier dispositivo de la red podía usar `/api/discord/webhook`, `/message`, `/ping` y `/download` con un webhook arbitrario para publicar, editar o borrar mensajes y sondear canales.
- **Reproducción:** desde el móvil, `POST http://<IP-LAN>:3000/api/discord/message` con un `webhookUrl` propio → `200` antes del parche.
- **Corrección:** esas cuatro rutas se añaden a la lista de endpoints solo-loopback; el QR (`/s/:id` y sus chunks) sigue público.
- **Estado:** ✅ Corregido

### NEW-B03 — Query/hash pegado al webhook rompía rutas derivadas
- **Ubicación:** `server.ts:931-936`; `functions/api/discord/_utils.ts:19-26`
- **Código:** `sanitizeWebhookUrl` recortaba comillas y barras, pero no `?` ni `#`.
- **Impacto:** un webhook copiado con `?wait=true` generaba `.../abc?wait=true/messages/<id>`; ping, mensajes y renovación de URLs fallaban con 404/400 pese a tener un webhook válido.
- **Reproducción:** configurar `ASTRA_ACCOUNTS_WEBHOOK_URL=.../<token>?wait=true` y llamar a `GET /api/discord/ping`.
- **Corrección:** se recorta `/[?#].*$/` antes de validar y concatenar `?wait=true` o `/messages/...`.
- **Estado:** ✅ Corregido

### NEW-B04 — Validación por `startsWith` aceptaba URLs sin estructura
- **Ubicación:** `server.ts:938-956`; `functions/api/discord/_utils.ts:28-44`
- **Código:** `url.startsWith('https://discord.com/api/webhooks/')`.
- **Impacto:** se aceptaban la raíz `/api/webhooks/`, rutas con `..` y URLs con credenciales incrustadas; el proxy devolvía errores opacos en vez de rechazarlas.
- **Reproducción:** `GET /api/discord/ping?url=https://discord.com/api/webhooks/` → antes se hacía la petición a Discord; ahora `400`.
- **Corrección:** validación con `new URL`, esquema `https:`, host exacto de allowlist y regex `^/api/webhooks/\d{15,22}/[A-Za-z0-9_-]{1,200}$`.
- **Estado:** ✅ Corregido

### NEW-B05 — Proxy de descarga ampliado a dominios no-CDN y puertos arbitrarios
- **Ubicación:** `server.ts:749-762`; `functions/api/discord/_utils.ts:46-60`
- **Código:** allowlist con `discordapp.com` y `discord.com`, sin comprobar `parsed.port`.
- **Impacto:** el proxy podía relayar páginas/API del dominio principal y conectarse a puertos no estándar, ampliando la superficie SSRF de un endpoint accesible desde la LAN.
- **Reproducción:** `GET /api/discord/download?url=https://discord.com/api/users/@me` → antes `200` con la respuesta del dominio principal.
- **Corrección:** solo `cdn.discordapp.com`, `media.discordapp.net` y `cdn.discord.com`; se rechazan `username`, `password` y `port`.
- **Estado:** ✅ Corregido

### NEW-B06 — `accounts.json` sintácticamente válido pero con entradas nulas
- **Ubicación:** `server.ts:155-171`
- **Código:** `if (parsed && Array.isArray(parsed.accounts)) return parsed;`
- **Impacto:** `{"accounts":[null]}` hacía que `a.sessions.includes(token)` lanzara `TypeError` en login/sync, devolviendo HTML 500 y dejando la base irrecuperable.
- **Reproducción:** escribir `{"accounts":[null]}` y llamar a `POST /api/astradrive/login`.
- **Corrección:** se exige `accountId` y `sessions` array por entrada; si no, se aparta a `.corrupt-<timestamp>` y se registra el error.
- **Estado:** ✅ Corregido

### NEW-B07 — `accounts.json` sin tope de tamaño
- **Ubicación:** `server.ts:174-187`
- **Código:** `fs.writeFileSync(tmp, JSON.stringify(db, null, 2));` sin límite.
- **Impacto:** un cliente podía inflar el archivo cientos de MB mediante `PUT /api/astradrive/apps/:key`, consumiendo RAM y disco en cada sincronización.
- **Reproducción:** enviar 9 claves de app con 2 MB cada una → ~18 MB escritos antes del parche.
- **Corrección:** `ACCOUNTS_DB_MAX_BYTES = 16 MB`; si se supera, error con `status = 413` y no se escribe el temporal.
- **Estado:** ✅ Corregido

### NEW-B08 — Login sin rate limit por IP
- **Ubicación:** `server.ts:211-231`, `:2089-2093`
- **Código:** el bloqueo por cuenta llegaba después de `verifyPin()`, que ejecuta `scryptSync`.
- **Impacto:** un cliente podía encadenar intentos contra muchas cuentas inexistentes y saturar CPU y escrituras del JSON sin llegar al bloqueo por cuenta.
- **Reproducción:** 31 peticiones rápidas `POST /api/astradrive/login` con `identifier` distinto → 31 derivaciones scrypt antes del parche.
- **Corrección:** `allowLoginAttempt(ip)` con ventana de 10 min y 30 intentos; responde `429` antes de leer la base o derivar el PIN.
- **Estado:** ✅ Corregido

### NEW-B09 — Timestamps futuros bloqueaban la sincronización
- **Ubicación:** `server.ts:351-358`, `:499`, `:544`, `:585`, `:617-618`
- **Código:** `finiteNumber(value?.updatedAt)` aceptaba cualquier valor futuro.
- **Impacto:** una copia con `updatedAt` muy por delante del reloj del servidor ganaba todas las comparaciones; el equipo con hora correcta quedaba en `conflict: true` de forma permanente.
- **Reproducción:** `POST /api/astradrive/sync` con `workspace.updatedAt = Date.now() + 1e12` y sincronizar desde otro dispositivo.
- **Corrección:** `boundedTimestamp()` limita a `Date.now() + 5 min` y se aplica a `files[].updatedAt`, `workspace.updatedAt`, `syncedAt` y `cloudSaveRevision()`.
- **Estado:** ✅ Corregido

### NEW-B10 — `fileId` perdido al guardar el workspace
- **Ubicación:** `server.ts:459-481`, `:487`
- **Código:** el `.map()` de chunks copiaba hash/URL/mensaje pero no `fileId`.
- **Impacto:** tras restaurar, la clave de caché y el AAD del cifrado no coincidían con los de la subida; descargas y archivos cifrados fallaban.
- **Reproducción:** subir con `fileId` en cada chunk, sincronizar, logout/login y descargar.
- **Corrección:** `cleanWorkspaceChunk()` conserva `fileId` y `simulatedDataKey` con la misma allowlist para chunks normales y espejos.
- **Estado:** ✅ Corregido

### NEW-B11 — `mirrorChunks` descartado en la copia remota
- **Ubicación:** `server.ts:488-490`, `:510`
- **Código:** `sanitizeWorkspace` solo procesaba `file.chunks`.
- **Impacto:** la redundancia desaparecía al restaurar desde otra sesión: los espejos quedaban fuera y no había fallback de descarga.
- **Reproducción:** subir con «Copia doble», sincronizar y restaurar en otro dispositivo; `mirrorChunks` llegaba vacío.
- **Corrección:** se sanea `file.mirrorChunks` con `cleanWorkspaceChunk()` y se reemite solo cuando existe.
- **Estado:** ✅ Corregido

### NEW-B12 — Sal AES-GCM eliminada al sincronizar
- **Ubicación:** `server.ts:502-504`
- **Código:** se persistía `encryptionIv` pero no `encryptionSaltHex`.
- **Impacto:** un archivo cifrado restaurado en otro dispositivo conservaba la insignia pero no podía derivar la clave PBKDF2; quedaba irrecuperable.
- **Reproducción:** marcar `isEncrypted: true` con `encryptionSaltHex`, sincronizar y hacer login en otra sesión.
- **Corrección:** se conserva `encryptionSaltHex` saneado (hex, máx. 128 caracteres).
- **Estado:** ✅ Corregido

### NEW-B13 — `shares.json` con entradas nulas devolvía HTML 500
- **Ubicación:** `server.ts:697-714`
- **Código:** `if (parsed && Array.isArray(parsed.shares)) return parsed;`
- **Impacto:** `shareIsActive(null)` lanzaba `TypeError`; `/s/:id` y `/api/shares/:id/peek` respondían 500 en lugar de 404/410 y la base seguía corrupta.
- **Reproducción:** escribir `{"shares":[null]}` y abrir un enlace.
- **Corrección:** se valida `id` y `file.chunks` por entrada; si la forma es inválida se crea `.corrupt-*` y se registra el error.
- **Estado:** ✅ Corregido

### NEW-B14 — Manifiestos de share con rangos incoherentes
- **Ubicación:** `server.ts:793-816`, `:843-861`
- **Código:** `cleanShareChunk` aceptaba `byteStart + sizeBytes !== byteEnd`; `buildShareRecord` no comprobaba huecos ni solapes.
- **Impacto:** el navegador ordenaba partes por posiciones falsas y descargaba un archivo corrupto; el error aparecía al final, tras gastar ancho de banda y contadores.
- **Reproducción:** `POST /api/shares` con dos partes `(0,10,size=5)` y `(5,15,size=10)` y `size:15`.
- **Corrección:** se rechaza la parte inconsistente y el manifiesto con huecos/solapes o `size` distinto de la suma; los manifiestos heredados sin posiciones siguen ordenándose por índice y verificándose por hash.
- **Estado:** ✅ Corregido

### NEW-B15 — `content` de más de 2000 caracteres rechazado por Discord
- **Ubicación:** `server.ts:1537`, `:1629`, `:1659`; `functions/api/discord/message.ts:48-49`
- **Código:** `String(req.body?.content || '')` sin tope.
- **Impacto:** el worker de Functions recortaba pero el proxy local no; mensajes de índice/ficha fallaban con `400 Invalid Form Body` y podían dejar el catálogo sin actualizar.
- **Reproducción:** `POST /api/discord/webhook` con `content` de 5000 caracteres → `400` antes del parche.
- **Corrección:** `.slice(0, 2000)` en los tres endpoints locales y en el proxy de Functions.
- **Estado:** ✅ Corregido

### NEW-B16 — Publicación del espejo sin cupo
- **Ubicación:** `server.ts:233-252`, `:2331`
- **Código:** `POST /api/astradrive/mirror/publish` llamaba a `publishMirror(account)` sin control de frecuencia.
- **Impacto:** una sesión autenticada podía llenar `CUENTAS-Disbox` y `Cuentas de Disbox - Pato Maker` con cientos de mensajes y agotar el rate limit.
- **Reproducción:** 6 llamadas seguidas a `POST /api/astradrive/mirror/publish` con token válido.
- **Corrección:** `allowMirrorPublish(accountId)` con 5 publicaciones por hora y `429` al excederlo.
- **Estado:** ✅ Corregido

### NEW-B17 — Endpoint del webhook ignoraba `ASTRA_ACCOUNTS_WEBHOOK_URL`
- **Ubicación:** `server.ts:2346`
- **Código:** `const url = sanitizeWebhookUrl(String(process.env.VITE_ASTRA_WEBHOOK_URL || ''));`
- **Impacto:** `/api/astradrive/webhook` devolvía `404 "No hay webhook configurado"` aunque `/mirror/status` indicara el canal configurado mediante `ASTRA_ACCOUNTS_WEBHOOK_URL`.
- **Reproducción:** definir solo `ASTRA_ACCOUNTS_WEBHOOK_URL` y llamar a `GET /api/astradrive/webhook` con token de admin.
- **Corrección:** se usa `ACCOUNTS_WEBHOOK_URL`, que acepta ambos alias con la misma precedencia que el espejo.
- **Estado:** ✅ Corregido

### NEW-B18 — Número ilimitado de apps por cuenta
- **Ubicación:** `server.ts:629`, `:2254`
- **Código:** `PUT /api/astradrive/apps/:key` creaba `account.apps[key]` sin comprobar cuántas claves existían.
- **Impacto:** un cliente podía crear miles de claves y hacer crecer `accounts.json` sin límite, agravando NEW-B07.
- **Reproducción:** 51 peticiones `PUT /api/astradrive/apps/app<n>` con datos pequeños.
- **Corrección:** tope de 50 claves por cuenta; la 51 responde `413` sin escribir.
- **Estado:** ✅ Corregido

### NEW-B19 — Errores de Multer devueltos como 500
- **Ubicación:** `server.ts:2506-2528`
- **Código:** el manejador solo traducía `LIMIT_FILE_SIZE` a 413; cualquier otro código pasaba a 500.
- **Impacto:** campos o partes de más del límite (`LIMIT_FIELD_COUNT`, `LIMIT_PART_COUNT`, `LIMIT_UNEXPECTED_FILE`) se notificaban como error interno, sin que el cliente pudiera distinguir un problema de su petición.
- **Reproducción:** enviar 13 campos al multipart de `/api/discord/webhook` → `500` antes del parche.
- **Corrección:** tabla `MULTER_LIMIT_STATUS`: 413 para límites de tamaño y 400 para límites de cantidad/nombre.
- **Estado:** ✅ Corregido

### NEW-B20 — Body `null` en Functions devolvía 500
- **Ubicación:** `functions/api/discord/message.ts:16-27`
- **Código:** `return (await request.json()) as MessageBody;`
- **Impacto:** `null`, arrays y primitivos son JSON válido; `body.webhookUrl` lanzaba `TypeError` y el worker respondía 500 en vez de `400`.
- **Reproducción:** `fetch('/api/discord/message', { method:'POST', body:'null', headers:{'Content-Type':'application/json'} })`.
- **Corrección:** `parseJsonBody` exige objeto no-array y devuelve `{}` en otro caso, de modo que la validación existente responde `400 webhookUrl inválido.`.
- **Estado:** ✅ Corregido

---

## 16. Auditoría nueva — contexto, `App` y enlaces (`NEW-D`)

### NEW-D01 — Contador «Compartidos» obsoleto tras crear o revocar enlaces
- **Ubicación:** `src/services/shareLinks.ts:178`, `:196-204`; `src/App.tsx:100-112`, `:482`
- **Código:** `notifyCreatedSharesChanged();` y `const [sharesRevision, setSharesRevision] = useState(0);`
- **Impacto:** el `useMemo` de `sharedFileIds` no se recalculaba; la barra lateral seguía mostrando el número anterior hasta recargar.
- **Reproducción:** crear un enlace en ShareModal, cerrarlo y mirar «Compartidos»; o revocar uno desde el modal.
- **Corrección:** bus de suscripción `subscribeCreatedShares`, notificación en `create`/`revoke` y escucha del evento `storage`; `sharesRevision` entra en las dependencias del memo.
- **Estado:** ✅ Corregido

### NEW-D02 — Revocar un enlace ya revocado/caducado lanzaba error permanente
- **Ubicación:** `src/services/shareLinks.ts:190-204`
- **Código:** `if (status === 404 || status === 410) { forgetAdminToken(id); notifyCreatedSharesChanged(); return; }`
- **Impacto:** el servidor responde 404/410; el token local quedaba guardado y la UI mostraba un error aunque el enlace ya no estuviera activo.
- **Reproducción:** revocar dos veces el mismo enlace o uno caducado.
- **Corrección:** esos estados se tratan como revocación efectiva: se limpia token, se notifica y se resuelve sin error.
- **Estado:** ✅ Corregido

### NEW-D03 — Bucle de recargas entre pestañas por `lastSyncedAt`
- **Ubicación:** `src/App.tsx:52-61`, `:117-132`
- **Código:** `const identity = sessionIdentity(event.newValue); if (identity === lastSessionIdentity) return;`
- **Impacto:** `saveSession()` se llama en cada auto-sync; cualquier pestaña recargaba a la otra 120 ms después, una y otra vez.
- **Reproducción:** abrir dos pestañas con la misma cuenta y esperar un auto-sync.
- **Corrección:** `sessionIdentity()` compara solo `accountId|token`, ignorando `lastSyncedAt`.
- **Estado:** ✅ Corregido

### NEW-D04 — Atajos globales activos con el modal de confirmación abierto
- **Ubicación:** `src/App.tsx:186`, `:215`, `:227`; `src/context/DisboxContext.tsx:135`, `:3228`
- **Código:** `isConfirmModalOpen ||` y `isConfirmModalOpen: Boolean(confirmDialog?.isOpen),`
- **Impacto:** `?`, `g`, etc. cambiaban vista/filtros mientras había una confirmación destructiva en pantalla.
- **Reproducción:** abrir «Vaciar papelera» y pulsar `g` antes de confirmar.
- **Corrección:** el contexto expone `isConfirmModalOpen` (aditivo) y `hasOpenModal()` lo incluye.
- **Estado:** ✅ Corregido

### NEW-D05 — Cerrar sesión Astra dejaba modales, filtros y selección huérfanos
- **Ubicación:** `src/App.tsx:412-444`
- **Código:** `setIsWindowDragging(false);` seguido de los `set*`(null/false) y `setSelectedFileIds([])`.
- **Impacto:** al reconectar reaparecía el editor/preview con archivos de la sesión anterior y la vista filtrada.
- **Reproducción:** abrir editor, desconectar desde «Cuenta» y volver a conectar.
- **Corrección:** `handleDisconnect` resetea modales del provider, selección, búsqueda, etiquetas, vista, carpeta y servidor activo sin borrar claves `disbox_*` ni la sesión.
- **Estado:** ✅ Corregido

### NEW-D06 — Guardar desde el editor podía dejar el archivo invisible
- **Ubicación:** `src/App.tsx:446-470`
- **Código:** `setCurrentFolderId(payload.folderId ?? null);`
- **Impacto:** si había búsqueda o filtro previo, el archivo recién guardado no coincidía y parecía no haberse guardado.
- **Reproducción:** buscar «informe», editar otro archivo, guardar y volver a «Mi unidad».
- **Corrección:** se limpian `searchQuery`, `categoryFilter` y `selectedTagFilter`, y se sitúa la vista en la carpeta del payload.
- **Estado:** ✅ Corregido

### NEW-D07 — Entradas individuales corruptas en `localStorage` reventaban el render
- **Ubicación:** `src/context/DisboxContext.tsx:758`, `:771`, `:784`, `:797`, `:830`, `:839`, `:737`
- **Código:** `? parsed.map(normalizeFile).filter((f): f is DisboxFile => Boolean(f))`
- **Impacto:** un array con `null`, números u objetos incompletos llegaba a `files.find(...)` / `folder.name` y bloqueaba la app; el Error Boundary solo ofrecía borrar todo.
- **Reproducción:** `localStorage.setItem('disbox_files_v2','[null,{"id":"x"}]')` y recargar.
- **Corrección:** todas las colecciones persistidas (y account/settings/syncState) se normalizan al hidratar, descartando inválidas sin perder las válidas.
- **Estado:** ✅ Corregido

### NEW-D08 — `normalizeFile` perdía IV y salt de cifrado al importar
- **Ubicación:** `src/context/DisboxContext.tsx:537-538`
- **Código:** `if (typeof value.encryptionIv === 'string') file.encryptionIv = value.encryptionIv;` y análogo para `encryptionSaltHex`.
- **Impacto:** un manifiesto exportado/importado perdía la insignia y los metadatos AES-GCM; el archivo cifrado dejaba de ser descifrable.
- **Reproducción:** cifrar, exportar manifiesto, importarlo y descargar.
- **Corrección:** el normalizador copia ambos campos cuando son cadenas.
- **Estado:** ✅ Corregido

### NEW-D09 — Revisión del workspace arrastrada al cambiar de cuenta
- **Ubicación:** `src/context/DisboxContext.tsx:1234-1239`, `:1414`, `:1521`, `:1542`, `:1634`
- **Código:** `const next = readWorkspaceRevision(session?.accountId); workspaceRevisionRef.current = next; setWorkspaceRevision(next);`
- **Impacto:** tras login/restore/sync con otra cuenta se conservaba el reloj anterior; el siguiente cambio local podía descartarse por firma o sobrescribir una copia más reciente.
- **Reproducción:** sincronizar cuenta A, cerrar sesión, entrar con B y editar un archivo.
- **Corrección:** se adopta la revisión de la cuenta **antes** de aplicar `cloudSave` y también al cambiar `astraSession?.accountId`.
- **Estado:** ✅ Corregido

### NEW-D10 — Sincronizaciones Astra solapadas aplicaban respuestas desordenadas
- **Ubicación:** `src/context/DisboxContext.tsx:1557-1568`, `:1572`, `:1656`
- **Código:** `const run = astraSyncQueueRef.current.catch(() => undefined).then(() => task(generation));`
- **Impacto:** auto-sync y botón «Sincronizar» podían responder fuera de orden; una copia antigua ganaba y se marcaban errores de sesiones abandonadas.
- **Reproducción:** pulsar «Sincronizar» justo cuando salta el auto-sync o cambiar de cuenta durante una sync.
- **Corrección:** cola con generación; se ignoran respuestas obsoletas o de otra sesión y `astraSyncing` se libera solo para la generación vigente.
- **Estado:** ✅ Corregido

### NEW-D11 — El canal webhook elegido era ignorado
- **Ubicación:** `src/context/DisboxContext.tsx:1696-1702`
- **Código:** `const stored = syncStateRef.current.primaryWebhookUrl; if (stored && isRealDiscordWebhookUrl(stored)) return sanitizeWebhookUrl(stored); return findFirstRealWebhook(serversRef.current);`
- **Impacto:** las subidas y PATCHes seguían yendo al primer webhook de la lista aunque el usuario hubiera seleccionado otro.
- **Reproducción:** configurar dos canales reales, elegir el segundo y subir un archivo.
- **Corrección:** el webhook guardado tiene prioridad; `findFirstRealWebhook` queda como fallback.
- **Estado:** ✅ Corregido

### NEW-D12 — Editar el canal principal no actualizaba `primaryWebhookUrl`
- **Ubicación:** `src/context/DisboxContext.tsx:2086`, `:2099`
- **Código:** `if (wasPrimary) setPrimaryWebhookUrl(updatedChannel.webhookUrl);`
- **Impacto:** al pegar un nuevo webhook en el canal activo, el índice seguía apuntando a la URL antigua.
- **Reproducción:** editar la URL del canal seleccionado y sincronizar.
- **Corrección:** se detecta si el canal editado era el principal y se reemplaza la URL almacenada normalizada.
- **Estado:** ✅ Corregido

### NEW-D13 — PATCHes encolados leían un `indexMessageId` obsoleto
- **Ubicación:** `src/context/DisboxContext.tsx:1736-1743`
- **Código:** `syncStateRef.current = pendingSync;`
- **Impacto:** dos PATCHes seguidos editaban el mensaje índice anterior, dejando páginas huérfanas y el estado local desincronizado.
- **Reproducción:** subir varios archivos rápido o crear una carpeta justo después de conectar.
- **Corrección:** la ref se actualiza sincrónicamente dentro del mutex, antes del `await`, con webhook y estado `syncing`.
- **Estado:** ✅ Corregido

### NEW-D14 — Indexado por posición sobre refs mutables
- **Ubicación:** `src/context/DisboxContext.tsx:1833`, `:1850`
- **Código:** `const folderIds = foldersRef.current.map(folder => folder.id);` y búsqueda por índice dentro del bucle.
- **Impacto:** si otra acción acortaba la lista durante un `await`, `foldersRef.current[i]` era `undefined` y abortaba el sync completo.
- **Reproducción:** sincronizar mientras se mueven archivos a papelera.
- **Corrección:** se capturan IDs y se resuelve cada elemento por ID en la ref viva, omitiendo los ya eliminados.
- **Estado:** ✅ Corregido

### NEW-D15 — `createFolder`/`deleteFolder` publicaban instantáneas obsoletas
- **Ubicación:** `src/context/DisboxContext.tsx:1865`, `:1972`, `:2432`, `:2989`
- **Código:** `await scheduleIndexPatch(undefined, undefined, undefined, webhookUrl);`
- **Impacto:** el PATCH se ejecuta dentro de un mutex con operaciones posteriores; usar `nextFolders`/`nextFiles` locales revertía cambios recientes.
- **Reproducción:** crear dos carpetas seguidas o borrar una mientras se sube un archivo.
- **Corrección:** se pasan `undefined` para que el PATCH lea los refs vigentes dentro del mutex.
- **Estado:** ✅ Corregido

### NEW-D16 — `syncUpdatedFileToDiscord` no devolvía su trabajo asíncrono
- **Ubicación:** `src/context/DisboxContext.tsx:2668-2684`, `:1972`
- **Código:** `): Promise<void> => { … if (patch) await patch; }`
- **Impacto:** los llamadores no podían esperar a que la ficha **y** su PATCH terminaran; operaciones posteriores veían IDs de Discord antiguos.
- **Reproducción:** renombrar un archivo y borrarlo inmediatamente.
- **Corrección:** la función devuelve `Promise<void>` y espera el `scheduleIndexPatch` devuelto por `applySyncedFileToState`.
- **Estado:** ✅ Corregido

### NEW-D17 — Fallo parcial de Discord abortaba el borrado definitivo
- **Ubicación:** `src/context/DisboxContext.tsx:2698-2708`
- **Código:** `deletionErrors.push(\`${file.name}: ${err instanceof Error ? err.message : 'error al borrar'}\`);`
- **Impacto:** la primera excepción impedía limpiar el resto y actualizar el índice; quedaban archivos visibles con particiones ya borradas.
- **Reproducción:** borrar 5 archivos con un webhook que falla para el segundo.
- **Corrección:** se captura cada error, se continúa y se registran todos; el índice se actualiza igualmente.
- **Estado:** ✅ Corregido

### NEW-D18 — `trashFiles` actualizaba el índice antes que las fichas
- **Ubicación:** `src/context/DisboxContext.tsx:2761-2780`
- **Código:** `await Promise.all(recordUpdates);`
- **Impacto:** el PATCH global podía publicar el índice con los `discordRecordMessageIds` anteriores; la papelera no se reflejaba en Discord.
- **Reproducción:** enviar varios archivos a papelera y revisar el mensaje índice.
- **Corrección:** se recogen las promesas de fichas y el PATCH se encadena tras `Promise.all`.
- **Estado:** ✅ Corregido

### NEW-D19 — `clearAllFiles` eliminaba subidas concurrentes
- **Ubicación:** `src/context/DisboxContext.tsx:2611`, `:2626`
- **Código:** `const targetIds = new Set(filesRef.current.map(file => file.id));`
- **Impacto:** una subida que terminaba durante los `await` se eliminaba al asignar `filesRef.current = []` al final.
- **Reproducción:** vaciar biblioteca mientras se sube un archivo grande.
- **Corrección:** se capturan IDs objetivo y al final se conservan los archivos nuevos; el PATCH filtra por esos IDs dentro del mutex.
- **Estado:** ✅ Corregido

### NEW-D20 — Vaciar papelera/borrar carpeta eliminaba archivos restaurados
- **Ubicación:** `src/context/DisboxContext.tsx:2899`, `:3001`
- **Código:** `(Boolean(file.folderId) && trashedFolderIds.has(file.folderId!))`
- **Impacto:** un archivo restaurado mientras su carpeta sigue en papelera conserva `previousFolderId`; el filtro antiguo lo borraba definitivamente.
- **Reproducción:** restaurar un archivo de una carpeta en papelera, vaciar papelera y descargar el archivo.
- **Corrección:** `emptyTrash` y `deleteFolderForever` usan solo `folderId` activo para archivos no eliminados; `previousFolderId` cuenta únicamente si el archivo sigue en papelera.
- **Estado:** ✅ Corregido

### CTRL-01 (adicional, fuera del cupo de 120) — Chequeos de salud concurrentes se descartaban silenciosamente
- **Ubicación:** `src/context/DisboxContext.tsx:2194-2236`
- **Código:** `healthCheckPendingRef.current.add(targetServerId ?? '*');` con `if (checkingHealthRef.current) return;`
- **Impacto:** un diagnóstico pedido para otro servidor nunca se ejecutaba si ya había uno en curso.
- **Reproducción:** pulsar «Comprobar todos» y, antes de que termine, «Comprobar servidor B».
- **Corrección:** cola con coalescencia: las peticiones entrantes se agrupan y ejecutan al terminar la pasada actual.
- **Estado:** ✅ Corregido

### Mejoras de backup implementadas en el contexto

| ID | Elemento | Ubicación | Estado |
|---|---|---|---|
| BK-01 | Persistencia por cuenta de trabajos (`astra_backup_jobs_v1`), API aditiva `backupJobs`, `createBackupJob`, `updateBackupJob`, `deleteBackupJob`, `isBackupJobRunnable`; web guarda `needsReselect`, Electron guarda `nativePath`. | `src/context/DisboxContext.tsx:300`, `:344-390`, `:908`, `:3132-3200` | ✅ |
| BK-02 | `syncFolderBackup` acepta `signal`, `onProgress`, `excludePatterns`, `hashCache`, `jobId`, `writeManifest`; resultado enriquecido. | `src/context/DisboxContext.tsx:3246-3258`, `:3269-3280` | ✅ |
| BK-03 | Detección SHA-256 real con caché; firma `${size}:${lastModified}:${hash}`; reutiliza hash sin leer si coinciden tamaño y mtime. | `src/context/DisboxContext.tsx:3391-3401`, `:3404-3418` | ✅ |
| BK-04 | Cancelación fiable con `AbortError` entre archivos, antes de hashear/subir y antes del manifiesto; ejecución marcada `cancelled`. | `src/context/DisboxContext.tsx:3286-3296`, `:3374`, `:3396`, `:3422`, `:3443`, `:3449`, `:3496` | ✅ |
| BK-05 | Exclusiones con glob (`*`, `**`, `?`), `maxFileBytes` y eventos `BackupProgress` con fases `scanning/hashing/uploading/verifying/done/error`. | `src/context/DisboxContext.tsx:3298-3331`, `:3316-3326` | ✅ |
| BK-06 | Manifiesto `backup-manifest_<jobId>_<timestamp>.json` con rutas/tamaños/hashes/fileIds, etiquetado y devuelto en `result.manifestId`; conserva la etiqueta legacy. | `src/context/DisboxContext.tsx:3447-3474`, `:2867-2874` | ✅ |

---

## 17. Auditoría nueva — UI restante (`NEW-F`)

### NEW-F01 — Copia al portapapeles sin fallback en Mi cuenta
- **Ubicación:** `src/components/Account/AccountView.tsx:149-154`
- **Código:** `navigator.clipboard?.writeText(text).then(...).catch(...)`; si `navigator.clipboard` es `undefined`, la expresión no hace nada.
- **Impacto:** en HTTP LAN/WebView sin API de portapapeles, «Copiar URL» e «Copiar ID» no copian ni avisan; el icono nunca cambia.
- **Reproducción:** abrir la app por IP local (origen no seguro) → Mi cuenta → copiar un webhook.
- **Corrección:** `copy` es `async`, comprueba `window.isSecureContext`, usa `document.execCommand('copy')` como fallback y solo marca «Copiado» si tuvo éxito.
- **Estado:** ✅ Corregido

### NEW-F02 — Webhook inválido dejaba servidor huérfano
- **Ubicación:** `src/components/Account/AccountView.tsx:178-204`
- **Código:** `addServer(...)` y el `await StorageEngine.testWebhook(url)` ocurrían después; el resultado `probe.ok` nunca se verificaba.
- **Impacto:** al no existir servidores, un webhook inválido creaba «Mi unidad Discord» y añadía un canal muerto; el usuario veía un servidor vacío y confuso.
- **Reproducción:** sin servidores configurados → Mi cuenta → «Añadir webhook» con URL con formato válido pero token inexistente.
- **Corrección:** se prueba el webhook antes de mutar; si `!probe.ok` se muestra `probe.error` y se aborta sin crear servidor ni canal.
- **Estado:** ✅ Corregido

### NEW-F03 — Webhook del bot añadido al servidor equivocado
- **Ubicación:** `src/components/Account/AccountView.tsx:433-452`
- **Código:** `let serverId = servers[0]?.id;` al guardar el webhook creado por el bot.
- **Impacto:** el webhook del gremio elegido en Discord se añadía al primer servidor local (demo u otro gremio), rompiendo la correspondencia gremio ↔ servidor.
- **Reproducción:** bot con varios servidores locales y crear un webhook en el segundo gremio → aparecía en el primero.
- **Corrección:** se busca el servidor local con el mismo nombre del gremio; si no existe, se crea uno con ese nombre y se añade el canal allí.
- **Estado:** ✅ Corregido

### NEW-F04 — Regenerar enlace revocaba antes de crear
- **Ubicación:** `src/components/ShareModal/ShareModal.tsx:104-119`
- **Código:** `await ShareLinks.revoke(share.id)` precedía a `ShareLinks.create(file, ttl)`.
- **Impacto:** si la creación fallaba (servidor caído/429), el enlace válido anterior ya estaba revocado y el archivo quedaba sin forma de compartirse.
- **Reproducción:** crear enlace → detener el servidor local → «Generar otro» → error; el enlace antiguo devuelve 404/410.
- **Corrección:** se crea el enlace nuevo primero y solo después se revoca el anterior; si la revocación falla, se conserva el nuevo.
- **Estado:** ✅ Corregido

### NEW-F05 — KPI «Enlaces activos» obsoleto al crear/revocar shares
- **Ubicación:** `src/components/Analytics/AnalyticsView.tsx:77-96`
- **Código:** `useEffect(..., [files.length])`; crear o revocar un enlace no cambia el número de archivos.
- **Impacto:** el contador seguía mostrando el valor anterior hasta subir/borrar un archivo o recargar la vista.
- **Reproducción:** crear un enlace desde Compartir → volver a Estadísticas → el KPI no se actualiza.
- **Corrección:** se suscribe a `subscribeCreatedShares(load)` y el efecto ya no depende de `files.length`.
- **Estado:** ✅ Corregido

### NEW-F06 — «Ver documentos» no aplicaba el filtro de documentos
- **Ubicación:** `src/components/Analytics/AnalyticsView.tsx:110-112,245-250`
- **Código:** `const changeView = view => setDriveView(view);` y el botón llamaba solo a `changeView('drive')`.
- **Impacto:** el acceso rápido prometía documentos pero mostraba vídeos, imágenes y ZIP; además arrastraba búsqueda/carpeta/etiqueta previas.
- **Reproducción:** buscar «x», ir a Estadísticas → «Ver documentos» → archivos de todas las categorías.
- **Corrección:** `changeView` limpia carpeta, búsqueda, etiqueta y categoría; el botón fija `categoryFilter='documents'` después de ir a «Mi unidad».
- **Estado:** ✅ Corregido

### NEW-F07 — `docBytes` excluía HTML y CSS
- **Ubicación:** `src/components/Analytics/AnalyticsView.tsx:123-125`
- **Código:** `['pdf','doc','docx','txt','md','json','ts','js'].includes(extensionOf(f))`
- **Impacto:** la barra de distribución subestimaba documentos: `App.tsx:546-547` sí cuenta `html`/`css` como documentos.
- **Reproducción:** subir `index.html` y `style.css` → «Archivos» crece, «Documentos» queda en 0.
- **Corrección:** se añadieron `html` y `css` a la lista, igualando el criterio de `App.tsx`.
- **Estado:** ✅ Corregido

### NEW-F08 — KPI «Carpetas» contaba carpetas en papelera
- **Ubicación:** `src/components/Analytics/AnalyticsView.tsx:168-172`
- **Código:** `value={folders.length}` frente a `Sidebar.tsx:75` (`folders.filter(f => !f.deletedAt)`).
- **Impacto:** tras enviar carpetas a la papelera, el panel de estadísticas mostraba más carpetas de las existentes.
- **Reproducción:** crear 3 carpetas, enviar 1 a la papelera → el KPI sigue mostrando 3.
- **Corrección:** `value={folders.filter(f => !f.deletedAt).length}`.
- **Estado:** ✅ Corregido

### NEW-F09 — Contador «Compartidos» contaba tokens inactivos
- **Ubicación:** `src/components/Sidebar.tsx:78,134`
- **Código:** `const sharedCount = ShareLinks.getCreatedIds().length;`
- **Impacto:** enlaces caducados o revocados remotamente seguían sumando; además el número no se refrescaba al crear/revocar.
- **Reproducción:** crear un enlace, esperar a que caduque o revocarlo desde otro dispositivo → «Compartidos (1)».
- **Corrección:** se usa `getActiveCreatedCount()` con `subscribeCreatedShares`; si el estado es desconocido (`null`), no se muestra badge.
- **Estado:** ✅ Corregido

### NEW-F10 — Importar JSON inválido cerraba Ajustes sin aviso
- **Ubicación:** `src/components/SettingsModal/SettingsModal.tsx:80-95`
- **Código:** `importManifestJson(text); onClose();` sin validar; `importManifestJson` solo hace `console.warn`.
- **Impacto:** seleccionar un archivo corrupto parecía restaurar la copia: el modal desaparecía y el catálogo quedaba intacto.
- **Reproducción:** guardar un `.txt` no JSON, renombrarlo `backup.json` → Ajustes → Restaurar.
- **Corrección:** `JSON.parse` previo, `reader.onerror`, estado `importError` visible y cierre solo tras validación.
- **Estado:** ✅ Corregido

### NEW-F11 — Copiar ID Índice sin control de errores
- **Ubicación:** `src/components/ServersManager/ServerManagerView.tsx:378-393`
- **Código:** `navigator.clipboard.writeText(...); setCopiedIndexId(true);` incondicional.
- **Impacto:** en contexto no seguro la promesa rechazaba y la UI afirmaba «Copiado» cuando no copió nada.
- **Reproducción:** abrir por LAN HTTP → Servidores → «Copiar ID» del índice maestro.
- **Corrección:** comprobación de API + fallback `execCommand`, feedback de error y marca «Copiado» solo en éxito.
- **Estado:** ✅ Corregido

### NEW-F12 — Sincronización bloqueada tras un rechazo
- **Ubicación:** `src/components/ServersManager/ServerManagerView.tsx:276-307`
- **Código:** `const res = await syncAllToDiscord(); setIsSyncingDiscord(false);` sin `catch`/`finally`.
- **Impacto:** si la sincronización rechazaba, `isSyncingDiscord` quedaba en `true`: botón desactivado y spinner permanente.
- **Reproducción:** forzar error de red durante «Sincronizar Todo a Texto de Discord».
- **Corrección:** `try/catch/finally` con mensaje de error y `setIsSyncingDiscord(false)` garantizado en `finally`.
- **Estado:** ✅ Corregido

### NEW-F13 — Restauración bloqueada tras un rechazo
- **Ubicación:** `src/components/ServersManager/ServerManagerView.tsx:417-446`
- **Código:** `const res = await restoreFromDiscordIndex(...); setIsSyncingDiscord(false);` sin `catch`/`finally`.
- **Impacto:** un rechazo dejaba el botón «Restaurar» desactivado para siempre en la sesión.
- **Reproducción:** introducir webhook/ID y provocar error de red al restaurar.
- **Corrección:** mismo patrón `try/catch/finally`, con feedback de error y liberación del estado.
- **Estado:** ✅ Corregido

### NEW-F14 — Contadores de pestañas ignoran el filtro de servidor
- **Ubicación:** `src/components/ServersManager/ChannelHealthView.tsx:328-340`
- **Código:** `Todos (${rows.length})`, `Operativos (${rows.filter(...).length})`, `Advertencias (${summary.warningCount})`.
- **Impacto:** al elegir servidor, las cifras seguían siendo globales y no coincidían con la lista filtrada.
- **Reproducción:** dos servidores con canales → filtrar por uno → «Todos (8)» pero solo 3 filas.
- **Corrección:** `scopeRows` calculado con `serverFilter` y usado en los cuatro contadores.
- **Estado:** ✅ Corregido

### NEW-F15 — «Reverificar afectados» sondeaba todos los canales
- **Ubicación:** `src/components/ServersManager/ChannelHealthView.tsx:311-319,383-386`
- **Código:** `checkAllChannelsHealth(serverFilter === 'all' ? undefined : serverFilter)`.
- **Impacto:** el botón del aviso de 429 lanzaba pruebas sobre canales sanos, gastando cuota de Discord y pudiendo provocar más 429.
- **Reproducción:** un canal con aviso 429 entre diez → pulsar «Reverificar afectados» → se prueban los diez.
- **Corrección:** solo se prueban `summary.rateLimitRows` del servidor filtrado, con estado local `recheckingAffected`.
- **Estado:** ✅ Corregido

### NEW-F16 — Copiar ID de recuperación sin fallback
- **Ubicación:** `src/components/SyncModal/SyncStatusModal.tsx:54-59`
- **Código:** `navigator.clipboard.writeText(discordSyncState.indexMessageId);` y `setCopiedId(true)` incondicional.
- **Impacto:** fallo silencioso de copia con confirmación visual falsa en orígenes no seguros.
- **Reproducción:** abrir «Estado de la copia en Discord» por HTTP LAN → «Copiar ID».
- **Corrección:** handler `async` con fallback y `setFeedback({type:'err'})` si no se puede copiar.
- **Estado:** ✅ Corregido

### NEW-F17 — Estado «silenciado» no se aplica al recrear el reproductor
- **Ubicación:** `src/components/MediaPlayer/MediaPlayer.tsx:228-233`
- **Código:** el efecto asignaba `media.volume` y `media.playbackRate`, pero no `media.muted`.
- **Impacto:** tras reintentar un blob o cambiar de archivo, el icono seguía en «Silenciar» mientras el audio sonaba.
- **Reproducción:** silenciar un vídeo → forzar error y «Reintentar» → se oye audio con icono de mute.
- **Corrección:** `media.muted = muted` y `muted` añadido a las dependencias del efecto.
- **Estado:** ✅ Corregido

### NEW-F18 — «Usar servidor demo» activaba un servidor real
- **Ubicación:** `src/components/Auth/DisboxConnectScreen.tsx:191-196`
- **Código:** `setActiveServerId(servers[0].id)` sin comprobar `isSimulated`.
- **Impacto:** el modo demo escribía/usa el primer servidor real del usuario, mezclando datos de prueba con producción.
- **Reproducción:** tener un servidor real configurado → desconectar → «Usar servidor demo».
- **Corrección:** se selecciona un servidor con canal simulado o se crea uno nuevo de demo; nunca `servers[0]` real.
- **Estado:** ✅ Corregido

### NEW-F19 — Copiar ID tras conectar sin verificación
- **Ubicación:** `src/components/Auth/DisboxConnectScreen.tsx:283-285`
- **Código:** `navigator.clipboard.writeText(createdIndexId); setCopiedId(true);`
- **Impacto:** en HTTP LAN el ID de recuperación no se copiaba y la UI mostraba «Copiado», haciendo creer al usuario que ya lo guardó.
- **Reproducción:** conectar un webhook desde otro equipo por IP → pantalla «Listo» → «Copiar ID».
- **Corrección:** fallback con `execCommand`, mensaje de error y confirmación solo si la copia funcionó.
- **Estado:** ✅ Corregido

### NEW-F20 — Mover un archivo a su carpeta actual generaba falsa actividad
- **Ubicación:** `src/components/MoveFileModal/MoveFileModal.tsx:36-39`
- **Código:** `moveFile(file.id, targetFolderId)` sin comparar con `file.folderId`; el botón dice «Ya está aquí».
- **Impacto:** se creaba una entrada «Archivo movido» falsa en el historial y se disparaba una re-sincronización innecesaria del registro en Discord.
- **Reproducción:** abrir «Mover» sobre un archivo → pulsar «Ya está aquí» → aparece actividad de movimiento.
- **Corrección:** `moveFile` solo se llama si `targetFolderId !== file.folderId`; el modal se cierra igualmente.
- **Estado:** ✅ Corregido

---

## 18. Auditoría nueva — explorador y modal de backup (`NEW-E`)

### NEW-E01 — Reelegir el mismo archivo no disparaba `onChange`
- **Ubicación:** `src/components/UploadModal/UploadModal.tsx:83-89`
- **Código:** `const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => { if (e.target.files && e.target.files.length > 0) { addFiles(Array.from(e.target.files)); } };`
- **Impacto:** tras subir `a.txt`, volver a elegir `a.txt` no producía `onChange` y parecía que la subida no respondía. No duplica UX-33 (allí es el import JSON de Ajustes).
- **Reproducción:** abrir Subir → seleccionar `a.txt` → subir → volver a elegir `a.txt`.
- **Corrección:** `e.target.value = '';` al final de `handleFileChange`.
- **Estado:** ✅ Corregido

### NEW-E02 — Soltar una segunda tanda reemplazaba la selección
- **Ubicación:** `src/components/UploadModal/UploadModal.tsx:59-73`
- **Código:** `const addFiles = (incoming: File[]) => { setSelectedFiles(incoming); };`
- **Impacto:** arrastrar 3 archivos y luego otros 2 dejaba solo los 2 últimos.
- **Reproducción:** arrastrar `a,b,c` y después `d,e` → la lista queda con `d,e`.
- **Corrección:** acumulación con clave `name|size|lastModified` para deduplicar.
- **Estado:** ✅ Corregido

### NEW-E03 — Primera ejecución automática perdida por el closure de `jobs`
- **Ubicación:** `src/components/BackupFolder/BackupFolderModal.tsx:852`, `:536`
- **Código:** `setJobs(prev => [...prev, job]); window.setTimeout(() => void runJob(job.id), 50);`
- **Impacto:** «Mantener sincronizada» creaba el trabajo pero no subía nada hasta el primer intervalo.
- **Reproducción:** crear una sincronización automática y no ver actividad de subida.
- **Corrección:** `runJob(jobId, sourceJob?, removeAfter?)` usa el trabajo fuente cuando `jobs` aún no lo contiene.
- **Estado:** ✅ Corregido

### NEW-E04 — Intervalo con tamaño de parte obsoleto
- **Ubicación:** `src/components/BackupFolder/BackupFolderModal.tsx:726-734`
- **Código:** `}, [jobs]);`
- **Impacto:** cambiar de 8 MB a 24 MB no afectaba a ejecuciones programadas.
- **Reproducción:** iniciar copia, cambiar tamaño de parte y esperar el siguiente tic.
- **Corrección:** dependencia `[jobs, chunkSizeMb]` y `runJobRef` actualizado en cada render.
- **Estado:** ✅ Corregido

### NEW-E05 — Destino elegido perdido al recargar
- **Ubicación:** `src/components/BackupFolder/BackupFolderModal.tsx:297-302`
- **Código:** el trabajo guardaba `targetFolderId` pero la UI mostraba siempre `folders`/estado actual; no existía `targetFolderName`.
- **Impacto:** tras cerrar, el trabajo aparecía «→ Mi unidad (raíz)» aunque se hubiera elegido otra carpeta.
- **Reproducción:** crear copia con destino «Proyectos», recargar y ver el destino mostrado.
- **Corrección:** `targetFolderName` persistido y mostrado como `job.targetFolderName`.
- **Estado:** ✅ Corregido

### NEW-E06 — `running` se apagaba con copias aún en curso
- **Ubicación:** `src/components/BackupFolder/BackupFolderModal.tsx:371-386`
- **Código:** `finally { setRunning(false); }`
- **Impacto:** con dos trabajos solapados, terminar el primero habilitaba «Subir ahora» mientras el segundo seguía subiendo.
- **Reproducción:** lanzar dos sincronizaciones y esperar a que acabe la primera.
- **Corrección:** `activeRunsRef` con `beginRun()/endRun()`; `running = activeRunsRef.current > 0`.
- **Estado:** ✅ Corregido

### NEW-E07 — Trabajos de copia no sobrevivían al cierre
- **Ubicación:** `src/components/BackupFolder/BackupFolderModal.tsx:105`, `:255-307`
- **Código:** `const [jobs, setJobs] = useState<BackupJob[]>([]);` sin persistencia.
- **Impacto:** se perdían programaciones, intervalos y manifiestos al cerrar la app.
- **Reproducción:** crear copia automática, cerrar y reabrir.
- **Corrección:** `localStorage['astra_backup_jobs_ui_v1']` con definiciones serie (sin `File` ni handles) y rehidratación al abrir.
- **Estado:** ✅ Corregido

### NEW-E08 — Ejecuciones vencidas no se ofrecían al abrir
- **Ubicación:** `src/components/BackupFolder/BackupFolderModal.tsx:~730`, `pendingJobs`/`runPending`
- **Código:** el intervalo solo evaluaba `nextRunAt` en tics posteriores.
- **Impacto:** con la app cerrada horas, las copias se retrasaban y no había indicador de pendientes.
- **Reproducción:** dejar vencer un trabajo, cerrar y reabrir el modal.
- **Corrección:** cálculo de `pendingJobs`, banner «Ejecutar pendientes» y `nextRunAt` persistido tras cada ejecución.
- **Estado:** ✅ Corregido

### NEW-E09 — No existía cancelación desde la UI
- **Ubicación:** `src/components/BackupFolder/BackupFolderModal.tsx:536`, `cancelJob`
- **Código:** no había `AbortController` ni botón Cancelar.
- **Impacto:** una copia larga no podía detenerse.
- **Reproducción:** iniciar copia de una carpeta grande y buscar «Cancelar».
- **Corrección:** `controllersRef` + `AbortController` por trabajo. Tras la integración con el contexto, la señal se pasa a `syncFolderBackup`, que la comprueba entre archivos y antes de cada subida; el aviso indica que la parte en curso termina primero.
- **Estado:** ✅ Corregido

### NEW-E10 — Progreso burdo y errores no expandibles
- **Ubicación:** `src/components/BackupFolder/BackupFolderModal.tsx:~930`, `renderProgress`
- **Código:** `{job.running ? 'Subiendo…' : 'Pendiente…'}`
- **Impacto:** sin archivo actual, bytes, ETA ni detalle de errores por archivo.
- **Reproducción:** copiar 100 archivos y observar el estado del trabajo.
- **Corrección:** barra con `index/total`, `bytesDone/bytesTotal`, ETA y `<details>` expandible. Tras la integración, el progreso viene de los eventos reales `BackupProgress` del motor, no de inferirlo de `uploadQueue`.
- **Estado:** ✅ Corregido

### NEW-E11 — No se podían excluir patrones ni limitar el tamaño
- **Ubicación:** `src/components/BackupFolder/BackupFolderModal.tsx:526-536`, `:1080`
- **Código:** `syncFolderBackup` recibía todos los archivos de la carpeta.
- **Impacto:** se subían `node_modules`, `.git` y temporales; los omitidos no se contabilizaban.
- **Reproducción:** copiar un proyecto con `node_modules`.
- **Corrección:** UI de patrones, límite MB, `filterEntries` y panel con el motivo por archivo omitido; el motor vuelve a aplicar las exclusiones y suma `excluded`.
- **Estado:** ✅ Corregido

### NEW-E12 — Ejecuciones programadas ignoraban los ajustes del trabajo
- **Ubicación:** `src/components/BackupFolder/BackupFolderModal.tsx:526-536`, `:604-607`
- **Código:** `applyFilters(await collectForJob(job));` y `syncFolderBackup(filesForRun, job.targetFolderId, { chunkSizeMb });`
- **Impacto:** un trabajo restaurado con otros filtros/tamaño se ejecutaba con la configuración de la UI.
- **Reproducción:** crear trabajo A con límite 1 MB, cambiar la UI a «sin límite» y esperar su tic.
- **Corrección:** `applyFilters(..., job.excludePatterns, job.maxFileMb)` y `chunkSizeMb: job.chunkSizeMb || chunkSizeMb`.
- **Estado:** ✅ Corregido

### NEW-E13 — sin verificación ni restauración, y Electron no podía escribir localmente
- **Ubicación:** `src/components/BackupFolder/BackupFolderModal.tsx:923-960`, `:1370-1390`
- **Código:** no existía `verifyCopy`, `restoreVersions` ni uso del bridge de restauración.
- **Impacto:** no se podía contrastar el manifiesto ni recuperar versiones; en escritorio no había forma de escribir en una carpeta elegida.
- **Reproducción:** abrir el modal y buscar «Verificar copia»/«Restaurar».
- **Corrección:** verificación con coincidentes/faltantes/corruptos, selección de versión, descarga como fallback y `selectRestoreFolder`/`ensureRestoreDir`/`writeRestoreFile` cuando el bridge está disponible. Sin promesa de cifrado E2E.
- **Estado:** ✅ Corregido

### NEW-E14 — La firma de archivos se recalculaba y no se persistía
- **Ubicación:** `src/components/BackupFolder/BackupFolderModal.tsx:609-616`
- **Código:** no existía caché de hashes; `signatureFor` se reconstruía en cada verificación.
- **Impacto:** verificar copias grandes obligaba a releer metadatos y no permitía detectar desactualización frente a la copia previa.
- **Reproducción:** ejecutar verificación dos veces seguidas.
- **Corrección:** `hashCache: Record<string, BackupHashEntry>` persistido. La integración final corrige además un detalle: el modal escribía en esa caché la firma legacy `ruta:size:mtime`, que no es un SHA-256; ahora consume `BackupResult.hashes`, los hashes reales calculados por el motor.
- **Estado:** ✅ Corregido

### NEW-E15 — No había historial de ejecuciones
- **Ubicación:** `src/components/BackupFolder/BackupFolderModal.tsx:618-640`
- **Código:** solo `lastSummary` en memoria.
- **Impacto:** no se podía saber cuándo se hizo la última copia ni si falló, tras reiniciar.
- **Reproducción:** ejecutar una copia con error y recargar.
- **Corrección:** `BackupHistoryEntry` con `status`, `bytesUploaded`, `manifestId` y las últimas 5 ejecuciones persistidas (20 en la definición del contexto).
- **Estado:** ✅ Corregido

### NEW-E16 — Copiar hash marcaba éxito aunque fallara el portapapeles
- **Ubicación:** `src/components/ChunkInspector/ChunkMapModal.tsx:42-54`
- **Código:** `navigator.clipboard.writeText(hash); setCopiedHash(hash); setTimeout(() => setCopiedHash(null), 2000);`
- **Impacto:** sin permiso aparecía «✓ Copiado» y se pegaba un hash antiguo; el `setTimeout` podía dispararse tras desmontar.
- **Reproducción:** denegar permiso de portapapeles y pulsar copiar en una parte.
- **Corrección:** `async/await` con `try/catch`, mensaje de error visible y limpieza del temporizador.
- **Estado:** ✅ Corregido

### NEW-E17 — Verificación de partes siempre en verde
- **Ubicación:** `src/components/ChunkInspector/ChunkMapModal.tsx:56-76`, `:128-145`
- **Código:** `setVerificationResult('Partes reconstruidas sin errores…');` y `setVerificationResult(err.message);` en el mismo contenedor verde.
- **Impacto:** un error se mostraba como si la verificación hubiera pasado; tipar el estado como objeto rompía el render directo `{verificationResult}`.
- **Reproducción:** forzar fallo de descarga de una parte y pulsar «Comprobar partes».
- **Corrección:** estado `{ok, text}`, estilo condicional y render de `verificationResult.text`.
- **Estado:** ✅ Corregido

### NEW-E18 — Copiar texto en la vista previa daba falso positivo
- **Ubicación:** `src/components/PreviewModal/PreviewModal.tsx:170-180`
- **Código:** `navigator.clipboard.writeText(textContent); setIsCopied(true);`
- **Impacto:** el botón decía «Copiado» aunque la escritura hubiera sido rechazada.
- **Reproducción:** abrir un `.txt` con permisos de portapapeles bloqueados.
- **Corrección:** `await` + `catch` con `loadError` y temporizador con `clearTimeout` al cerrar.
- **Estado:** ✅ Corregido

### NEW-E19 — Submenú «Ver» del clic derecho no se cerraba al salir
- **Ubicación:** `src/components/Common/ExplorerContextMenu.tsx:153-160`, `:436`, `:489`
- **Código:** `onMouseEnter={() => setIsViewSubmenuOpen(true)}` sin `onMouseLeave`.
- **Impacto:** en 816×612 el submenú de 248 px quedaba abierto tapando la lista.
- **Reproducción:** clic derecho → pasar por «Ver» → mover el ratón lejos.
- **Corrección:** `handleMenuLeave` que solo cierra si el objetivo no está dentro del menú ni del submenú.
- **Estado:** ✅ Corregido

### NEW-E20 — Reabrir el mismo archivo no actualizaba «Recientes»
- **Ubicación:** `src/components/PreviewModal/PreviewModal.tsx:110-118`
- **Código:** `if (file && openedFileIdRef.current !== file.id) { ... markFileOpened(file.id); }` sin limpiar la ref al cerrar.
- **Impacto:** cerrar y volver a abrir el mismo archivo no refrescaba su fecha de apertura.
- **Reproducción:** abrir `a.pdf`, cerrar, volver a abrir y mirar Recientes.
- **Corrección:** `if (!file) openedFileIdRef.current = null;` en el mismo efecto.
- **Estado:** ✅ Corregido

### Mejoras de backup implementadas en la UI (`BK-07`…`BK-14`)

| ID | Elemento | Ubicación | Estado |
|---|---|---|---|
| BK-07 | Persistencia de definiciones serie en `astra_backup_jobs_ui_v1`, con rehidratación tolerante y `normalizeSourceKind`. | `BackupFolderModal.tsx:105`, `:255-307` | ✅ |
| BK-08 | Programación vencida: `nextRunAt <= Date.now()` al abrir, banner «Ejecutar pendientes» y recálculo tras cada corrida. | `BackupFolderModal.tsx:~730`, `runPending` | ✅ |
| BK-09 | Rehidratación Electron desde `nativePath` sin volver a elegir; en web, aviso `needsReselect`. | `BackupFolderModal.tsx:477-492` | ✅ |
| BK-10 | Control: `AbortController` por trabajo, pausa/reanuda, doble ejecución bloqueada y aviso honesto de cancelación. | `BackupFolderModal.tsx:541`, `cancelJob` | ✅ |
| BK-11 | Progreso real por archivo/bytes con ETA y errores desplegables, alimentado por `BackupProgress` del motor. | `BackupFolderModal.tsx:~930`, `renderProgress` | ✅ |
| BK-12 | Exclusiones con glob y límite MB; panel con archivos omitidos y motivo. | `BackupFolderModal.tsx:213-253`, `:531-539` | ✅ |
| BK-13 | Verificación y restauración: coincidentes/faltantes/corruptos, versión elegible, descarga y escritura local segura con el bridge; sin E2E. | `BackupFolderModal.tsx:~890-960`, `:1370` | ✅ |
| BK-14 | Accesibilidad y viewport: `role="dialog"`, `max-h-[92vh]`, foco inicial, trap de Tab y Escape en 816×612 y 1320×662. | `BackupFolderModal.tsx:~480-500` | ✅ |

### Integración final contexto ↔ modal (corrección del informe del agente E)

El informe afirmaba que `syncFolderBackup` no aceptaba `AbortSignal` ni progreso; esa lectura era anterior a los cambios del agente D. El estado real verificado es:

| Ajuste | Ubicación | Estado |
|---|---|---|
| El modal pasa `signal`, `onProgress`, `jobId`, `writeManifest`, `excludePatterns` y `hashCache` a `syncFolderBackup`; se eliminó el sondeo inferido de `uploadQueue`. | `BackupFolderModal.tsx:598-640` | ✅ |
| El modal usa `createBackupJob`/`updateBackupJob`/`deleteBackupJob` del contexto para que la definición por cuenta y la UI no se desincronicen; `BackupJobDraft` acepta `id` y `needsReselect`. | `BackupFolderModal.tsx:325`, `:856-871`, `:893-916`; `DisboxContext.tsx:44`, `:3145` | ✅ |
| El motor reutiliza los hashes persistidos del trabajo cuando el llamador no aporta caché (`jobDefinition.hashCache`) y devuelve `BackupResult.hashes` con los SHA-256 reales. | `DisboxContext.tsx:3263`, `:3501`; `disbox.ts` (`BackupResult.hashes`) | ✅ |
| Correcciones de compilación detectadas al integrar: `setActiveServerId` no destructurado en `App.tsx`, comprobación de funciones del bridge con `typeof`, y estrechamiento de tipo de los números de tuple en `discordSync.ts`. | `App.tsx:144`, `BackupFolderModal.tsx:724`, `discordSync.ts:346` | ✅ |

---

## Verificación realizada

1. ✅ `npm run lint` (`tsc --noEmit`) sin errores tras integrar las seis auditorías. Se corrigieron cinco errores de compilación: `setActiveServerId` no destructurado en `App.tsx`, dos comprobaciones de funciones del bridge con `typeof` en el modal y dos tipos `unknown` en `discordSync.ts`.
2. ✅ `npm run build` correcto; único aviso no bloqueante: chunk JS de ~750 kB (>500 kB).
3. ✅ `npm run build:server` correcto (`dist-server/server.cjs`, 88,2 kB).
4. ✅ `node --check electron/main.cjs` y `node --check electron/preload.cjs` sin errores. No se ejecutó `npm run electron:build` para no regenerar el instalador sin petición explícita.
5. ✅ Recarga en vivo en `http://127.0.0.1:3000/`: consola sin errores (el único 404 intencional fue la prueba XSS), 69 peticiones sin 4xx/5xx, 8 vistas disponibles, guía completa de 15 secciones sin etiquetas HTML literales ni `undefined`, `/robots.txt` → 200, `/s/:id` con XSS → 404.
6. ✅ Temas claro/oscuro/sistema y paletas `discord`/`midnight`/`nanobanana`/`emerald` probados y persistentes en `disbox_settings_v2`; se restauró la configuración previa del usuario (`discord` + `system`). El error transitorio de HMR `useDisbox must be used within a DisboxProvider` no reapareció tras la recarga final.
7. ✅ Modal de copia de seguridad abierto en vivo sin errores de consola: selector nativo/del explorador, destino, tamaños de parte, exclusiones, límite MB, intervalo, «Verificar copia» y panel de restauración; el texto de detección se actualizó para indicar confirmación SHA-256.
8. ⏸️ `release\AstraDrive-Setup-1.0.0-x64.exe` permanece sin regenerar; solo se actualizará si el usuario lo pide.
