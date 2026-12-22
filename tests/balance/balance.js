// Simula partidas completas para medir la dificultad en cada arena. Lo usan los archivos
// balance/*.test.js, que Vitest ejecuta en paralelo.
import assert from 'node:assert';
import { fileURLToPath } from 'node:url';
import { Sim } from '../../src/core/sim.ts';
import { Maps } from '../../src/content/maps.ts';
import { Weapons } from '../../src/content/weapons.ts';
const DT = 1 / 60;

// Jugadores artificiales: apuntan con retraso y pulso imperfecto, y se mueven de lado.
const HUMANS = {
  mouse:   { delay: 13, error: 0.035, speed: 0.16, assist: 0 },
  tactil:  { delay: 17, error: 0.06, speed: 0.09, assist: 1 },
};
// arms: { id, aims }: el arma y a partir de qué distancia usa la mira (sin aims, nunca).
function human(s, me, h, { id: weapon, aims = Infinity } = {}) {
  const scope = !!Weapons.get(weapon).aim.scope, still = p => 1 - 0.4 * p.aim; // con la mira el pulso mejora
  const past = [];
  let ex = 0, ey = 0, side = 1, to = null, turn = 0;
  return () => {
    const p = s.players[me], mate = s.players.find((q, j) => j !== me && s.mode === 'coop' && q.hp <= 0);
    const near = Sim.foes(s, me).sort((a, b) => Sim.dist(p, a) - Sim.dist(p, b)), foe = near.find(f => Sim.sees(s, p, f));
    if (foe) to = foe; else if (turn % 12 === 0 || !to) to = Sim.nextStep(s, p, mate || near[0] || s.kit);
    past.push({ x: to.x, z: to.z }); if (past.length > h.delay) past.shift();
    if (turn++ % 10 === 0) { ex = (Math.random() + Math.random() - 1) * h.error * 2 * still(p); ey = (Math.random() + Math.random() - 1) * h.error * still(p); }
    if (Math.random() < 0.015) side *= -1;
    const off = Sim.wrap(Sim.yawTo(p, past[0]) + ex - p.yaw), helping = mate && !foe && Sim.dist(p, mate) < 1.8;
    Sim.look(s, me, off * h.speed, (ey - p.pitch) * h.speed);
    return { moveX: foe ? side : 0, moveY: foe || helping ? 0 : Math.abs(off) < 0.8 ? 1 : 0, fire: !!foe && (scope ? p.aim > 0.95 && Math.abs(off) < 0.035 : Math.abs(off) < 0.12), aim: !!foe && Sim.dist(p, foe) > aims, assist: h.assist, weapon };
  };
}
// arms: lo que lleva cada jugador; sin ello, la primera arma y sin mira.
function play(mode, level, h, map, arms = []) {
  const s = Sim.create({ mode, level, map }), people = s.players.map((_, i) => human(s, i, h, arms[i]));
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
// Con mira se usa desde 10 m; un visor, siempre.
const armed = id => ({ id, aims: Weapons.get(id).aim.scope ? 0 : 10 });
// Qué parte de las rondas gana mine a theirs. Se turnan el puesto y rotan las arenas para que nadie tenga ventaja de salida.
function rounds(h, mine, theirs, games) {
  let won = 0, all = 0;
  for (let g = 0; g < games; g++) {
    const me = g % 2, s = play('pvp', 'normal', h, Maps.LIST[g % Maps.LIST.length], me ? [theirs, mine] : [mine, theirs]);
    won += s.score[me]; all += s.score[0] + s.score[1];
  }
  return +(won / all).toFixed(2);
}
// Ningún arma deja sin sentido a las demás: todas contra la primera y, aparte, las de visor contra el resto.
export function arsenal(name, games = 60, scoped = false) {
  const h = HUMANS[name], ids = Weapons.LIST.map(w => w.id), table = {};
  for (const w of ids) for (const rival of scoped ? ids.slice(1) : ids.slice(0, 1))
    if (w !== rival && (!scoped || Weapons.get(w).aim.scope)) table[`${w}/${rival}`] = rounds(h, armed(w), armed(rival), games);
  console.log('armas', name, JSON.stringify(table));
  for (const [pair, r] of Object.entries(table)) assert(r > 0.33 && r < 0.68, `${pair}: ${r}`);
}
// Usar la mira ayuda un poco, sin ser obligatorio. Con visor no se compara: sin él esa arma no sirve de lejos.
export const SIGHTED = Weapons.LIST.filter(w => !w.aim.scope).map(w => w.id);
export function sights(name, id, games = 90) {
  const r = rounds(HUMANS[name], armed(id), { id }, games);
  console.log('mira', name, id, r);
  assert(r >= 0.42 && r <= 0.62, `${id} con mira: ${r}`);
}
// A mano: victorias contra el robot con cada arma.
function against(name, games = 60) {
  const rate = (id, level) => { let won = 0; for (let g = 0; g < games; g++) won += play('duel', level, HUMANS[name], Maps.LIST[g % Maps.LIST.length], [armed(id)]).winner === 0; return +(won / games).toFixed(2); };
  for (const { id } of Weapons.LIST) console.log('robot', name, id, rate(id, 'normal'), rate(id, 'dificil'));
}
export default check;
// A mano: node tests/balance/balance.js mouse|tactil duel|coop|survival|armas|mira|robot [partidas] [arena]
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [name, what, games, map] = process.argv.slice(2), n = Number(games) || undefined;
  if (what === 'armas') { arsenal(name, n); arsenal(name, n, true); } else if (what === 'mira') SIGHTED.forEach(id => sights(name, id, n)); else if (what === 'robot') against(name, n); else if (what === 'survival') endurance(name, n, map); else check(name, what, n, map);
}
