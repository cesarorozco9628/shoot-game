# Arena realista con texturas de fotos — diseño

## Intención

Que la arena deje de parecer un escenario de juguete y se vea como un coliseo
de piedra real al atardecer. La persona pidió explícitamente un estilo «más
realista» y texturas sacadas de fotos reales. Los gladiadores se quedan como
están (colores vivos): sobre una arena de tonos tierra resaltan más, lo que
ayuda a ver al enemigo.

## Objetivos

- Piedra, arena, enlucido y mármol con textura fotográfica, relieve (mapa de
  normales) y rugosidad, para que el sol rasante marque juntas y granos.
- Cielo de atardecer fotográfico (panorama), que además sirva de reflejo para
  las armaduras de metal.
- Más profundidad en la arquitectura: arcos con hueco real, columnas con
  estrías y capitel, portones en el muro del borde, palco, braseros, toldo.
- Paleta de tierra apagada; la niebla toma el color del horizonte del cielo.

## No objetivos

- No cambiar gladiadores, interfaz, sonido ni reglas.
- No añadir posproceso (oclusión ambiental en pantalla, resplandor): en
  teléfono bajan mucho la fluidez.

## Anti-objetivos (sería un fracaso aunque funcione)

- Cambiar la posición o el tamaño de muros y columnas (`Sim.PILLARS`,
  `Sim.WALLS`): son las coberturas; cambiarían dificultad y juego en línea.
- Que el juego tarde en empezar: las texturas cargan en segundo plano; mientras
  tanto se ve con materiales de color liso, como hoy.
- Romper el juego sin conexión o la instalación como app.
- Que la fluidez en teléfono empeore de forma notable.

## Enfoques considerados

| Enfoque | Qué da | Qué cuesta | Decisión |
|---|---|---|---|
| A. Texturas generadas en código | Sin descargas, carga igual de rápida | Realismo estilizado, no fotográfico | Descartado por la persona |
| B. Texturas de fotos (Poly Haven, CC0) | Piedra y arena fotográficas | +3–4 MB al juego, más memoria de vídeo | **Elegido** por la persona |
| C. Posproceso de pantalla | Sombras de contacto, brillo | Mucho coste en teléfono | Descartado |

## Material de partida (Poly Haven, licencia CC0, sin atribución obligatoria)

Se descargan las versiones 1k JPG (color, normales GL, rugosidad):

| Uso | Textura | Peso original |
|---|---|---|
| Suelo de arena | `sand_01` | 1,5 MB |
| Muros de cobertura, gradas, arcadas | `sandstone_blocks_08` | 0,56 MB |
| Columnas | `marble_01` | 0,49 MB |
| Muro del borde (podio) | `red_plaster_weathered` | 1,8 MB |
| Cielo (se elige uno al verlos) | `kloppenheim_06_puresky` / `belfast_sunset_puresky`, HDR 2k | 4,3 / 4,4 MB |

Solo entra al juego la versión recomprimida: texturas a 1024 px (JPG calidad
~80) y el cielo convertido a un JPG de 2048×1024. Objetivo: ≤ 4 MB añadidos.
Se acredita a Poly Haven en el README aunque CC0 no lo exija.

## Diseño de la escena

- **Cielo:** el panorama sustituye a la cúpula pintada y al sol dibujado; la
  luz direccional se orienta hacia el sol de la foto. Los reflejos de las
  armaduras salen del mismo panorama (PMREM desde equirectangular) en vez de la
  escena sintética actual.
- **Suelo:** arena con repetición fina más una variación a gran escala
  (manchas claras/oscuras) para que no se note el mosaico; líneas del círculo
  más tenues, como cal gastada; sombra suave de contacto (calcomanía oscura)
  bajo cada cobertura y en el pie del muro.
- **Muros de cobertura:** bloques de arenisca con remate de piedra; mismas
  medidas. Se quita el ribete turquesa de juguete.
- **Columnas:** fuste de mármol con estrías, base escalonada y capitel toscano;
  mismo radio de colisión.
- **Muro del borde:** enlucido rojo envejecido con cornisa de piedra y diez
  portones (arco oscuro con rastrillo de hierro) en las posiciones de
  `GATES`. En cooperativo, el rastrillo sube cuando entra un robot por él
  (detalle deseable, no imprescindible).
- **Gradas:** escalones y arcadas de arenisca; arcos con hueco real y sombra
  dentro; palco del emperador frente al sol; braseros con fuego animado; toldo
  parcial de lona en lo alto.
- **Público:** mismos instanciados, con tonos de tela apagados y variación de
  tamaño.

## Rendimiento

- Llamadas de dibujo: como mucho un 20 % más que hoy (~130); se fusiona por
  material como en los gladiadores.
- Tiempo por imagen medido con el banco de pruebas actual: ≤ +15 %.
- Memoria de texturas acotada a 1024 px; anisotropía limitada en móvil.

## Carga y modo sin conexión

- Las texturas se piden con `TextureLoader` después de construir la escena y se
  asignan al llegar; un fallo deja el material liso, sin errores visibles.
- El service worker las precachea (caché `duelo-v4`) para que la app
  instalada funcione sin conexión.

## Pruebas

- Fotos antes/después desde los mismos siete ángulos (`arena.mjs`).
- `node --test` (reglas y equilibrio, deben seguir igual).
- Partidas en línea cooperativo y 1 contra 1 entre dos navegadores.
- Controles en móvil, instalación y modo sin conexión.
- Banco de tiempo por imagen.

## Queda a criterio del constructor

- Repeticiones exactas de cada textura, recorte y compresión final.
- Cuál de los dos cielos, según cómo encaje con la luz.
- Geometría concreta de capiteles, portones, palco y toldo.
