# Chat de voz: plan de implementación

> **Para quien lo ejecute con agentes:** usar superpowers:subagent-driven-development o superpowers:executing-plans, tarea por tarea. Los pasos se marcan con `- [ ]`.

**Objetivo:** que las dos personas de una sala hablen por el micrófono en cooperativo y 1 contra 1.

**Arquitectura:** `platform/voice.js` (nuevo) maneja el micrófono, cuándo está abierto y lo que se oye. `platform/net.js` lleva la voz con una llamada de PeerJS por sentido y la rehace tras un corte. `app/` los une; `ui/` y `platform/input.js` ponen botones, tecla e indicadores.

**Tecnología:** PeerJS 1.5.4 (ya se usa), `getUserMedia`, Web Audio, Vitest. Sin dependencias nuevas.

**Diseño:** `docs/superpowers/specs/2026-12-29-chat-de-voz-design.md`

**Punto de partida:** `main` en `981e615`; tipos sin errores y 91 pruebas en verde (sin contar `tests/balance/`).

## Reglas globales

- Capas de `tests/layers.test.js`; `core/` y `content/` no se tocan.
- `VERSION` de `net.js` sigue en 3: los mensajes no cambian. Con alguien que tenga la versión anterior se juega, sin voz.
- El permiso se pide solo desde un toque o clic, nunca al cargar ni al entrar en la sala.
- Micrófono con `echoCancellation`, `noiseSuppression` y `autoGainControl`.
- Ningún error de voz llama a `end()` ni a `lost()`.
- Controles táctiles de 44 px o más, sin encimarse.
- Textos en español de México, de tú. Preferencias: `duelo-voz-abierta` (`'1'`/`'0'`) y `duelo-voz-volumen` (0 a 100, 100 de fábrica).
- `main` se publica sola en Netlify: todo va en la rama `chat-de-voz`.

## Lo que más puede fallar

1. **Salir de la sala con el permiso todavía en pantalla:** si luego se acepta, el micrófono debe apagarse al instante (tarea 1).
2. **Cambiar de ventana o de app con V pulsada o el micrófono abierto:** deja de enviar al ocultar la página (tarea 1) y al perder el foco (tarea 3).
3. **Desconectar los audífonos a media partida:** el micrófono pasa a apagado, avisa y se puede volver a activar (tarea 1).
4. **El navegador bloquea el audio hasta que haya un toque:** se reintenta en el siguiente toque o tecla (tarea 1).
5. **La llamada falla pero la partida sigue conectada:** se vuelve a llamar sin interrumpir el juego (tarea 2).

---

## Tarea 1: micrófono y escucha

**Archivos:** crear `src/platform/voice.js` y `src/platform/voice.test.js`; modificar `src/platform/sound.js`.

**Produce:**

```js
// sound.js: Sound.context() → AudioContext o null, el que crea wake()
createVoice({ call, hangup, context, store, media, player, changed }) → {
  state(),          // { mic, reason, open, always, volume }
  enable(),         // Promise<void>; pide el permiso
  disable(),        // suelta el micrófono y cuelga
  hold(on), toggle(), setAlways(on), setVolume(0..100),
  hear(stream|null), // lo que llega del otro
  hide(on),         // la página se ocultó
  close(),          // al salir de la sala: disable + hear(null)
  mateTalking(),    // boolean
}
```

- `mic`: `'off' | 'asking' | 'ready'`. `reason`: `'' | 'denied' | 'missing' | 'lost' | 'unsupported'`.
- `call(stream)` y `hangup()` son los de `Net` (tarea 2). `media` es `navigator.mediaDevices`; `player` es un `Audio`; `changed()` avisa a la pantalla.
- **Regla única de apertura:** `open = mic === 'ready' && !hidden && (held || toggled || always)`, y se aplica a `track.enabled`. La pista nace con `enabled = false`.

- [ ] **Paso 1: pruebas que fallan,** con `media`, `player`, pista y contexto falsos:
  - `el micrófono empieza cerrado y V lo abre solo mientras se mantiene`: tras `enable()`, `enabled === false`; `hold(true)` → `true`; `hold(false)` → `false`.
  - `un toque lo abre y otro lo cierra`; `siempre abierto lo abre sin tocar nada y se recuerda` (`duelo-voz-abierta === '1'`).
  - `ocultar la página lo cierra; al volver sigue lo que había`: con `always`, `hide(true)` → `false`, `hide(false)` → `true`. Con `toggle()`, tras volver queda en `false`.
  - `sin permiso se puede reintentar`: `NotAllowedError` → `mic 'off'`, `reason 'denied'`; `NotFoundError` → `'missing'`; sin `media` → `'unsupported'`; un segundo `enable()` que sí funciona → `'ready'`, `''`.
  - `salir mientras se pide el permiso apaga el micrófono`: `enable()`, `close()`, y al resolverse la pista tiene `stop()` llamado una vez y `call` ninguna.
  - `si se desconecta el micrófono, avisa y cuelga`: evento `ended` → `'off'`, `'lost'`, un `hangup`.
  - `cerrar suelta todo`: `stop()` en la pista, `hangup()`, `player.srcObject === null`, y `hold`/`toggle` vuelven a falso.
  - `el volumen se recuerda y en cero silencia`: `setVolume(40)` → `player.volume === 0.4`, `muted === false`; `setVolume(0)` → `muted === true`; un valor guardado `'abc'` cuenta como 100.
  - `si el navegador bloquea el audio, suena en el siguiente toque`: `player.play()` rechaza; al primer `pointerdown` se llama otra vez.
  - `se sabe si el otro habla`: nivel 0,3 → `true`; 0 → `false` pasados 300 ms.
- [ ] **Paso 2:** `npx vitest run src/platform/voice.test.js` → falla porque no existe `voice.js`.
- [ ] **Paso 3: implementar** `Sound.context()` y `createVoice`. Nivel del otro: `AnalyserNode` sobre el stream recibido, media cuadrática mayor de 0,02, con 300 ms de cola para que el indicador no parpadee. El analizador no va a `destination`: el sonido sale solo por `player`. Sin contexto de audio, `mateTalking()` devuelve `false` y se sigue oyendo.
- [ ] **Paso 4:** misma orden → todo en verde; `npx vitest run tests/layers.test.js` → en verde.
- [ ] **Paso 5:** `git add src/platform && git commit -m "Añade el micrófono y la escucha del chat de voz"`

## Tarea 2: llevar la voz por la conexión

**Archivos:** modificar `src/platform/net.js`; crear `src/platform/net.test.js`.

**Produce:** `Net.call(stream)`, `Net.hangup()` y un aviso nuevo en `on`: `voice(stream | null)`.

**Decisiones**
- Una llamada por sentido: `peer.call(conn.peer, stream)`. Quien recibe usa `c.answer()` sin stream.
- `call` guarda el stream y el temporizador de 1 s hace la llamada cuando hay partida conectada y `!peer.disconnected`. Así el otro ya aceptó la conexión y la llamada no llega antes de tiempo.
- `iceStateChanged` en `connected` o `completed` marca la llamada como viva. Si en `VOICE_RETRY = 8000` ms no lo está, o se cierra, se vuelve a llamar.
- Solo se contesta si `c.peer === conn.peer`; a cualquier otro se le cierra.
- `lost()` y `stop()` cierran las dos llamadas y avisan `voice(null)`. `lost()` conserva el stream para volver a llamar; `stop()` lo olvida.

- [ ] **Paso 1: pruebas que fallan,** con un `Peer` falso en `window` y relojes falsos de Vitest:
  - `llama al activar el micrófono y solo si la partida está conectada`
  - `quien no comparte su micrófono contesta sin enviar nada`: `answer` se llama sin argumentos y `on.voice` recibe el stream.
  - `rechaza la llamada de quien no está en la sala`: `close()` llamado, `answer` no.
  - `tras un corte vuelve a llamar sin pedir permiso otra vez`: cerrar la conexión → `voice(null)`; al reconectar, segunda `peer.call` con el mismo stream.
  - `si la llamada no conecta, reintenta a los 8 segundos y la partida sigue`: dos `peer.call`, cero `down` y cero `gone`.
  - `colgar no vuelve a llamar`: tras `hangup()`, 20 s sin más llamadas.
  - `una llamada nueva reemplaza a la anterior`: el `close` tardío de la vieja no emite `voice(null)`.
- [ ] **Paso 2:** `npx vitest run src/platform/net.test.js` → falla porque `Net.call` no existe.
- [ ] **Paso 3: implementar** en `net.js` según las decisiones.
- [ ] **Paso 4:** misma orden → en verde.
- [ ] **Paso 5:** `git add src/platform && git commit -m "Lleva la voz por la conexión de la sala"`

## Tarea 3: unirlo a la sesión y a los controles

**Archivos:** modificar `src/app/{online.ts,session.js,main.js}`, `src/platform/input.js` y `src/app/session.test.js`.

**Consume:** `createVoice` y `Net.call/hangup/on.voice`.

**Produce:** `createSession({ …, voice })`; en `createInput(on)`, `on.talk(boolean)` y `on.talkToggle()`. En `online.ts`, `voice: { hear(stream: unknown): void }` dentro de `Parts` y `voice(stream: unknown): void` en `Handlers` (`unknown` porque `tsconfig.json` no incluye los tipos del navegador).

- [ ] **Paso 1: pruebas que fallan** en `session.test.js`, con una `voice` falsa en `player()`:
  - `en línea: lo que llega del otro se escucha, para quien crea la sala y para quien entra`
  - `al salir de la sala, y cuando la cierra el otro, se apaga el micrófono`: `voice.close()` en los dos casos.
  - `un corte o una pausa no apagan el micrófono`: `down()` y `pause()` no llaman a `close()`.
- [ ] **Paso 2:** `npx vitest run src/app` → fallan las tres.
- [ ] **Paso 3: implementar**
  - `toMenu()` llama a `voice.close()`; cubre salir, la sala cerrada y los errores.
  - `KeyV` se atiende **antes** de mirar `on.playing()`, para que sirva en sala, pausa y resultado; se ignora con `e.repeat`, con Ctrl/Cmd/Alt o al escribir en un campo de texto.
  - Soltar V, `release()`, `blur` y soltar Cmd llaman a `on.talk(false)`.
  - `visibilitychange` → `voice.hide(document.hidden)`.
- [ ] **Paso 4:** `npm run types && npx vitest run src tests/layers.test.js` → en verde.
- [ ] **Paso 5:** `git add src && git commit -m "Une el chat de voz a la sala y a los controles"`

## Tarea 4: botones, ajustes e indicadores

**Archivos:** modificar `index.html`, `src/ui/{screens,hud}.js`, `src/platform/input.js` y `src/app/main.js`.

**Produce:** `screens.voice(state)`, que se llama desde `changed` y al cambiar de pantalla; `createHud(s, hint, voice)`.

| Dónde | Qué | Cuándo se ve |
|---|---|---|
| Panel | `#mic`: «Activar micrófono» / «Pidiendo permiso…» / «Apagar micrófono» | Con la otra persona conectada: sala, pausa y resultado |
| Panel, teléfono | `#talk`: «Hablar» / «Dejar de hablar» | Micrófono listo |
| Panel | `#micNote`, con `role="status"` | Junto a `#mic` |
| Jugando, teléfono | `#touchMic` de 48 px, a la izquierda de «Pausa» | Micrófono listo |
| Ajustes | «Micrófono siempre abierto» y «Volumen de la voz» | Si se puede jugar en línea |
| Junto a cada nombre | Icono de micrófono | Tú: micrófono abierto. El otro: está hablando |

**Textos de `#micNote`**

| Estado | Texto |
|---|---|
| Apagado | Actívalo para hablar con {nombre}. Si no, igual lo escuchas. |
| Listo, PC | Mantén V para hablar. Con audífonos se oye mejor. |
| Listo, teléfono | Toca «Hablar» para abrir y cerrar el micrófono. Con audífonos se oye mejor. |
| Siempre abierto | Tu micrófono está abierto: {nombre} te escucha. |
| `denied` | El navegador no dio permiso. Actívalo en los ajustes del sitio e inténtalo de nuevo. |
| `missing` | No se encontró ningún micrófono. |
| `lost` | Se desconectó el micrófono. Actívalo otra vez. |
| `unsupported` | Este navegador no permite usar el micrófono aquí. |

- [ ] **Paso 1:** agregar el marcado y los estilos. El icono va por CSS en `.life.talking b::after`, porque `hud.js` reescribe el texto del nombre. Tu bloque de vida recibe `id="self"`.
- [ ] **Paso 2:** implementar `screens.voice`, los avisos `mic`, `talk`, `always` y `volume` en `listen`, y los indicadores en `hud.js`. Tu icono sigue a `open`, no al volumen de tu voz: así siempre sabes si te oyen.
- [ ] **Paso 3:** `#touchMic` usa `tap()` y refleja `open` en cada cuadro, porque `release()` borra la clase `on`. En horizontal, `#picker` termina antes del botón (hoy llega a `right: 92px`).
- [ ] **Paso 4:** en la lista de controles, solo en PC: `V`, «Mantén para hablar en línea».
- [ ] **Paso 5:** `npm run build && npx vitest run src tests/layers.test.js tests/pwa.test.js` → en verde.
- [ ] **Paso 6:** fotos en 667×375, 844×390, 390×844 y 1440×900: ningún control tapado ni fuera, incluso con el selector de armas abierto.
- [ ] **Paso 7:** `git add index.html src && git commit -m "Añade los botones y avisos del chat de voz"`

## Tarea 5: prueba completa y documentación

**Archivos:** modificar `README.md`. El guion del navegador y el servidor local de PeerJS van en una carpeta temporal, no en el repo.

- [ ] **Paso 1:** dos Chrome con `--use-fake-device-for-media-stream`, en cooperativo y en 1 contra 1:
  - [ ] Solo uno activa: el otro lo oye (nivel mayor de 0,02) y ve el icono.
  - [ ] Con V suelta, el nivel recibido es 0.
  - [ ] Los dos hablan a la vez.
  - [ ] Tras cortar y reconectar, la voz vuelve en menos de 15 s sin pedir permiso.
  - [ ] Sin permiso se juega normal.
  - [ ] Al salir, la pista queda en `ended`.
  - [ ] Ningún error en la consola.
- [ ] **Paso 2:** README: fila «Hablar» en la tabla de controles, un apartado breve de voz y `voice.js` en la tabla de capas. Decir que el audio no se graba, que va directo cuando la red lo permite y que, si no, puede pasar por el servidor de retransmisión de PeerJS.
- [ ] **Paso 3:** `npm run build && npm test` → todo en verde, incluido `tests/balance/`.
- [ ] **Paso 4:** `git commit -am "Documenta el chat de voz"` y abrir el pull request hacia `main`, sin fusionarlo.

## Lo que te toca probar

En la vista previa de Netlify del pull request, si la tienes activada, con dos equipos reales:

- [ ] PC con PC, una con audífonos y otra con bocinas, para oír si hay eco.
- [ ] iPhone (Safari y el juego instalado) y Android, incluida una llamada entrante a media partida.
- [ ] Una persona en wifi y otra en datos móviles.

## Riesgos

- **iPhone:** al abrir el micrófono puede cambiar el volumen o la salida del sonido. El simulador no lo muestra. Si molesta, la salida es ofrecer solo escucha en iPhone.
- **Eco con bocinas:** el navegador lo reduce, no siempre lo quita; por eso V es lo normal y el micrófono abierto es opcional.
- **Redes que bloquean la conexión directa:** les pasa lo mismo que hoy a las partidas.
