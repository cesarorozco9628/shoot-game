# Arena mejorada (estilo caricaturesco) — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dar volumen y detalle a la arena original (colores vivos, cielo pintado, paleta turquesa/rojo/oro) sin fotos ni descargas.

**Architecture:** Un archivo nuevo `arena.js` construye el coliseo con geometría fusionada por material y texturas pintadas en código. `world.js` deja de dibujar escenario y usa `Arena.build`. `main.js` anima portones, braseros y polvo.

**Tech Stack:** three.js r128 (UMD), JS clásico, `node --test`, Chrome sin cabeza por CDP.

**Spec:** el análisis entregado en la conversación (2026-12-21): coberturas planas, suelo uniforme, robots que salen de muros macizos, fondo plano y público idéntico. La persona rechazó el estilo realista con fotos (`4d03c88`, deshecho en el commit anterior) y pidió volver al diseño anterior y mejorarlo con las recomendaciones de Claude.

## Global Constraints

- Mantener la identidad: cielo de atardecer pintado, sol dibujado, paleta `#0f6b70` (turquesa), `#f0385a` (rojo), `#ffc65c` (oro), `#f0c79a` (piedra clara), `#cf6a48` (ladrillo).
- `Sim.PILLARS`, `Sim.WALLS`, `Sim.ARENA`, `GATES` y el perfil de gradas no cambian: misma dificultad y mismo juego en línea.
- Sin archivos de imagen nuevos: todo se pinta en lienzos o con geometría.
- Llamadas de dibujo del escenario ≤ las de hoy; tiempo por imagen ≤ +15 %.
- Respetar «reducir movimiento» (`calm`): sin polvo flotando ni parpadeo.
- Caché del service worker `duelo-v5` (borra la de las fotos).

## Review Focus

- Lo que se ve debe coincidir con lo que choca (±0,15 m) → medidas de `Sim` en cada pieza (Task 2).
- Portones: se abren con un robot vivo cerca y se cierran solos; nunca quedan a medias → prueba por CDP (Task 4).
- Con «reducir movimiento» el polvo no se mueve → `update(..., calm)` (Task 3).
- Contraste: robots rojos y proyectiles legibles sobre el fondo → fotos (Task 4).
- Móvil: nada de esto debe bajar la fluidez → banco de tiempo (Task 4).

---

### Task 1: Volver al diseño anterior
- [x] `git revert` de `4d03c88` (commit propio).

### Task 2: `arena.js` con el estilo original

**Interfaces:** `Arena.build(scene, renderer) -> { environment, flags, fans, gates, update(t, dt, foes, calm) }`; `foes: [{x, z}]` robots vivos.

- [ ] Cielo pintado, sol, luces y niebla como antes; reflejos de las armaduras desde esa escena.
- [ ] Suelo: la textura pintada de siempre + color de vértice: manchas suaves y sombra de contacto al pie de muros, columnas y borde.
- [ ] Muros de cobertura: sillares pintados (lienzo 512 px, juntas y variación de tono) sobre `#cf6a48`, zócalo turquesa, remate y almenas de piedra clara con bisel.
- [ ] Columnas: fuste estriado con éntasis (radio 0,86–0,94 r), base turquesa con anillo de oro, capitel turquesa y ábaco de piedra.
- [ ] Muro del borde: franjas rojas con banda turquesa y línea de oro (lienzo que se repite), 10 portones en `GATES` con marco de piedra, clave de oro, hueco oscuro y rastrillo que se recoge.
- [ ] Gradas con el mismo perfil; arcada superior con huecos reales, pilastras y cornisa; pared oscura detrás.
- [ ] Palco con toldo turquesa y paño rojo con disco de oro; 10 braseros de bronce con llama; toldo a rayas rojo/crema en media vuelta; banderas como antes.
- [ ] Público con la paleta de siempre y tamaños variados.
- [ ] Polvo dorado flotando en la luz (un solo `Points`).

### Task 3: Integración
- [ ] `world.js` usa `Arena.build`; `main.js` llama `world.arena.update(clock, dt, robotsVivos, calm)`.
- [ ] `index.html` carga `arena.js`; `sw.js` `duelo-v5` con `arena.js`; README.
- [ ] Prueba: `arena.js` no pide archivos (`textures/`, `.jpg`, `.png`).

### Task 4: Verificación y publicación
- [ ] Fotos desde los siete ángulos; ajustar.
- [ ] Portones por CDP; `node --test`; `duo coop/pvp`; `cdp movil`; `pwa`; banco de tiempo.
- [ ] Commit, subir a `main`, comprobar Netlify.
