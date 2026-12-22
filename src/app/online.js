// Partida en línea. Quien crea la sala calcula la partida y envía su estado. El invitado mueve a
// su propio jugador al instante y envía su posición, así que no nota el retraso al caminar o mirar.
import { Sim } from '../core/sim.js';
import { Modes } from '../core/modes/index.js';

const SEND = 1 / 30;
const OWN = ['x', 'z', 'yaw', 'pitch', 'vel', 'side', 'turnHeld']; // lo que el invitado decide sobre sí mismo
const round3 = (key, v) => typeof v === 'number' ? Math.round(v * 1000) / 1000 : v;
const compact = message => JSON.parse(JSON.stringify(message, round3));

// game: lo que la sesión hace por la partida en línea: { show, play, over, load, menu }
export function createOnline({ s, net, input, screens, address, effects, game }) {
  const line = more => ({ code: '', mate: '', up: false, matePaused: false, sent: 0, seen: 0, timer: 0, ...more });
  const stamp = () => `${s.game.id}/${s.game.epoch}`;
  const closed = reason => { s.link = null; game.menu(reason); };

  // Al conectar por primera vez se avisa; tras un corte, la partida sigue donde estaba.
  function connected(mate, back, screen) {
    Object.assign(s.link, { mate, up: true, matePaused: false, seen: 0 });
    if (back) { sync(true); return; }
    effects.chime([520, 780]);
    game.show('lobby', screen);
  }

  function create({ mode, level, map, hour }, name) {
    const link = s.link = line({ host: true, mode, level, map, hour, events: [], remote: {}, started: false });
    const { name: title } = Modes.get(mode);
    s.me = 0;
    game.show('lobby', { title: 'Creando la sala…', text: 'Un momento.', leave: 'Cancelar' });
    net.host(name, {
      room(code) {
        link.code = code; screens.room(code, address.roomLink(code), address.canShare(input.isTouch()) ? 'Enviar invitación' : 'Copiar enlace');
        game.show('lobby', { title: 'Sala lista', text: `${title}. Envía el enlace o dicta este código. Deja esta pantalla abierta hasta que entre.`, leave: 'Cerrar la sala' });
      },
      up(mate) { connected(mate, link.started, { title: `${mate} ya está aquí`, text: `${title}. Empieza cuando quieras.`, play: 'Empezar', leave: 'Cerrar la sala' }); },
      data(m) {
        if (m.t !== 'yo' || !(m.n > link.seen)) return;
        link.seen = m.n; link.matePaused = !!m.paused;
        if (m.at !== stamp()) return; // aún no sabe que lo hemos recolocado
        Sim.place(s.game, 1, m);
        link.remote = { remote: true, fire: !!m.fire, assist: m.assist ? 1 : 0 };
      },
      down() {
        link.up = false; link.remote = { remote: true };
        if (!link.started) game.show('lobby', { title: 'Se cortó la conexión', text: `Esperando a que ${link.mate} vuelva a entrar.`, leave: 'Cerrar la sala' });
      },
      gone: closed,
    });
  }

  function join(code, name) {
    const link = s.link = line({ host: false, code, fired: false });
    s.me = 1; address.enterRoom(code); // así, al recargar se puede volver
    game.show('lobby', { title: 'Conectando…', text: `Entrando en la sala ${code}.`, leave: 'Cancelar' });
    net.join(code, name, {
      absent() { game.show('lobby', { title: 'Esperando la sala…', text: `La sala ${code} no responde. Quizá quien te invitó aún no volvió al juego: pídele que lo abra. Sigo intentando.`, leave: 'Cancelar' }); },
      up(mate) { connected(mate, link.game !== undefined, { title: 'Estás dentro', text: `Esperando a que ${mate} empiece la partida.`, leave: 'Salir de la sala' }); },
      data(m) {
        if (m.t !== 'partida') return;
        // Los sucesos se atienden siempre, pero solo cuenta el estado más reciente.
        if (m.n > link.seen) { link.seen = m.n; link.matePaused = !!m.paused; receive(m.game); }
        if (link.game === m.game.id) effects.handle(m.events);
      },
      down() { link.up = false; if (link.game === undefined) game.show('lobby', { title: 'Reconectando…', text: `Se cortó la conexión con ${link.mate}.`, leave: 'Salir de la sala' }); },
      gone: closed,
    });
  }

  function receive(next) {
    const { link } = s, fresh = link.game !== next.id, old = s.game, kept = !fresh && old.epoch === next.epoch ? old.players[1] : null;
    game.load({ ...next, events: [] }, fresh); // el anfitrión ya resolvió «al azar» y «automática»
    if (kept) for (const k of OWN) s.game.players[1][k] = kept[k];
    if (fresh) { link.game = next.id; if (next.phase !== 'over') game.play(); else game.over(); }
  }

  // Envía mi parte: el estado de la partida si la dirijo, o mi jugador si soy el invitado.
  function sync(now) {
    const { link } = s;
    if (!link?.up || (link.host ? !link.started : link.game === undefined)) return;
    if (!now && net.busy()) return;
    link.sent++;
    const paused = s.view === 'paused';
    if (link.host) {
      const { events, ...state } = s.game;
      state.bots = state.bots.map(({ x, z, yaw, hp, vx, vz, charge }) => ({ x, z, yaw, hp, vx, vz, charge }));
      net.send(compact({ t: 'partida', n: link.sent, paused, game: state, events: link.events }));
      link.events = [];
    } else {
      const { x, z, yaw, pitch, vel, side } = s.mine(), c = input.controls();
      net.send(compact({ t: 'yo', n: link.sent, paused, at: stamp(), x, z, yaw, pitch, vel, side, fire: s.running() && (c.fire || link.fired), assist: c.assist }));
      link.fired = false;
    }
  }

  return {
    create, join, sync,
    begin() { Object.assign(s.link, { started: true, events: [], remote: { remote: true } }); },
    tick(dt) {
      const { link } = s;
      if (!link) return;
      link.timer += dt;
      if (link.timer >= SEND) { link.timer %= SEND; sync(); }
    },
    leave() { if (s.link) { s.link = null; net.leave(); } },
    // Si quien dirige la partida cierra la página, la sala desaparece. El invitado, en cambio, puede volver.
    closing() { if (s.link?.host) net.leave(); },
    async share() {
      const { code } = s.link, url = address.roomLink(code);
      try {
        const how = await address.share({ title: 'Duelo en la arena', text: `Entra a jugar conmigo. Sala ${code}`, url }, input.isTouch());
        if (how === 'copied') screens.shareText('Enlace copiado');
      } catch (err) { if (err.name !== 'AbortError') screens.shareText('Copia el enlace de abajo'); }
    },
  };
}
