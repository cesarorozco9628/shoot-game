# shoot-game

**Duelo en la arena**: shooter 3D en primera persona contra un robot gladiador controlado por la computadora. Gana quien consiga antes tres rondas.

## Cómo jugar

No hay que instalar ni compilar nada. Sirve la carpeta y abre <http://localhost:8000>:

```bash
python3 -m http.server 8000
```

Hace falta conexión a internet: three.js y las tipografías se cargan desde una CDN.

| Acción | PC | Móvil |
|---|---|---|
| Moverse | W A S D | Joystick bajo el pulgar izquierdo |
| Mirar | Mouse | Arrastrar en la mitad derecha |
| Disparar | Clic izquierdo o espacio | Botones de disparo |
| Pausa | Esc o P | Botón «Pausa» |
| Sonido | M | Menú |

También se puede jugar con las flechas: ↑ ↓ para avanzar y ← → para girar.

## Instalar en el teléfono

El juego es una PWA. Publicado en una dirección HTTPS, se instala como una aplicación y funciona sin conexión:

- **Android (Chrome):** botón «Instalar el juego» del menú.
- **iPhone y iPad:** menú Compartir del navegador y «Agregar a inicio».

## Código

- `index.html`: página, menú y HUD.
- `sim.js`: reglas, colisiones e IA del rival, sin dependencias del navegador.
- `world.js`: escenario y modelos en three.js.
- `main.js`: controles, sonido y bucle principal.
- `sw.js` y `manifest.webmanifest`: instalación y uso sin conexión.
- `balance.js`: simula partidas completas para medir la dificultad.

## Pruebas

Con Node.js 20 o posterior:

```bash
node --test
```
