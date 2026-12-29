# Chat de voz — diseño

**Estado:** aprobado el 2026-12-29.

## Para qué

Que las dos personas de una sala puedan hablar por el micrófono, en cooperativo y en 1 contra 1, sin salir del juego.

## Metas

- **Activarlo** es voluntario: el navegador pide permiso solo al tocar «Activar micrófono». Quien no lo activa juega igual y escucha.
- **PC:** mantener **V** para hablar. **Teléfono:** un toque abre el micrófono y otro lo cierra.
- **«Micrófono siempre abierto»** en Ajustes, apagado de fábrica.
- **Se ve quién habla,** junto a cada nombre.
- **Volumen de la voz** propio, hasta cero. M sigue apagando solo los efectos.
- Funciona en la sala, jugando, en pausa y en el resultado.
- Tras un corte, la voz vuelve sola. Al salir de la sala, el micrófono se apaga.

## No metas

Salas de más de dos, grabar, transcribir, efectos de voz o voz según la distancia.

## Anti-metas (sería un fracaso aunque funcione)

- Que el micrófono quede abierto sin que la persona lo sepa.
- Que un fallo de la voz corte o frene la partida.

## Enfoques considerados

1. **Dos llamadas de PeerJS, una por sentido (elegido).** Cada quien llama al otro cuando activa su micrófono, y quien recibe contesta sin enviar nada. Así se puede escuchar sin dar permiso y ninguno espera al otro. Costo: dos conexiones pequeñas en vez de una.
2. Una sola llamada en ambos sentidos: obliga a enviar audio falso o a renegociar cuando el segundo activa su micrófono.
3. Audio por el canal de datos de la partida: más retraso, y compite con el estado del juego.
4. Servicio externo (LiveKit, Agora): cuentas, costo y un servidor para dos personas que ya están conectadas.

**Comprobado el 2026-12-29** con PeerJS 1.5.4 en dos Chrome con micrófono simulado: quien contesta sin micrófono oye (nivel 0,32), `track.enabled = false` llega como nivel 0, los dos sentidos conviven y colgar avisa al otro lado.

## Restricciones

- Capas de `tests/layers.test.js`. `core/` y `content/` no cambian.
- El micrófono exige HTTPS o `localhost`; Netlify ya lo cumple.
- En iPhone, una página no puede cambiar el volumen de un audio: ahí el control solo silencia al llegar a cero.
