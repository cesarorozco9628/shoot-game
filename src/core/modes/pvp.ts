// 1 contra 1: dos personas, sin robots. Gana quien consigue antes cinco rondas.
import { spawnPlayers } from '../common.ts';
import type { Mode } from '../types.ts';
import { rounds } from './rounds.ts';

export const pvp: Mode = {
  ...rounds(5),
  id: 'pvp', name: '1 contra 1',
  about: 'Tú contra otra persona. Gana quien consiga antes cinco rondas. El botiquín cura al primero que llegue.',
  online: true, levels: false, versus: true,
  robots: 0, botsHeal: false, botRest: () => 1, clearDead: false,
  countdown: 3.4, rescue: null, record: null, rival: null,
  place(g) { spawnPlayers(g, [[0, 20, 0], [0, -20, Math.PI]]); },
};
