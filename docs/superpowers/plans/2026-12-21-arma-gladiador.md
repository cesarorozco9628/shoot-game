# Arma del jugador con acabado de gladiador — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sustituir la pistola de caja turquesa por una pistola de energía con esmalte, oro y guantelete de bronce, con indicador de carga, mejor destello y un movimiento con peso.

**Architecture:** Archivo nuevo `weapon.js` con dos partes: `Weapon.pose(state, input, dt)`, función pura (se prueba en Node) que calcula posición y giro del arma; y `Weapon.build(environment)`, que arma el modelo en three.js. `world.js` usa `Weapon.build` en lugar de `blaster()`; `main.js` pasa el estado y aplica la pose.

**Tech Stack:** three.js r128 (UMD), JS clásico, `node --test`, Chrome sin cabeza por CDP.

**Spec:** diseño aprobado en la conversación del 2026-12-21 (pistola de energía con acabado de gladiador).

## Global Constraints

- Cadencia, daño y puntería sin cambios (`Sim.PLAYER.cooldown` = 0,27 s).
- Misma colocación en pantalla: `home = min(0.3, 0.12 + aspect·0.11)`, `y = -0.25`, `z = -0.72`.
- Paleta: esmalte `#0f7f83`, oro `#ffc65c`, bronce `#ffb84d`, luz `#4fe3d2` / `#c8fff6`.
- Con «reducir movimiento» (`calm`): sin respiración, vaivén, inclinación ni retraso; el culatazo se mantiene pero sin rebote.
- El metal usa el mismo `environment` (reflejos) que los gladiadores.
- Sin sombras propias del arma (no cae sobre el mundo).

## Review Focus

- Disparar muy seguido (cada 0,27 s) no debe acumular retroceso hasta sacar el arma de pantalla → prueba de ráfaga en Task 1.
- Giro brusco de cámara (p. ej. 3 rad en un cuadro, o paso de −π a π) no debe hacer saltar el arma → retraso acotado y giro envuelto, prueba en Task 1.
- `dt` grande tras volver de otra app (0,1 s) no debe dar valores no finitos → prueba en Task 1.
- Celda de carga en el invitado en línea: sale de `fx.cool`, que existe en ambos lados → Task 3.
- Arma oculta al caer: se sigue respetando `gun.group.visible = !dead` → Task 3.

---

### Task 1: `Weapon.pose`, movimiento puro

**Files:** Create `weapon.js`; Test `weapon.test.js`

**Interfaces:**
- Produces: `Weapon.pose(state, input, dt) -> state` con `state = { kick, kickV, sway, lagX, lagY, tilt, time }` (crear con `Weapon.rest()`), `input = { fire: bool, turn: rad/s, pitchTurn: rad/s, side: -1..1, pace: m/s, calm: bool }`; y `Weapon.place(state, home, calm) -> { x, y, z, rx, ry, rz }`.
- Exporta con `module.exports` si existe `module`.

- [x] Pruebas en `weapon.test.js`:
  - `en reposo y con calma el arma queda en su sitio`: `place(rest)` → `{x: home, y: -0.25, z: -0.72}` y giros 0 salvo `ry = 0.06`.
  - `el culatazo empuja atrás y arriba y vuelve en menos de 0,45 s`.
  - `una ráfaga cada 0,27 s no saca el arma de pantalla`: 40 disparos → `z ≤ -0.55`, `rx ≤ 0.35`.
  - `un giro brusco se nota pero está acotado`: `turn = 60 rad/s` → `|lagX| ≤ 0.05`.
  - `con calma no respira ni se inclina`: tras 3 s caminando de lado, `sway = tilt = lagX = 0`.
  - `dt de 0,1 s da valores finitos`.
- [x] Implementar: culatazo como muelle amortiguado (`k = 260`, amortiguación `22`, con calma crítico sin rebote); `fire` suma velocidad `kickV += 7`, `kick` acotado a `[0, 1.2]`; respiración `sin(time·1.6)·0.006`; inclinación hacia `side·0.12`; retraso hacia `−turn·0.012` acotado a `±0.05`.

### Task 2: `Weapon.build(environment)`, el modelo

**Interfaces:** Produces `{ group, flash, glow(charge 0..1), fire() }`; `group` se añade a la cámara.

- [x] Cuerpo: perfil extruido con bisel (esmalte), ribete de oro a lo largo, cubierta superior con nervio.
- [x] Cañón visible con aros de oro a su medida y emisor con anillo de luz; boca a `z = -0.62` donde va el destello.
- [x] Celda de carga en el costado izquierdo (lado que ve la cámara): tubo de vidrio con núcleo luminoso que se llena (`scale.y`) y cambia de tono con `glow(charge)`.
- [x] Guantelete de bronce: muñequera, láminas en el antebrazo, puño y dedos rodeando la empuñadura, pulgar encima.
- [x] Destello: dos sprites en estrella aditivos (girados), visibles ~0,06 s; el emisor se ilumina al disparar.
- [x] Fusionar por acabado para pocas llamadas de dibujo; sin sombras.

### Task 3: Integración

- [x] `world.js`: quitar `blaster()`; `gun = Weapon.build(arena.environment)`.
- [x] `main.js`: estado `aim = Weapon.rest()`; en `myShot` marcar disparo; cada cuadro `Weapon.pose` con giro de la cámara (diferencia de yaw envuelta / dt), `side`, `pace`, `calm`; aplicar `Weapon.place`; `gun.glow(1 - max(0, fx.cool) / Sim.PLAYER.cooldown)`.
- [x] `index.html` carga `weapon.js`; `sw.js` `duelo-v6` con `weapon.js`; README.

### Task 4: Verificación y publicación

- [x] Fotos del arma (`arma.mjs`): reposo, disparo, lado, frente; ajustar.
- [x] `node --test`, `duo coop/pvp`, `cdp movil`, `pwa`, banco de tiempo.
- [x] Commit, subir a `main`, comprobar Netlify.
