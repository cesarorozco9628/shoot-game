# ADR-0001: Arquitectura para que el juego crezca

**Estado:** Aceptado
**Fecha:** 2026-12-21
**Decide:** el dueño del proyecto

## Contexto

El juego tiene unas 3100 líneas de JavaScript sin paso de compilación. Hay 12 scripts clásicos que comparten variables globales y se cargan en un orden fijo en `index.html`. Netlify publica la carpeta tal cual.

**Lo que ya está bien y hay que conservar**
- `sim.js` es la lógica pura del juego. No toca three.js ni el DOM, así que se prueba con `node --test` (67 pruebas) y sirve igual para el anfitrión, el invitado y las pruebas de balance.
- El juego en línea es de anfitrión con autoridad: un solo lugar decide qué pasa.
- El contenido nuevo (arenas y horas) ya está separado como datos en `maps.js` y `light.js`.

**Lo que no va a escalar**
1. **Globales y orden de carga.** Cada archivo nuevo obliga a tocar `index.html`, `sw.js` y la prueba de orden. También hacen falta trucos como `typeof Maps !== 'undefined' ? Maps : require(...)`.
2. **`main.js` lo hace todo** en 523 líneas: pantallas, sala en línea, controles, dibujo, radar y bucle principal. Cualquier cambio pasa por ahí.
3. **Los modos están repartidos en condiciones** como `mode === 'pvp'` en `sim.js` y en `main.js`. Un modo nuevo obliga a buscar y tocar muchas condiciones.
4. **three.js r128 se carga desde un CDN.** Las versiones nuevas ya no publican ese archivo global, así que actualizar three.js obliga a pasar a módulos.
5. **La caché sin conexión se mantiene a mano:** la lista `FILES` y la versión `duelo-vN`. Olvidar una línea rompe el juego sin conexión.
6. **La red envía el estado completo** en JSON unas 30 veces por segundo. Con 2 jugadores basta; con más jugadores no.
7. **No hay tipos.** Las formas del estado y de los mensajes de red solo las garantizan las pruebas.

## Decisión

No usar un motor ni un framework de interfaz. Pasar a **módulos ES con Vite y TypeScript gradual**, ordenados en capas con dependencias en un solo sentido. La migración va por pasos y cada paso se publica.

```
src/
  core/        reglas puras: sim, física, robots, modes/{duel,coop,pvp}
  content/     datos: mapas, horas, niveles, temas de color
  render/      three.js: arena/, fighter, weapon, world
  platform/    navegador: input, sound, net (protocolo + PeerJS), storage
  ui/          pantallas, HUD, radar
  app/         sesión de partida y bucle principal (une todo lo anterior)
```

**Reglas de dependencia**
- `core` no importa nada de fuera de `core` y de `content`.
- `render`, `ui` y `platform` leen el estado de `core`, pero `core` nunca los importa.
- Las reglas se comprueban en `tests/layers.test.js`, sin dependencias añadidas.

**Cada modo de juego es un objeto con la misma forma,** descrita en `Mode` (`core/types.ts`): sus datos, sus reglas de ronda y sus textos.
Para añadir un modo basta con añadir un archivo en `core/modes/` y ponerlo en la lista.

## Opciones consideradas

### A. Seguir igual (scripts globales)
| Dimensión | Valoración |
|---|---|
| Complejidad | Baja hoy, creciente |
| Costo | Ninguno |
| Escala | Mala: cuello de botella en `main.js` y en el orden de carga |

Ventaja: nada que migrar. Desventaja: no permite actualizar three.js, y cada función nueva cuesta más que la anterior.

### B. Vite + módulos ES + TypeScript gradual (**recomendada**)
| Dimensión | Valoración |
|---|---|
| Complejidad | Baja a media |
| Costo | Netlify pasa a ejecutar `npm run build` (sigue siendo gratis) |
| Escala | Buena para todo lo que hay a la vista |

**Ventajas**
- `import` explícitos y three.js actual desde npm.
- La compilación genera la lista de caché sola.
- Errores de tipo antes de publicar.
- Vitest para las pruebas.

**Desventajas**
- Aparecen `package.json` y un paso de compilación.
- Las pruebas pasan de `node --test` a Vitest.

### C. Motor de juego (Babylon.js, PlayCanvas)
| Dimensión | Valoración |
|---|---|
| Complejidad | Alta |
| Costo | Reescribir todo el dibujo |
| Escala | Buena, pero resuelve problemas que no tenemos |

Ventaja: editor, físicas e importación de modelos.
Desventaja: tirar `arena.js`, `fighter.js` y `weapon.js`, y depender del ciclo de vida del motor.

### D. React + React Three Fiber
| Dimensión | Valoración |
|---|---|
| Complejidad | Media a alta |
| Escala | Buena para interfaces grandes |

Ventaja: componentes para el menú y el HUD.
Desventaja: el menú es pequeño; React complica un bucle de 60 cuadros por segundo y la simulación pura no gana nada.

### E. Servidor de juego (Colyseus)
Solo hace falta para más de 2 jugadores, emparejamiento con desconocidos o protección contra trampas. Requiere un servidor que esté siempre encendido, que Netlify no ofrece. Queda para más adelante; la capa `platform/net` permitiría cambiar PeerJS por Colyseus sin tocar `core`.

### ECS (bitecs, miniplex)
Útil con cientos de entidades de muchos tipos. Hoy hay unas 15 entidades vivas, así que no compensa todavía.

## Consecuencias

**Más fácil**
- Añadir modos, arenas y armas.
- Actualizar three.js.
- La caché sin conexión deja de mantenerse a mano.
- Varias personas pueden trabajar sin pisarse en `main.js`.

**Más difícil**
- Hace falta `npm install` antes de trabajar.
- Netlify compila en cada publicación.

**Para revisar después**
- El protocolo de red: enviar solo cambios, o entradas más instantáneas del estado.
- Si se quieren partidas de más de 2 jugadores, pasar a un servidor (opción E).

## Pasos (cada uno se publica y las 67 pruebas siguen pasando)

1. [x] Añadir Vite, `package.json` y `netlify.toml`, cambiar los scripts globales por `import`/`export` sin tocar la lógica, y pasar las pruebas a Vitest.
2. [x] Mover los archivos a la estructura de capas y añadir la prueba de dependencias.
3. [x] Dividir `main.js` en `app/` (estado, sesión, en línea y efectos), `ui/` (pantallas, HUD y radar), `render/view` y `platform/` (dirección e instalación).
4. [x] Sacar los modos a `core/modes/` y quitar las condiciones `mode === …`.
5. [x] Generar sola la caché sin conexión. Lo hace un complemento propio en `vite.config.js` desde el paso 1, así que `vite-plugin-pwa` no hace falta.
6. [x] Pasar a TypeScript `content`, `core`, el estado compartido y los mensajes de red. `render`, `ui`, `platform` y el resto de `app` siguen en JavaScript y se pasan cuando haya que tocarlos.
7. [x] Actualizar three.js de r128 a r188 y revisar el aspecto con fotos. Lo mate usa Lambert y el metal, Standard; hace falta WebGL 2.
