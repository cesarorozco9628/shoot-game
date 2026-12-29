# shoot-game

**Duelo en la arena**: shooter 3D en primera persona en un coliseo. Se juega a solas contra robots gladiadores, o entre dos personas en línea.

## Cómo jugar

Con Node.js 22.18 o posterior, instala las dependencias una vez y arranca el servidor de desarrollo:

```bash
npm install
npm run dev
```

Para la versión que se publica: `npm run build` la deja en `dist/` y `npm run preview` la sirve. Netlify hace lo mismo en cada subida a `main` (ver `netlify.toml`). El modo sin conexión solo funciona en la versión compilada.

Las tipografías se cargan desde Google Fonts y la conexión en línea usa PeerJS desde una CDN.

| Acción | PC | Móvil |
|---|---|---|
| Moverse | W A S D | Joystick bajo el pulgar izquierdo |
| Mirar | Mouse | Arrastrar en la mitad derecha |
| Disparar | Clic izquierdo o espacio | Botones de disparo |
| Mira | Mantener clic derecho o Mayús | Botón «Mira»: un toque la sube y otro la baja |
| Cambiar de arma | 1 a 5, Q o la rueda | Botón con el nombre del arma: abre la lista |
| Hablar (en línea) | Mantener V | Botón del micrófono: un toque lo abre y otro lo cierra |
| Pausa | Esc o P | Botón «Pausa» |
| Sonido | M | Menú |

También se puede jugar con las flechas: ↑ ↓ para avanzar y ← → para girar.

## Armas

Llevas las cinco, sin munición. Cambiar cuesta un instante sin poder disparar.

| Arma | Cómo dispara | Dónde brilla |
|---|---|---|
| Rayo | Equilibrada | A cualquier distancia |
| Avispa | Muy seguida, algo imprecisa | De cerca y a media distancia |
| Trueno | Siete proyectiles que se abren | De cerca |
| Jabalina | Lenta, fuerte y muy rápida en el aire | De lejos |
| Águila | Francotirador: derriba en dos disparos, impreciso sin la mira | De lejos, con visor de 3 aumentos |

Todas tienen mira: acerca la vista, reduce la dispersión y hace caminar algo más despacio.

## Jugar a solas

- **Duelo:** contra un robot; gana quien consiga antes tres rondas.
- **Supervivencia:** oleadas de robots que no terminan y son cada vez más duras. Entre oleadas se recupera algo de vida. El récord de robots derribados se guarda en el dispositivo, uno por dificultad.

## Jugar con otra persona

- **Cooperativo:** los dos contra cinco oleadas de robots. Si uno cae, el otro lo reanima quedándose a su lado tres segundos.
- **1 contra 1:** gana quien consiga antes cinco rondas.

Una persona elige el modo, pulsa «Crear sala» y envía el enlace o el código de cinco caracteres. La otra lo abre en su PC o teléfono. Si la conexión se corta, la partida espera y se puede volver con el mismo enlace.

Los dispositivos se conectan directamente entre sí por WebRTC; el servicio público de [PeerJS](https://peerjs.com) solo los pone en contacto. Conviene saberlo:

- Algunas redes, sobre todo de empresas y de datos móviles, pueden impedir la conexión directa. Suele resolverse usando la misma wifi.
- En una conexión directa, cada dispositivo puede conocer la dirección IP del otro. Está pensado para jugar con conocidos.
- Dirige la partida el dispositivo de quien creó la sala, sin protección contra trampas.

### Chat de voz

En la sala, en pausa o al terminar, pulsa «Activar micrófono» y acepta el permiso del navegador. Quien no lo active juega igual y escucha al otro.

- El micrófono empieza cerrado. En Ajustes se puede dejar siempre abierto; entonces el botón del micrófono sirve para silenciarte.
- El icono junto a tu nombre indica que te oyen; junto al del otro, que está hablando.
- «Volumen de la voz» es independiente del sonido del juego. En iPhone solo silencia al llegar a cero: el volumen se cambia con los botones del teléfono.
- Con audífonos se evita el eco.
- El juego no graba el audio. Va directo entre los dos dispositivos y, si la red no lo permite, puede pasar por el servidor de retransmisión de PeerJS.
- Necesita HTTPS (o `localhost`), y se apaga al salir de la sala. Al cambiar de ventana o de aplicación deja de enviar.

## Instalar en el teléfono

El juego es una PWA. Publicado en una dirección HTTPS, se instala como una aplicación y los modos a solas funcionan sin conexión:

- **Android (Chrome):** botón «Instalar el juego» del menú.
- **iPhone y iPad:** menú Compartir del navegador y «Agregar a inicio».

## Código

El código está en `src/`, en capas. Cada capa solo puede importar las que se indican; `tests/layers.test.js` lo comprueba.

| Capa | Qué contiene | Puede importar |
|---|---|---|
| `content/` | Datos: `maps.ts` (arenas: cobertura, botiquín y tema), `light.ts` (horas del día) y `weapons.ts` (números de cada arma) | nada |
| `core/` | `sim.ts` (reglas, colisiones e IA de los robots) y `modes/` (un archivo por modo de juego), `types.ts` (la forma de una partida) y `messages.ts` (lo que se envían los dos jugadores), sin navegador ni dibujo | `content` |
| `render/` | three.js: `arena.js` (escenario pintado en código), `fighter.js` (gladiadores), `weapon.js` (armas), `world.js` (actores y efectos), `actors.js` (cómo se mueve un personaje) y `view.js` (cámara y cada cuadro) | `core`, `content` |
| `platform/` | Navegador: `input.js` (controles), `sound.js`, `storage.js` (preferencias), `net.js` (salas, reconexión y llamadas de voz), `voice.js` (micrófono y escucha), `address.js` (enlace de la sala), `install.js` (instalación y pantalla completa) y `sw.js` (uso sin conexión) | `core`, `content` |
| `ui/` | `screens.js` (menú, sala, pausa y resultado), `hud.js` y `radar.js` | `core`, `content` |
| `app/` | `state.ts` (estado compartido), `session.js` (qué partida hay y paso entre pantallas), `online.ts` (partida en línea), `effects.js` (sonido y efectos) y `main.js` (une todo y mueve el bucle) | todas |

`content/`, `core/`, `state.ts` y `online.ts` están en TypeScript; el resto, en JavaScript. `npm run types` comprueba los tipos, y `npm run build` también: si hay un error, no compila.

Para añadir un modo de juego, crea su archivo en `src/core/modes/` y ponlo en la lista de `index.ts`. Qué debe tener está en `Mode`, en `src/core/types.ts`; si le falta algo, no compila. El menú, las reglas, el HUD y el dibujo lo leen de ahí.

Para añadir un arma, ponla en `src/content/weapons.ts`, dale aspecto en `LOOKS` y `MODELS` de `render/weapon.js` y sonido en `SHOTS` de `app/effects.js`. `tests/balance/weapons.*` avisa si gana demasiado o demasiado poco, y `sights.*` si la mira se vuelve obligatoria o inútil.

Fuera de `src/`:

- `index.html`: página, menú y HUD.
- `public/`: manifiesto e iconos para instalar el juego.
- `vite.config.js`: compilación; pone en `sw.js` la lista de archivos y la versión.
- `tests/`: pruebas de la página, de las capas y de la dificultad (`tests/balance/`). Las demás están junto a su archivo.
- `docs/adr/`: decisiones de arquitectura y próximos pasos.

## Pruebas

```bash
npm test
```
