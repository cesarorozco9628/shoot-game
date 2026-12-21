// Ejecutar con: node --test
const test = require('node:test'), assert = require('node:assert'), Light = require('./light.js');
const at = (h, m = 0) => new Date(2026, 11, 21, h, m);

test('la hora automática sigue el reloj', () => {
  const cases = [[4, 59, 'noche'], [5, 0, 'amanecer'], [7, 59, 'amanecer'], [8, 0, 'dia'], [16, 59, 'dia'],
    [17, 0, 'atardecer'], [19, 59, 'atardecer'], [20, 0, 'noche'], [0, 0, 'noche']];
  for (const [h, m, want] of cases) assert.equal(Light.resolve('auto', at(h, m)), want, `${h}:${m}`);
});

test('una hora elegida se respeta y una desconocida es el atardecer', () => {
  for (const id of Light.HOURS) assert.equal(Light.resolve(id, at(3)), id);
  assert.equal(Light.resolve('mediodía', at(3)), 'atardecer');
  assert.deepEqual(Light.HOURS, ['amanecer', 'dia', 'atardecer', 'noche']);
});

test('el atardecer es la luz de siempre', () => {
  const p = Light.preset('atardecer');
  assert.deepEqual(p.sun.at, [-30, 34, -40]);
  assert.equal(p.sun.color, '#ffd9a0'); assert.equal(p.sun.intensity, 1.95);
  assert.deepEqual(p.hemi, { sky: '#bfe6e6', ground: '#d08a55', intensity: 0.75 });
  assert.deepEqual(p.fog, { color: '#f2a077', near: 45, far: 150 });
  assert.equal(p.exposure, 1.05);
});

test('el sol de día está más alto que al amanecer y de noche hay estrellas y fuego', () => {
  const up = id => { const [x, y, z] = Light.preset(id).sun.at; return y / Math.hypot(x, z); };
  assert(up('dia') > up('atardecer')); assert(up('atardecer') > up('amanecer') * 0.9);
  const n = Light.preset('noche');
  assert.equal(n.stars, true); assert.equal(n.fires, 1);
  for (const id of ['amanecer', 'dia', 'atardecer']) { assert.equal(Light.preset(id).stars, false); assert(Light.preset(id).fires < 1); }
});

test('cada preset es una copia: cambiarlo no altera el siguiente', () => {
  Light.preset('dia').sun.at[1] = -5;
  assert(Light.preset('dia').sun.at[1] > 0);
});
