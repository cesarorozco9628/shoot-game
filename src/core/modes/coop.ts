// Cooperativo: dos personas contra oleadas de robots. Quien cae puede ser reanimado.
import { GATES, alive, dist, newBot, spawnPlayers } from '../common.ts';
import type { Mode, Point } from '../types.ts';

const WAVES = [2, 3, 3, 4, 5]; // robots de cada oleada
const BOT_HP = 60, REST = 40;  // vida de los robots y la que se recupera entre oleadas
const rescue = { time: 3, hp: 50, range: 2.2 };

export const coop: Mode & { waves: number[] } = {
  id: 'coop', name: 'Cooperativo',
  about: 'Tú y otra persona contra cinco oleadas de robots. Si uno cae, el otro lo reanima quedándose a su lado tres segundos.',
  online: true, levels: true, versus: false,
  waves: WAVES, robots: Math.max(...WAVES), botsHeal: false, botRest: 2.1, clearDead: true,
  countdown: 3.4, rescue,

  place(g) {
    if (g.round === 1) spawnPlayers(g, [[-3, 20, 0], [3, 20, 0]]);
    else for (const p of g.players) { p.hp = p.hp > 0 ? Math.min(100, p.hp + REST) : rescue.hp; p.revive = 0; }
    // Salen por las puertas más alejadas de los jugadores.
    const room = (p: Point) => Math.min(...g.players.map(q => dist(p, q)));
    g.bots = [...GATES].sort((a, b) => room(b) - room(a)).slice(0, WAVES[g.round - 1]).map(d => newBot(d.x, d.z, BOT_HP));
  },
  finished: g => g.winner === 1 || g.round >= WAVES.length,
  roams: g => g.phase === 'countdown' && g.round > 1 || g.phase === 'roundEnd' && g.winner === 0,
  won: g => g.winner === 0,

  score: g => `${g.round}/${WAVES.length}`,
  left(g) { const n = alive(g.bots).length; return n === 1 ? 'Queda 1 robot' : `Quedan ${n} robots`; },
  starting: g => `Oleada ${g.round}`,
  ended: g => g.winner === 0 ? '¡Oleada superada!' : 'Cayeron los dos',
  progress: g => `Oleada ${g.round} de ${WAVES.length}.`,
  result: g => g.winner === 0 ? 'Superaron las cinco oleadas.' : `Llegaron a la oleada ${g.round} de ${WAVES.length}.`,
};
