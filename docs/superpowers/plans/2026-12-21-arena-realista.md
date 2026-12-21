# Arena realista — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sustituir el escenario de colores lisos por un coliseo con texturas fotográficas (Poly Haven, CC0), cielo de foto y arquitectura con volumen, sin tocar reglas ni coberturas.

**Architecture:** Un archivo nuevo `arena.js` construye todo el escenario (cielo, luces, suelo, coberturas, muro con portones, gradas, público, braseros, toldo) y carga las texturas en segundo plano. `world.js` deja de dibujar escenario y solo arma actores, arma y efectos usando lo que devuelve `Arena.build`. `main.js` anima braseros y portones.

**Tech Stack:** three.js r128 (UMD), JS clásico sin compilación, service worker, `node --test`, Chrome sin cabeza por CDP.

**Spec:** `docs/superpowers/specs/2026-12-21-arena-realista-design.md`

## Global Constraints

- `Sim.PILLARS`, `Sim.WALLS`, `Sim.ARENA`, `GATES` y la pendiente de gradas de `sim.js` (`ARENA + max(0, y - 3.4) * 1.48`) no cambian.
- Texturas a 1024 px, JPG; cielo JPG 2048×1024; total de `textures/` ≤ 4 MB.
- Sin posproceso. Llamadas de dibujo ≤ ~155 (hoy ~130). Tiempo por imagen ≤ +15 %.
- Las texturas no bloquean el arranque; un fallo de carga deja material liso sin error.
- Caché del service worker `duelo-v4`, con `arena.js` y todas las texturas.
- Gladiadores, interfaz, sonido y reglas sin cambios.

## Review Focus

- Primera visita sin red o textura 404: el juego arranca con materiales lisos y sin excepción → prueba en Task 6 (CDP con peticiones de `textures/` bloqueadas).
- Lo que se ve debe coincidir con lo que choca: muros y columnas visibles del mismo tamaño que sus volúmenes de colisión (±0,15 m) → comprobación en Task 3.
- Disparos contra las gradas: la geometría de escalones sigue la misma pendiente que `sim.js` → se reutiliza el perfil actual del torno en Task 4.
- Repetición visible del suelo a distancia → variación a gran escala en Task 3, revisada en fotos.
- Enemigos y proyectiles rojos legibles sobre el fondo cálido → revisión de fotos en Task 6.

---

### Task 1: Descargar y preparar las fotos

**Files:** Create `textures/*.jpg`; test `pwa.test.js`

- [ ] Descargar a la carpeta temporal las 1k JPG (`diff`, `nor_gl`, `rough`) de `sand_01`, `sandstone_blocks_08`, `marble_01`, `red_plaster_weathered` y los HDR 2k de `kloppenheim_06_puresky` y `belfast_sunset_puresky` desde `dl.polyhaven.org`.
- [ ] Recomprimir con `sips` a 1024 px, calidad ~75, como `textures/<uso>-{color,relieve,rugosidad}.jpg` con uso ∈ {arena, arenisca, marmol, enlucido}.
- [ ] Convertir el HDR elegido a `textures/cielo.jpg` 2048×1024 (tonemapping ACES en Chrome sin cabeza con `RGBELoader`), tras ver ambos.
- [ ] Prueba `las texturas del escenario pesan como mucho 4 MB y están guardadas para jugar sin conexión`: cada `textures/...jpg` citado en `arena.js` existe, está en `FILES` de `sw.js`, y la suma ≤ 4 194 304 bytes.

### Task 2: `arena.js` — cargador, cielo, luz y reflejos

**Interfaces:**
- Produces: `Arena.build(scene, renderer) -> { environment, flags, fans, braziers, gates, update(t) }`; `Arena.FILES: string[]`.
- `environment`: textura PMREM para `Fighter.build` (desde el cielo de foto en cuanto carga; antes, desde un degradado de cielo sintético).

- [ ] `material(name, opts)` crea `MeshStandardMaterial` con color base parecido a la foto; al cargar asigna `map`, `normalMap`, `roughnessMap` (repetición por `opts.repeat`), `encoding` sRGB solo en color; anisotropía `min(8, max)`, 4 en táctil.
- [ ] Cielo: esfera con `cielo.jpg`; luz direccional orientada al sol de la foto; niebla con el color del horizonte; `scene.environment` no se usa (solo armaduras).
- [ ] Al cargar el cielo, regenerar `environment` y reasignar `envMap` a los materiales compartidos de `Fighter` (la caché de `Fighter` ya compara `envMap`).

### Task 3: Suelo, coberturas y muro con portones

- [ ] Suelo: `arena` con repetición 14, más una segunda capa de manchas (textura de lienzo pintada, 1 sola) multiplicada por color de vértice o `aoMap`; líneas de cal tenues.
- [ ] Muros de cobertura: misma caja `w × 2,5 × d` en `arenisca`, remate y almenas de piedra; sin ribete turquesa.
- [ ] Columnas: fuste `marmol` estriado (torno/cilindro con estrías por desplazamiento de vértices), radio exterior = `p.r`, base escalonada cuadrada ≤ `p.r * 1.1`, capitel toscano.
- [ ] Sombras de contacto: un plano con degradado radial bajo cada cobertura y al pie del muro.
- [ ] Muro del borde: `enlucido`, cornisa de `arenisca`; 10 portones en los ángulos de `GATES` con hueco oscuro y rastrillo de barras (`gates[i] = {group, bars, x, z}`).
- [ ] Comprobación en `arena.mjs`: la caja envolvente de cada muro/columna visible coincide con su volumen de `Sim` ± 0,15 m.

### Task 4: Gradas, palco, braseros, toldo y público

- [ ] Escalones con el mismo perfil de torno actual, material `arenisca`.
- [ ] Arcada superior con huecos reales (geometría de arcos fusionada) y fondo oscuro.
- [ ] Palco frente al sol con columnas y tela; 8 braseros (cuenco + llama con `Sprite` aditivo); toldo parcial (lonas triangulares en el borde superior, `DoubleSide`).
- [ ] Público: mismos `InstancedMesh`, tonos de tela apagados y escala 0,85–1,15.
- [ ] Banderas: se mantienen, tela con colores apagados.

### Task 5: Integración en `world.js` y `main.js`

- [ ] `world.js`: quitar `sky`, `lights`, `ground`, `stands`, `crowd`, `cover`, `reflections`; usar `Arena.build`; devolver además `arena`.
- [ ] `main.js`: llamar `world.arena.update(clock)` (llamas) y subir el rastrillo de un portón (`bars.position.y` hasta 2,6) mientras haya un robot vivo a menos de 3 m de él.
- [ ] `index.html`: `<script src="arena.js">` antes de `world.js`. `sw.js`: `duelo-v4`, `arena.js` y `Arena.FILES` en `FILES`. README: créditos Poly Haven CC0 y lista de archivos.

### Task 6: Verificación

- [ ] `node --test`: todo pasa; equilibrio igual que antes.
- [ ] Fotos desde los siete ángulos; revisar legibilidad de enemigos y proyectiles.
- [ ] CDP: con `textures/*` bloqueadas el juego arranca sin errores.
- [ ] `duo.mjs coop` y `duo.mjs pvp`: todo OK; `cdp.mjs movil`; `pwa.mjs` sin conexión.
- [ ] Banco de tiempo por imagen antes/después.
- [ ] Commit local (sin subir).
