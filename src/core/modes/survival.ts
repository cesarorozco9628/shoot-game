// Supervivencia: una persona contra oleadas sin fin, cada vez más duras. Cuenta cuántos robots derriba.
import { alive, spawnBots, spawnPlayers } from '../common.ts';
import type { Game, Mode } from '../types.ts';

const MOST = 5, REST = 40;     // robots a la vez como mucho; vida que se recupera entre oleadas
const count = (wave: number) => Math.min(MOST, 1 + Math.floor(wave / 2.5));
const toughness = (wave: number) => 36 + 3 * Math.min(wave - 1, 20); // vida de cada robot
const kills = (g: Game) => {
  let n = g.bots.length - alive(g.bots).length;
  for (let w = 1; w < g.round; w++) n += count(w);
  return n;
};
const robots = (n: number) => n === 1 ? '1 robot' : `${n} robots`;

export const survival: Mode = {
  id: 'survival', name: 'Supervivencia',
  about: 'Tú contra oleadas de robots que no terminan y son cada vez más duras. ¿Cuántos puedes derribar antes de caer?',
  online: false, levels: true, versus: false,
  robots: MOST, botsHeal: false, clearDead: true,
  countdown: 2.8, rescue: null,
  botRest: g => Math.max(1.2, 3 - 0.1 * (g.round - 1)),

  place(g) {
    if (g.round === 1) spawnPlayers(g, [[0, 20, 0]]);
    else for (const p of g.players) p.hp = Math.min(100, p.hp + REST);
    spawnBots(g, count(g.round), toughness(g.round));
  },
  finished: g => g.winner === 1,
  roams: g => g.phase === 'countdown' && g.round > 1 || g.phase === 'roundEnd' && g.winner === 0,
  won: () => false, // nunca se gana: se llega más lejos

  record: { points: kills, text: robots },
  rival: g => ({ name: 'Vida de la oleada', hp: g.bots.reduce((sum, b) => sum + b.hp, 0) / (count(g.round) * toughness(g.round)) * 100 }),
  score: g => `Oleada ${g.round}`,
  left: g => { const n = alive(g.bots).length; return n === 1 ? 'Queda 1 robot' : `Quedan ${n} robots`; },
  starting: g => `Oleada ${g.round}`,
  ended: g => g.winner === 0 ? '¡Oleada superada!' : 'Has caído',
  progress: g => `Oleada ${g.round}. Llevas ${robots(kills(g))}.`,
  result: g => `Derribaste ${robots(kills(g))} y llegaste a la oleada ${g.round}.`,
};
