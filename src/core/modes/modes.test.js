import { test } from 'vitest';
import assert from 'node:assert';
import { Sim } from '../sim.ts';
import { newBot, spawnPlayers } from '../common.ts';
import { Modes } from './index.ts';

const FLAGS = ['online', 'levels', 'versus', 'botsHeal', 'clearDead'], TEXTS = ['score', 'left', 'starting', 'ended', 'progress', 'result'];
const DT = 1 / 60;

test('todos los modos cumplen lo que las demás partes esperan', () => {
  assert.equal(new Set(Modes.LIST.map(m => m.id)).size, Modes.LIST.length);
  for (const m of Modes.LIST) {
    for (const k of ['id', 'name', 'about']) assert(m[k] && typeof m[k] === 'string', `${m.id}.${k}`);
    for (const k of FLAGS) assert.equal(typeof m[k], 'boolean', `${m.id}.${k}`);
    for (const k of ['robots', 'countdown']) assert(Number.isFinite(m[k]), `${m.id}.${k}`);
    assert(m.rescue === null || ['time', 'hp', 'range'].every(k => m.rescue[k] > 0), `${m.id}.rescue`);
    const g = Sim.create({ mode: m.id });
    assert.equal(g.players.length, m.online ? 2 : 1, m.id);
    assert(m.botRest(g) > 0); assert(m.online || m.rival, `${m.id}: a quién enseña la barra de enfrente`);
    assert(g.bots.length <= m.robots); assert(g.players.every((_, i) => Sim.foes(g, i).length > 0), `${m.id}: hay a quién enfrentarse`);
    for (const me of g.players.keys()) {
      for (const k of TEXTS) assert.equal(typeof m[k](g, me), 'string', `${m.id}.${k}`);
      for (const k of ['won', 'finished', 'roams']) assert.equal(typeof m[k](g, me), 'boolean', `${m.id}.${k}`);
    }
  }
});

test('un modo desconocido se juega como solitario', () => {
  assert(!Modes.has('nada')); assert(!Modes.has('constructor')); assert(!Modes.has(undefined));
  assert.equal(Modes.get('constructor').id, 'duel'); assert.equal(Sim.create({ mode: 'nada' }).mode, 'duel');
});

test('los textos de cada modo', () => {
  const says = (id, more, me = 0) => { const g = { ...Sim.create({ mode: id }), ...more }, m = Modes.get(id); return TEXTS.map(k => m[k](g, me)); };
  assert.deepEqual(says('duel', { round: 2, score: [1, 0] }), ['1–0', '', 'Ronda 2', '¡Ronda ganada!', 'Ronda 2. Vas 1 a 0.', 'Resultado: 1 a 0.']);
  assert.deepEqual(says('pvp', { round: 6, score: [5, 1] }, 1), ['1–5', '', 'Ronda 6', 'Ronda perdida', 'Ronda 6. Vas 1 a 5.', 'Resultado: 1 a 5.']);
  assert.deepEqual(says('coop', { round: 1 }), ['1/5', 'Quedan 2 robots', 'Oleada 1', '¡Oleada superada!', 'Oleada 1 de 5.', 'Superaron las cinco oleadas.']);
  assert.deepEqual(says('coop', { round: 4, winner: 1, bots: [newBot(0, 0, 60)] }), ['4/5', 'Queda 1 robot', 'Oleada 4', 'Cayeron los dos', 'Oleada 4 de 5.', 'Llegaron a la oleada 4 de 5.']);
});

test('un modo nuevo es un objeto más: se juega sin tocar las reglas', () => {
  // Muerte súbita: una sola ronda contra dos robots frágiles.
  const sudden = { ...Modes.get('duel'), id: 'prueba', name: 'Prueba', robots: 2, finished: () => true, place(g) { spawnPlayers(g, [[0, 20, 0]]); g.bots = [newBot(-2, -20, 10), newBot(2, -20, 10)]; } };
  Modes.LIST.push(sudden);
  try {
    const g = Sim.create({ mode: 'prueba' });
    assert.equal(g.bots.length, 2);
    while (g.phase === 'countdown') Sim.step(g, [{}], DT);
    for (let i = 0; i < 60 * 20 && g.phase !== 'over'; i++) {
      Object.assign(g.players[0], { x: 20, z: 5, yaw: 0, hp: 100 }); g.bots.forEach(b => Object.assign(b, { x: 20, z: -5, cool: 9, charge: 0 }));
      Sim.step(g, [{ fire: true }], DT);
    }
    assert.equal(g.phase, 'over'); assert.equal(g.round, 1); assert(sudden.won(g, 0));
  } finally { Modes.LIST.pop(); }
});

test('supervivencia: cada oleada es igual o más dura, se cura un poco y no termina hasta caer', () => {
  const g = Sim.create({ mode: 'survival' }), mode = Modes.get('survival'), waves = [];
  for (let i = 0; i < 60 * 600 && waves.length < 14; i++) {
    if (g.phase === 'play') {
      if (waves.length < g.round) {
        waves.push({ n: g.bots.length, hp: g.bots[0].hp, rest: mode.botRest(g) });
        assert.equal(mode.rival(g).hp, 100); assert(g.bots.length <= Modes.maxRobots);
        if (g.round === 2) assert.equal(g.players[0].hp, 90);
      }
      g.players[0].hp = 50; g.bots.forEach(b => { b.hp = 0; });
      g.bots[0].hp = 1; Object.assign(g.bots[0], { x: 20, z: -5, cool: 9, charge: 0 }); Object.assign(g.players[0], { x: 20, z: 5, yaw: 0 });
    }
    Sim.step(g, [{ fire: true }], DT);
  }
  assert.equal(waves.length, 14); assert.equal(waves[0].n, 1);
  waves.slice(1).forEach((w, i) => assert(w.n >= waves[i].n && w.hp >= waves[i].hp && w.rest <= waves[i].rest));
  const before = waves.slice(0, 13).reduce((sum, w) => sum + w.n, 0);
  assert(mode.record.points(g) >= before);
  g.players[0].hp = 0.1; for (let i = 0; i < 60 * 300 && g.phase !== 'over'; i++) Sim.step(g, [{}], DT);
  assert.equal(g.phase, 'over'); assert.equal(g.winner, 1); assert(!mode.won(g, 0));
});
