// Ejecutar con: node --test
const test = require('node:test'), assert = require('node:assert'), Sim = require('./sim.js');
const DT = 1 / 60;
const playing = level => { const s = Sim.create(level); while (s.phase !== 'play') Sim.step(s, {}, DT); return s; };

test('las flechas mueven y giran en el sentido correcto', () => {
  const s = playing('facil');
  for (let i = 0; i < 20; i++) Sim.step(s, { moveY: 1 }, DT);
  assert(s.player.z < 20);
  Sim.step(s, { left: true }, DT);
  assert(s.player.yaw > 0);
});

test('el movimiento lateral no gira ni avanza, mire donde mire', () => {
  for (const yaw of [0, 1, 2.5, -2]) for (const [key, sign] of [['moveX', 1], ['moveX', -1]]) {
    const s = playing('facil');
    Object.assign(s.player, { x: 0, z: 17, yaw });
    for (let i = 0; i < 20; i++) Sim.step(s, { [key]: sign }, DT);
    const dx = s.player.x, dz = s.player.z - 17;
    assert.equal(s.player.yaw, Sim.wrap(yaw));
    assert(Math.abs(dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) < 1e-9, 'no avanza');
    assert((dx * Math.cos(yaw) - dz * Math.sin(yaw)) * sign > 0.5, 'va hacia el lado pedido');
  }
});

test('en diagonal no se corre más que de frente', () => {
  const s = playing('facil');
  for (let i = 0; i < 40; i++) Sim.step(s, { moveY: 1, moveX: 1 }, DT);
  assert(Math.hypot(s.player.vel, s.player.side) <= 8);
});

test('los muros tapan la visión y detienen los disparos', () => {
  assert.equal(Sim.sees({ x: 0, z: 20 }, { x: 0, z: -20 }), false);
  const s = playing('normal');
  s.bot.z = 5; s.bot.x = 0; Sim.step(s, { fire: true }, DT);
  for (let i = 0; i < 40; i++) { s.bot.x = 0; s.bot.z = 5; Sim.step(s, {}, DT); }
  assert.equal(s.bot.hp, 100);
});

test('un disparo certero quita vida al rival', () => {
  const s = playing('normal');
  Object.assign(s.player, { x: 20, z: 5, yaw: 0 }); Object.assign(s.bot, { x: 20, z: -5 });
  Sim.step(s, { fire: true }, DT);
  for (let i = 0; i < 30; i++) { s.bot.x = 20; s.bot.z = -5; Sim.step(s, {}, DT); }
  assert(s.bot.hp < 100);
});

test('nadie atraviesa obstáculos ni sale de la arena', () => {
  for (const level of Object.keys(Sim.LEVELS)) {
    const s = playing(level);
    for (let i = 0; i < 60 * 90 && s.phase !== 'over'; i++) {
      const q = Math.floor(i / 40);
      Sim.step(s, { moveY: q % 5 === 4 ? -1 : 1, moveX: q % 4 - 1.5, left: q % 3 === 0, right: q % 7 === 0, fire: i % 3 === 0 }, DT);
      for (const p of [s.player, s.bot]) {
        assert(Number.isFinite(p.x + p.z + p.yaw));
        assert(Math.hypot(p.x, p.z) <= Sim.ARENA);
        for (const c of Sim.PILLARS) assert(Sim.dist(p, c) >= c.r + Sim.BODY - 0.05);
        for (const w of Sim.WALLS) assert(Math.abs(p.x - w.x) >= w.w / 2 || Math.abs(p.z - w.z) >= w.d / 2);
      }
    }
  }
});

test('el rival encuentra y derrota a un jugador inmóvil, y la partida termina', () => {
  for (const level of Object.keys(Sim.LEVELS)) {
    const s = playing(level);
    let t = 0;
    while (s.phase !== 'over' && t < 240) { Sim.step(s, {}, DT); t += DT; }
    console.log(level, 'derrota al jugador inmóvil en', t.toFixed(0), 's');
    assert.equal(s.phase, 'over'); assert.equal(s.score[1], Sim.WINS);
  }
});

test('el joystick a medias mueve más despacio', () => {
  const run = moveY => { const s = playing('facil'); for (let i = 0; i < 30; i++) Sim.step(s, { moveY }, DT); return 20 - s.player.z; };
  assert(run(0.4) > 0.3); assert(run(0.4) < run(1) * 0.5);
});

test('la mirada vertical tiene límite', () => {
  const s = playing('facil');
  Sim.look(s, 0, 9); const up = s.player.pitch; Sim.look(s, 0, -99);
  assert(up > 0.8 && up < Math.PI / 2); assert.equal(s.player.pitch, -up);
});

// Dispara una vez con el rival quieto y devuelve los sucesos.
function shoot({ player, bot, pitch = 0, yaw = 0, assist = 0 }) {
  const s = playing('facil'), seen = [];
  Object.assign(s.player, player, { yaw, pitch }); s.events = [];
  for (let i = 0; i < 90; i++) { Object.assign(s.bot, bot, { cool: 9, charge: 0 }); Sim.step(s, { fire: i === 0, assist }, DT); seen.push(...s.events); s.events = []; }
  return { s, seen };
}
const near = { player: { x: 20, z: 5 }, bot: { x: 20, z: -5 } };
test('la altura cuenta: recto acierta, por encima falla y al suelo se detiene', () => {
  assert(shoot(near).s.bot.hp < 100);
  assert.equal(shoot({ ...near, pitch: 0.3 }).s.bot.hp, 100);
  const down = shoot({ ...near, pitch: -0.6 });
  assert.equal(down.s.bot.hp, 100);
  assert(Math.abs(down.seen.find(e => e.type === 'wall').y) < 1e-6);
});

test('un disparo alto pasa sobre el muro y uno recto choca con él', () => {
  const at = { player: { x: 0, z: 17 }, bot: { x: 20, z: -5 } };
  assert(shoot(at).seen.find(e => e.type === 'wall').z > 11);
  assert(!shoot({ ...at, pitch: 0.36 }).seen.some(e => e.type === 'wall' && e.z > 0));
});

test('la ayuda de puntería corrige desvíos pequeños solo si está activa', () => {
  assert.equal(shoot({ ...near, yaw: 0.085 }).s.bot.hp, 100);
  const slight = { player: { x: 20, z: 12 }, bot: { x: 20, z: -8 }, yaw: 0.05 };
  assert.equal(shoot(slight).s.bot.hp, 100);
  assert(shoot({ ...slight, assist: 1 }).s.bot.hp < 100);
});
