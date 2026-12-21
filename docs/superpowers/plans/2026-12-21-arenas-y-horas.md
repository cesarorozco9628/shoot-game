# Arenas y horas del día — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tres arenas jugables con cobertura distinta (Coliseo, Jardín del emperador, Cantera) y cuatro horas de luz (Amanecer, Día, Atardecer, Noche), automática según la hora real o elegida en el menú.

**Architecture:** La cobertura pasa de constantes de `sim.js` a mapas en `maps.js`; la partida guarda `s.map` y `s.hour`, y toda función que mira la cobertura recibe la partida. `light.js` traduce una hora a un preset de luz (función pura) y lo aplica a la escena. `arena.js` construye el escenario dentro de un grupo según el tema del mapa y el preset, y se reconstruye al cambiar.

**Tech Stack:** JS clásico sin compilación, three.js r128, `node --test`, Chrome sin cabeza por CDP.

**Spec:** `docs/superpowers/specs/2026-12-21-arenas-y-horas-design.md`

## Global Constraints

- Mismo círculo (`ARENA = 26`), mismas 10 puertas (`GATES`) y mismas salidas (z = ±20) en todos los mapas.
- Ids: arenas `coliseo`, `jardin`, `cantera`; horas `amanecer`, `dia`, `atardecer`, `noche`; opciones de menú añaden `azar` y `auto`.
- Rangos automáticos: 5–7 amanecer, 8–16 día, 17–19 atardecer, 20–4 noche (hora local del anfitrión).
- Todo pintado en código; nada de imágenes descargadas.
- Tiempo por cuadro ≤ 1,15 × referencia (2,7 ms) en cada combinación arena × hora.
- `Net` VERSION pasa de 1 a 2; `sw.js` CACHE a `duelo-v7` con los archivos nuevos.

## Review Focus

- Mapa asimétrico en duelo → prueba de simetría de cada mapa (Task 1).
- Robot atascado en un mapa nuevo (rejilla sin camino entre salidas o puertas encerradas) → prueba de alcance (Task 1).
- Partida guardada antigua sin `map`/`hour` → se carga como Coliseo/Atardecer (Task 4).
- «Al azar» en línea: el invitado debe recibir el id ya resuelto, nunca `azar` ni `auto` (Task 4).
- Noche ilegible → foto de noche en cada arena y comprobación de brillo mínimo del suelo y de los robots (Task 5).

---

### Task 1: Mapas en la simulación

**Files:** Create `maps.js`; Modify `sim.js`, `balance.js`, `sim.test.js`, `index.html`; Test `maps.test.js`

**Interfaces:**
- Produces: `Maps.LIST = ['coliseo','jardin','cantera']`; `Maps.get(id) -> { id, name, pillars:[{x,z,r,top}], walls:[{x,z,w,d,top?}], kit:{x,z}, theme }` (id desconocido → coliseo). `Sim.create({ mode, level, map = 'coliseo', hour = 'atardecer', id })` guarda `s.map`, `s.hour`. Cambian de firma: `Sim.sees(s, a, b, pad)`, `Sim.nextStep(s, from, goal)`, `Sim.layout(s) -> Maps.get(s.map)`. La rejilla de navegación se calcula una vez por mapa y se guarda en caché. El botiquín nace en `layout.kit`.
- `walls[].top` por defecto `WALL_TOP` actual.

- [x] Pruebas en `maps.test.js`, para cada mapa:
  - `la cobertura es simétrica`: para cada pieza en (x,z) hay otra igual en (x,−z) y otra en (−x,z).
  - `el botiquín queda igual de lejos de las dos salidas del duelo`.
  - `las salidas y las 10 puertas están libres y conectadas entre sí` (BFS en la rejilla).
  - `nada se sale del círculo ni tapa el botiquín`.
  - `desde una salida no se ve la otra` (`Sim.sees` false), como hoy en el Coliseo.
- [x] Coliseo = cobertura actual exacta. Jardín: setos (muros `top` 2.4) en pasillos y fuente-estatua central (`pillar r 1.8, top 3.2`), botiquín en (4, 0), que está igual de lejos de las dos salidas. Cantera: rocas (pilares r 1.3–2.4, top 2.6–4) cargadas hacia el borde, 2 bloques (muros) cerca del centro, botiquín (0,0).
- [x] Actualizar llamadas en `sim.js`, `balance.js`, `sim.test.js`; `balance.js` acepta mapa (`check(name, mode, games, map)`) y los cuatro `balance.*.test.js` recorren los tres mapas con 40 partidas cada uno y los mismos umbrales.
- [x] `node --test` en verde.

### Task 2: `Light`, horas del día

**Files:** Create `light.js`; Test `light.test.js`

**Interfaces:**
- Produces: `Light.HOURS`; `Light.resolve(choice, date) -> hourId` (`auto` usa `date.getHours()`, `azar` no aplica aquí); `Light.preset(hourId) -> { sun:{dir:[x,y,z], color, intensity}, hemi:{sky, ground, intensity}, fog:{color, near, far}, exposure, sky:{top, mid, horizon}, disc:{color, size}, stars:bool, fires:0..1 }`. En navegador: `Light.apply(scene, renderer, parts, hourId)` cambia luces, niebla, exposición, cielo y sombras.
- [x] Pruebas: `resolve('auto')` para 4:59→noche, 5:00→amanecer, 7:59→amanecer, 8:00→día, 16:59→día, 17:00→atardecer, 19:59→atardecer, 20:00→noche; `resolve('noche')`→noche; desconocido→atardecer; `preset('atardecer')` reproduce los valores actuales de `arena.js` (sol (−30,34,−40), `#ffd9a0` 1.95, hemi `#bfe6e6`/`#d08a55` 0.75, niebla `#f2a077` 45–150); el sol de día está más alto que el de amanecer; de noche `fires = 1` y `stars = true`.

### Task 3: Escenario por tema y hora

**Files:** Modify `arena.js`, `world.js`; uses `Maps`, `Light`

**Interfaces:**
- Produces: `Arena.build(scene, renderer, mapId, hourId) -> { group, environment, flags, fans, gates, update(...), dispose() }`. Todo lo del escenario cuelga de `group`. `world.setArena(mapId, hourId)` desecha el anterior (geometrías, materiales, texturas), construye el nuevo, recalcula reflejos y reasigna `envMap` del arma y los gladiadores; no hace nada si no cambió.
- [x] Cobertura por tema: `coliseo` muros de ladrillo y columnas (lo actual); `jardin` setos recortados con remate y macetones, fuente con estatua; `cantera` rocas facetadas (icosaedros deformados, fusionados) y bloques con marcas de corte.
- [x] Gradas, toldos, banderas y público con la paleta del tema (spec, tabla «Las arenas»).
- [x] Noche: estrellas y luna en el cielo, llamas de braseros más grandes, 4 luces puntuales en los braseros más cercanos al centro de cada cuadrante, farolillos en el público (sprites aditivos), luz ambiental azul suficiente.
- [x] Sombras siguen `preset.sun.dir`; el palco se queda donde está.

### Task 4: Menú, guardado y en línea

**Files:** Modify `index.html`, `main.js`, `net.js`, `sw.js`, `README.md`, `pwa.test.js`

- [x] Dos fieldsets bajo «Dificultad»: «Arena» (Coliseo · Jardín · Cantera · Al azar) y «Hora» (Automática · Amanecer · Día · Atardecer · Noche); se guardan con `Store` (`duelo-arena`, `duelo-hora`); ocultos para el invitado, como la dificultad.
- [x] Al crear la partida se resuelven `azar` y `auto` a ids concretos y se guardan en `game`; `world.setArena(game.map, game.hour)` antes de la cuenta atrás. El invitado llama a `setArena` cuando cambian en el estado recibido.
- [x] Partida guardada sin `map`/`hour` → `coliseo`/`atardecer`.
- [x] Radar dibuja `Sim.layout(game)`.
- [x] `Net` VERSION 2; `sw.js` `duelo-v7` + `maps.js`, `light.js`; README.
- [x] Prueba en `pwa.test.js`: `index.html` carga `maps.js` y `light.js` antes de `sim.js`/`arena.js`, y ambos están en la caché.

### Task 5: Verificación y publicación

- [x] Fotos de las 12 combinaciones (script `arenas.mjs` basado en `arena.mjs`), revisarlas y ajustar; en las de noche, medir brillo medio del suelo y de un robot (≥ 0,18 en luminancia relativa).
- [x] `node --test`, `duo coop`/`duo pvp` (uno con Cantera y Noche), `cdp movil`, `pwa`, `ritmo` en las 12 combinaciones y tiempo de `setArena` (< 1,5 s en el equipo de prueba).
- [x] Commit y subir a `main` cuando la persona lo pida; comprobar Netlify.
