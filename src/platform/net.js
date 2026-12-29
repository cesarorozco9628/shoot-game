// Conexión directa entre dos dispositivos (WebRTC, con PeerJS para ponerlos en contacto).
// No conoce las reglas del juego: solo salas, mensajes y reconexión.
//
// on: { room(código), absent(), up(nombre), data(mensaje), down(), gone(motivo), voice(stream o null) }
//   absent avisa al invitado de que la sala no responde todavía; se sigue intentando.
//   up se repite tras cada reconexión; gone es definitivo.
//   voice entrega la voz del otro, o null cuando deja de llegar.
export const Net = (() => {
  const LIBRARY = { src: 'https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.4/peerjs.min.js', integrity: 'sha384-nlUQ8ZqCbvStErob+biJNzSgltf6urV3VGqhfIfzhmg9RXmpeRm76ELw0pYnKlTR' };
  const PREFIX = 'duelo-arena-', VERSION = 3, LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', CODE = new RegExp(`^[${LETTERS}]{5}$`);
  const SILENCE = 7000, RETRY = 3000, SLOW_RETRY = 9000, GIVE_UP = 90000, FIRST_TRY = 30000, VOICE_RETRY = 8000;
  let session = 0, peer = null, conn = null, state = null, timer = 0;
  let mic = null, calling = null, called = null; // mi micrófono, la llamada que lo lleva y la que trae la voz del otro

  const newCode = () => Array.from(crypto.getRandomValues(new Uint32Array(5)), n => LETTERS[n % LETTERS.length]).join('');
  const readCode = text => { const code = String(text).toUpperCase().replace(/[^A-Z0-9]/g, ''); return CODE.test(code) ? code : null; };
  const cleanName = name => String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 12) || 'Invitado';

  // Identifica a esta pestaña para poder volver a la misma sala tras un corte o una recarga.
  function token() {
    let t = null;
    try { t = sessionStorage.getItem('duelo-token'); } catch { /* sin almacenamiento */ }
    if (!t) { t = newCode() + newCode() + newCode(); try { sessionStorage.setItem('duelo-token', t); } catch { /* vale para esta visita */ } }
    return t;
  }

  let library = null;
  function load() {
    if (window.Peer) return Promise.resolve();
    library = library || new Promise((resolve, reject) => {
      const s = document.createElement('script');
      Object.assign(s, { src: LIBRARY.src, integrity: LIBRARY.integrity, crossOrigin: 'anonymous', onload: resolve });
      s.onerror = () => { library = null; s.remove(); reject(new Error('sin librería')); };
      document.head.append(s);
    });
    return library;
  }

  const raw = (c, message) => { try { if (c?.open) c.send(JSON.stringify(message)); } catch { /* el corte se detecta por silencio */ } };

  // ---------- Voz: una llamada por sentido, así se puede escuchar sin compartir el micrófono ----------
  // La hace el latido, cuando el otro ya aceptó la conexión, y la repite si no llega a conectar.
  function keepCalling(now) {
    if (!mic || calling && (calling.live || now - calling.at < VOICE_RETRY)) return;
    dropCalling();
    if (!peer || peer.destroyed || peer.disconnected) return;
    let c;
    try { c = peer.call(conn.peer, mic); } catch { /* sin voz, pero la partida sigue */ }
    if (!c) return;
    const mine = calling = { c, at: now, live: false };
    c.on('iceStateChanged', ice => { if (ice === 'connected' || ice === 'completed') mine.live = true; });
    c.on('close', () => { if (calling === mine) calling = null; });
    c.on('error', () => { if (calling === mine) dropCalling(); });
  }
  function dropCalling() { const old = calling; calling = null; old?.c.close(); }
  function dropCalled() { const old = called; called = null; if (old) { old.close(); state?.on.voice(null); } }
  function pickUp(c) {
    if (!state?.up || c.peer !== conn.peer) return c.close();
    dropCalled();
    called = c;
    c.on('stream', stream => { if (called === c) state.on.voice(stream); });
    c.on('close', () => { if (called === c) dropCalled(); });
    c.on('error', () => { if (called === c) dropCalled(); });
    c.answer();
  }

  function end(reason) {
    if (!state) return;
    const { on } = state;
    stop();
    on.gone(reason);
  }
  function stop() {
    dropCalling(); dropCalled(); mic = null;
    session++; clearInterval(timer); state = null; conn = null;
    const old = peer; peer = null;
    setTimeout(() => old?.destroy(), 400); // da tiempo a enviar la despedida
  }

  function lost() {
    if (!state?.up) return;
    dropCalling(); dropCalled();
    state.up = false; state.since = Date.now(); state.tried = 0;
    const old = conn; conn = null; old?.close();
    state.on.down();
  }
  function begin(role, code, name, on) {
    stop();
    state = { role, code, name: cleanName(name), on, up: false, ever: false, mate: null, heard: 0, since: Date.now(), born: Date.now(), tried: Date.now() };
    const mine = session;
    timer = setInterval(() => {
      if (mine !== session) return;
      const now = Date.now();
      if (state.up) {
        raw(conn, { t: 'latido' });
        if (now - state.heard > SILENCE) lost(); else keepCalling(now);
      } else if (role === 'guest') {
        if (!state.ever && now - state.since > FIRST_TRY) end('No se pudo conectar. Algunas redes bloquean la conexión directa: prueben los dos con la misma wifi.');
        else if (state.ever && now - state.since > GIVE_UP) end('No se pudo recuperar la conexión.');
        else if (now - state.tried > (state.ever ? RETRY : SLOW_RETRY)) { state.tried = now; dial(); }
      }
      if (state && peer?.disconnected && !peer.destroyed) { try { peer.reconnect(); } catch { /* se reintenta al siguiente latido */ } }
    }, 1000);
    return mine;
  }

  // Escucha una conexión y descarta lo que llegue de una anterior.
  function listen(c, first) {
    c.on('data', text => {
      let m;
      try { m = JSON.parse(text); } catch { return; }
      if (!state || !m || typeof m !== 'object') return;
      if (c !== conn) return first(m);
      state.heard = Date.now();
      if (m.t === 'adios') end(`${state.mate} salió de la sala.`);
      else if (m.t !== 'latido') state.on.data(m);
    });
    c.on('close', () => { if (c === conn) lost(); });
    c.on('error', () => { if (c === conn) lost(); });
  }
  function adopt(c, name) {
    dropCalling(); dropCalled(); // quien recarga la página vuelve sin pasar por un corte
    conn = c; state.mate = cleanName(name); state.up = state.ever = true; state.heard = Date.now();
    state.on.up(state.mate);
  }

  function dial() {
    if (!peer || peer.destroyed || peer.disconnected) return;
    const mine = session, c = peer.connect(PREFIX + state.code, { serialization: 'raw', reliable: false });
    if (!c) return;
    c.on('open', () => { if (mine === session && !state.up) raw(c, { t: 'hola', v: VERSION, token: token(), name: state.name }); else c.close(); });
    listen(c, m => {
      if (mine !== session || state.up) return;
      if (m.t === 'pasa') adopt(c, m.name);
      else if (m.t === 'no') end(m.why === 'version' ? 'Tienen versiones distintas del juego. Recarguen la página los dos.' : 'La sala ya está completa.');
    });
  }

  function answer(c) {
    const mine = session;
    listen(c, m => {
      if (mine !== session || m.t !== 'hola') return;
      const refuse = why => { raw(c, { t: 'no', why }); setTimeout(() => c.close(), 500); };
      if (m.v !== VERSION) return refuse('version');
      if (state.token && state.token !== m.token) return refuse('llena');
      const old = conn; conn = null; old?.close();
      state.token = m.token;
      raw(c, { t: 'pasa', name: state.name });
      adopt(c, m.name);
    });
  }

  async function open(role, code, name, on) {
    const mine = begin(role, code, name, on);
    try { await load(); } catch { if (mine === session) end('Sin conexión a internet. Para jugar con otra persona hace falta.'); return; }
    if (mine !== session) return;
    const p = peer = role === 'host' ? new window.Peer(PREFIX + code) : new window.Peer();
    p.on('open', () => {
      if (mine !== session) return;
      if (role === 'guest') { if (!state.up) dial(); } else if (!state.shown) { state.shown = true; on.room(code); }
    });
    p.on('call', c => { if (mine === session) pickUp(c); else c.close(); });
    if (role === 'host') p.on('connection', c => { if (mine === session) answer(c); });
    p.on('error', err => {
      if (mine !== session || state.up || state.ever) return; // con la partida en marcha ya no hace falta el intermediario
      if (err.type === 'unavailable-id' && !state.shown) open('host', newCode(), name, on);
      else if (err.type === 'peer-unavailable') {
        // Quien creó la sala puede estar en otra aplicación, enviando la invitación.
        if (Date.now() - state.born > GIVE_UP) return end('Esa sala no existe o ya se cerró. Revisa el código.');
        state.since = Date.now(); state.tried = Math.min(state.tried, Date.now() - SLOW_RETRY + RETRY);
        on.absent();
      }
      else if (err.type === 'browser-incompatible') end('Este navegador no permite conexiones directas.');
      else if (!state.shown) end('No se pudo contactar con el servicio de salas. Inténtalo otra vez.');
    });
  }

  // Al volver de otra aplicación, el teléfono puede haber cortado el contacto sin avisar.
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (state?.shown && !state.up && Date.now() - hiddenAt > 3000 && peer && !peer.disconnected) peer.disconnect(); // el latido lo reconecta
  });

  return {
    readCode, cleanName,
    host: (name, on) => open('host', newCode(), name, on),
    join: (code, name, on) => open('guest', code, name, on),
    send: message => raw(conn, message),
    // Con la red saturada conviene saltarse envíos en vez de acumular retraso.
    busy: () => (conn?.dataChannel?.bufferedAmount || 0) > 40000,
    // El micrófono que oye el otro. Se conserva tras un corte y se olvida al salir de la sala.
    call(stream) { dropCalling(); mic = stream; },
    hangup() { mic = null; dropCalling(); },
    leave() { raw(conn, { t: 'adios' }); if (state) stop(); },
  };
})();
