// Los modos de juego. Para añadir uno: crea su archivo junto a estos y ponlo en LIST.
// El menú, las reglas, el HUD y el dibujo leen de aquí todo lo que cambia entre modos.
// Qué debe tener cada uno está descrito en Mode, en types.ts; si falta algo, no compila.
import type { Mode } from '../types.ts';
import { duel } from './duel.ts';
import { survival } from './survival.ts';
import { coop } from './coop.ts';
import { pvp } from './pvp.ts';

const LIST: Mode[] = [duel, survival, coop, pvp];
export const Modes = {
  LIST,
  has: (id: unknown) => LIST.some(m => m.id === id),
  get: (id: unknown): Mode => LIST.find(m => m.id === id) || duel,
  of: (game: { mode: string }) => Modes.get(game.mode),
  maxRobots: Math.max(...LIST.map(m => m.robots)),
};
