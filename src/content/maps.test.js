// Ejecutar con: npm test
import { test } from 'vitest';
import assert from 'node:assert';
import { Maps } from './maps.js';
import { Sim } from '../core/sim.js';
const DT = 1 / 60;
const same = (a, b) => Math.abs(a - b) < 1e-9;
const pieces = m => [...m.pillars.map(p => ({ kind: 'p', ...p })), ...m.walls.map(w => ({ kind: 'w', top: 3.2, ...w }))];
const SPAWNS = [[0, 20], [0, -20], [-3, 20], [3, 20]].map(([x, z]) => ({ x, z }));

for (const id of Maps.LIST) {
  const m = Maps.get(id);

  test(`${id}: la cobertura es simétrica`, () => {
    const list = pieces(m);
    for (const a of list) for (const [sx, sz] of [[1, -1], [-1, 1]]) {
      assert(list.some(b => b.kind === a.kind && same(b.x, a.x * sx) && same(b.z, a.z * sz) && same(b.r ?? 0, a.r ?? 0) && same(b.w ?? 0, a.w ?? 0) && same(b.d ?? 0, a.d ?? 0) && same(b.top, a.top)),
        `falta el reflejo de ${JSON.stringify(a)}`);
    }
  });

  test(`${id}: el botiquín queda igual de lejos de las dos salidas del duelo`, () => {
    assert(same(Sim.dist(m.kit, SPAWNS[0]), Sim.dist(m.kit, SPAWNS[1])));
  });

  test(`${id}: nada se sale del círculo ni tapa el botiquín`, () => {
    for (const p of m.pillars) assert(Math.hypot(p.x, p.z) + p.r < Sim.ARENA - 1.5, JSON.stringify(p));
    for (const w of m.walls) assert(Math.hypot(Math.abs(w.x) + w.w / 2, Math.abs(w.z) + w.d / 2) < Sim.ARENA - 1.5, JSON.stringify(w));
    const s = Sim.create({ map: id }), probe = { ...m.kit };
    Sim.collide(s, probe);
    assert(Sim.dist(probe, m.kit) < 1e-9, 'el botiquín está dentro de algo');
  });

  test(`${id}: salidas y puertas están libres y conectadas`, () => {
    const s = Sim.create({ map: id }), places = [...SPAWNS, ...Sim.GATES, m.kit];
    for (const p of places) { const q = { ...p }; Sim.collide(s, q); assert(Sim.dist(p, q) < 1e-9, `ocupado ${JSON.stringify(p)}`); }
    for (const from of places) for (const to of places) assert(Sim.reach(s, from, to), `sin camino ${JSON.stringify(from)} → ${JSON.stringify(to)}`);
  });

  test(`${id}: desde una salida no se ve la otra`, () => {
    const s = Sim.create({ map: id });
    assert.equal(Sim.sees(s, SPAWNS[0], SPAWNS[1]), false);
  });

  test(`${id}: nadie atraviesa la cobertura en una partida`, () => {
    const s = Sim.create({ map: id, level: 'dificil' });
    for (let i = 0; i < 60 * 60 && s.phase !== 'over'; i++) {
      const q = Math.floor(i / 40);
      Sim.step(s, [{ moveY: q % 5 === 4 ? -1 : 1, moveX: q % 4 - 1.5, left: q % 3 === 0, fire: i % 3 === 0 }], DT);
      for (const p of [s.players[0], ...s.bots]) {
        for (const c of m.pillars) assert(Sim.dist(p, c) >= c.r + Sim.BODY - 0.05);
        for (const w of m.walls) assert(Math.abs(p.x - w.x) >= w.w / 2 || Math.abs(p.z - w.z) >= w.d / 2);
      }
    }
  });
}

test('un mapa desconocido es el Coliseo y «azar» elige uno válido', () => {
  assert.equal(Maps.get('nada').id, 'coliseo');
  assert.equal(Maps.resolve('azar', () => 0.99), 'cantera');
  assert.equal(Maps.resolve('azar', () => 0), 'coliseo');
  assert.equal(Maps.resolve('jardin'), 'jardin');
  assert.equal(Maps.resolve('otro'), 'coliseo');
});

test('la partida guarda arena y hora', () => {
  const s = Sim.create({ map: 'cantera', hour: 'noche' });
  assert.equal(s.map, 'cantera'); assert.equal(s.hour, 'noche');
  const old = Sim.create({}); assert.equal(old.map, 'coliseo'); assert.equal(old.hour, 'atardecer');
  assert.deepEqual(Sim.create({ map: 'jardin' }).kit, { x: 4.2, z: 0, wait: 0 });
});
