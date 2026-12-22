// Estado compartido por la sesión, el dibujo y el HUD. Solo datos y preguntas sobre ellos.
import { Sim } from '../core/sim.ts';
import { Modes } from '../core/modes/index.ts';
import type { WeaponId } from '../content/weapons.ts';
import type { Game, GameEvent, Input, Kind, Level, Player } from '../core/types.ts';

export type View = 'menu' | 'invited' | 'lobby' | 'playing' | 'paused' | 'over';

interface Line {
  code: string; mate: string;         // sala y nombre de la otra persona
  up: boolean; matePaused: boolean;
  sent: number; seen: number;         // último mensaje enviado y recibido
  timer: number;
}
// Creé la sala: calculo la partida. remote son los controles del invitado; events, lo que falta contarle.
export interface HostLink extends Line { host: true; mode: string; level: Level; map: string; hour: string; events: GameEvent[]; remote: Input; started: boolean }
// Entré en una sala: game es la partida que estoy viendo.
export interface GuestLink extends Line { host: false; game?: number; fired: boolean }

export interface State {
  calm: boolean;          // la persona pidió menos movimiento
  canPlayOnline: boolean; // dentro de otra página (un iframe) no se puede
  world: unknown;         // lo pone main.js; render aún no tiene tipos
  game: Game;
  view: View;
  me: number;             // qué jugador soy: 0 en solitario o si creé la sala, 1 si entré en ella
  weapon: WeaponId;       // el arma que quiero llevar; se conserva entre partidas
  link: HostLink | GuestLink | null; // partida en línea
  invited: string | null;
  clock: number;
  // Efectos en pantalla: effects.js los enciende y los apaga; el dibujo y el HUD los leen.
  fx: { shake: number; hurt: number; from: number; fromYaw: number; mark: number; cheer: number; flash: number; cool: number; fired: boolean };
  playing(): boolean;
  inMatch(): boolean;
  waiting(): boolean;
  running(): boolean;
  guest(): boolean;
  mine(): Player;
  isFriend(o: { kind: Kind; by: number }): boolean;
}

export function createState({ calm = false, canPlayOnline = true } = {}): State {
  const s: State = {
    calm, canPlayOnline,
    world: null, game: Sim.create(),
    view: 'menu', me: 0, weapon: 'rayo', link: null, invited: null, clock: 0,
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
