// Simula partidas completas para medir la dificultad en cada arena. Lo usan los archivos
// balance/*.test.js, que Vitest ejecuta en paralelo.
import assert from 'node:assert';
import { fileURLToPath } from 'node:url';
import { Sim } from '../../src/core/sim.ts';
const DT = 1 / 60;

// Jugadores artificiales: apuntan con retraso y pulso imperfecto, y se mueven de lado.
const HUMANS = {
  mouse:   { delay: 13, error: 0.035, speed: 0.16, assist: 0 },
  tactil:  { delay: 17, error: 0.06, speed: 0.09, assist: 1 },
};
function human(s, me, h) {
  const past = [];
  let ex = 0, ey = 0, side = 1, to = null, turn = 0;
  return () => {
    const p = s.players[me], mate = s.players.find((q, j) => j !== me && s.mode === 'coop' && q.hp <= 0);
    const near = Sim.foes(s, me).sort((a, b) => Sim.dist(p, a) - Sim.dist(p, b)), foe = near.find(f => Sim.sees(s, p, f));
    if (foe) to = foe; else if (turn % 12 === 0 || !to) to = Sim.nextStep(s, p, mate || near[0] || s.kit);
    past.push({ x: to.x, z: to.z }); if (past.length > h.delay) past.shift();
    if (turn++ % 10 === 0) { ex = (Math.random() + Math.random() - 1) * h.error * 2; ey = (Math.random() + Math.random() - 1) * h.error; }
    if (Math.random() < 0.015) side *= -1;
    const off = Sim.wrap(Sim.yawTo(p, past[0]) + ex - p.yaw), helping = mate && !foe && Sim.dist(p, mate) < 1.8;
    Sim.look(s, me, off * h.speed, (ey - p.pitch) * h.speed);
    return { moveX: foe ? side : 0, moveY: foe || helping ? 0 : Math.abs(off) < 0.8 ? 1 : 0, fire: !!foe && Math.abs(off) < 0.12, assist: h.assist };
  };
}
function play(mode, level, h, map) {
  const s = Sim.create({ mode, level, map }), people = s.players.map((_, i) => human(s, i, h));
  for (let i = 0; i < 60 * 600 && s.phase !== 'over'; i++) { Sim.step(s, people.map(f => f()), DT); s.events.length = 0; }
  return s;
}
function check(name, mode = 'duel', games = 60, map = 'coliseo') {
  const rate = {}, waves = {};
  for (const level of Object.keys(Sim.LEVELS)) {
    let won = 0, round = 0;
    for (let g = 0; g < games; g++) { const s = play(mode, level, HUMANS[name], map); won += s.phase === 'over' && s.winner === 0; round += s.round; }
    rate[level] = won / games; waves[level] = +(round / games).toFixed(1);
  }
  console.log('victorias', map, mode, name, rate, mode === 'coop' ? waves : '');
  assert(rate.facil > 0.8); assert(rate.normal > 0.25); assert(rate.dificil < rate.normal && rate.normal <= rate.facil);
}
// Supervivencia no se gana: se mide hasta qué oleada se llega.
export function endurance(name, games = 40, map = 'coliseo') {
  const wave = {};
  for (const level of Object.keys(Sim.LEVELS)) {
    const reached = Array.from({ length: games }, () => play('survival', level, HUMANS[name], map).round).sort((a, b) => a - b);
    wave[level] = { media: +(reached.reduce((a, b) => a + b) / games).toFixed(1), min: reached[0], max: reached.at(-1) };
  }
  console.log('oleadas', map, name, JSON.stringify(wave));
  const { facil, normal, dificil } = wave;
  assert(facil.media > normal.media && normal.media > dificil.media, 'cada dificultad llega menos lejos');
  assert(dificil.media >= 3, 'difícil deja jugar'); assert(normal.media >= 4.5 && normal.media <= 12); assert(facil.media <= 25, 'fácil también termina');
}
export default check;
if (process.argv[1] === fileURLToPath(import.meta.url)) (process.argv[3] === 'survival' ? endurance(process.argv[2], Number(process.argv[4]) || undefined, process.argv[5]) : check(process.argv[2], process.argv[3], Number(process.argv[4]) || undefined, process.argv[5]));
