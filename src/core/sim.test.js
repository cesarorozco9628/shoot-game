// Ejecutar con: npm test
import { test } from 'vitest';
import assert from 'node:assert';
import { Sim } from './sim.ts';
import { coop } from './modes/coop.ts';
const DT = 1 / 60;
const playing = level => { const s = Sim.create({ level }); while (s.phase !== 'play') Sim.step(s, [{}], DT); return s; };

test('las flechas mueven y giran en el sentido correcto', () => {
  const s = playing('facil');
  for (let i = 0; i < 20; i++) Sim.step(s, [{ moveY: 1 }], DT);
  assert(s.players[0].z < 20);
  Sim.step(s, [{ left: true }], DT);
  assert(s.players[0].yaw > 0);
});

test('el movimiento lateral no gira ni avanza, mire donde mire', () => {
  for (const yaw of [0, 1, 2.5, -2]) for (const [key, sign] of [['moveX', 1], ['moveX', -1]]) {
    const s = playing('facil');
    Object.assign(s.players[0], { x: 0, z: 17, yaw });
    for (let i = 0; i < 20; i++) Sim.step(s, [{ [key]: sign }], DT);
    const dx = s.players[0].x, dz = s.players[0].z - 17;
    assert.equal(s.players[0].yaw, Sim.wrap(yaw));
    assert(Math.abs(dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) < 1e-9, 'no avanza');
    assert((dx * Math.cos(yaw) - dz * Math.sin(yaw)) * sign > 0.5, 'va hacia el lado pedido');
  }
});

test('en diagonal no se corre más que de frente', () => {
  const s = playing('facil');
  for (let i = 0; i < 40; i++) Sim.step(s, [{ moveY: 1, moveX: 1 }], DT);
  assert(Math.hypot(s.players[0].vel, s.players[0].side) <= 8);
});

test('los muros tapan la visión y detienen los disparos', () => {
  assert.equal(Sim.sees(Sim.create(), { x: 0, z: 20 }, { x: 0, z: -20 }), false);
  const s = playing('normal');
  s.bots[0].z = 5; s.bots[0].x = 0; Sim.step(s, [{ fire: true }], DT);
  for (let i = 0; i < 40; i++) { s.bots[0].x = 0; s.bots[0].z = 5; Sim.step(s, [{}], DT); }
  assert.equal(s.bots[0].hp, 100);
});

test('un disparo certero quita vida al rival', () => {
  const s = playing('normal');
  Object.assign(s.players[0], { x: 20, z: 5, yaw: 0 }); Object.assign(s.bots[0], { x: 20, z: -5 });
  Sim.step(s, [{ fire: true }], DT);
  for (let i = 0; i < 30; i++) { s.bots[0].x = 20; s.bots[0].z = -5; Sim.step(s, [{}], DT); }
  assert(s.bots[0].hp < 100);
});

test('nadie atraviesa obstáculos ni sale de la arena', () => {
  for (const level of Object.keys(Sim.LEVELS)) {
    const s = playing(level);
    for (let i = 0; i < 60 * 90 && s.phase !== 'over'; i++) {
      const q = Math.floor(i / 40);
      Sim.step(s, [{ moveY: q % 5 === 4 ? -1 : 1, moveX: q % 4 - 1.5, left: q % 3 === 0, right: q % 7 === 0, fire: i % 3 === 0 }], DT);
      for (const p of [s.players[0], s.bots[0]]) {
        assert(Number.isFinite(p.x + p.z + p.yaw));
        assert(Math.hypot(p.x, p.z) <= Sim.ARENA);
        for (const c of Sim.layout(s).pillars) assert(Sim.dist(p, c) >= c.r + Sim.BODY - 0.05);
        for (const w of Sim.layout(s).walls) assert(Math.abs(p.x - w.x) >= w.w / 2 || Math.abs(p.z - w.z) >= w.d / 2);
      }
    }
  }
});

test('el rival encuentra y derrota a un jugador inmóvil, y la partida termina', () => {
  for (const level of Object.keys(Sim.LEVELS)) {
    const s = playing(level);
    let t = 0;
    while (s.phase !== 'over' && t < 240) { Sim.step(s, [{}], DT); t += DT; }
    console.log(level, 'derrota al jugador inmóvil en', t.toFixed(0), 's');
    assert.equal(s.phase, 'over'); assert.equal(s.score[1], 3);
  }
});

test('el joystick a medias mueve más despacio', () => {
  const run = moveY => { const s = playing('facil'); for (let i = 0; i < 30; i++) Sim.step(s, [{ moveY }], DT); return 20 - s.players[0].z; };
  assert(run(0.4) > 0.3); assert(run(0.4) < run(1) * 0.5);
});

test('la mirada vertical tiene límite', () => {
  const s = playing('facil');
  Sim.look(s, 0, 0, 9); const up = s.players[0].pitch; Sim.look(s, 0, 0, -99);
  assert(up > 0.8 && up < Math.PI / 2); assert.equal(s.players[0].pitch, -up);
});

// Dispara una vez con el rival quieto y devuelve los sucesos.
function shoot({ player, bot, pitch = 0, yaw = 0, assist = 0 }) {
  const s = playing('facil'), seen = [];
  Object.assign(s.players[0], player, { yaw, pitch }); s.events = [];
  for (let i = 0; i < 90; i++) { Object.assign(s.bots[0], bot, { cool: 9, charge: 0 }); Sim.step(s, [{ fire: i === 0, assist }], DT); seen.push(...s.events); s.events = []; }
  return { s, seen };
}
const near = { player: { x: 20, z: 5 }, bot: { x: 20, z: -5 } };
test('la altura cuenta: recto acierta, por encima falla y al suelo se detiene', () => {
  assert(shoot(near).s.bots[0].hp < 100);
  assert.equal(shoot({ ...near, pitch: 0.3 }).s.bots[0].hp, 100);
  const down = shoot({ ...near, pitch: -0.6 });
  assert.equal(down.s.bots[0].hp, 100);
  assert(Math.abs(down.seen.find(e => e.type === 'wall').y) < 1e-6);
});

test('un disparo alto pasa sobre el muro y uno recto choca con él', () => {
  const at = { player: { x: 0, z: 17 }, bot: { x: 20, z: -5 } };
  assert(shoot(at).seen.find(e => e.type === 'wall').z > 11);
  assert(!shoot({ ...at, pitch: 0.36 }).seen.some(e => e.type === 'wall' && e.z > 0));
});

test('la ayuda de puntería corrige desvíos pequeños solo si está activa', () => {
  assert.equal(shoot({ ...near, yaw: 0.085 }).s.bots[0].hp, 100);
  const slight = { player: { x: 20, z: 12 }, bot: { x: 20, z: -8 }, yaw: 0.05 };
  assert.equal(shoot(slight).s.bots[0].hp, 100);
  assert(shoot({ ...slight, assist: 1 }).s.bots[0].hp < 100);
});

// ---------- Dos jugadores ----------
const online = (mode, level = 'facil') => { const s = Sim.create({ mode, level }); while (s.phase !== 'play') Sim.step(s, [], DT); s.events = []; return s; };
const run = (s, seconds, inputs = []) => { for (let i = 0; i < seconds * 60; i++) Sim.step(s, typeof inputs === 'function' ? inputs() : inputs, DT); };

test('1 contra 1: sin robots, los disparos hieren al otro y nunca a uno mismo', () => {
  const s = online('pvp');
  assert.equal(s.bots.length, 0);
  Object.assign(s.players[0], { x: 20, z: 5, yaw: 0 }); Object.assign(s.players[1], { x: 20, z: -5 });
  Sim.step(s, [{ fire: true }, {}], DT); run(s, 0.5);
  assert(s.players[1].hp < 100); assert.equal(s.players[0].hp, 100); assert.equal(s.players[0].hits, 1);
});

test('1 contra 1: gana quien llega antes a cinco rondas', () => {
  const s = online('pvp');
  for (let i = 0; i < 60 * 120 && s.phase !== 'over'; i++) {
    if (s.phase === 'play') { Object.assign(s.players[1], { x: 20, z: 5, yaw: 0 }); Object.assign(s.players[0], { x: 20, z: -5 }); }
    Sim.step(s, [{}, { fire: true }], DT);
  }
  assert.equal(s.phase, 'over'); assert.deepEqual(s.score, [0, 5]); assert.equal(s.winner, 1);
});

test('cooperativo: no hay fuego amigo', () => {
  const s = online('coop'); s.bots.forEach(b => { b.x = -20; b.z = 0; });
  Object.assign(s.players[0], { x: 20, z: 5, yaw: 0 }); Object.assign(s.players[1], { x: 20, z: -5 });
  Sim.step(s, [{ fire: true }, {}], DT); run(s, 0.3);
  assert.equal(s.players[1].hp, 100);
});

test('cooperativo: reanimar exige quedarse cerca tres segundos', () => {
  const s = online('coop'), hold = () => { s.bots.forEach(b => { b.cool = 9; b.charge = 0; }); return []; };
  s.players[1].hp = 0; Object.assign(s.players[1], { x: 3, z: 20 }); Object.assign(s.players[0], { x: -15, z: 18 });
  run(s, 4, hold); assert.equal(s.players[1].hp, 0);
  Object.assign(s.players[0], { x: 2, z: 20 });
  run(s, 2.5, hold); assert.equal(s.players[1].hp, 0);
  run(s, 1, hold); assert.equal(s.players[1].hp, coop.rescue.hp);
});

test('cooperativo: las oleadas avanzan, levantan al caído y al final se gana', () => {
  const s = online('coop'), sizes = [];
  for (let i = 0; i < 60 * 120 && s.phase !== 'over'; i++) {
    if (s.phase === 'play') {
      if (sizes.length < s.round) { sizes.push(s.bots.length); assert(s.players.every(p => p.hp > 0)); s.players[1].hp = 0; }
      // Remata a cada robot colocándolo delante del jugador 0.
      Object.assign(s.players[0], { x: 20, z: 5, yaw: 0, hp: 100 });
      s.bots.forEach((b, k) => { b.cool = 9; b.charge = 0; b.x = 20; b.z = -5 + k * 0.01; });
    }
    Sim.step(s, [{ fire: true }, {}], DT);
  }
  assert.deepEqual(sizes, coop.waves); assert.equal(s.phase, 'over'); assert.equal(s.winner, 0);
});

test('cooperativo: si caen los dos, termina la partida', () => {
  const s = online('coop', 'dificil');
  run(s, 200); assert.equal(s.phase, 'over'); assert.equal(s.winner, 1);
});

test('la posición recibida de otro dispositivo se valida', () => {
  const s = online('pvp'), before = { ...s.players[1] }, ok = { x: 1, z: -18, yaw: 1, pitch: 0, vel: 0, side: 0 };
  for (const bad of [{ ...ok, x: NaN }, { ...ok, z: 'a' }, {}, { ...ok, yaw: null }]) Sim.place(s, 1, bad);
  assert.deepEqual(s.players[1], before);
  Sim.place(s, 1, { ...ok, x: 900, pitch: 50, vel: 1e6 });
  assert(Math.hypot(s.players[1].x, s.players[1].z) <= Sim.ARENA); assert(s.players[1].pitch < 1.2); assert(s.players[1].vel <= 8);
});
