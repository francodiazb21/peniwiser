# Pendientes de Peniwiser

Orden sugerido: de arriba abajo. La publicación va al final, cuando todo esté bien probado.
Marca con `x` lo terminado: `- [x]`.

## 1. Proteger los datos (antes que nada)
- [x] Pedir almacenamiento persistente con `navigator.storage.persist()` al arrancar, para que el navegador no borre las notas si falta espacio.
- [x] Mostrar en Configuración el espacio usado (`navigator.storage.estimate()`).
- [x] Recordatorio de copia de seguridad si hace más de N días que no se hace (mientras no exista Dropbox).
- [x] Nuevo formato de copia `.peniwiser` (zip): `nota.json` + audios e imágenes como archivos binarios, sin base64 (ocupa un 33 % menos y no carga todo en memoria). Seguir leyendo las copias `.json` antiguas.

## 2. Guardar en una carpeta sincronizada (OneDrive, Google Drive, Dropbox)
Primer paso, más sencillo que la API de Dropbox: el usuario elige una carpeta de su equipo y Peniwiser guarda
allí las notas como archivos. Si esa carpeta está dentro de OneDrive, Google Drive para escritorio o Dropbox,
el programa de sincronización se encarga del resto. Sin cuentas, sin OAuth y sin registrar ninguna app.
Usa la File System Access API (`showDirectoryPicker`), así que funciona en Edge y Chrome de escritorio.

- [x] Configuración → "Carpeta de notas" → Elegir carpeta. Sugerir crear una subcarpeta `Peniwiser`
  (p. ej. `Escritorio\Peniwiser`, que ya se sincroniza con OneDrive). El navegador no deja elegir
  carpetas del sistema y puede negarse con la carpeta de usuario o el Escritorio entero.
- [x] Guardar el *handle* de la carpeta en IndexedDB para recordarla entre sesiones.
- [x] Permiso: al abrir, `queryPermission` / `requestPermission`. Edge y Chrome ofrecen "Permitir en
  todas las visitas" para no volver a preguntar; si no, un aviso discreto "Toca para reconectar la carpeta".
- [x] Misma estructura de archivos que con Dropbox (`index.json`, `<idNota>/nota.json`, `media/…`),
  para poder pasar de un sistema a otro sin convertir nada.
- [x] Escritura segura: escribir con `createWritable()` (se aplica entero al cerrar) y no escribir
  más de una vez cada pocos segundos por nota, para no saturar la sincronización de OneDrive.
- [x] Detectar cambios hechos desde otro equipo: al abrir y al volver a la ventana, comparar
  `lastModified` de los archivos con lo local y recargar lo que cambió.
- [x] Conflictos de OneDrive y Drive: detectar copias como `nota-NOMBREPC.json` o `nota (1).json`
  y ofrecer abrirlas como "<nombre> (conflicto)".
- [ ] Archivos solo en la nube (OneDrive *Archivos a petición*): al leerlos se descargan solos.
  Mostrar "descargando…" si tarda, y probar sin conexión.
  *(Hecho: aviso si tarda y aviso "¿Sin conexión?" si una nota no se puede leer. Falta probarlo en tu equipo.)*
- [x] Mostrar en Configuración el nombre de la carpeta elegida (`handle.name`). El navegador no da la ruta completa ni puede abrirla en el Explorador.
- Nota: el `nota.json` de la carpeta es `{ app, version, meta, data }` (la miniatura va en `meta.thumb`);
  las notas borradas dejan una marca en `_borradas/<idNota>` para borrarlas también en los otros equipos.
- [ ] Probar con: OneDrive (tu Escritorio), Google Drive para escritorio (unidad `G:` y carpeta en
  modo espejo) y Dropbox.

## 3. Almacenamiento en Dropbox por API (cuenta personal de cada usuario)
Para la versión publicada, o en equipos sin el programa de sincronización instalado (otro navegador, otro sistema).
**Enfoque recomendado:** API de Dropbox desde el navegador, con OAuth PKCE (no hace falta servidor ni secreto)
y permiso *App folder* (la app solo ve `/Apps/Peniwiser`, no el resto del Dropbox del usuario).
IndexedDB sigue siendo la caché local: la app funciona sin conexión y sincroniza cuando puede.

- [ ] **(Tú)** Registrar la app en el panel de desarrolladores de Dropbox: tipo *Scoped access*, *App folder*, permisos `files.content.read` / `files.content.write`, URI de redirección `http://127.0.0.1:5317/` (y luego la del dominio publicado).
  Después, pega la *App key* en `DROPBOX_APP_KEY` (al principio de `js/dropbox.js`) y aparecerá el botón.
  Para probar antes de publicar, también vale `localStorage.setItem('peniwiser.dropboxKey', 'TU_CLAVE')` en la consola.
- [x] Botón "Conectar Dropbox" en Configuración: OAuth PKCE con token de refresco guardado en local. Botón "Desconectar". *(Configuración → Datos y copias, solo cuando haya clave de app; `js/dropbox.js`.)*
- [x] Estructura de archivos en Dropbox, una carpeta por nota: *(La misma que la carpeta: el motor de `sync.js` sirve para las dos.)*
  ```
  /Apps/Peniwiser/
    index.json                 ← lista de notas (id, nombre, fechas)
    <idNota>/nota.json         ← trazos, capas, textos, flechas, vista
    <idNota>/thumb.png
    <idNota>/media/<id>.webm   ← audios
    <idNota>/media/<id>.png    ← imágenes
  ```
- [x] Subida: tras el guardado local (que ya existe), poner en cola la subida de la nota con *debounce* de unos segundos. Los medios se suben una sola vez, porque no cambian.
- [x] Bajada: al abrir la app y al volver a la ventana, comparar `rev` y `server_modified` con lo local y bajar lo que haya cambiado. Usar `/files/list_folder` + `list_folder/continue` (cursor) para no listar todo cada vez.
- [x] Conflictos (misma nota editada en dos equipos): subir con `mode: update` + `rev`. Si falla, guardar la versión local como "<nombre> (conflicto)" y avisar. No sobrescribir nunca en silencio. *(La revisión de Dropbox es la identidad de cada versión: con la fecha, dos cambios del mismo segundo parecían iguales.)*
- [x] Borrado: al borrar una nota, borrar su carpeta en Dropbox (Dropbox guarda historial 30 días, así que es recuperable).
- [x] Indicador de estado discreto (sincronizado / pendiente / sin conexión / error) junto al título de la nota. *(Punto junto al título; también para la carpeta.)*
- [x] Primera conexión: si Dropbox está vacío, subir las notas locales; si ya tiene notas (otro equipo), fusionar por id.
- [x] Migración: con Dropbox conectado, el cambio de origen al publicar (127.0.0.1 → dominio) deja de perder notas.
- [x] Probar: sin internet, token caducado, dos ventanas a la vez, nota con muchos audios, límite de peticiones (error 429 → reintentar con espera). *(Simulado en `tests/dropbox.test.js`: sin internet, token caducado, 429 y conflictos. Falta con tu cuenta real: dos ventanas a la vez y una nota con muchos audios.)*
- [ ] Más adelante, lo mismo para las API de OneDrive (Microsoft Graph) y Google Drive, si hay usuarios que lo pidan.

## 4. Rendimiento
- [x] Guardado incremental: hoy se reescribe la nota entera cada 900 ms. Guardar por capa (o por bloques de trazos) y solo lo que cambió. También reduce lo que se sube a Dropbox.
  *(Bloques de 256 trazos en IndexedDB y miniatura solo al salir de la nota o abrir el menú. Nota de 10.000 trazos: de ~170 ms bloqueando a 0 ms, 6 ms en total.)*
- [x] ~~Serializar las notas grandes fuera del hilo principal (worker)~~: ya no hace falta tras el guardado por bloques.
- [x] Whisper con WebGPU cuando esté disponible (`device: 'webgpu'`), con WASM de respaldo. Medir la diferencia con el modelo small.
  *(En tu equipo, modelo small: unas 3 veces más rápido que WASM. Ahora es lo predeterminado; se elige en Configuración → Micrófono y voz. Corregido el 21-oct: el codificador en fp16 entendía mal la voz con ruido o baja (75 % de palabras frente a 96 %); ahora va en fp32 (descarga de unos 560 MB en lugar de 240) y entiende igual o mejor que el procesador. `tests/voz.test.js` lo comprueba con audio con ruido.)*
- [x] Cargar `ort-wasm-simd-threaded.jsep.wasm` (21 MB) solo la primera vez que se transcribe, no al abrir. *(Ya era así: comprobado, al abrir solo se piden `index.html`, el CSS y `app.js`.)*
- [x] Prueba de esfuerzo: nota con más de 10.000 trazos, 20 capas, 50 imágenes. Medir fps al dibujar, al hacer zoom y al cambiar de nota.
  *(Ventana real: zoom a 60 fps (17 ms, también el p95); abrir la nota 0,45 s; guardar tras un trazo 6 ms.)*
- [x] Liberar memoria de imágenes y miniaturas de notas que no están abiertas. *(Las imágenes de las notas cerradas se liberan al cambiar de nota; las miniaturas son pequeñas y hacen falta en la lista.)*

## 5. Funciones nuevas
- [x] Selección con lazo: mover, escalar, copiar y borrar trazos. *(Botón bajo el borrador o tecla S; Supr, Esc, Ctrl+C/X/V/D; se puede pegar en otra nota.)*
- [x] Buscar en las notas (las transcripciones ya son texto) y saltar al resultado. *(Menú ☰ → «Buscar en las notas»: busca en nombres y textos, sin distinguir tildes.)*
- [x] Exportar a PDF y SVG, además de PNG. *(Menú ☰ → Exportar: PNG · SVG · PDF. El SVG es vectorial; el PDF lleva la imagen en alta resolución. Falta, si hace falta: PDF vectorial.)*
- [x] Formas básicas (línea recta, rectángulo, círculo) manteniendo pulsado al final del trazo. *(También elipse; sin levantar el lápiz se ajusta. Se desactiva en Configuración → Lápiz y notas.)*
- [x] Más idiomas en Whisper: hoy solo se distingue inglés/español (`WHISPER_LANG`); Whisper admite unos 100. *(38 opciones en 31 idiomas, incluidas las variantes de español e inglés. La versión de transformers.js incluida no detecta el idioma sola: hay que elegirlo.)*
- [x] Interfaz en inglés (separar los textos de la interfaz en un archivo de traducciones). *(`js/i18n.js`; Configuración → Lápiz y notas → Idioma de la interfaz. Quien ya usaba Peniwiser sigue en español.)*
- [x] Bienvenida la primera vez: atajos básicos y aviso antes de descargar el modelo de voz (80/250 MB), con su progreso. *(También en ☰ → Ayuda y atajos. El aviso ofrece el modelo rápido o el servicio de Edge.)*

## 6. Calidad del código
- [x] Dividir `js/app.js` (unas 4.000 líneas) en módulos ES: almacenamiento, render, herramientas, notas, voz, configuración, sincronización. Sin compilador. *(23 módulos en `js/`; el README explica qué hay en cada uno.)*
- [x] Convertir el gancho `window.peniwiserTest` en un conjunto de pruebas automáticas con Edge headless (dibujar, deshacer, guardar y recargar, copia y restauración, sincronización simulada). *(`node tests/run.js`: 52 comprobaciones en 1 minuto; `--todas` añade esfuerzo y voz.)*
- [x] Control de versiones del formato de datos (`version` en `nota.json`) con migraciones, para cambios futuros sin romper notas antiguas. *(`v` en los datos de cada nota, `NOTE_FORMAT` y `MIGRATIONS` en app.js; una nota de una versión más nueva se abre sin sobrescribirla.)*
- [x] Accesibilidad: `aria-label` en todos los botones de icono y foco visible con teclado. *(Automático a partir del `title`; los interruptores usan la etiqueta de su fila. Contorno al navegar con Tab.)*

## 7. Pruebas antes de publicar
- [ ] Huion Kamvas 13 (presión, botón lateral, botones asignados).
- [ ] Ratón y trackpad sin lápiz.
- [ ] Otra tableta (Wacom o XP-Pen) y una Surface táctil si es posible.
- [x] Edge y Chrome, en tema claro y oscuro. *(Automático: `node tests/run.js` y `--chrome`, 86/86 en los dos; la prueba `tema` comprueba el contraste del texto. Corregido: botones principales poco legibles en el tema oscuro.)*
- [ ] Carpeta de OneDrive y Dropbox en dos equipos a la vez.
- [ ] Una semana de uso real sin perder nada.

## 8. Monetización
Modelo *freemium*: la versión gratuita debe ser útil de verdad (compite con Whiteboard, OneNote y
Excalidraw, que son gratis). Se cobra lo que las gratuitas no tienen: transcribir y sincronizar.

**Validar antes de cobrar**
- [ ] Beta gratuita con lista de espera (formulario o correo) para medir interés real.
- [ ] Medir uso sin datos personales: qué funciones se usan más y cuántos vuelven a la semana.
  Que el usuario pueda desactivarlo y avisarlo en la política de privacidad.
- [ ] Revisar con esos datos qué va en Pro (la tabla de abajo es una propuesta inicial).
- [x] Comprobar los precios actuales de la competencia (Concepts, Nebo, Goodnotes para Windows, la versión de pago de Excalidraw). *(Octubre 2026, según sus webs y directorios; confirmar antes de fijar el precio:*
  *Concepts: gratis + Pro 4,99 USD/mes o 29,99 USD/año, o paquete Essentials 39,99 USD de pago único (Windows incluido; prueba de 7 días).*
  *Goodnotes en Windows: solo suscripción, unos 6,99 USD/año (sin pago único en Windows; en Apple sí, 29,99 USD).*
  *Excalidraw+: 6 USD/usuario/mes (14 días de prueba; la versión gratuita tiene un solo lienzo en la nube).*
  *Nebo (MyScript): no encontré el precio actual de Windows; mirar su ficha en Microsoft Store.*
  *Conclusión: un pago único de 9 USD queda claramente por debajo de todos; el argumento es "sin suscripción".)* [Concepts](https://concepts.app/pricing-explained) · [Goodnotes](https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes/suggestions/47242088-windows-one-time-payment) · [Excalidraw+](https://plus.excalidraw.com/pricing)

**Gratis / Pro (propuesta)**
| Gratis | Pro |
|---|---|
| Pizarra infinita, lápiz, pincel, borrador | Transcripción de voz con Whisper |
| Hasta 3–5 capas por nota | Capas ilimitadas |
| Notas de voz en audio | Carpeta sincronizada (OneDrive, Drive, Dropbox) y Dropbox por API |
| Imágenes de referencia | Exportar a PDF, SVG y PNG en alta resolución |
| Hasta 5–10 notas | Notas ilimitadas y búsqueda en transcripciones |
| Exportar PNG normal | Rueda de zoom y atajos de tablet ilimitados |
| Copia de seguridad `.json` (siempre gratis: los datos son del usuario) | |

- [ ] Las limitaciones nunca deben impedir abrir, exportar o hacer copia de las notas ya creadas, aunque se deje de pagar.
- [x] Mensajes de "función Pro" discretos, con prueba gratuita (p. ej. 14 días de Pro completo al instalar). *(Hecha la prueba de 14 días (`inTrial()`); los mensajes, cuando se decida qué va en Pro.)*

**Precio**
- [ ] Pago único, sin suscripción: **9 USD** (precio de lanzamiento **5 USD** para los primeros compradores o el primer mes).
  Actualizaciones de la versión 1 incluidas.
- [ ] Calcular el punto de amortización: (horas invertidas × valor de tu hora) ÷ lo que llega por venta.
  Por venta llega aprox. 4,2 USD a 5 USD y 8 USD a 9 USD, descontadas comisiones (≈ 5 % + 0,50 USD en Lemon Squeezy;
  Gumroad cobra más). Ejemplo: 100 h × 10 USD = 1.000 USD → unas 240 ventas a 5 USD o 125 a 9 USD.
- [ ] Opcional: precios regionales más bajos para Latinoamérica (Lemon Squeezy y Paddle lo permiten).

**Cobro**
- [ ] Cuenta en Lemon Squeezy, Paddle o Gumroad: actúan como vendedor y gestionan el IVA y los impuestos de cada país.
- [ ] Entrega de la clave: comprobar si la plataforma permite subir una lista de claves propias y entregarlas
  una por compra. Si no, al principio enviarlas a mano por correo (con pocas ventas es viable).
- [ ] Política de reembolsos, términos de uso, política de privacidad y correo de soporte (los exigen las plataformas).
- [ ] Opcional: publicar en Microsoft Store con PWABuilder.

**Clave numérica (sin servidor ni conexión)**
- [x] Formato de 16 dígitos: `NNNN-NNNN-NNNN-NNNN` = número de serie aleatorio de 10 dígitos + 6 dígitos de control *(`js/license.js`.)*
  calculados con HMAC-SHA256(secreto, serie) mod 1.000.000. Un dígito de control simple tipo Luhn es demasiado fácil de adivinar.
- [x] `tools/keygen.js` (solo en tu equipo, nunca publicado): genera lotes de claves y guarda en `tools/claves.csv` *(Generar, `--entregar`, `--anular` (imprime la lista para la app) y `--comprobar`.)*
  cuáles se han entregado y a quién. Añadir `tools/claves.csv` al `.gitignore`.
- [x] Al publicar, no subir la carpeta `tools/` al alojamiento (en local `serve.js` ya la bloquea).
- [x] En la app: Configuración → "Activar Pro" → escribir la clave. Se comprueba al instante, sin internet, y se guarda en local *(Configuración → Datos y copias → Peniwiser Pro. Va dentro de la copia `.peniwiser` y se activa sola al restaurarla.)*
  (y dentro de la copia de seguridad, para no perderla al cambiar de equipo).
- [x] Lista de claves anuladas dentro de la app (reembolsos o claves filtradas), actualizada en cada versión. *(`REVOKED_SERIALS` en `js/license.js`.)*
- [x] Un solo punto en el código (`isPro()`) para decidir qué está bloqueado; fácil de cambiar sin tocar cada función. *(`isPro()` en `js/license.js`. Con `PRO_ENFORCED = false` (beta) todo está incluido; aún no se bloquea nada, a la espera de decidir qué va en Pro.)*
- [x] Asumir el límite: el secreto va dentro de la app, así que alguien con conocimientos podría sacarlo y crear claves. *(Documentado en `js/license.js`, con `LEGACY_SERIALS` para un cambio de secreto.)*
  A 5–9 USD no compensa protegerla más; si algún día ocurre, se cambia el secreto en una versión nueva
  y se mantienen válidas las claves ya vendidas (lista de series legítimas).
- [x] Probar: clave válida, con un dígito mal, con espacios o guiones, anulada, y restaurar una copia con clave en otro equipo. *(`tests/licencia.test.js`.)*

**Difusión**
- [ ] Vídeos cortos: "hablo y aparece la nota junto al dibujo", la rueda de zoom y los botones de la tablet.
- [ ] Comunidades: r/huion, r/wacom, r/XPPen, estudiantes que toman apuntes a mano y comunidades hispanohablantes.
- [ ] Página de presentación con capturas, comparación con Whiteboard/OneNote y botón de descarga.
- [ ] Más adelante: proponer a Huion o XP-Pen incluir Peniwiser con sus tabletas.

## 9. Publicación (al final)
- [x] Licencia: propietaria (si se vende, no MIT) y avisos de terceros: transformers.js (Apache 2.0), ONNX Runtime (MIT), modelos de Whisper (MIT). *(`LICENSE` y `THIRD-PARTY-NOTICES.md`. Revisa el titular: puse tu usuario de git, francodiazb21.)*
- [ ] Mantener privado el repositorio de GitHub si el código no va a ser abierto.
- [ ] Comprobar que el nombre "Peniwiser" está libre. *(Búsqueda web del 21-oct-2026: ningún producto, empresa ni dominio aparente con ese nombre. Falta mirar marcas registradas en [TMview](https://www.tmdn.org/tmview/) (UE/España) y [USPTO](https://tmsearch.uspto.gov/), y si `peniwiser.com` está libre.)*
- [x] *Service worker* para que funcione sin conexión y se pueda instalar como PWA. *(`sw.js`: primero la red, la caché sin conexión; `tests/sinconexion.test.js`.)*
- [ ] Alojamiento estático (Cloudflare Pages o Netlify) con las cabeceras COOP/COEP que hoy pone `serve.js`. GitHub Pages no permite cabeceras propias: ahí haría falta `coi-serviceworker`. *(Preparado: `_headers` con COOP/COEP y `node tools/dist.js`, que deja en `dist/` solo lo público. Falta subirlo: es tuyo. El archivo más grande, el motor de voz, mide 21,6 MB: entra en el límite de 25 MB de Cloudflare Pages.)*
- [ ] Añadir la URI de redirección del dominio publicado en la app de Dropbox y pedir el paso a *producción* (más de 500 usuarios).
- [ ] Opcional: instalador de escritorio con Tauri.
- [ ] README pensado para usuarios, con capturas y un GIF de demostración.
