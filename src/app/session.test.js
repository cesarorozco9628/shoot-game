// Sesiones completas sin navegador: pantallas, red, sonido y dibujo son de mentira.
import { test } from 'vitest';
import assert from 'node:assert';
import { Sim } from '../core/sim.ts';
import { message } from '../ui/hud.js';
import { createState } from './state.ts';
import { createSession } from './session.js';

function player({ choices = {}, hash = '', net = {}, saved = {} } = {}) {
  const s = createState(), shown = [], sounds = [], heard = [];
  const picked = { mode: 'duel', level: 'normal', map: 'coliseo', hour: 'atardecer', ...choices };
  const controls = { moveX: 0, moveY: 0, fire: false, assist: 0 };
  s.world = { arena: null, setArena(map, hour) { this.arena = `${map}/${hour}`; }, actor: () => ({}), sparks: { burst() {} } };
  const session = createSession({
    s,
    input: { controls: () => controls, edge() {}, lock() {}, unlock() {}, release() {}, isTouch: () => false },
    screens: {
      choices: () => picked, name: () => 'Ana', about: () => ({ title: 'Duelo en la arena', text: '', play: 'Jugar' }), canPlay: () => !!shown.at(-1).play && shown.at(-1).ready !== false,
      show: (view, content) => shown.push({ view, ...content }), setLevel() {}, focusPlay() {}, room() {}, shareText() {},
    },
    voice: { hear: v => heard.push(v), close: () => heard.push('apagado') },
    net: { readCode: t => /^[A-Z0-9]{5}$/.test(t) ? t : null, cleanName: n => n, busy: () => false, leave() {}, ...net },
    sound: { tone: t => sounds.push(t), noise() {}, wake() {} },
    store: { get: k => saved[k] ?? null, set(k, v) { saved[k] = v; } },
    address: { room: () => hash, leaveRoom() { hash = ''; }, enterRoom(c) { hash = c; }, roomLink: c => '#' + c, canShare: () => false },
  });
  const run = seconds => { for (let t = 0; t < seconds; t += 1 / 60) session.tick(1 / 60); };
  return { s, session, picked, controls, shown, saved, sounds, heard, run, screen: () => shown.at(-1) };
}

// Une a dos jugadores como lo hace platform/net.js; los mensajes pasan por JSON.
function room(mode) {
  const on = {}, wire = to => m => on[to].data(JSON.parse(JSON.stringify(m)));
  const host = player({ choices: { mode, map: 'jardin', hour: 'noche' }, net: { host(name, o) { on.host = o; o.room('K7PXM'); }, send: m => wire('guest')(m) } });
  const guest = player({ net: { join(code, name, o) { on.guest = o; }, send: m => wire('host')(m), leave() { on.host.gone('Ana salió de la sala.'); } } });
  host.session.toMenu(); guest.session.toMenu();
  host.session.start(); guest.session.joinRoom('K7PXM');
  on.host.up('Beto'); on.guest.up('Ana');
  return { host, guest, on, run(t) { for (let i = 0; i < t * 60; i++) { host.session.tick(1 / 60); guest.session.tick(1 / 60); } } };
}

test('en solitario: del menú a la partida, pausa, y vuelta', () => {
  const p = player({ choices: { level: 'dificil', map: 'cantera', hour: 'noche' } });
  p.session.toMenuOrInvite();
  assert.equal(p.screen().view, 'menu'); assert.equal(p.s.world.arena, 'cantera/noche');
  p.session.start();
  assert.equal(p.s.view, 'playing'); assert.equal(p.s.game.level, 'dificil'); assert.equal(p.saved['duelo-nivel'], 'dificil');
  p.run(1); const { time, t } = p.s.game;
  p.session.pause(); p.run(1);
  assert.equal(p.screen().title, 'En pausa'); assert.deepEqual([p.s.game.time, p.s.game.t], [time, t]);
  p.session.start(); assert.equal(p.s.view, 'playing');
  p.session.toMenu(); assert.equal(p.s.view, 'menu');
});

test('al terminar se ve el resultado y un disparo tardío no lo salta', () => {
  const p = player(); p.session.toMenu(); p.session.start();
  while (p.s.game.phase !== 'play') p.run(0.1);
  p.s.game.score = [2, 0]; p.s.game.bots[0].hp = 1; p.s.game.bots[0].x = 0; p.s.game.bots[0].z = 14; Object.assign(p.s.mine(), { x: 0, z: 20, yaw: 0 });
  p.controls.fire = true; for (let i = 0; i < 200 && p.s.view !== 'over'; i++) p.run(0.05);
  assert.equal(p.screen().title, '¡Victoria!'); assert.match(p.screen().text, /Resultado: 3 a 0/);
  p.session.confirm(); assert.equal(p.s.view, 'over');
  p.run(1.5); p.session.confirm(); assert.equal(p.s.view, 'playing');
});

test('«al azar» y «automática» se resuelven al empezar', () => {
  const p = player({ choices: { map: 'azar', hour: 'auto' } }); p.session.toMenu(); p.session.start();
  assert.match(p.s.world.arena, /^(coliseo|jardin|cantera)\/(amanecer|dia|atardecer|noche)$/);
});

test('un enlace de sala lleva a la invitación; uno mal escrito, al menú', () => {
  const a = player({ hash: 'K7PXM' }); a.session.toMenuOrInvite(); assert.equal(a.screen().view, 'invited');
  const b = player({ hash: 'no' }); b.session.toMenuOrInvite(); assert.equal(b.screen().view, 'menu');
});

test('una partida guardada sin arena se recupera en pausa; una en línea o terminada, no', () => {
  const { map, hour, ...old } = Sim.create({ level: 'facil' });
  const p = player({ choices: { map: 'cantera' } }); p.session.toMenu(); p.session.restore(old);
  assert.equal(p.s.view, 'paused'); assert.equal(p.s.world.arena, 'coliseo/atardecer');
  for (const bad of [undefined, {}, Sim.create({ mode: 'coop' }), { ...old, phase: 'over' }]) { const q = player(); q.session.toMenu(); q.session.restore(bad); assert.equal(q.s.view, 'menu'); }
});

for (const mode of ['coop', 'pvp']) test(`en línea (${mode}): el invitado juega la misma partida y en la misma arena`, () => {
  const { host, guest, run } = room(mode);
  assert.equal(host.screen().title, 'Beto ya está aquí'); assert.equal(guest.screen().title, 'Estás dentro');
  host.session.start(); run(0.1);
  assert.equal(guest.s.view, 'playing'); assert.equal(guest.s.world.arena, 'jardin/noche'); assert.equal(guest.s.game.mode, mode);
  for (let i = 0; i < 100 && guest.s.game.phase !== 'play'; i++) run(0.1);
  guest.controls.moveX = 1; run(0.5); guest.controls.moveX = 0; run(0.2);
  const [h, g] = [host.s.game.players[1], guest.s.game.players[1]];
  assert(Math.hypot(g.x - Sim.create({ mode }).players[1].x, g.z - Sim.create({ mode }).players[1].z) > 1, 'el invitado se movió');
  assert(Math.hypot(h.x - g.x, h.z - g.z) < 0.01, 'los dos lo ven en el mismo sitio');
});

test('en línea: la pausa de uno detiene al otro, y un corte se avisa y se recupera', () => {
  const { host, guest, on, run } = room('pvp'); host.session.start(); run(0.2);
  guest.session.pause(); run(0.1);
  assert(host.s.waiting()); assert.equal(message(host.s), 'Beto pausó');
  guest.session.start(); run(0.1); assert(!host.s.waiting());
  on.host.down(); assert.equal(message(host.s), 'Reconectando con Beto…'); assert.equal(host.s.view, 'playing');
  on.host.up('Beto'); assert(!host.s.waiting()); assert.equal(host.s.view, 'playing');
});

test('en línea: si uno sale, el otro vuelve al menú y sabe por qué', () => {
  const { host, guest, run } = room('pvp'); host.session.start(); run(0.2);
  guest.session.toMenu();
  assert.equal(host.s.view, 'menu'); assert.equal(host.s.link, null);
  assert.deepEqual([host.screen().title, host.screen().text], ['Fin de la sala', 'Ana salió de la sala.']);
});

test('supervivencia: el récord se guarda por dificultad y solo si mejora', () => {
  const p = player({ choices: { mode: 'survival', level: 'facil' }, saved: { 'duelo-record-survival-facil': '3', 'duelo-record-survival-dificil': '9' } });
  const last = wave => { p.s.game.round = wave; p.s.game.bots.forEach(b => { b.hp = 5; }); p.s.game.phase = 'roundEnd'; p.s.game.winner = 1; p.s.game.t = 0; p.run(0.1); };
  p.session.toMenu(); assert.match(p.screen().text, /Tu récord en fácil: 3 robots\./);
  p.session.start(); assert.equal(p.s.game.mode, 'survival');
  last(2); assert.equal(p.screen().title, 'Has caído'); assert.match(p.screen().text, /Derribaste 1 robot .*oleada 2.*Tu récord en fácil: 3 robots/);
  assert.equal(p.saved['duelo-record-survival-facil'], '3');
  p.session.start(); last(4); assert.equal(p.screen().title, '¡Nuevo récord!'); assert.equal(p.saved['duelo-record-survival-facil'], '4');
  assert.equal(p.saved['duelo-record-survival-dificil'], '9');
  p.picked.level = 'dificil'; p.session.toMenu(); assert.match(p.screen().text, /difícil: 9 robots/);
});

test('supervivencia: pausar guarda la marca, y al caer sigue siendo récord', () => {
  const p = player({ choices: { mode: 'survival' } }); p.session.toMenu(); assert.doesNotMatch(p.screen().text, /récord/);
  p.session.start(); p.s.game.round = 3; p.session.pause(); assert.equal(p.saved['duelo-record-survival-normal'], '2');
  p.session.start(); Object.assign(p.s.game, { phase: 'roundEnd', winner: 1, t: 0 }); p.run(0.1);
  assert.equal(p.screen().title, '¡Nuevo récord!');
});

test('los demás modos no guardan récord, y uno estropeado cuenta como cero', () => {
  const p = player({ saved: { 'duelo-record-survival-normal': 'abc' } }); p.session.toMenu(); p.session.start(); p.s.game.round = 3; p.session.pause(); p.session.toMenu();
  assert(!Object.keys(p.saved).some(k => k.startsWith('duelo-record-duel')));
  p.picked.mode = 'survival'; p.session.toMenu(); assert.doesNotMatch(p.screen().text, /récord/);
});

test('se cambia de arma jugando, no en pausa, y se recuerda en la siguiente partida', () => {
  const p = player(); p.session.toMenu(); p.session.takeWeapon('trueno'); assert.equal(p.s.weapon, 'rayo');
  p.session.start(); p.session.takeWeapon('trueno'); p.run(0.1); assert.equal(p.s.mine().weapon, 'trueno');
  p.session.takeWeapon(1); p.run(0.1); assert.equal(p.s.mine().weapon, 'jabalina'); p.session.takeWeapon(2); p.session.takeWeapon('nada'); p.session.takeWeapon(undefined); assert.equal(p.s.weapon, 'rayo');
  p.session.takeWeapon('jabalina'); p.run(0.1); p.session.pause(); p.session.takeWeapon('avispa'); assert.equal(p.s.weapon, 'jabalina');
  p.session.toMenu(); p.session.start(); p.run(0.1); assert.equal(p.s.mine().weapon, 'jabalina');
});

test('en línea cada uno lleva su arma y el otro lo sabe', () => {
  const { host, guest, run } = room('pvp'); host.session.start(); run(0.3);
  guest.session.takeWeapon('trueno'); host.session.takeWeapon('avispa'); run(0.3);
  for (const g of [host.s.game, guest.s.game]) assert.deepEqual(g.players.map(p => p.weapon), ['avispa', 'trueno']);
  while (host.s.game.phase !== 'play') run(0.1);
  guest.controls.fire = true; let pellets = 0; for (let i = 0; i < 30; i++) { run(1 / 60); pellets = Math.max(pellets, guest.s.game.bolts.filter(o => o.by === 1 && o.weapon === 'trueno').length); }
  assert.equal(pellets, 7); assert.equal(host.s.game.players[1].shots, 1);
});

test('una partida guardada antes de que hubiera armas se recupera', () => {
  const p = player(); p.session.toMenu(); const game = Sim.create(); delete game.players[0].weapon;
  p.session.restore(game); assert.equal(p.s.view, 'paused'); p.session.start(); p.run(0.1); assert.equal(p.s.mine().weapon, 'rayo');
});

test('en línea la mira del invitado sube al instante y quien dirige la partida la conoce', () => {
  const { host, guest, run } = room('pvp'); host.session.start(); while (host.s.game.phase !== 'play') run(0.1);
  guest.session.takeWeapon('aguila'); run(0.5); guest.controls.aim = true; guest.session.tick(1 / 60); assert(guest.s.mine().aim > 0);
  run(0.5); assert.equal(guest.s.mine().aim, 1); assert.equal(host.s.game.players[1].aim, 1); assert.equal(host.s.mine().aim, 0);
  guest.controls.aim = false; run(0.5); assert.equal(guest.s.mine().aim, 0); assert.equal(host.s.game.players[1].aim, 0);
});

test('en línea: lo que llega del otro se escucha, para quien crea la sala y para quien entra', () => {
  const { host, guest, on } = room('coop');
  on.host.voice('voz de Beto'); on.guest.voice('voz de Ana');
  assert.equal(host.heard.at(-1), 'voz de Beto'); assert.equal(guest.heard.at(-1), 'voz de Ana');
});

test('un corte o una pausa no apagan el micrófono; salir de la sala apaga el de los dos', () => {
  const { host, guest, on, run } = room('pvp'); host.session.start(); run(0.2); host.heard.length = guest.heard.length = 0;
  guest.session.pause(); run(0.1); guest.session.start(); on.host.down(); on.host.up('Beto'); run(0.1);
  assert.deepEqual([host.heard, guest.heard], [[], []]);
  guest.session.toMenu(); assert.deepEqual([host.heard, guest.heard], [['apagado'], ['apagado']]);
});
