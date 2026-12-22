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
| Pausa | Esc o P | Botón «Pausa» |
| Sonido | M | Menú |

También se puede jugar con las flechas: ↑ ↓ para avanzar y ← → para girar.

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

## Instalar en el teléfono

El juego es una PWA. Publicado en una dirección HTTPS, se instala como una aplicación y los modos a solas funcionan sin conexión:

- **Android (Chrome):** botón «Instalar el juego» del menú.
- **iPhone y iPad:** menú Compartir del navegador y «Agregar a inicio».

## Código

El código está en `src/`, en capas. Cada capa solo puede importar las que se indican; `tests/layers.test.js` lo comprueba.

| Capa | Qué contiene | Puede importar |
|---|---|---|
| `content/` | Datos: `maps.ts` (arenas: cobertura, botiquín y tema) y `light.ts` (horas del día) | nada |
| `core/` | `sim.ts` (reglas, colisiones e IA de los robots) y `modes/` (un archivo por modo de juego), `types.ts` (la forma de una partida) y `messages.ts` (lo que se envían los dos jugadores), sin navegador ni dibujo | `content` |
| `render/` | three.js: `arena.js` (escenario pintado en código), `fighter.js` (gladiadores), `weapon.js` (arma), `world.js` (actores y efectos), `actors.js` (cómo se mueve un personaje) y `view.js` (cámara y cada cuadro) | `core`, `content` |
| `platform/` | Navegador: `input.js` (controles), `sound.js`, `storage.js` (preferencias), `net.js` (salas y reconexión), `address.js` (enlace de la sala), `install.js` (instalación y pantalla completa) y `sw.js` (uso sin conexión) | `core`, `content` |
| `ui/` | `screens.js` (menú, sala, pausa y resultado), `hud.js` y `radar.js` | `core`, `content` |
| `app/` | `state.ts` (estado compartido), `session.js` (qué partida hay y paso entre pantallas), `online.ts` (partida en línea), `effects.js` (sonido y efectos) y `main.js` (une todo y mueve el bucle) | todas |

`content/`, `core/`, `state.ts` y `online.ts` están en TypeScript; el resto, en JavaScript. `npm run types` comprueba los tipos, y `npm run build` también: si hay un error, no compila.

Para añadir un modo de juego, crea su archivo en `src/core/modes/` y ponlo en la lista de `index.ts`. Qué debe tener está en `Mode`, en `src/core/types.ts`; si le falta algo, no compila. El menú, las reglas, el HUD y el dibujo lo leen de ahí.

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
