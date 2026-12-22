// La forma de una partida. Es JSON plano: se guarda, se envía y se compara tal cual.
import type { HourId } from '../content/light.ts';
import type { MapId } from '../content/maps.ts';
import type { WeaponId } from '../content/weapons.ts';

export interface Point { x: number; z: number }
export interface Ray extends Point { y: number; dx: number; dy: number; dz: number } // dirección unitaria

export type Level = 'facil' | 'normal' | 'dificil';
export type Phase = 'countdown' | 'play' | 'roundEnd' | 'over';
export type Kind = 'player' | 'bot';

export interface Player extends Point {
  yaw: number; pitch: number; hp: number; // con hp 0 está caído
  vel: number; side: number;              // avance y desplazamiento lateral
  weapon: WeaponId;
  aim: number;                            // la mira: 0 bajada, 1 arriba
  cool: number; turnHeld: number;         // cool: segundos hasta poder disparar
  revive: number;                         // segundos que lleva siendo reanimado
  shots: number; hits: number;            // de un disparo múltiple cuenta la parte que acierta
}

// Lo que se ve de un robot; es lo único que recibe el invitado.
export interface BotBody extends Point { yaw: number; hp: number; vx: number; vz: number; charge: number }
// Lo que además necesita para decidir; solo lo tiene quien calcula la partida.
export interface Bot extends BotBody {
  cool: number; seen: number; strafe: number; strafeT: number;
  think: number; step: Point | null; goal: Point;
  target: number; retarget: number;       // a qué jugador persigue
}
export type Fighter = Player | Bot;

export interface Bolt extends Ray { speed: number; kind: Kind; by: number; weapon: WeaponId | null; life: number; age: number } // weapon: null si es de un robot

// Lo que acaba de pasar: de aquí salen los sonidos y los efectos.
export type GameEvent =
  | { type: 'shot'; kind: Kind; by: number; weapon: WeaponId | null; x: number; z: number }
  | { type: 'hit'; kind: Kind; target: number; by: number; from: Kind; x: number; y: number; z: number; dx: number; dz: number }
  | { type: 'death'; kind: Kind; target: number; x: number; z: number }
  | { type: 'wall'; kind: Kind; by: number; x: number; y: number; z: number }
  | { type: 'heal'; kind: Kind; target: number; x: number; z: number }
  | { type: 'revive'; by: number; x: number; z: number }
  | { type: 'go' | 'round' | 'over' };

export interface Game {
  id: number;
  mode: string;               // id de un modo (modes/)
  level: Level; map: MapId; hour: HourId;
  score: [number, number];
  round: number;
  epoch: number;              // sube cada vez que se recoloca a los jugadores
  winner: number;             // 0 si ganan los jugadores (o el jugador 0 si son rivales); 1 si no
  events: GameEvent[];
  time: number;               // segundos de combate
  bots: Bot[]; players: Player[]; bolts: Bolt[];
  kit: Point & { wait: number };
  phase: Phase; t: number;    // t: segundos que le quedan a la fase
}

// Los controles de un jugador en un instante.
export interface Input {
  moveX?: number; moveY?: number;     // entre -1 y 1: derecha y adelante
  left?: boolean; right?: boolean;    // girar con teclas
  fire?: boolean;
  aim?: unknown;                      // quiere la mira arriba; también puede venir de otro dispositivo
  weapon?: unknown;                   // arma que quiere llevar; puede venir de otro dispositivo
  assist?: number;                    // ayuda de puntería, entre 0 y 1
  remote?: boolean;                   // se mueve en otro dispositivo: su posición llega por place()
}

export interface Mode {
  id: string; name: string;
  about: string;              // texto del menú
  online: boolean;            // se juega con otra persona en una sala
  levels: boolean;            // se puede elegir dificultad
  versus: boolean;            // los jugadores son rivales; si no, compañeros contra los robots
  robots: number;             // cuántos robots puede haber a la vez
  botsHeal: boolean;          // los robots usan el botiquín
  clearDead: boolean;         // los robots caídos desaparecen, para despejar la arena
  countdown: number;          // segundos antes de cada ronda
  rescue: { time: number; hp: number; range: number } | null; // si un compañero puede reanimar al caído
  record: { points(g: Game): number; text(points: number): string } | null; // qué marca se guarda, si se guarda

  // Reglas (g: partida, me: qué jugador soy)
  place(g: Game): void;               // coloca a jugadores y robots al empezar una ronda
  finished(g: Game): boolean;         // si la ronda que acaba de terminar es la última
  roams(g: Game): boolean;            // si se puede caminar fuera del combate
  botRest(g: Game): number;           // por cuánto se multiplica la espera entre disparos de los robots
  won(g: Game, me: number): boolean;  // si gané la partida o la ronda

  // Textos en pantalla
  rival: ((g: Game) => { name: string; hp: number }) | null; // la barra de enfrente; null si es la otra persona
  score(g: Game, me: number): string;
  left(g: Game): string;
  starting(g: Game): string;
  ended(g: Game, me: number): string;
  progress(g: Game, me: number): string;
  result(g: Game, me: number): string;
}
