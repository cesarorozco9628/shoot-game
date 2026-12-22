// Une reglas (Sim), gráficos (World), controles (Input) y red (Net): pantallas, HUD y bucle principal.
import { Sim } from '../core/sim.js';
import { Maps } from '../content/maps.js';
import { Light } from '../content/light.js';
import { Weapon } from '../render/weapon.js';
import { World } from '../render/world.js';
import { Store } from '../platform/storage.js';
import { Sound } from '../platform/sound.js';
import { createInput } from '../platform/input.js';
import { Net } from '../platform/net.js';

{
  const $ = id => document.getElementById(id);
  const STEP = 1 / 120, SEND = 1 / 30, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const { tone, noise } = Sound;

  let world = null, game = Sim.create(), view = 'menu'; // menu | invited | lobby | playing | paused | over
  let me = 0;       // qué jugador soy: 0 en solitario o si creé la sala, 1 si entré en ella
  let link = null;  // partida en línea: { host, mode, level, code, mate, up, matePaused, ... }
  let invited = null, spare = 0, last = 0, clock = 0, endedAt = -9;
  const aim = { state: Weapon.rest(), yaw: 0, pitch: 0, fired: false }; // movimiento del arma
  const fx = { recoil: 0, shake: 0, hurt: 0, from: 0, fromYaw: 0, mark: 0, cheer: 0, walk: 0, fall: 0, flash: 0, cool: 0 };

  const playing = () => view === 'playing';
  const waiting = () => !!link && (!link.up || link.matePaused);
  const running = () => playing() && !waiting();
  const guest = () => !!link && !link.host;
  const mine = () => game.players[me];

  // ---------- Reacciones a lo que ocurre en la partida ----------
  const isMe = e => e.kind === 'player' && (e.by ?? e.target) === me;
  const isFriend = o => o.kind === 'player' && (o.by === me || game.mode !== 'pvp');
  function body(kind, i) {
    return kind === 'bot' ? world.bots[i] : i === me ? null : game.mode === 'pvp' ? world.rival : world.mate;
  }
  function myShot() { fx.recoil = 1; fx.flash = 0.06; aim.fired = true; tone({ from: 880, to: 190, time: 0.13 }); noise(0.07, 0.12, 3000); }
  const react = {
    shot(e) {
      if (isMe(e)) { if (!guest()) myShot(); return; } // el invitado ya lo oyó al pulsar
      const a = body(e.kind, e.by); if (a) a.flash = 0.1;
      const far = Sim.dist(e, mine()) * 0.003;
      if (isFriend(e)) tone({ from: 760, to: 170, time: 0.12, gain: Math.max(0.02, 0.09 - far) });
      else tone({ from: 420, to: 90, time: 0.2, type: 'sawtooth', gain: Math.max(0.03, 0.14 - far) });
    },
    wall(e) { world.sparks.burst(e.x, e.y, e.z, isFriend(e) ? '#8ff8ea' : '#ff8fa3', 8, 3); },
    hit(e) {
      if (e.kind === 'player' && e.target === me) {
        fx.hurt = 1; fx.shake = 1; fx.from = 1.1; fx.fromYaw = Math.atan2(e.dx, e.dz);
        tone({ from: 160, to: 45, time: 0.28, type: 'sawtooth', gain: 0.2 }); noise(0.2, 0.3, 700);
        return;
      }
      const struck = body(e.kind, e.target); if (struck) struck.hit = 1;
      world.sparks.burst(e.x, e.y, e.z, '#ffc65c', 16, 5); fx.cheer = Math.max(fx.cheer, 0.5);
      if (e.from === 'player' && e.by === me) { fx.mark = 0.14; tone({ from: 1300, to: 1700, time: 0.07, type: 'triangle', gain: 0.2 }); }
    },
    heal(e) { world.sparks.burst(e.x, 1, e.z, '#fff3dc', 24, 4); if (isMe(e)) chime([520, 660, 880]); },
    revive(e) { world.sparks.burst(e.x, 1, e.z, '#ffc65c', 30, 5); chime([440, 660, 880]); },
    death(e) {
      fx.cheer = 2.6; noise(0.9, 0.4, 900);
      if (e.kind === 'bot' || e.target !== me) for (const y of [0.7, 1.4, 2]) world.sparks.burst(e.x, y, e.z, ['#ffc65c', '#f0385a', '#fff3dc'][Math.floor(y)], e.kind === 'bot' ? 34 : 14, 8);
    },
    go() { tone({ from: 700, to: 720, time: 0.35, type: 'triangle', gain: 0.2 }); },
    over() { finish(); },
  };
  const chime = (notes, step = 0.08, time = 0.16) => notes.forEach((f, i) => tone({ from: f, to: f * 1.01, time, type: 'triangle', delay: i * step, gain: 0.17 }));
  const handle = events => { for (const e of events) react[e.type]?.(e); };

  // ---------- Pantallas ----------
  const picked = name => document.querySelector(`[name=${name}]:checked`).value;
  const MENU = {
    duel: ['Tú contra un robot gladiador. Cúbrete tras las columnas, esquiva sus disparos y gana tres rondas antes que él. El botiquín cura al primero que llegue.', 'Jugar'],
    coop: ['Tú y otra persona contra cinco oleadas de robots. Si uno cae, el otro lo reanima quedándose a su lado tres segundos.', 'Crear sala'],
    pvp: ['Tú contra otra persona. Gana quien consiga antes cinco rondas. El botiquín cura al primero que llegue.', 'Crear sala'],
  };
  const canPlayOnline = self === top;

  // Cambia de pantalla. leave es el texto del botón de salida; sin él, no se muestra.
  function show(next, { title, text, play, ready = true, leave = '' } = {}) {
    view = next; input.release();
    if (next !== 'playing') input.unlock();
    $('panel').hidden = next === 'playing'; $('hud').hidden = !['playing', 'paused', 'over'].includes(next);
    document.body.classList.toggle('playing', next === 'playing');
    if (next === 'playing') { document.activeElement?.blur(); return; }
    const online = next === 'menu' && picked('mode') !== 'duel';
    $('modes').hidden = next !== 'menu' || !canPlayOnline;
    $('levels').hidden = !(next === 'menu' && picked('mode') !== 'pvp' || next === 'over' && !link);
    $('place').hidden = !(next === 'menu' || next === 'over' && !link);
    $('online').hidden = !(online || next === 'invited'); $('join').hidden = !online;
    $('lobby').hidden = !(next === 'lobby' && link?.host && link.code && !link.up);
    $('title').textContent = title; $('text').textContent = text;
    $('play').hidden = !play; $('play').disabled = !ready; $('play').textContent = play || '';
    $('menu').hidden = !leave; $('menu').textContent = leave;
  }
  // Partida nueva en solitario con lo elegido en el menú; «al azar» y «automática» se deciden aquí.
  const fresh = () => Sim.create({ level: picked('level'), map: Maps.resolve($('arena').value), hour: Light.resolve($('hora').value) });
  function toMenu(text) {
    if (link) { link = null; Net.leave(); }
    me = 0; invited = null; game = fresh(); world.setArena(game.map, game.hour);
    if (location.hash.startsWith('#sala-')) history.replaceState(null, '', location.pathname + location.search);
    const [about, play] = MENU[picked('mode')];
    show('menu', { title: typeof text === 'string' ? 'Fin de la sala' : 'Duelo en la arena', text: typeof text === 'string' ? text : about, play });
  }
  function toInvited(code) {
    invited = code;
    show('invited', { title: 'Te han invitado', text: `Una persona te espera en la sala ${code} para jugar en la arena.`, play: 'Entrar en la sala', leave: 'Ir al menú' });
  }

  function start() {
    Sound.wake();
    if (view === 'paused') { input.lock(); show('playing'); sync(true); return; }
    if (view === 'invited') return joinRoom(invited);
    if (view === 'menu' && picked('mode') !== 'duel') return createRoom();
    if (link) return link.host && link.up ? newMatch() : undefined;
    game = fresh(); Store.set('duelo-nivel', game.level); world.setArena(game.map, game.hour); spare = 0;
    input.lock(); show('playing');
  }
  function pause() {
    if (!playing()) return;
    const text = game.mode === 'coop' ? `Oleada ${game.round} de ${Sim.COOP.waves.length}.` : `Ronda ${game.round}. Vas ${game.score[me]} a ${game.score[1 - me]}.`;
    show('paused', { title: 'En pausa', text: link ? `${text} La partida también se detiene para ${link.mate}.` : text, play: 'Seguir jugando', leave: link ? 'Salir de la sala' : 'Terminar la partida' });
    $('play').focus({ preventScroll: true });
    sync(true);
  }
  function finish() {
    const coop = game.mode === 'coop', won = coop ? game.winner === 0 : game.winner === me, p = mine(), aim = p.shots ? Math.round(p.hits / p.shots * 100) : 0;
    const result = coop ? (won ? 'Superaron las cinco oleadas.' : `Llegaron a la oleada ${game.round} de ${Sim.COOP.waves.length}.`) : `Resultado: ${game.score[me]} a ${game.score[1 - me]}.`;
    endedAt = clock;
    show('over', {
      title: won ? '¡Victoria!' : 'Has caído', text: `${result} Acertaste el ${aim} % de tus disparos en ${Math.round(game.time)} segundos de combate.`,
      play: guest() ? `Espera a ${link.mate}` : 'Jugar otra vez', ready: !guest(), leave: link ? 'Salir de la sala' : 'Volver al menú',
    });
    chime(won ? [523, 659, 784, 1047] : [392, 330, 262, 196], 0.15, 0.3);
  }

  // ---------- Partida en línea ----------
  // Quien crea la sala calcula la partida y envía su estado. El invitado mueve a su propio
  // jugador al instante y envía su posición, así que no nota el retraso al caminar o mirar.
  const myName = () => { const name = Net.cleanName($('name').value || 'Jugador'); Store.set('duelo-nombre', $('name').value.trim()); return name; };
  const lobbyText = { coop: 'Cooperativo', pvp: '1 contra 1' };

  function createRoom() {
    link = { host: true, mode: picked('mode'), level: picked('level'), map: $('arena').value, hour: $('hora').value, code: '', mate: '', up: false, matePaused: false, sent: 0, seen: 0, timer: 0, events: [], remote: {}, started: false };
    me = 0; Store.set('duelo-nivel', link.level);
    show('lobby', { title: 'Creando la sala…', text: 'Un momento.', leave: 'Cancelar' });
    Net.host(myName(), {
      room(code) {
        link.code = code; $('room').textContent = code; $('link').textContent = roomLink();
        $('share').textContent = canShare() ? 'Enviar invitación' : 'Copiar enlace';
        show('lobby', { title: 'Sala lista', text: `${lobbyText[link.mode]}. Envía el enlace o dicta este código. Deja esta pantalla abierta hasta que entre.`, leave: 'Cerrar la sala' });
      },
      up(mate) {
        const back = link.started;
        Object.assign(link, { mate, up: true, matePaused: false, seen: 0 });
        if (back) { sync(true); return; }
        chime([520, 780]);
        show('lobby', { title: `${mate} ya está aquí`, text: `${lobbyText[link.mode]}. Empieza cuando quieras.`, play: 'Empezar', leave: 'Cerrar la sala' });
      },
      data(m) {
        if (m.t !== 'yo' || !(m.n > link.seen)) return;
        link.seen = m.n; link.matePaused = !!m.paused;
        if (m.at !== stamp()) return; // aún no sabe que lo hemos recolocado
        Sim.place(game, 1, m);
        link.remote = { remote: true, fire: !!m.fire, assist: m.assist ? 1 : 0 };
      },
      down() {
        link.up = false; link.remote = { remote: true };
        if (!link.started) show('lobby', { title: 'Se cortó la conexión', text: `Esperando a que ${link.mate} vuelva a entrar.`, leave: 'Cerrar la sala' });
      },
      gone: closed,
    });
  }
  function joinRoom(code) {
    link = { host: false, code, mate: '', up: false, matePaused: false, sent: 0, seen: 0, timer: 0, fired: false };
    me = 1; Sound.wake(); history.replaceState(null, '', '#sala-' + code); // así, al recargar se puede volver
    show('lobby', { title: 'Conectando…', text: `Entrando en la sala ${code}.`, leave: 'Cancelar' });
    Net.join(code, myName(), {
      absent() { show('lobby', { title: 'Esperando la sala…', text: `La sala ${code} no responde. Quizá quien te invitó aún no volvió al juego: pídele que lo abra. Sigo intentando.`, leave: 'Cancelar' }); },
      up(mate) {
        const back = link.game !== undefined;
        Object.assign(link, { mate, up: true, matePaused: false, seen: 0 });
        if (back) { sync(true); return; }
        chime([520, 780]);
        show('lobby', { title: 'Estás dentro', text: `Esperando a que ${mate} empiece la partida.`, leave: 'Salir de la sala' });
      },
      data(m) {
        if (m.t !== 'partida') return;
        // Los sucesos se atienden siempre, pero solo cuenta el estado más reciente.
        if (m.n > link.seen) { link.seen = m.n; link.matePaused = !!m.paused; receive(m.game); }
        if (link?.game === m.game.id) handle(m.events);
      },
      down() { link.up = false; if (link.game === undefined) show('lobby', { title: 'Reconectando…', text: `Se cortó la conexión con ${link.mate}.`, leave: 'Salir de la sala' }); },
      gone: closed,
    });
  }
  function closed(reason) { link = null; toMenu(reason); }

  const stamp = () => `${game.id}/${game.epoch}`;
  function newMatch() {
    game = Sim.create({ mode: link.mode, level: link.level, map: Maps.resolve(link.map), hour: Light.resolve(link.hour), id: Date.now() });
    world.setArena(game.map, game.hour);
    link.started = true; link.events = []; link.remote = { remote: true }; spare = 0;
    input.lock(); show('playing'); sync(true);
  }
  function receive(next) {
    const fresh = link.game !== next.id, old = game, kept = !fresh && old.epoch === next.epoch ? old.players[1] : null;
    game = { ...next, events: [] };
    world.setArena(game.map, game.hour); // el anfitrión ya resolvió «al azar» y «automática»
    if (kept) for (const k of ['x', 'z', 'yaw', 'pitch', 'vel', 'side', 'turnHeld']) game.players[1][k] = kept[k];
    if (fresh) { link.game = next.id; spare = 0; if (next.phase !== 'over') show('playing'); else finish(); }
  }
  const round3 = (key, v) => typeof v === 'number' ? Math.round(v * 1000) / 1000 : v;
  // Envía mi parte: el estado de la partida si la dirijo, o mi jugador si soy el invitado.
  function sync(now) {
    if (!link?.up || (link.host ? !link.started : link.game === undefined)) return;
    if (!now && Net.busy()) return;
    link.sent++;
    const paused = view === 'paused';
    if (link.host) {
      const { events, ...state } = game;
      state.bots = state.bots.map(({ x, z, yaw, hp, vx, vz, charge }) => ({ x, z, yaw, hp, vx, vz, charge }));
      Net.send(JSON.parse(JSON.stringify({ t: 'partida', n: link.sent, paused, game: state, events: link.events }, round3)));
      link.events = [];
    } else {
      const { x, z, yaw, pitch, vel, side } = mine(), c = input.controls();
      Net.send(JSON.parse(JSON.stringify({ t: 'yo', n: link.sent, paused, at: stamp(), x, z, yaw, pitch, vel, side, fire: running() && (c.fire || link.fired), assist: c.assist }, round3)));
      link.fired = false;
    }
  }

  const roomLink = () => `${location.origin}${location.pathname}#sala-${link.code}`;
  const canShare = () => !!navigator.share && input.isTouch();
  $('share').addEventListener('click', async () => {
    const url = roomLink();
    try {
      if (canShare()) await navigator.share({ title: 'Duelo en la arena', text: `Entra a jugar conmigo. Sala ${link.code}`, url });
      else { await navigator.clipboard.writeText(url); $('share').textContent = 'Enlace copiado'; }
    } catch (err) { if (err.name !== 'AbortError') $('share').textContent = 'Copia el enlace de abajo'; }
  });
  $('join').addEventListener('submit', e => {
    e.preventDefault();
    const code = Net.readCode($('code').value);
    if (code) joinRoom(code); else { $('text').textContent = 'El código tiene cinco letras y números, como K7PXM. Revísalo.'; $('code').focus(); }
  });
  function readHash() {
    const code = location.hash.startsWith('#sala-') && Net.readCode(location.hash.slice(6));
    if (code && canPlayOnline && !link && ['menu', 'invited'].includes(view)) toInvited(code);
  }
  addEventListener('hashchange', readHash);
  // Si quien dirige la partida cierra la página, la sala desaparece. El invitado, en cambio, puede volver.
  addEventListener('pagehide', () => { if (link?.host) Net.leave(); });

  // ---------- Controles y ajustes ----------
  const input = createInput({
    playing, pause, toggleSound,
    look(yaw, pitch) { if (!waiting()) Sim.look(game, me, yaw, pitch); },
    aimOffset: () => Sim.aimOffset(game, me),
    // En línea no se detiene a la otra persona por cambiar de ventana; ocultar la página sí pausa.
    blur() { if (link) input.release(); else pause(); },
    // Margen para que un disparo tardío no se salte el resultado.
    confirm() { if (world && clock - endedAt > 1.2 && !$('play').hidden && !$('play').disabled) start(); },
  });
  function toggleSound() { Sound.toggle(); label(); }
  const full = document.documentElement;
  const installed = ['fullscreen', 'standalone'].some(d => matchMedia(`(display-mode: ${d})`).matches) || navigator.standalone === true;
  $('full').hidden = installed || !document.fullscreenEnabled || !full.requestFullscreen;
  $('full').addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else { await full.requestFullscreen(); await screen.orientation?.lock?.('landscape'); }
    } catch { /* el navegador puede no permitirlo */ }
  });

  // Instalación como aplicación: Android y PC avisan con un evento; en iPhone y iPad se hace desde Compartir.
  let installPrompt = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; $('install').hidden = false; });
  addEventListener('appinstalled', () => { $('install').hidden = true; });
  $('install').addEventListener('click', async () => {
    $('install').hidden = true;
    await installPrompt?.prompt(); installPrompt = null;
  });
  // Dentro de otra página (un iframe) no se puede instalar ni guardar para usar sin conexión.
  if (import.meta.env.PROD && self === top && isSecureContext && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(err => console.warn('Sin modo sin conexión:', err));
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    $('iosInstall').hidden = !ios || installed;
  }

  const label = () => { $('sound').textContent = Sound.isMuted() ? 'Sonido: no' : 'Sonido: sí'; };
  $('sound').addEventListener('click', toggleSound);
  $('pause').addEventListener('click', pause); $('play').addEventListener('click', start); $('menu').addEventListener('click', () => toMenu());
  document.querySelectorAll('[name=mode]').forEach(r => r.addEventListener('change', () => toMenu()));
  label();
  const saved = Store.get('duelo-nivel');
  if (Sim.LEVELS[saved]) $('level-' + saved).checked = true;
  // Arena y hora: se recuerdan, y el escenario del menú enseña lo elegido.
  for (const [id, key] of [['arena', 'duelo-arena'], ['hora', 'duelo-hora']]) {
    const value = Store.get(key);
    if ([...$(id).options].some(o => o.value === value)) $(id).value = value;
    $(id).addEventListener('change', () => {
      Store.set(key, $(id).value);
      if (view === 'menu' || view === 'over' && !link) { game = fresh(); world.setArena(game.map, game.hour); }
    });
  }
  $('name').value = Store.get('duelo-nombre') || '';

  // ---------- Dibujo ----------
  function resize() {
    const w = innerWidth, h = innerHeight, c = world.camera;
    world.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75)); world.renderer.setSize(w, h, false);
    c.aspect = w / h;
    c.fov = c.aspect > 1.25 ? 66 : Math.min(88, 2 * Math.atan(Math.tan(0.68) / c.aspect) * 180 / Math.PI);
    c.updateProjectionMatrix();
    world.gun.home = Math.min(0.3, 0.12 + c.aspect * 0.11);
  }

  // Mueve un personaje hacia su estado. Los que llegan por la red avanzan suavizados.
  function drawBody(a, e, dt, smooth) {
    a.group.visible = true;
    const k = smooth && Math.hypot(e.x - a.x, e.z - a.z) < 4 ? 1 - Math.exp(-dt * 16) : 1;
    a.x += (e.x - a.x) * k; a.z += (e.z - a.z) * k; a.yaw += Sim.wrap(e.yaw - a.yaw) * k;
    const down = e.hp <= 0, walking = running() && !down, local = 'vel' in e;
    // Avance y desplazamiento lateral respecto a donde mira.
    const ahead = !walking ? 0 : local ? e.vel : -e.vx * Math.sin(e.yaw) - e.vz * Math.cos(e.yaw), aside = !walking ? 0 : local ? e.side : e.vx * Math.cos(e.yaw) - e.vz * Math.sin(e.yaw);
    const speed = Math.hypot(ahead, aside), ease = 1 - Math.exp(-dt * 9), swing = Math.min(0.75, speed * 0.14), breath = calm ? 0 : Math.sin(clock * 2 + a.x);
    a.fall = down ? Math.min(1, a.fall + (running() ? dt * 1.5 : 0)) : 0;
    a.gone = down ? a.gone + (running() ? dt : 0) : 0;
    a.stride += speed * dt * 2.2 * (ahead < -0.5 ? -1 : 1); a.flash = Math.max(0, a.flash - dt); a.hit = Math.max(0, a.hit - dt * 5);
    a.lean += (ahead * 0.022 - a.lean) * ease; a.tilt += (aside * 0.022 - a.tilt) * ease;

    // Al caer, primero se le doblan las rodillas y luego se desploma.
    const kneel = Math.min(1, a.fall * 2), drop = Math.max(0, a.fall * 1.6 - 0.6) ** 2;
    a.group.position.set(a.x, -0.3 * kneel * (1 - drop) * a.group.scale.y, a.z); a.group.rotation.y = a.yaw; a.group.rotation.x = drop * 1.45;
    a.legs.forEach((l, i) => {
      const phase = Math.sin(a.stride + i * Math.PI), lift = Math.max(0, Math.cos(a.stride + i * Math.PI));
      l.rotation.x = phase * swing + 0.06 + kneel * 0.75 * (1 - drop); a.shins[i].rotation.x = -(0.1 + lift * swing * 1.3 + kneel * 1.5 * (1 - drop * 0.8));
    });
    const kick = Math.min(1, a.flash * 10);
    a.top.position.y = 0.95 - Math.abs(Math.sin(a.stride)) * swing * 0.06 + breath * 0.01;
    a.top.rotation.set(-a.lean - kneel * 0.25 + a.hit * 0.16, Math.sin(a.stride) * swing * 0.16, -a.tilt);
    a.head.rotation.set(a.lean * 0.8 + kneel * 0.4, -Math.sin(a.stride) * swing * 0.16 + (speed < 0.5 ? breath * 0.05 : 0), a.tilt * 0.6);
    a.arm.position.z = -0.08 + kick * 0.09; a.arm.rotation.x = a.lean + kick * 0.1 - kneel * 0.6;
    a.shield.rotation.x = Math.sin(a.stride) * swing * 0.18 + breath * 0.015;
    a.cape.rotation.x = -(0.05 + Math.max(0, ahead) * 0.075 + (calm ? 0 : Math.sin(clock * 5 + a.stride) * (0.02 + speed * 0.012)));
    a.muzzle.scale.setScalar(e.charge > 0 || a.flash > 0 ? 1.9 : 0.8);
  }

  function drawActors(dt) {
    const { bots, mate, rival, tag, kit, bolts, boltMat, gun } = world, p = mine(), cam = world.camera;
    for (const a of [...bots, mate, rival]) a.group.visible = false;
    tag.sprite.visible = false; cam.rotation.order = 'YXZ';
    kit.visible = game.kit.wait <= 0; kit.position.set(game.kit.x, 0.75 + (calm ? 0 : Math.sin(clock * 2.4) * 0.12), game.kit.z); kit.rotation.y = clock * (calm ? 0 : 1.1);

    if ($('hud').hidden) {
      // Fuera de la partida, la cámara presenta al rival a la luz del atardecer.
      const a = calm ? 0.5 : 0.5 + Math.sin(clock * 0.22) * 0.35, x = 8, z = -17, r = 5.2;
      drawBody(bots[0], { x, z, yaw: Math.PI + 0.45, hp: 100, vx: 0, vz: 0 }, dt);
      cam.position.set(x + Math.sin(a) * r, 1.35, z + Math.cos(a) * r); cam.lookAt(x, 1.55, z);
      if (innerWidth > 560) cam.rotateY(Math.atan(0.52 * cam.aspect * Math.tan(cam.fov * Math.PI / 360)));
      bolts.forEach(m => { m.visible = false; }); gun.group.visible = false;
      return;
    }

    game.bots.forEach((b, i) => {
      drawBody(bots[i], b, dt, guest());
      if (bots[i].gone > 2.2 && game.mode === 'coop') bots[i].group.visible = false; // despeja la arena
    });
    game.players.forEach((q, i) => {
      if (i === me) return;
      const a = body('player', i), pvp = game.mode === 'pvp';
      drawBody(a, q, dt, true);
      tag.set(link?.mate || '', pvp ? '#ff8fa3' : '#ffc65c');
      // Al rival solo se le ve el nombre si no hay un muro en medio; a la pareja, siempre.
      tag.sprite.material.depthTest = pvp; tag.sprite.visible = true;
      tag.sprite.position.set(a.x, q.hp > 0 ? 2.35 : 1.1, a.z);
      // De cerca no tapa la vista y de lejos sigue siendo legible.
      const near = Math.hypot(a.x - p.x, a.z - p.z), size = Math.min(1, near / 6) * Math.max(1, near / 14);
      tag.sprite.scale.set(2.4 * size, 0.45 * size, 1);
    });

    bolts.forEach((m, i) => {
      const o = game.bolts[i]; m.visible = !!o;
      if (!o) return;
      // Sale de la boca del arma y converge con la línea de tiro.
      const k = Math.max(0, 1 - o.age * 9), side = 0.35 * k, own = o.kind === 'player' && o.by === me;
      m.position.set(o.x - o.dz * side, o.y - (o.kind === 'player' ? 0.24 * k : 0), o.z + o.dx * side);
      m.material = isFriend(o) ? boltMat.friend : boltMat.foe;
      m.lookAt(m.position.x + o.dx, m.position.y + o.dy, m.position.z + o.dz); m.scale.set(1, 1, 5);
      if (own && o.age < 0.055) m.visible = false;
    });

    // En cooperativo se puede mirar alrededor mientras se espera la reanimación.
    const coop = game.mode === 'coop', dead = p.hp <= 0;
    fx.fall = dead ? Math.min(1, fx.fall + (running() ? dt * 1.8 : 0)) : 0;
    const fall = fx.fall ** 2, jolt = calm ? 0 : fx.shake * 0.02, pace = Math.hypot(p.vel, p.side);
    gun.group.visible = !dead;
    fx.walk += pace * dt * (running() ? 1.35 : 0);
    const bob = calm ? 0 : Math.sin(fx.walk) * 0.035 * Math.min(1, pace / 5);
    cam.position.set(p.x, Sim.EYE + bob - fall * (coop ? 0.95 : 1.2), p.z);
    cam.rotation.set(p.pitch * (coop ? 1 : 1 - fall) + (Math.random() - 0.5) * jolt, p.yaw + (Math.random() - 0.5) * jolt, fall * (coop ? 0.2 : 1.1));
    // El arma se retrasa al girar, se inclina de lado y da el culatazo con rebote.
    const d = Math.max(dt, 1e-3), turn = Math.atan2(Math.sin(p.yaw - aim.yaw), Math.cos(p.yaw - aim.yaw)) / d;
    Weapon.pose(aim.state, { fire: aim.fired, turn, pitchTurn: (p.pitch - aim.pitch) / d, side: p.side / Sim.PLAYER.side, calm }, dt);
    aim.yaw = p.yaw; aim.pitch = p.pitch; aim.fired = false;
    const w = Weapon.place(aim.state, gun.home, calm);
    gun.group.position.set(w.x + (calm ? 0 : Math.cos(fx.walk / 2) * 0.012), w.y + bob * 0.4, w.z);
    gun.group.rotation.set(w.rx, w.ry, w.rz);
    gun.show(1 - Math.max(0, guest() ? fx.cool : p.cool) / Sim.PLAYER.cooldown, fx.flash > 0, clock * 40);
  }

  const radar = $('radar').getContext('2d');
  function drawRadar() {
    const g = radar, p = mine(), k = 120 / Sim.ARENA;
    // Quien queda fuera del radar se marca en el borde.
    const dot = (e, fill, size) => {
      const far = Math.min(1, 140 / (Sim.dist(e, p) * k || 1));
      g.fillStyle = fill; g.beginPath(); g.arc((p.x + (e.x - p.x) * far) * k, (p.z + (e.z - p.z) * far) * k, size, 0, 7); g.fill();
    };
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 264, 264); g.translate(132, 132);
    g.fillStyle = '#0a2a33d9'; g.beginPath(); g.arc(0, 0, 130, 0, 7); g.fill();
    g.save(); g.beginPath(); g.arc(0, 0, 126, 0, 7); g.clip();
    g.scale(0.8, 0.8); g.rotate(p.yaw); g.translate(-p.x * k, -p.z * k);
    g.fillStyle = '#ffffff1c'; g.beginPath(); g.arc(0, 0, Sim.ARENA * k, 0, 7); g.fill();
    g.fillStyle = '#e5a070';
    const L = Sim.layout(game);
    for (const c of L.pillars) { g.beginPath(); g.arc(c.x * k, c.z * k, c.r * k, 0, 7); g.fill(); }
    for (const w of L.walls) g.fillRect((w.x - w.w / 2) * k, (w.z - w.d / 2) * k, w.w * k, w.d * k);
    if (game.kit.wait <= 0) { const x = game.kit.x * k, z = game.kit.z * k; g.fillStyle = '#fff3dc'; g.fillRect(x - 9, z - 3, 18, 6); g.fillRect(x - 3, z - 9, 6, 18); }
    for (const f of Sim.foes(game, me)) dot(f, '#f0385a', 11);
    if (game.mode === 'coop') { const q = game.players[1 - me]; dot(q, '#ffc65c', q.hp > 0 || calm ? 11 : 11 + Math.sin(clock * 8) * 5); }
    g.restore();
    g.fillStyle = '#4fe3d2'; g.beginPath(); g.moveTo(0, -14); g.lineTo(10, 11); g.lineTo(0, 5); g.lineTo(-10, 11); g.fill();
  }

  const put = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };
  function message() {
    if (!playing()) return '';
    if (link && !link.up) return `Reconectando con ${link.mate}…`;
    if (link?.matePaused) return `${link.mate} pausó`;
    const coop = game.mode === 'coop';
    if (game.phase === 'countdown') return game.t > 0.9 ? `${coop ? 'Oleada' : 'Ronda'} ${game.round}` : '¡Prepárate!';
    if (game.phase !== 'roundEnd') return '';
    if (coop) return game.winner === 0 ? '¡Oleada superada!' : 'Cayeron los dos';
    return game.winner === me ? '¡Ronda ganada!' : 'Ronda perdida';
  }
  const HINTS = {
    click: 'Haz clic para capturar el mouse.',
    libre: 'El cursor no se puede capturar aquí. Mueve el mouse para mirar y llévalo al borde para seguir girando.',
  };
  function drawHud() {
    if ($('hud').hidden) return;
    const p = mine(), coop = game.mode === 'coop', other = game.mode === 'duel' ? game.bots[0] : game.players[1 - me];
    $('hpMe').style.width = p.hp + '%'; $('hpOther').style.width = other.hp + '%';
    $('other').classList.toggle('mate', coop);
    put('nameOther', link ? link.mate : 'Máximo, el robot');
    put('score', coop ? `${game.round}/${Sim.COOP.waves.length}` : `${game.score[me]}–${game.score[1 - me]}`);
    const left = Sim.alive(game.bots).length;
    put('sub', coop ? (left === 1 ? 'Queda 1 robot' : `Quedan ${left} robots`) : '');
    $('aim').classList.toggle('hit', fx.mark > 0);
    $('hurt').style.opacity = Math.max(0, fx.hurt) * 0.85;
    $('from').style.opacity = Math.min(1, Math.max(0, fx.from)); $('from').style.transform = `rotate(${Sim.wrap(p.yaw - fx.fromYaw)}rad)`;
    put('msg', message());
    const down = coop && game.phase === 'play' && playing() ? [p, other].find(q => q.hp <= 0) : null;
    $('help').hidden = !down;
    if (down) {
      put('helpText', down === p ? `Has caído. ${link?.mate} puede reanimarte.` : Sim.dist(p, down) < Sim.COOP.reviveRange ? `Reanimando a ${link?.mate}…` : `${link?.mate} cayó. Acércate para reanimarlo.`);
      $('helpBar').style.width = down.revive / Sim.COOP.reviveTime * 100 + '%';
    }
    const hint = playing() ? HINTS[input.hint()] : '';
    $('hint').hidden = !hint; if (hint) put('hint', hint);
    drawRadar();
  }

  // ---------- Bucle principal ----------
  function advance(dt) {
    input.edge(dt); spare += dt;
    while (spare >= STEP && running()) {
      spare -= STEP;
      const c = input.controls();
      if (guest()) {
        if (Sim.canWalk(game, me)) Sim.walk(game, me, c, STEP);
        fx.cool -= STEP;
        if (c.fire) link.fired = true;
        if (c.fire && fx.cool <= 0 && game.phase === 'play' && mine().hp > 0) { fx.cool = Sim.PLAYER.cooldown; myShot(); }
      } else {
        Sim.step(game, [c, link?.remote], STEP);
        const events = game.events; game.events = [];
        if (link) link.events.push(...events);
        handle(events);
      }
    }
    // Entre dos envíos, el invitado hace avanzar los disparos por su cuenta.
    if (guest()) for (const o of game.bolts) { const d = o.speed * dt; o.x += o.dx * d; o.y += o.dy * d; o.z += o.dz * d; o.age += dt; }
  }
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now; clock += dt;
    if (running()) advance(dt);
    if (link) { link.timer += dt; if (link.timer >= SEND) { link.timer %= SEND; sync(); } }
    fx.recoil = Math.max(0, fx.recoil - dt * 8); fx.shake = Math.max(0, fx.shake - dt * 4); fx.hurt = Math.max(0, fx.hurt - dt * 2.2);
    fx.from -= dt; fx.mark -= dt; fx.flash -= dt; fx.cheer = Math.max(0, fx.cheer - dt);
    if (!calm) {
      world.fans.forEach((g, i) => { g.position.y = Math.abs(Math.sin(clock * (fx.cheer ? 9 : 2) + i * 2.1)) * (fx.cheer ? 0.45 : 0.06); });
      world.flags.forEach((f, i) => { f.rotation.y = Math.sin(clock * 1.6 + i) * 0.35 + 0.4; });
    }
    world.arena.update(clock, dt, game.bots.filter(b => b.hp > 0), calm);
    drawActors(dt); world.sparks.update(view === 'paused' ? 0 : dt); drawHud();
    world.renderer.render(world.scene, world.camera);
  }

  // Al republicar la página se recupera la partida en solitario, en pausa.
  function boot(data) {
    try {
      if (!World) throw new Error('three.js no cargó');
      world = World.build($('view'));
    } catch (err) {
      console.error(err);
      $('play').textContent = 'No disponible';
      $('text').textContent = 'No se pudo iniciar el 3D. Comprueba la conexión y que la aceleración gráfica (WebGL) esté activada, y recarga la página.';
      return;
    }
    resize(); addEventListener('resize', resize);
    toMenuOrInvite();
    if (data?.game?.players && data.game.mode === 'duel' && data.game.phase !== 'over') { game = { map: 'coliseo', hour: 'atardecer', ...data.game }; world.setArena(game.map, game.hour); $('level-' + game.level).checked = true; view = 'playing'; pause(); }
    requestAnimationFrame(frame);
  }
  function toMenuOrInvite() {
    const code = location.hash.startsWith('#sala-') && Net.readCode(location.hash.slice(6));
    if (code && canPlayOnline) toInvited(code); else toMenu();
  }
  // Solo en desarrollo: deja las piezas a mano en la consola y en las pruebas del navegador.
  if (import.meta.env.DEV) Object.assign(window, { Sim, World, Weapon, Maps, Light, Net, game: () => game, world: () => world });
  const hot = window.claude?.hot;
  hot?.snapshot?.(() => !link && (playing() || view === 'paused') ? { game } : {});
  if (hot?.ready) hot.ready(boot); else boot(hot?.data ?? {});
}
