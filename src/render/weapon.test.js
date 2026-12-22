// Ejecutar con: npm test
import { test } from 'vitest';
import assert from 'node:assert';
import { Weapon } from './weapon.js';
const DT = 1 / 60, HOME = 0.28;
const still = { fire: false, turn: 0, side: 0, pace: 0, calm: false };
const run = (s, input, seconds) => { for (let t = 0; t < seconds; t += DT) Weapon.pose(s, input, DT); return s; };

test('en reposo y con calma el arma queda en su sitio', () => {
  const p = Weapon.place(Weapon.rest(), HOME, true);
  assert.deepEqual(p, { x: HOME, y: -0.25, z: -0.72, rx: 0, ry: 0.06, rz: 0 });
});

test('el culatazo empuja atrás y arriba y vuelve en menos de 0,45 s', () => {
  const s = Weapon.rest();
  Weapon.pose(s, { ...still, fire: true }, DT);
  run(s, still, 0.06);
  const hit = Weapon.place(s, HOME, false);
  assert(hit.z > -0.69, `z ${hit.z}`); assert(hit.rx > 0.08, `rx ${hit.rx}`);
  run(s, still, 0.4);
  assert(Math.abs(s.kick) < 0.03, `kick ${s.kick}`);
});

test('con calma el culatazo vuelve sin rebote', () => {
  const s = Weapon.rest();
  Weapon.pose(s, { ...still, fire: true, calm: true }, DT);
  let low = Infinity;
  for (let t = 0; t < 0.8; t += DT) { Weapon.pose(s, { ...still, calm: true }, DT); low = Math.min(low, s.kick); }
  assert(low > -0.01, `bajó a ${low}`);
});

test('una ráfaga cada 0,27 s no saca el arma de pantalla', () => {
  const s = Weapon.rest();
  let worst = { z: -1, rx: 0 };
  for (let i = 0; i < 40; i++) {
    Weapon.pose(s, { ...still, fire: true }, DT);
    for (let t = DT; t < 0.27; t += DT) {
      Weapon.pose(s, still, DT);
      const p = Weapon.place(s, HOME, false);
      worst = { z: Math.max(worst.z, p.z), rx: Math.max(worst.rx, p.rx) };
    }
  }
  assert(worst.z <= -0.55, `z ${worst.z}`); assert(worst.rx <= 0.35, `rx ${worst.rx}`);
});

test('un giro brusco se nota pero está acotado', () => {
  const s = run(Weapon.rest(), { ...still, turn: 60 }, 0.3);
  assert(s.lagX !== 0); assert(Math.abs(s.lagX) <= 0.05, `lagX ${s.lagX}`);
});

test('con calma no respira ni se inclina', () => {
  const s = run(Weapon.rest(), { ...still, side: 1, pace: 6, turn: 3, calm: true }, 3);
  assert.equal(s.sway, 0); assert.equal(s.tilt, 0); assert.equal(s.lagX, 0); assert.equal(s.lagY, 0);
});

test('un dt de 0,1 s da valores finitos', () => {
  const s = Weapon.rest();
  for (let i = 0; i < 30; i++) Weapon.pose(s, { fire: i % 3 === 0, turn: 40, side: 1, pace: 8, calm: false }, 0.1);
  for (const v of Object.values(Weapon.place(s, HOME, false))) assert(Number.isFinite(v), String(v));
});

test('con la mira arriba el arma queda centrada y recta', () => {
  const p = Weapon.place(Weapon.rest(), HOME, false, 1, 0.2);
  assert.equal(p.x, 0); assert.equal(p.ry, 0); assert(Math.abs(p.rz) === 0); assert(Math.abs(p.y + 0.2 * 0.92) < 1e-9);
});
