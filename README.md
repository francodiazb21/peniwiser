<p align="center">
  <img src="icons/icon-256.png" alt="Peniwiser" width="120">
</p>

<h1 align="center">Peniwiser</h1>

<p align="center">
  Pizarra infinita para notas e ideas rápidas con lápiz.<br>
  Dibujas, hablas y la nota aparece junto al dibujo: la voz se transcribe en tu equipo, sin enviarla a ningún sitio.
</p>

<p align="center">
  <img alt="Windows 10 y 11" src="https://img.shields.io/badge/escritorio-Windows%2010%20%C2%B7%2011-4f86ff">
  <img alt="Microsoft Edge o Chrome" src="https://img.shields.io/badge/navegador-Edge%20%7C%20Chrome-2f3540">
  <img alt="Voz a texto local con Whisper" src="https://img.shields.io/badge/voz%20a%20texto-local%20%C2%B7%20Whisper-8a5cf6">
  <img alt="Lápiz con presión" src="https://img.shields.io/badge/l%C3%A1piz-Windows%20Ink-ff8a3d">
</p>

<p align="center">
  <a href="https://ko-fi.com/eumaker"><img alt="ko-fi" src="https://ko-fi.com/img/githubbutton_sm.svg"></a>
</p>

<p align="center">
  <img src="docs/capturas/pizarra.png" alt="Pizarra de Peniwiser con un guion gráfico, notas de texto y flechas hacia el dibujo" width="760">
</p>

**Peniwiser** está pensado para tabletas con lápiz como la Huion Kamvas 13: una pizarra sin bordes con capas, formas,
lazo, dibujo en espejo, imágenes de referencia, notas de texto y de voz con flechas hacia el dibujo, y exportación a
PNG, SVG y PDF. Las notas se guardan en tu equipo (con una copia automática fuera del navegador) y, si quieres, en una
carpeta sincronizada (OneDrive o similar).

> Se descarga desde [Releases](https://github.com/francodiazb21/peniwiser/releases/latest) con un instalador para
> Windows que ya incluye todo lo necesario ([Descargar](#descargar-windows)).

## Índice
- [Descargar (Windows)](#descargar-windows)
- [Novedades](#novedades)
- [Abrir desde el código](#abrir-desde-el-código)
- [Presión del lápiz](#presión-del-lápiz)
- [Uso](#uso)
  - [Selección con lazo](#selección-con-lazo) · [Dibujo en espejo](#dibujo-en-espejo) · [Formas](#formas) · [Buscar y exportar](#buscar-y-exportar)
  - [Rueda de zoom](#rueda-de-zoom) · [Imágenes](#imágenes-lienzo-o-referencia)
  - [Notas de voz](#notas-de-voz-audio) · [Transcribir voz a texto](#transcribir-voz-a-texto) · [Tamaño y punteros de las notas](#tamaño-y-punteros-de-las-notas)
- [Integraciones (Cerebro y otras apps)](#integraciones-cerebro-y-otras-apps)
- [Configuración](#configuración)
- [Datos](#datos)
- [Archivos](#archivos)
- [Pruebas](#pruebas)
- [Licencia](#licencia)

## Descargar (Windows)
1. En [Releases](https://github.com/francodiazb21/peniwiser/releases) descarga **`Peniwiser-Setup-<versión>.exe`** y ábrelo.
2. Pulsa **Instalar**: se instala solo para tu usuario (sin pedir administrador) y deja un acceso en el menú Inicio
   y, si quieres, en el escritorio. No hace falta instalar nada más: Node.js va incluido.
3. La primera vez, Windows puede mostrar «Windows protegió su PC» (el programa aún no está firmado):
   pulsa **Más información → Ejecutar de todas formas**.

¿Sin instalar? Descarga el ZIP portable (`Peniwiser-<versión>-windows-x64.zip`), descomprímelo y abre `Peniwiser.exe`.
Se desinstala desde **Configuración de Windows → Aplicaciones instaladas**; tus notas no se borran.

Requisitos: Windows 10 u 11 de 64 bits con Microsoft Edge. Para actualizar, abre el instalador de la versión nueva
(o sustituye la carpeta del ZIP): las notas no se pierden (ver [Datos](#datos)).

Si Peniwiser te sirve, puedes apoyarme en **[Ko-fi](https://ko-fi.com/eumaker)** (también desde Configuración).

| Capas, notas de texto y de voz | Notas en tu carpeta de OneDrive (o similar) |
|---|---|
| ![Panel de capas abierto](docs/capturas/capas.png) | ![Configuración, Datos y copias](docs/capturas/configuracion-datos.png) |

## Novedades
**0.1.1**
- **Copia automática de las notas en el disco**, fuera del navegador (`%LOCALAPPDATA%\Peniwiser\notas`). Si Edge
  borra sus datos (al borrar los datos de navegación, en una limpieza o por falta de espacio), Peniwiser recupera
  las notas solo al abrirse. Guarda además cómo quedó cada nota los últimos 14 días que se editó y las notas borradas
  durante 60 días. Más en [Datos](#datos).
- Si el navegador olvida la carpeta sincronizada, Peniwiser lo recuerda y pide elegirla otra vez.
- Una nota vacía en este equipo (p. ej. abierta desde Cerebro con el navegador recién vaciado) ya no sustituye
  a la de la carpeta sincronizada.
- **Restaurar copia** también acepta una `nota.json` suelta de la carpeta sincronizada.
- La ventana se abre en el monitor donde estaba la última vez.

**0.1.0** — primera versión de escritorio con instalador.

## Abrir desde el código
Doble clic en **Peniwiser.lnk** (o `Peniwiser.vbs`). Arranca un servidor local oculto
(`node serve.js`, puerto 5317) y abre Edge en una ventana de aplicación.
Requisitos: Node.js y Microsoft Edge (o Chrome).

## Presión del lápiz
En el driver de Huion (HuionTablet → Pen) deja activado **Windows Ink**: así el navegador
recibe la presión. Si mantener pulsado el lápiz abre el clic derecho de Windows, desactívalo en
Configuración → Bluetooth y dispositivos → Lápiz y Windows Ink.

## Uso
| Acción | Cómo |
|---|---|
| Lápiz / Pincel / Borrador | P · B · E (o la barra izquierda) |
| Formas | F (mantén pulsado el botón para elegir línea, flecha, rectángulo, círculo, elipse o triángulo) |
| Selección con lazo | S (o el botón bajo las formas) |
| Mover un trazo o una forma | H (mano): arrástralo; fuera de los trazos mueve la pizarra |
| Dibujo en espejo | Y (o el botón bajo el lazo): traza una recta como eje |
| Formas | Al final de un trazo, deja el lápiz quieto medio segundo |
| Opciones de herramienta | Mantener pulsado el botón (color, diámetro, opacidad) |
| Mover la pizarra | Espacio + arrastrar, clic derecho/central, botón lateral del lápiz |
| Zoom | Rueda del ratón, Ctrl + / Ctrl −, Ctrl+0 = 100 %, Shift+1 = ajustar |
| Diámetro | `[` y `]` |
| Deshacer / Rehacer | Ctrl+Z / Ctrl+Y |
| Nota de voz (audio) | Botón 🎤 de la barra izquierda o tecla R |
| Transcribir voz a texto | Botón de micrófono con líneas, o tecla V |
| Capas | Pasar el puntero por el panel derecho |
| Notas y búsqueda | Menú ☰ arriba a la izquierda |
| Exportar | ☰ → Exportar: PNG · SVG · PDF |
| Configuración | ☰ → Configuración, o Ctrl+, |

Todos los atajos se pueden cambiar en **Configuración → Atajos y botones**.
Borrador: modo *Trazos completos* (borra líneas enteras) o *Área* (goma normal).

## Selección con lazo
Con el lazo (S) rodea trazos de las capas visibles. Arrastra el marco para moverlos, sus
esquinas para escalarlos (proporcional) y el asa redonda de arriba para **girarlos** (se queda en
múltiplos de 15° al acercarse). La barra tiene **Duplicar** y **Borrar**; también
Supr, Esc, Ctrl+C / Ctrl+X / Ctrl+V (se puede pegar en otra nota) y Ctrl+D. Todo se deshace con Ctrl+Z.

## Dibujo en espejo
Con la herramienta **Espejo** (Y, o el botón bajo el lazo) traza una recta: será el **eje de simetría**.
Cerca de horizontal, vertical o 45° se endereza sola. Mientras el eje esté activo, todo lo que dibujes
(y lo que borres) se repite reflejado al otro lado de la recta. Los ejes aparecen en el panel de capas,
apartado *Espejo · ejes de simetría*: el ojo los activa o desactiva, doble clic los renombra y la
papelera los quita. Con varios ejes activos se combinan como un caleidoscopio: dos perpendiculares
dan 4 copias (los cuatro cuadrantes) y dos a 60°, 6. Los ejes no salen al exportar.

## Formas
Con la herramienta **Formas** (F) arrastra de una esquina a la otra (la línea y la flecha, de punta a
punta). Mantén pulsado su botón para elegir la forma, el color, el grosor y la opacidad. Respeta el espejo.

Además, con el lápiz o el pincel: al terminar un trazo, deja el lápiz quieto sin levantarlo: se convierte en **línea recta,
rectángulo, círculo o elipse** si se parece lo bastante. Sin levantarlo, la línea sigue a la
punta y las formas cerradas cambian de tamaño. Se desactiva en Configuración → Lápiz y notas.

## Buscar y exportar
La búsqueda del menú ☰ mira el nombre y el texto de las notas (también lo transcrito), sin
distinguir tildes; al tocar un resultado se abre la nota centrada en ese texto.
☰ → Exportar guarda la nota como **PNG**, **SVG** (vectorial: se amplía sin perder calidad) o
**PDF** (una página del tamaño del dibujo, en alta resolución).

## Rueda de zoom
Mantén pulsada la **Z** (o la tecla/botón que le asignes en Configuración → Atajos y botones →
*Rueda de zoom*): aparece una rueda donde está el lápiz. Toca y gira alrededor del círculo:
sentido horario acerca (+), antihorario aleja (−), siempre hacia ese punto (una vuelta = ×4).
Al soltar la tecla desaparece.

Para usarla con el **botón del lápiz**: en HuionTablet asigna al botón una tecla y luego asígnala
a *Rueda de zoom* en Peniwiser; o en Configuración → Lápiz y notas elige *Botón lateral: Rueda de
zoom* (mantén el botón, toca la pantalla y gira sin levantar el lápiz).

## Imágenes (lienzo o referencia)
Botón de imagen en la barra izquierda (o tecla I), **Ctrl+V** con una imagen copiada, o arrastra
un archivo a la pizarra. La imagen queda **debajo de todas las capas**: dibujas encima y el
borrador no la toca. Su tamaño vive en la pizarra (no en píxeles), así que acompaña al zoom
infinito como el resto del dibujo.

Recién insertada queda seleccionada: arrástrala para moverla, usa los arcos de las esquinas para
cambiar su tamaño (proporcional) y la barra para la **opacidad**. **Listo** (o tocar fuera, Esc)
la suelta para dibujar encima. Para volver a editarla, tócala en el panel de capas → sección
*Imágenes*, donde también se oculta (ojo) o se elimina. Todo se deshace con Ctrl+Z.

## Grabar rápido: mantener pulsado
**Mantén pulsado** 🎤 (nota de voz) o el botón de transcribir mientras hablas: el botón se
anima con tu voz y, al **soltar**, se crea la nota (la de texto tarda unos segundos en
convertirse). Funciona igual manteniendo pulsada la tecla R / V o el botón de la tablet que
les asignes. Un **toque corto** abre el panel de siempre, para hablar sin mantener pulsado.
Esc cancela.

## Notas de voz (audio)
1. Toca 🎤 y habla; verás el tiempo y el nivel del micrófono.
2. Pulsa **Listo** (o Enter; Esc cancela). La nota sigue al lápiz: toca donde quieras dejarla.
3. ▶ la reproduce. Se arrastra para moverla y se borra con 🗑 (Ctrl+Z la recupera).

## Tamaño y punteros de las notas
Al pasar el lápiz por una nota (o tocarla) aparecen en sus esquinas:
- **Arcos grises**: arrástralos para agrandar o achicar la nota; la letra crece o se reduce
  con la caja (la esquina opuesta queda fija). En las notas de texto, A− / A+ cambian solo la
  letra y el texto se reacomoda.
- **Puntos rojos** (en el centro de cada lado): tócalo y aparece una flecha que sale de ese lado
  y se curva hacia donde apunta; toca el punto del dibujo que debe señalar. La punta se puede
  arrastrar después; al mover la nota, la punta se queda en el dibujo. Tocar otra vez el punto
  rojo (relleno) quita la flecha. El color se elige en Configuración → Lápiz y notas.

Arcos y puntos crecen un poco al pasar el lápiz por encima, para saber cuál vas a usar.

## Transcribir voz a texto
1. Pulsa el botón de transcribir y habla (en el panel inferior eliges el idioma).
   Di «punto y aparte» o «nueva línea» para saltar de línea.
2. Pulsa **Listo** (o Enter): el audio se convierte en texto en unos segundos.
3. La nota sigue al lápiz: toca donde quieras dejarla. Al pasar el puntero por encima
   aparecen: dictar más, ✎ editar con teclado (o doble clic) y 🗑 eliminar.

La transcripción se hace **en este equipo** con Whisper (`js/stt-worker.js`, librería en
`js/vendor/`), en la tarjeta gráfica (WebGPU) si se puede, y si no en el procesador. La primera
vez avisa y descarga el modelo de voz (unos 250 MB, de huggingface.co); después funciona sin
internet. Admite 31 idiomas, que se eligen en el panel o en Configuración. En Configuración se puede elegir el modelo *Rápido* (80 MB, menos exacto)
o volver al *Servicio de Edge*, que muestra el texto en vivo pero depende de un servicio online
que en Edge 155 devolvía frases vacías.

Las notas de texto y de voz escalan con el zoom y salen en la sección **Notas de texto y voz**
del panel de capas (clic para ir a una, ojo para ocultarla).

## Integraciones (Cerebro y otras apps)
Otras apps pueden abrir una nota de Peniwiser, o crearla si no existe, con el enlace de Windows
`peniwiser:abrir?nota=<id>&titulo=<nombre>&de=<app>&ref=<id en la app>…`. Para registrarlo, ejecuta una vez
**integraciones\instalar.cmd**. Si Peniwiser está abierto, la nota se abre en esa ventana (el servidor se la
entrega por `/__peniwiser/eventos`); si no, arranca el servidor y abre una ventana nueva.

Con **Cerebro** (planificador en árbol de tarjetas), la pestaña 🔌 de una tarjeta crea o abre su nota aquí. La nota
recuerda la tarjeta: junto al título aparece un botón 🧠 que vuelve a ella (en Cerebro hay que ejecutar una vez
`Diseno\planificador\abrir-imagen\instalar.cmd`). En **Configuración → Integraciones** se ven los vínculos de la nota
(abrir, quitar), se copia el enlace de la nota (para «Vincular existente» en Cerebro) y se elige de qué apps aceptar peticiones.

## Configuración
- **Micrófono y voz**: qué micrófono usar (con prueba de nivel), reducción de ruido e idioma.
  La transcripción escucha el micrófono elegido en Edge 135 o posterior.
- **Atajos y botones**: pulsa **+** junto a una función y presiona la tecla o botón.
- **Lápiz y notas**: qué hace el botón lateral (mover la pizarra o borrar), el estabilizador del
  trazo, las formas, el color de las flechas y el idioma de la interfaz (español o inglés).
- **Datos y copias**: carpeta de notas sincronizada, espacio usado, copias de seguridad.

### Botones de la Kamvas 13
El navegador no ve los botones de la tablet directamente: el driver los convierte en teclas.
1. Abre **HuionTablet** → teclas de acceso directo y asigna a cada botón una combinación que no
   uses, por ejemplo Ctrl+Alt+1, Ctrl+Alt+2…
2. En Peniwiser: Configuración → Atajos y botones → **+** en la función → pulsa el botón de la tablet.

También se pueden asignar los botones Atrás/Adelante del ratón.

## Datos
Las notas se guardan solas en el almacenamiento del navegador (IndexedDB, origen
`http://127.0.0.1:5317`), con sus audios e imágenes. Al arrancar, Peniwiser pide al navegador que no
las borre aunque falte espacio. Usa **☰ → Guardar copia de seguridad** de vez en cuando: la copia
`.peniwiser` es un zip con todas las notas, audios e imágenes, y se recupera con **Restaurar copia**
(también lee las copias `.json` antiguas). En **Configuración → Datos y copias** se ve el espacio usado
y se elige cada cuánto recordar la copia (por defecto, cada semana si hubo cambios).

**Copia automática en este equipo:** el navegador puede borrar sus datos sin avisar (al borrar los datos de
navegación, en una limpieza o si falta espacio). Por eso Peniwiser escribe además cada nota en el disco, fuera
del navegador, en `%LOCALAPPDATA%\Peniwiser\notas` (mismo formato que la carpeta de notas). Al abrirse, recupera
sola cualquier nota que el navegador haya perdido, y si el navegador olvidó la carpeta sincronizada, pide
elegirla otra vez. Guarda cómo quedó cada nota los últimos 14 días que se editó (`_historial`), la versión anterior
si una nota con contenido se queda vacía, y las notas borradas durante 60 días (`_papelera`). Desinstalar o
actualizar Peniwiser no la toca. Se abre desde **Configuración → Datos y copias → Abrir carpeta**.

**Carpeta de notas (OneDrive, Google Drive, Dropbox):** en **Configuración → Datos y copias → Elegir
carpeta** se elige una carpeta, p. ej. `Escritorio\Peniwiser`. Peniwiser guarda allí cada nota
(`<id>/nota.json` y `<id>/media/`) unos segundos después de cada cambio, y al abrir o volver a la
ventana lee lo que se haya cambiado desde otro equipo. Si una nota se editó en dos equipos a la vez,
se conservan las dos versiones: la otra aparece como "(conflicto)". Edge pregunta el permiso para la
carpeta; con "Permitir en todas las visitas" no vuelve a preguntar.

Así las notas quedan **en tu equipo y en tu propia nube** (OneDrive, Google Drive, Dropbox o similar, con su programa
de sincronización instalado): Peniwiser no tiene servidor ni cuentas. Para usarlas en otro equipo, elige allí la misma
carpeta sincronizada. (La conexión directa con la API de Dropbox está preparada en `js/dropbox.js`, pero esta versión no la ofrece.)

## Archivos
- `index.html`, `css/style.css` — la página y su estilo
- `js/app.js` — arranque; el resto son módulos ES (sin compilador, el navegador los carga solos):
  - base: `util.js` (utilidades, iconos), `prefs.js` (preferencias, idioma, avisos), `dom.js` (elementos de la página)
  - datos: `store.js` (IndexedDB), `note.js` (modelo de nota y guardado), `backup.js` (copias), `sync.js` (carpeta sincronizada),
    `autocopia.js` (copia automática en el disco, a través de `serve.js`)
  - dibujo: `strokes.js` (geometría de los trazos), `render.js` (pintado, vista, zoom), `input.js` (lápiz, ratón, táctil, formas),
    `history.js` (deshacer), `lasso.js`, `hand.js` (mano: mover trazos), `mirror.js` (dibujo en espejo), `toolbar.js`
  - contenido: `texts.js` (notas de texto y flechas), `images.js`, `voice.js` (dictado, micrófono, notas de voz), `layers.js`
  - integraciones: `integrations.js` (peticiones de otras apps, vínculos de la nota, pestaña de Configuración)
  - interfaz: `notes.js` (menú y lista de notas), `export.js` (PNG, SVG, PDF), `keys.js` (tema y atajos), `dialogs.js`, `settings.js`
- `js/i18n.js` — traducciones de la interfaz (el español está en el código; aquí, el inglés)
- `js/stt-worker.js`, `js/vendor/` — transcripción local (transformers.js 3.8.1 + ONNX Runtime)
- `integraciones/` — `instalar.cmd` registra el enlace `peniwiser:`; `peniwiser-enlace.ps1` lo atiende
- `serve.js` — servidor estático local. Envía COOP/COEP para que la transcripción use varios
  núcleos; si al abrir Peniwiser hay una versión anterior del servidor en marcha, la sustituye.
- `icons/` — iconos (`tools/make-ico.js` regenera `icon.ico`)
- `js/license.js` — clave de Peniwiser Pro; `tools/keygen.js` las genera (solo en tu equipo)
- `js/dropbox.js` — conexión con Dropbox (OAuth PKCE) con la misma forma que una carpeta
- `tests/` — pruebas automáticas con Edge headless (ver abajo)
- `sw.js` — service worker: abre sin conexión y permite instalarla como app
- `_headers`, `tools/dist.js` — para publicar en web: `node tools/dist.js` deja en `dist/` solo lo que se sube
- `tools/release.js`, `tools/lanzador/` — versión de escritorio: `node tools/release.js 0.1.1` arma
  `release/Peniwiser-Setup-0.1.1.exe` (instalador) y `release/Peniwiser-0.1.1-windows-x64.zip` (portable): Peniwiser.exe,
  la app del último commit y Node incluido
- `docs/capturas/` — imágenes del README; `node tests/run.js capturas` las rehace

## Pruebas
`node tests/run.js` abre Edge sin ventana (puerto 5390, perfil nuevo: no toca tus notas) y
comprueba dibujar, deshacer, guardar y recargar, un recorrido por toda la interfaz, copias, carpeta sincronizada, lazo, búsqueda,
exportar, formas, Dropbox (simulado), bienvenida y la interfaz en inglés (menos de un minuto).
`node tests/run.js --chrome` las pasa en Google Chrome. `node tests/run.js --todas` añade la prueba de esfuerzo y la de voz (descarga Whisper la
primera vez); `node tests/run.js lazo` ejecuta solo una; `--ventana` las muestra en pantalla.

## Licencia
Copyright © 2026 francodiazb21. Todos los derechos reservados (ver [LICENSE](LICENSE)). Las librerías incluidas tienen
sus propias licencias: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
