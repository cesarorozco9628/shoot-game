# Arenas y horas del día — diseño

## Para qué

Que cada partida se sienta distinta: tres arenas con mapas que se juegan de otra forma y una luz que cambia con la hora. Es la continuación natural de la arena caricaturesca mejorada; debe mantener su estilo (pintado en código, paleta cálida, sin fotos).

## Lo que decidió la persona

- **Más arenas con mapas distintos.**
- **Horario de luz automático según la hora real del dispositivo, con opción de fijarlo en el menú.** No cambia durante la partida.
- Aprobó el diseño propuesto: Coliseo, Jardín del emperador y Cantera; Amanecer, Día, Atardecer y Noche.

## Metas

- En el menú, bajo la dificultad: **Arena** (Coliseo · Jardín del emperador · Cantera · Al azar) y **Hora** (Automática · Amanecer · Día · Atardecer · Noche). Se recuerdan entre visitas, como la dificultad.
- En línea, elige el anfitrión; el invitado ve la misma arena y la misma hora (la «Automática» se resuelve con la hora del anfitrión).
- Los robots se mueven, se cubren y ven bien en cada mapa; los tres mapas son jugables en Solo, Cooperativo y 1 contra 1.

## No metas

- Que la luz cambie durante la partida.
- Mapas de otro tamaño, con alturas o con varios pisos. Todos usan el mismo círculo de 26 m, las mismas puertas y los mismos puntos de salida.
- Editor de mapas.

## Anti-metas (sería un fracaso aunque funcione)

- Una noche en la que no se distingue a quién disparas o dónde está la cobertura.
- Un mapa injusto en el duelo: cobertura o botiquín más cerca de un lado que del otro.
- Que el juego vaya más lento en el teléfono o que cambiar de arena congele la pantalla varios segundos.
- Romper partidas guardadas o la conexión con una versión anterior sin avisar.

## Las arenas

| | Coliseo | Jardín del emperador | Cantera |
|---|---|---|---|
| Cobertura | La actual: 8 columnas y 4 muros | Setos altos y cipreses; fuente baja con chorro en el centro (deja ver por encima) | Rocas grandes irregulares y bloques a medio cortar |
| Juego | Equilibrado | Rodear setos y cipreses | A distancia: centro abierto, bordes cargados |
| Botiquín | Centro | Al costado de la fuente (4, 0): igual de lejos de ambas salidas | Centro |
| Gradas | Las actuales | Mármol blanco, toldos y banderas verdes | Madera y tierra rojiza, toldos de lona |

Todo mapa es simétrico respecto al eje que une las dos salidas del duelo (z = ±20).

## Las horas

| Hora | Rango automático | Aspecto |
|---|---|---|
| Amanecer | 5:00–7:59 | Rosado y frío, sol bajo al este, niebla clara |
| Día | 8:00–16:59 | Sol alto, sombras cortas, colores vivos |
| Atardecer | 17:00–19:59 | La luz de hoy |
| Noche | 20:00–4:59 | Cielo azul oscuro con luna y estrellas; braseros encendidos que alumbran la arena; público con farolillos |

La sombra sigue al sol. Los reflejos del metal se recalculan al cambiar de hora o arena, nunca durante la partida.

## Enfoques considerados

1. **Mapa dentro del estado de la partida (elegido).** La simulación lee la cobertura del mapa de la partida; el escenario se reconstruye al cambiar de arena. En línea basta con que el anfitrión mande el id de arena y hora, que ya viajan con el estado.
2. Solo cambiar el decorado y mantener la misma cobertura: barato, pero no son «mapas diferentes».
3. Construir las tres arenas al cargar y ocultar dos: cambio instantáneo, pero triplica memoria y tiempo de carga en el teléfono.

## Restricciones

- JS clásico sin compilación, three.js r128, todo pintado en código (la prueba «el escenario no descarga imágenes» sigue valiendo).
- La conexión en línea sube de versión; un invitado con versión vieja recibe el aviso que ya existe.
- Rendimiento: el tiempo por cuadro no debe empeorar más de un 15 % frente a hoy (2,7 ms en la medición de referencia) en ninguna combinación.

## Lo que queda al constructor

Formas exactas de setos, rocas y bloques; colores finos de cada hora; cuántas luces de brasero usar de noche, mientras se cumpla la legibilidad y el rendimiento.
