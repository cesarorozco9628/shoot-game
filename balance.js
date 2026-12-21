// Simula partidas completas para medir la dificultad. Lo usan los archivos balance.*.test.js,
// que node --test ejecuta en paralelo.
const assert = require('node:assert'), Sim = require('./sim.js');
const DT = 1 / 60;
const playing = level => { const s = Sim.create(level); while (s.phase !== 'play') Sim.step(s, {}, DT); return s; };

// Jugadores artificiales: apuntan con retraso y pulso imperfecto, y se mueven de lado.
const HUMANS = {
  mouse:   { delay: 13, error: 0.035, speed: 0.16, assist: 0 },
  tactil:  { delay: 17, error: 0.06, speed: 0.09, assist: 1 },
};
function play(level, h) {
  const s = playing(level), past = [];
  let ex = 0, ey = 0, side = 1, input = {};
  for (let i = 0; i < 60 * 400 && s.phase !== 'over'; i++) {
    const p = s.player, see = Sim.sees(p, s.bot), to = see ? s.bot : i % 12 && input.to ? input.to : Sim.nextStep(p, s.bot);
    past.push({ x: to.x, z: to.z }); if (past.length > h.delay) past.shift();
    if (i % 10 === 0) { ex = (Math.random() + Math.random() - 1) * h.error * 2; ey = (Math.random() + Math.random() - 1) * h.error; }
    if (Math.random() < 0.015) side *= -1;
    const off = Sim.wrap(Sim.yawTo(p, past[0]) + ex - p.yaw);
    Sim.look(s, off * h.speed, (ey - p.pitch) * h.speed);
    input = { to, moveX: see ? side : 0, moveY: see ? 0 : Math.abs(off) < 0.8 ? 1 : 0, fire: see && Math.abs(off) < 0.12, assist: h.assist };
    Sim.step(s, input, DT);
  }
  return s.score[0] === Sim.WINS;
}
function check(name) {
  const rate = {};
  for (const level of Object.keys(Sim.LEVELS)) { let won = 0; for (let g = 0; g < 60; g++) won += play(level, HUMANS[name]); rate[level] = won / 60; }
  console.log('victorias con', name, rate);
  assert(rate.facil > 0.85); assert(rate.normal > 0.25); assert(rate.dificil < rate.normal && rate.normal <= rate.facil);
}
module.exports = check;
