# Mira, franco y diseño móvil: plan de implementación

**Estado:** aprobado y ejecutado el 2026-12-22, sin publicar. Cambios al ejecutar: con la mira se camina al 92 % (al 75 % los robots castigaban demasiado), la ayuda táctil de Águila es 0,35 y la prueba de la mira admite del 42 al 62 %.

**Objetivo:** apuntar con la mira en todas las armas, añadir un rifle de francotirador (Águila) y ordenar el diseño en teléfono.

**Arquitectura:** los números de la mira van en `content/weapons.ts`; cuánto se ha levantado (`Player.aim`, de 0 a 1) lo calcula `core/sim.ts`; `render/` acerca la cámara y centra el arma; `platform/input.js` traduce botones a `Input.aim`. El menú móvil cambia solo en `index.html` y `ui/screens.js`.

**Punto de partida:** las cuatro armas (Rayo, Avispa, Trueno, Jabalina), terminadas y sin publicar.

## Lo que se midió

Partidas simuladas en una copia aparte; 48 partidas de 1 contra 1 por caso. Cuánto afina la mira el pulso (40 %) es una suposición, así que son cifras orientativas.

| Franco | Rondas ganadas con mouse | En táctil |
|---|---|---|
| 100 de daño (mata de un disparo) | 85–91 % | 74–83 % |
| 60 de daño, cada 1,6 s | 57–67 % | 46–55 % |
| 55 de daño, cada 1,9 s, sin ayuda | 49–51 % | 36–46 % |

- Con la mira, caminar un 45 % más lento es demasiado castigo: quien apunta gana solo el 39–50 % de las rondas. Se empieza con un 25 %.
- Los combates ocurren a 11 m de media y rara vez pasan de 15 m. Un aumento mayor de 3× no serviría en estas arenas.

Diseño móvil, en 667×375, 844×390 con muesca, 915×412 y 390×844:

| Problema | Dónde |
|---|---|
| «Jugar» tapa los selectores de arena y hora | 667×375 y 844×390 con muesca |
| El campo para el código de sala queda fuera de la pantalla (585 px de contenido en 390) | En línea, horizontal |
| «Crear sala» tapa el campo del nombre | En línea, 667×375 |
| Ajustes e instrucciones ocupan media pantalla en cada menú y en la pausa | Horizontal |
| Modos, dificultad y selectores miden 40 px de alto; lo recomendable es 44 | Horizontal |
| Con cinco armas, pasar a la siguiente puede costar cuatro toques | Jugando |

## Reglas globales

- Capas de `tests/layers.test.js`; `core` y `content` sin navegador.
- Sin mirar, las cuatro armas actuales se comportan igual que hoy (huella de 81 partidas).
- Ningún control táctil de menos de 44 px ni encima de otro.
- Con «reducir movimiento», la mira no balancea ni anima el acercamiento.
- `VERSION` de `platform/net.js` sigue en 3: esa versión aún no se ha publicado.

## Tarea 1: reglas de la mira

**Archivos:** `src/content/weapons.ts`, `src/core/{types,common,sim}.ts`, `src/core/weapons.test.js`.

**Produce:** `WeaponSpec.aim: { zoom: number; time: number; spread: number }`; `Player.aim: number`; `Input.aim?: boolean`; `Sim.raise(s, i, wants: boolean, dt)`.

| Arma | Aumento | Tiempo de levantar | Desvío que queda |
|---|---|---|---|
| Rayo | 1,25× | 0,18 s | (no tiene) |
| Avispa | 1,2× | 0,16 s | 45 % |
| Trueno | 1,15× | 0,2 s | 70 % |
| Jabalina | 1,8× | 0,25 s | (no tiene) |

- [ ] Pruebas: la mira tarda `time` en subir y en bajar; el desvío es `spread × mezcla(1, aim.spread, p.aim)`; a mira completa se camina al 75 %; cambiar de arma, caer o terminar la ronda la baja; un `aim` que no sea booleano se ignora.
- [ ] `raise` se llama en `step` para todos los jugadores y en `session.js` para el invitado, que no ejecuta `step`.
- [ ] Huella idéntica sin mirar.

## Tarea 2: franco «Águila»

**Archivos:** los de la tarea 1, más `src/render/weapon.js` (`LOOKS`, `MODELS`) y `src/app/effects.js` (`SHOTS`).

Valores iniciales: 58 de daño, 1,7 s entre disparos, 120 m/s, desvío 0,1 sin mira y 0 con la mira completa, ayuda táctil 0,15, aumento 3×, 0,35 s en levantarla. Dos aciertos derriban a un rival con toda la vida.

- [ ] Pruebas: dos disparos derriban 100 de vida y uno no; sin mira falla a menudo a 20 m; con la mira completa no se desvía.
- [ ] Modelo largo, esmalte verde oscuro, mira de oro y cañón con alas de águila. El disparo deja una estela larga y suena fuerte, para que el otro sepa desde dónde le tiran.

## Tarea 3: controles y conexión

**Archivos:** `src/platform/input.js`, `src/app/{session.js,online.ts,main.js}`, `src/core/messages.ts`, `index.html`.

- [ ] PC: mantener el botón derecho; `Mayús` como alternativa para quien usa panel táctil. Teclas 1 a 5 para las armas.
- [ ] Teléfono: botón «Mira» de 64 px junto al de disparo; un toque la levanta y otro la baja. Se puede mirar, disparar y arrastrar para apuntar a la vez.
- [ ] La vista gira más despacio en proporción al aumento, con mouse, dedo y borde de pantalla.
- [ ] `GuestMessage.aim: boolean`; `aim` entra en `OWN`. Prueba: cada uno ve la mira del otro y el invitado no nota retraso.
- [ ] Pausar, perder el foco o girar el teléfono baja la mira.

## Tarea 4: dibujo de la mira

**Archivos:** `src/render/{view,weapon}.js`, `src/ui/hud.js`, `index.html`.

- [ ] El campo de visión pasa a `2·atan(tan(fov/2)/zoom)` según `p.aim`, también en vertical.
- [ ] El arma se centra hasta alinear su mira con el centro. Prueba de `Weapon.place` con `aim: 1`: `x` 0 y sin inclinación.
- [ ] Águila oculta el arma y muestra un visor redondo con retícula; el marcador de vida y los botones siguen visibles.
- [ ] La cruz desaparece con la mira de Águila y se cierra con las demás.

## Tarea 5: diseño móvil

**Archivos:** `index.html`, `src/ui/screens.js`, `src/ui/hud.js`, `src/platform/input.js`.

Menú horizontal: a la izquierda título, texto corto y modos; a la derecha dificultad, arena, hora y «Jugar».

- [ ] Ajustes (sensibilidad, invertir, sonido, pantalla completa, instalar) y controles pasan a un botón «Ajustes», en el menú y en la pausa. En PC no cambia nada.
- [ ] En línea: a la izquierda los modos; a la derecha nombre, «Crear sala» y el código con «Entrar», sin desplazarse.
- [ ] Todo control mide al menos 44 px.
- [ ] Jugando: al tocar el arma se abren las cinco para elegir directamente; se cierra al elegir o al disparar. «Pausa» pasa a ser un icono con su nombre accesible.
- [ ] La sensibilidad con la mira se ajusta aparte.
- [ ] En vertical se conserva el diseño actual, con «Ajustes» plegado.

## Tarea 6: equilibrio y comprobación

- [ ] `balance.js` aprende a usar la mira. Cada arma gana del 33 al 68 % de las rondas contra Rayo, y Águila también contra Trueno y Jabalina.
- [ ] Mirar gana del 45 al 60 % contra no mirar con la misma arma.
- [ ] Dificultad y supervivencia siguen dentro de sus márgenes.
- [ ] Navegador: PC, los cuatro tamaños de teléfono, 1 contra 1, cooperativo y sin conexión, sin errores. Una prueba mide que ningún control se tape ni quede fuera.
- [ ] README y fotos de antes y ahora. Nada se sube hasta que lo pidas.

## Fuera de este plan

- Que los robots usen armas distintas o la mira.
- Mover los botones táctiles a gusto de cada persona.
- Disparos a la cabeza.

## Riesgos

- **El visor en pantallas pequeñas** puede chocar con los botones: se revisa con fotos en 667×375 antes de seguir.
- **La simulación no mide lo divertido que es.** Águila necesita que la pruebes contra otra persona.
