// Solo: una persona contra un robot, al mejor de tres rondas ganadas.
import { newBot, spawnPlayers } from '../common.ts';
import type { Mode } from '../types.ts';
import { rounds } from './rounds.ts';

export const duel: Mode = {
  ...rounds(3),
  id: 'duel', name: 'Solo',
  about: 'Tú contra un robot gladiador. Cúbrete tras las columnas, esquiva sus disparos y gana tres rondas antes que él. El botiquín cura al primero que llegue.',
  online: false, levels: true, versus: false,
  robots: 1, botsHeal: true, botRest: 1, clearDead: false,
  countdown: 2.4, rescue: null,
  place(g) { spawnPlayers(g, [[0, 20, 0]]); g.bots = [newBot(0, -20, 100)]; },
};
