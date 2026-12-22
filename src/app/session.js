// La sesión de juego: qué partida hay en marcha, en qué pantalla estamos y cómo se pasa de una a otra.
import { Sim } from '../core/sim.js';
import { Maps } from '../content/maps.js';
import { Light } from '../content/light.js';
import { createEffects } from './effects.js';
import { createOnline } from './online.js';

const STEP = 1 / 120;

export function createSession({ s, input, screens, net, sound, store, address }) {
  let spare = 0, endedAt = -9;
  const effects = createEffects({ s, sound, over: finish });
  const online = createOnline({
    s, net, input, screens, address, effects,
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
    if (fresh) spare = 0;
  }
  // «Al azar» y «automática» se deciden al crear la partida.
  const create = ({ map, hour, ...rest }) => Sim.create({ ...rest, map: Maps.resolve(map), hour: Light.resolve(hour) });
  function solo() { const { level, map, hour } = screens.choices(); return create({ level, map, hour }); }
  function myName() { const typed = screens.name(); store.set('duelo-nombre', typed.trim()); return net.cleanName(typed || 'Jugador'); }

  // reason: por qué se cerró la sala, si se cerró.
  function toMenu(reason) {
    online.leave();
    s.me = 0; s.invited = null; load(solo());
    address.leaveRoom();
    show('menu', { ...screens.about(), ...(reason ? { title: 'Fin de la sala', text: reason } : {}) });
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
    if (s.view === 'menu' && chosen.mode !== 'duel') { store.set('duelo-nivel', chosen.level); return online.create(chosen, myName()); }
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
    const { game, me, link } = s;
    const text = game.mode === 'coop' ? `Oleada ${game.round} de ${Sim.COOP.waves.length}.` : `Ronda ${game.round}. Vas ${game.score[me]} a ${game.score[1 - me]}.`;
    show('paused', { title: 'En pausa', text: link ? `${text} La partida también se detiene para ${link.mate}.` : text, play: 'Seguir jugando', leave: link ? 'Salir de la sala' : 'Terminar la partida' });
    screens.focusPlay();
    online.sync(true);
  }
  function finish() {
    const { game, me, link } = s;
    const coop = game.mode === 'coop', won = coop ? game.winner === 0 : game.winner === me, p = s.mine(), aim = p.shots ? Math.round(p.hits / p.shots * 100) : 0;
    const result = coop ? (won ? 'Superaron las cinco oleadas.' : `Llegaron a la oleada ${game.round} de ${Sim.COOP.waves.length}.`) : `Resultado: ${game.score[me]} a ${game.score[1 - me]}.`;
    endedAt = s.clock;
    show('over', {
      title: won ? '¡Victoria!' : 'Has caído', text: `${result} Acertaste el ${aim} % de tus disparos en ${Math.round(game.time)} segundos de combate.`,
      play: s.guest() ? `Espera a ${link.mate}` : 'Jugar otra vez', ready: !s.guest(), leave: link ? 'Salir de la sala' : 'Volver al menú',
    });
    effects.chime(won ? [523, 659, 784, 1047] : [392, 330, 262, 196], 0.15, 0.3);
  }

  function advance(dt) {
    const { fx } = s;
    input.edge(dt); spare += dt;
    while (spare >= STEP && s.running()) {
      spare -= STEP;
      const c = input.controls(), { game, link } = s;
      if (s.guest()) {
        if (Sim.canWalk(game, s.me)) Sim.walk(game, s.me, c, STEP);
        fx.cool -= STEP;
        if (c.fire) link.fired = true;
        if (c.fire && fx.cool <= 0 && game.phase === 'play' && s.mine().hp > 0) { fx.cool = Sim.PLAYER.cooldown; effects.myShot(); }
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
    share: online.share, closing: online.closing,
    tick(dt) {
      s.clock += dt;
      if (s.running()) advance(dt);
      online.tick(dt); effects.fade(dt);
    },
    // Margen para que un disparo tardío no se salte el resultado.
    confirm() { if (s.world && s.clock - endedAt > 1.2 && screens.canPlay()) start(); },
    // En línea no se detiene a la otra persona por cambiar de ventana; ocultar la página sí pausa.
    blur() { if (s.link) input.release(); else pause(); },
    look(yaw, pitch) { if (!s.waiting()) Sim.look(s.game, s.me, yaw, pitch); },
    // Se eligió otra arena u hora: el escenario del menú enseña lo elegido.
    preview() { if (s.view === 'menu' || s.view === 'over' && !s.link) load(solo()); },
    hashChanged() {
      const code = net.readCode(address.room());
      if (code && s.canPlayOnline && !s.link && ['menu', 'invited'].includes(s.view)) toInvited(code);
    },
    // Al republicar la página se recupera la partida en solitario, en pausa.
    restore(game) {
      if (!game?.players || game.mode !== 'duel' || game.phase === 'over') return;
      load({ map: 'coliseo', hour: 'atardecer', ...game }); screens.setLevel(game.level);
      s.view = 'playing'; pause();
    },
    snapshot: () => !s.link && (s.playing() || s.view === 'paused') ? { game: s.game } : {},
  };
}
