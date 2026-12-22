// Estado compartido por la sesión, el dibujo y el HUD. Solo datos y preguntas sobre ellos.
import { Sim } from '../core/sim.js';
import { Modes } from '../core/modes/index.js';

export function createState({ calm = false, canPlayOnline = true } = {}) {
  const s = {
    calm,           // la persona pidió menos movimiento
    canPlayOnline,  // dentro de otra página (un iframe) no se puede
    world: null, game: Sim.create(),
    view: 'menu',   // menu | invited | lobby | playing | paused | over
    me: 0,          // qué jugador soy: 0 en solitario o si creé la sala, 1 si entré en ella
    link: null,     // partida en línea: { host, mode, level, code, mate, up, matePaused, ... }
    invited: null, clock: 0,
    // Efectos en pantalla: effects.js los enciende y los apaga; el dibujo y el HUD los leen.
    fx: { shake: 0, hurt: 0, from: 0, fromYaw: 0, mark: 0, cheer: 0, flash: 0, cool: 0, fired: false },

    playing: () => s.view === 'playing',
    inMatch: () => ['playing', 'paused', 'over'].includes(s.view),
    waiting: () => !!s.link && (!s.link.up || s.link.matePaused),
    running: () => s.playing() && !s.waiting(),
    guest: () => !!s.link && !s.link.host,
    mine: () => s.game.players[s.me],
    isFriend: o => o.kind === 'player' && (o.by === s.me || !Modes.of(s.game).versus),
  };
  return s;
}
