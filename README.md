# shoot-game

**Duelo en la arena**: shooter 3D en primera persona en un coliseo. Se juega solo contra un robot gladiador, o entre dos personas en línea.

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

## Jugar con otra persona

- **Cooperativo:** los dos contra cinco oleadas de robots. Si uno cae, el otro lo reanima quedándose a su lado tres segundos.
- **1 contra 1:** gana quien consiga antes cinco rondas.

Una persona elige el modo, pulsa «Crear sala» y envía el enlace o el código de cinco caracteres. La otra lo abre en su PC o teléfono. Si la conexión se corta, la partida espera y se puede volver con el mismo enlace.

Los dispositivos se conectan directamente entre sí por WebRTC; el servicio público de [PeerJS](https://peerjs.com) solo los pone en contacto. Conviene saberlo:

- Algunas redes, sobre todo de empresas y de datos móviles, pueden impedir la conexión directa. Suele resolverse usando la misma wifi.
- En una conexión directa, cada dispositivo puede conocer la dirección IP del otro. Está pensado para jugar con conocidos.
- Dirige la partida el dispositivo de quien creó la sala, sin protección contra trampas.

## Instalar en el teléfono

El juego es una PWA. Publicado en una dirección HTTPS, se instala como una aplicación y el modo solo funciona sin conexión:

- **Android (Chrome):** botón «Instalar el juego» del menú.
- **iPhone y iPad:** menú Compartir del navegador y «Agregar a inicio».

## Código

- `index.html`: página, menú y HUD.
- `sim.js`: reglas, colisiones e IA de los robots, sin dependencias del navegador.
- `fighter.js`: modelo de los gladiadores.
- `arena.js`: el coliseo (cielo, luz, suelo, coberturas, muro con portones, palco, gradas, público y polvo), pintado en código.
- `maps.js`: las arenas (Coliseo, Jardín del emperador y Cantera): cobertura, botiquín y tema.
- `light.js`: las horas del día (amanecer, día, atardecer y noche) y la hora automática.
- `weapon.js`: el arma del jugador (modelo, carga y movimiento).
- `world.js`: actores y efectos en three.js.
- `input.js`: teclado, mouse y pantalla táctil.
- `sound.js`: sonido sintetizado y preferencias guardadas.
- `net.js`: salas, mensajes y reconexión entre dos dispositivos.
- `main.js`: pantallas, HUD, partida en línea y bucle principal.
- `sw.js` y `manifest.webmanifest`: instalación y uso sin conexión.
- `balance.js`: simula partidas completas para medir la dificultad.

## Pruebas

Con Node.js 20 o posterior:

```bash
node --test
```
