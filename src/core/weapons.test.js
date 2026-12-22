import { test } from 'vitest';
import assert from 'node:assert';
import { Sim } from './sim.ts';
import { Weapons } from '../content/weapons.ts';
import { SHOTS } from '../app/effects.js';
import { Weapon } from '../render/weapon.js';
const DT = 1 / 120;

// Un robot quieto delante, a la distancia pedida, y el jugador ya en combate.
function range(weapon, distance = 6) {
  const s = Sim.create(); s.phase = 'play'; s.t = 0;
  Object.assign(s.players[0], { x: 20, z: distance - 5, yaw: 0, pitch: 0, weapon });
  const hold = () => Object.assign(s.bots[0], { x: 20, z: -5, vx: 0, vz: 0, cool: 9, charge: 0 });
  hold();
  return { s, p: s.players[0], bot: s.bots[0], run(t, input) { for (let i = 0; i < t / DT; i++) { hold(); Sim.step(s, [input], DT); } } };
}

test('cada arma tiene datos válidos, aspecto y sonido', () => {
  assert.equal(new Set(Weapons.LIST.map(w => w.id)).size, Weapons.LIST.length);
  for (const w of Weapons.LIST) {
    for (const k of ['cooldown', 'pellets', 'damage', 'speed']) assert(w[k] > 0, `${w.id}.${k}`);
    assert(w.spread >= 0 && w.assist >= 0 && w.assist <= 1); assert(SHOTS[w.id], `sonido de ${w.id}`);
    assert.equal(Weapon.look(w.id).bolt.length, 2);
  }
});

test('se pasa de un arma a otra dando la vuelta, y una desconocida es la primera', () => {
  const ids = Weapons.LIST.map(w => w.id);
  assert.equal(Weapons.next(ids.at(-1), 1), ids[0]); assert.equal(Weapons.next(ids[0], -1), ids.at(-1));
  for (const bad of [undefined, null, 3, 'constructor', {}]) { assert(!Weapons.has(bad)); assert.equal(Weapons.get(bad).id, ids[0]); }
});

test('cada arma respeta su cadencia, sus proyectiles y su daño', () => {
  for (const w of Weapons.LIST) {
    const { s, p, run } = range(w.id, 20);
    let most = 0; const step = Sim.step;
    for (let i = 0; i < 3 / DT; i++) { s.bots[0].hp = 100; s.bots[0].cool = 9; step(s, [{ fire: true }], DT); most = Math.max(most, s.bolts.length); }
    assert(Math.abs(p.shots - (Math.floor(3 / w.cooldown) + 1)) <= 1, `${w.id}: ${p.shots} disparos`); assert(most >= w.pellets);
  }
  const { bot, run } = range('jabalina'); run(DT, { fire: true }); run(0.4, {}); assert.equal(bot.hp, 100 - Weapons.get('jabalina').damage);
});

test('Trueno pega de cerca y casi nada de lejos; la puntería cuenta la parte que acierta', () => {
  const damage = far => { let sum = 0; for (let i = 0; i < 40; i++) { const r = range('trueno', far); r.run(DT, { fire: true }); r.run(1, {}); sum += 100 - r.bot.hp; assert(r.p.hits <= 1.0001); } return sum / 40; };
  const near = damage(2.5), far = damage(20);
  assert(near > 25, `cerca ${near}`); assert(far < near / 3, `lejos ${far}`);
});

test('cambiar de arma cuesta una pausa y no perdona la espera del disparo anterior', () => {
  const { s, p, run } = range('rayo');
  run(DT, { weapon: 'trueno', fire: true }); assert.equal(p.weapon, 'trueno'); assert.equal(p.shots, 0);
  run(Sim.SWAP + 0.02, { weapon: 'trueno', fire: true }); assert.equal(p.shots, 1);
  run(0.1, { weapon: 'rayo', fire: true }); run(0.5, { weapon: 'rayo', fire: true }); assert.equal(p.shots, 1, 'sigue esperando a Trueno');
  run(0.5, { weapon: 'rayo', fire: true }); assert(p.shots > 1);
  Sim.step(s, [{ weapon: 'no-existe' }], DT); assert.equal(p.weapon, 'rayo');
  s.phase = 'countdown'; s.t = 1; p.cool = 0; Sim.step(s, [{ weapon: 'avispa' }], DT); assert.equal(p.weapon, 'avispa'); assert.equal(p.cool, 0, 'antes de empezar no hay pausa');
});

test('el arma se conserva de una ronda a otra', () => {
  const s = Sim.create(); s.players[0].weapon = 'jabalina'; s.phase = 'roundEnd'; s.t = 0; s.winner = 0;
  Sim.step(s, [{}], DT); assert.equal(s.round, 2); assert.equal(s.players[0].weapon, 'jabalina');
});

test('un disparo que llega por la red un poco pronto no se pierde ni acelera la cadencia', () => {
  const s = Sim.create({ mode: 'pvp' }); s.phase = 'play'; const p = s.players[1]; Object.assign(p, { weapon: 'jabalina', cool: 0.05 });
  Sim.step(s, [{}, { remote: true, fire: true }], DT); assert.equal(p.shots, 1);
  assert(p.cool > Weapons.get('jabalina').cooldown + 0.03);
});

test('la mira tarda en subir y en bajar, y solo la sube un sí', () => {
  for (const w of Weapons.LIST) {
    const { p, run } = range(w.id);
    run(w.aim.time / 2, { aim: true }); assert(p.aim > 0.3 && p.aim < 0.7, `${w.id}: ${p.aim}`);
    run(w.aim.time, { aim: true }); assert.equal(p.aim, 1); run(w.aim.time + 0.02, {}); assert.equal(p.aim, 0);
  }
  const { p, run } = range('rayo'); for (const bad of [1, 'true', {}, NaN]) { run(0.1, { aim: bad }); assert.equal(p.aim, 0); }
});

test('cambiar de arma o terminar la ronda baja la mira', () => {
  const { s, p, run } = range('rayo'); run(0.5, { aim: true }); Sim.arm(s, 0, 'aguila'); assert.equal(p.aim, 0);
  run(0.5, { aim: true }); assert.equal(p.aim, 1); s.phase = 'roundEnd'; s.t = 2; s.winner = 1; Sim.step(s, [{ aim: true }], 0.4); assert.equal(p.aim, 0);
});

test('con la mira se camina más despacio y se dispersa menos', () => {
  const pace = aim => { const { s, p, run } = range('rayo'); p.z = 20; s.bots[0].hp = 100; run(1, { moveY: 1, aim }); return p.vel; };
  assert(Math.abs(pace(true) / pace(false) - Sim.PLAYER.aiming) < 0.01);
  for (const w of Weapons.LIST) assert(Weapons.spread(w.id, 1) <= Weapons.spread(w.id, 0));
  assert.equal(Weapons.spread('aguila', 1), 0); assert(Weapons.zoom('aguila', 1) === 3 && Weapons.zoom('aguila', 0) === 1);
});

test('Águila derriba en dos disparos con la mira y falla a menudo sin ella', () => {
  const { p, bot, run } = range('aguila', 20); run(0.4, { aim: true }); run(DT, { aim: true, fire: true }); run(0.4, { aim: true });
  assert.equal(bot.hp, 42); run(1.6, { aim: true, fire: true }); run(0.4, { aim: true }); assert.equal(bot.hp, 0); assert.equal(p.hits, 2);
  let hits = 0; for (let i = 0; i < 60; i++) { const r = range('aguila', 20); r.run(DT, { fire: true }); r.run(0.4, {}); hits += r.p.hits; }
  assert(hits < 30, `${hits} de 60 sin mira`);
});
