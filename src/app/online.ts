// Partida en línea. Quien crea la sala calcula la partida y envía su estado. El invitado mueve a
// su propio jugador al instante y envía su posición, así que no nota el retraso al caminar o mirar.
import { Sim } from '../core/sim.ts';
import { Modes } from '../core/modes/index.ts';
import type { GuestMessage, HostMessage, Message, WireGame } from '../core/messages.ts';
import type { Game, GameEvent, Input, Level } from '../core/types.ts';
import type { GuestLink, HostLink, State } from './state.ts';

const SEND = 1 / 30;
const OWN = ['x', 'z', 'yaw', 'pitch', 'vel', 'side', 'turnHeld', 'weapon', 'aim'] as const; // lo que el invitado decide sobre sí mismo
const round3 = (_key: string, v: unknown) => typeof v === 'number' ? Math.round(v * 1000) / 1000 : v;
const compact = <T extends Message>(message: T): T => JSON.parse(JSON.stringify(message, round3));

interface Screen { title: string; text: string; play?: string; leave?: string }
export interface Choices { mode: string; level: Level; map: string; hour: string }

// Lo que la partida en línea pide a las demás partes.
interface Handlers { room?(code: string): void; absent?(): void; up(mate: string): void; data(m: Message): void; down(): void; gone(reason: string): void; voice(stream: unknown): void }
interface Parts {
  s: State;
  net: { host(name: string, on: Handlers): void; join(code: string, name: string, on: Handlers): void; send(m: Message): void; busy(): boolean; leave(): void };
  input: { controls(): Input; isTouch(): boolean };
  screens: { room(code: string, link: string, share: string): void; shareText(text: string): void };
  address: { roomLink(code: string): string; enterRoom(code: string): void; canShare(touch: boolean): boolean; share(what: { title: string; text: string; url: string }, touch: boolean): Promise<string | void> };
  voice: { hear(stream: unknown): void }; // el sonido que llega del otro; aquí solo se entrega
  effects: { chime(notes: number[]): void; handle(events: GameEvent[]): void };
  // Lo que la sesión hace por la partida en línea.
  game: { show(view: 'lobby', screen: Screen): void; play(): void; over(): void; load(game: Game, fresh: boolean): void; menu(reason: string): void };
}

export function createOnline({ s, net, input, screens, address, voice, effects, game }: Parts) {
  const line = () => ({ code: '', mate: '', up: false, matePaused: false, sent: 0, seen: 0, timer: 0 });
  const stamp = () => `${s.game.id}/${s.game.epoch}`;
  const closed = (reason: string) => { s.link = null; game.menu(reason); };

  // Al conectar por primera vez se avisa; tras un corte, la partida sigue donde estaba.
  function connected(link: HostLink | GuestLink, mate: string, back: boolean, screen: Screen) {
    Object.assign(link, { mate, up: true, matePaused: false, seen: 0 });
    if (back) { sync(true); return; }
    effects.chime([520, 780]);
    game.show('lobby', screen);
  }

  function create({ mode, level, map, hour }: Choices, name: string) {
    const link: HostLink = { ...line(), host: true, mode, level, map, hour, events: [], remote: {}, started: false };
    s.link = link;
    const { name: title } = Modes.get(mode);
    s.me = 0;
    game.show('lobby', { title: 'Creando la sala…', text: 'Un momento.', leave: 'Cancelar' });
    net.host(name, {
      room(code) {
        link.code = code; screens.room(code, address.roomLink(code), address.canShare(input.isTouch()) ? 'Enviar invitación' : 'Copiar enlace');
        game.show('lobby', { title: 'Sala lista', text: `${title}. Envía el enlace o dicta este código. Deja esta pantalla abierta hasta que entre.`, leave: 'Cerrar la sala' });
      },
      up(mate) { connected(link, mate, link.started, { title: `${mate} ya está aquí`, text: `${title}. Empieza cuando quieras.`, play: 'Empezar', leave: 'Cerrar la sala' }); },
      data(m) {
        if (m.t !== 'yo' || !(m.n > link.seen)) return;
        link.seen = m.n; link.matePaused = !!m.paused;
        if (m.at !== stamp()) return; // aún no sabe que lo hemos recolocado
        Sim.place(s.game, 1, m);
        link.remote = { remote: true, fire: !!m.fire, assist: m.assist ? 1 : 0, weapon: m.weapon, aim: m.aim };
      },
      down() {
        link.up = false; link.remote = { remote: true };
        if (!link.started) game.show('lobby', { title: 'Se cortó la conexión', text: `Esperando a que ${link.mate} vuelva a entrar.`, leave: 'Cerrar la sala' });
      },
      gone: closed,
      voice: voice.hear,
    });
  }

  function join(code: string, name: string) {
    const link: GuestLink = { ...line(), host: false, code, fired: false };
    s.link = link;
    s.me = 1; address.enterRoom(code); // así, al recargar se puede volver
    game.show('lobby', { title: 'Conectando…', text: `Entrando en la sala ${code}.`, leave: 'Cancelar' });
    net.join(code, name, {
      absent() { game.show('lobby', { title: 'Esperando la sala…', text: `La sala ${code} no responde. Quizá quien te invitó aún no volvió al juego: pídele que lo abra. Sigo intentando.`, leave: 'Cancelar' }); },
      up(mate) { connected(link, mate, link.game !== undefined, { title: 'Estás dentro', text: `Esperando a que ${mate} empiece la partida.`, leave: 'Salir de la sala' }); },
      data(m) {
        if (m.t !== 'partida') return;
        // Los sucesos se atienden siempre, pero solo cuenta el estado más reciente.
        if (m.n > link.seen) { link.seen = m.n; link.matePaused = !!m.paused; receive(link, m.game); }
        if (link.game === m.game.id) effects.handle(m.events);
      },
      down() { link.up = false; if (link.game === undefined) game.show('lobby', { title: 'Reconectando…', text: `Se cortó la conexión con ${link.mate}.`, leave: 'Salir de la sala' }); },
      gone: closed,
      voice: voice.hear,
    });
  }

  function receive(link: GuestLink, next: WireGame) {
    const fresh = link.game !== next.id, old = s.game, kept = !fresh && old.epoch === next.epoch ? old.players[1] : null;
    // El invitado nunca calcula a los robots, así que le basta con lo visible.
    game.load({ ...next, events: [] } as unknown as Game, fresh); // el anfitrión ya resolvió «al azar» y «automática»
    if (kept) Object.assign(s.game.players[1], Object.fromEntries(OWN.map(k => [k, kept[k]])));
    if (fresh) { link.game = next.id; if (next.phase !== 'over') game.play(); else game.over(); }
  }

  // Envía mi parte: el estado de la partida si la dirijo, o mi jugador si soy el invitado.
  function sync(now = false) {
    const { link } = s;
    if (!link?.up || (link.host ? !link.started : link.game === undefined)) return;
    if (!now && net.busy()) return;
    link.sent++;
    const paused = s.view === 'paused';
    if (link.host) {
      const { events, ...state } = s.game;
      const wire: WireGame = { ...state, bots: state.bots.map(({ x, z, yaw, hp, vx, vz, charge }) => ({ x, z, yaw, hp, vx, vz, charge })) };
      net.send(compact<HostMessage>({ t: 'partida', n: link.sent, paused, game: wire, events: link.events }));
      link.events = [];
    } else {
      const { x, z, yaw, pitch, vel, side } = s.mine(), c = input.controls();
      net.send(compact<GuestMessage>({ t: 'yo', n: link.sent, paused, at: stamp(), x, z, yaw, pitch, vel, side, fire: s.running() && (!!c.fire || link.fired), assist: c.assist, weapon: s.weapon, aim: c.aim === true }));
      link.fired = false;
    }
  }

  return {
    create, join, sync,
    begin() { if (s.link) Object.assign(s.link, { started: true, events: [], remote: { remote: true } }); },
    tick(dt: number) {
      const { link } = s;
      if (!link) return;
      link.timer += dt;
      if (link.timer >= SEND) { link.timer %= SEND; sync(); }
    },
    leave() { if (s.link) { s.link = null; net.leave(); } },
    // Si quien dirige la partida cierra la página, la sala desaparece. El invitado, en cambio, puede volver.
    closing() { if (s.link?.host) net.leave(); },
    async share() {
      if (!s.link) return;
      const { code } = s.link, url = address.roomLink(code);
      try {
        const how = await address.share({ title: 'Duelo en la arena', text: `Entra a jugar conmigo. Sala ${code}`, url }, input.isTouch());
        if (how === 'copied') screens.shareText('Enlace copiado');
      } catch (err) { if ((err as Error).name !== 'AbortError') screens.shareText('Copia el enlace de abajo'); }
    },
  };
}
