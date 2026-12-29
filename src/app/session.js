// La sesión de juego: qué partida hay en marcha, en qué pantalla estamos y cómo se pasa de una a otra.
import { Sim } from '../core/sim.ts';
import { Modes } from '../core/modes/index.ts';
import { Maps } from '../content/maps.ts';
import { Light } from '../content/light.ts';
import { Weapons } from '../content/weapons.ts';
import { createEffects } from './effects.js';
import { createOnline } from './online.ts';

const STEP = 1 / 120;
const LEVEL = { facil: 'fácil', normal: 'normal', dificil: 'difícil' };

export function createSession({ s, input, screens, net, sound, store, address, voice }) {
  let spare = 0, endedAt = -9, best = 0; // best: el récord que había al empezar la partida
  const effects = createEffects({ s, sound, over: finish });
  const online = createOnline({
    s, net, input, screens, address, voice, effects,
    game: { show, play: () => show('playing'), over: finish, load, menu: toMenu },
  });

  function show(next, content) {
    s.view = next; input.release();
    if (next !== 'playing') input.unlock();
    screens.show(next, content);
  }
  // Pone una partida en marcha en su arena; fresh si no es continuación de la anterior.
  function load(game, fresh = true) {
    s.game = game; s.world.setArena(game.map, game.hour);
    if (fresh) { spare = 0; best = record(game.mode, game.level); }
  }

  // ---------- Récords, por modo y dificultad ----------
  const recordKey = (mode, level) => `duelo-record-${mode}-${level}`;
  const record = (mode, level) => Math.max(0, Math.floor(Number(store.get(recordKey(mode, level)))) || 0);
  function recordText(mode, level) {
    const kept = Modes.get(mode).record, n = kept ? record(mode, level) : 0;
    return n ? ` Tu récord en ${LEVEL[level]}: ${kept.text(n)}.` : '';
  }
  // Se guarda al caer, al pausar y al salir, para no perderlo si se cierra el juego. Dice si mejora el que había.
  function keepRecord() {
    const { game } = s, points = Modes.of(game).record?.points(game) || 0;
    if (points > record(game.mode, game.level)) store.set(recordKey(game.mode, game.level), String(points));
    return points > best;
  }
  // «Al azar» y «automática» se deciden al crear la partida.
  const create = ({ map, hour, ...rest }) => Sim.create({ ...rest, map: Maps.resolve(map), hour: Light.resolve(hour) });
  // Un modo en línea necesita sala: mientras tanto, detrás del menú va un duelo.
  function solo() { const { mode, ...rest } = screens.choices(); return create({ ...rest, mode: Modes.get(mode).online ? 'duel' : mode }); }
  function myName() { const typed = screens.name(); store.set('duelo-nombre', typed.trim()); return net.cleanName(typed || 'Jugador'); }

  // reason: por qué se cerró la sala, si se cerró.
  function toMenu(reason) {
    keepRecord(); online.leave(); voice.close();
    s.me = 0; s.invited = null; load(solo());
    const about = screens.about(), { mode, level } = screens.choices();
    address.leaveRoom();
    show('menu', { ...about, text: about.text + recordText(mode, level), ...(reason ? { title: 'Fin de la sala', text: reason } : {}) });
  }
  function toInvited(code) {
    s.invited = code;
    show('invited', { title: 'Te han invitado', text: `Una persona te espera en la sala ${code} para jugar en la arena.`, play: 'Entrar en la sala', leave: 'Ir al menú' });
  }
  function toMenuOrInvite() {
    const code = net.readCode(address.room());
    if (code && s.canPlayOnline) toInvited(code); else toMenu();
  }

  function start() {
    sound.wake();
    if (s.view === 'paused') { input.lock(); show('playing'); online.sync(true); return; }
    if (s.view === 'invited') return joinRoom(s.invited);
    const chosen = screens.choices();
    if (s.view === 'menu' && Modes.get(chosen.mode).online) { store.set('duelo-nivel', chosen.level); return online.create(chosen, myName()); }
    if (s.link) return s.link.host && s.link.up ? newMatch() : undefined;
    load(solo()); store.set('duelo-nivel', s.game.level);
    input.lock(); show('playing');
  }
  function joinRoom(code) { sound.wake(); online.join(code, myName()); }
  function newMatch() {
    const { mode, level, map, hour } = s.link;
    load(create({ mode, level, map, hour, id: Date.now() }));
    online.begin();
    input.lock(); show('playing'); online.sync(true);
  }
  function pause() {
    if (!s.playing()) return;
    keepRecord();
    const { game, me, link } = s;
    const text = Modes.of(game).progress(game, me);
    show('paused', { title: 'En pausa', text: link ? `${text} La partida también se detiene para ${link.mate}.` : text, play: 'Seguir jugando', leave: link ? 'Salir de la sala' : 'Terminar la partida' });
    screens.focusPlay();
    online.sync(true);
  }
  function finish() {
    const { game, me, link } = s;
    const mode = Modes.of(game), won = mode.won(game, me), beaten = keepRecord(), p = s.mine(), aim = p.shots ? Math.round(p.hits / p.shots * 100) : 0;
    endedAt = s.clock;
    show('over', {
      title: won ? '¡Victoria!' : beaten ? '¡Nuevo récord!' : 'Has caído', text: `${mode.result(game, me)}${beaten ? '' : recordText(game.mode, game.level)} Acertaste el ${aim} % de tus disparos en ${Math.round(game.time)} segundos de combate.`,
      play: s.guest() ? `Espera a ${link.mate}` : 'Jugar otra vez', ready: !s.guest(), leave: link ? 'Salir de la sala' : 'Volver al menú',
    });
    effects.chime(won || beaten ? [523, 659, 784, 1047] : [392, 330, 262, 196], 0.15, 0.3);
  }

  function advance(dt) {
    const { fx } = s;
    input.edge(dt); spare += dt;
    while (spare >= STEP && s.running()) {
      spare -= STEP;
      const { game, link } = s, c = { ...input.controls(), weapon: s.weapon };
      if (s.guest()) {
        if (Sim.canWalk(game, s.me)) Sim.walk(game, s.me, c, STEP);
        fx.cool -= STEP;
        if (Sim.arm(game, s.me, s.weapon) && game.phase === 'play') fx.cool = Math.max(fx.cool, Sim.SWAP);
        Sim.raise(game, s.me, c.aim, STEP);
        if (c.fire) link.fired = true;
        if (c.fire && fx.cool <= 0 && game.phase === 'play' && s.mine().hp > 0) { fx.cool = Weapons.get(s.weapon).cooldown; effects.myShot(s.weapon); }
      } else {
        Sim.step(game, [c, link?.remote], STEP);
        const events = game.events; game.events = [];
        if (link) link.events.push(...events);
        effects.handle(events);
      }
    }
    // Entre dos envíos, el invitado hace avanzar los disparos por su cuenta.
    if (s.guest()) for (const o of s.game.bolts) { const d = o.speed * dt; o.x += o.dx * d; o.y += o.dy * d; o.z += o.dz * d; o.age += dt; }
  }

  return {
    start, pause, toMenu, toMenuOrInvite, joinRoom,
    share: online.share,
    closing() { keepRecord(); online.closing(); },
    // El récord que enseña el menú depende de la dificultad.
    levelChanged() { if (s.view === 'menu') toMenu(); },
    tick(dt) {
      s.clock += dt;
      if (s.running()) advance(dt);
      online.tick(dt); effects.fade(dt);
    },
    // Margen para que un disparo tardío no se salte el resultado.
    confirm() { if (s.world && s.clock - endedAt > 1.2 && screens.canPlay()) start(); },
    // En línea no se detiene a la otra persona por cambiar de ventana; ocultar la página sí pausa.
    blur() { if (s.link) input.release(); else pause(); },
    // Elige arma: por su id, o la siguiente (1) o la anterior (-1).
    takeWeapon(which) {
      const id = typeof which === 'number' ? Weapons.next(s.weapon, which) : which;
      if (!s.running() || !Weapons.has(id) || id === s.weapon) return;
      s.weapon = id; effects.swap();
    },
    look(yaw, pitch) { if (!s.waiting()) Sim.look(s.game, s.me, yaw, pitch); },
    // Se eligió otra arena u hora: el escenario del menú enseña lo elegido.
    preview() { if (s.view === 'menu' || s.view === 'over' && !s.link) load(solo()); },
    hashChanged() {
      const code = net.readCode(address.room());
      if (code && s.canPlayOnline && !s.link && ['menu', 'invited'].includes(s.view)) toInvited(code);
    },
    // Al republicar la página se recupera la partida en solitario, en pausa.
    restore(game) {
      if (!game?.players || !Modes.has(game.mode) || Modes.of(game).online || game.phase === 'over') return;
      load({ map: 'coliseo', hour: 'atardecer', ...game }); screens.setLevel(game.level);
      s.weapon = Weapons.get(s.mine().weapon).id; s.mine().aim ||= 0;
      s.view = 'playing'; pause();
    },
    snapshot: () => !s.link && (s.playing() || s.view === 'paused') ? { game: s.game } : {},
  };
}
