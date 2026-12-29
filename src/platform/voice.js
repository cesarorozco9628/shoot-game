// Chat de voz: el micrófono propio, cuándo está abierto y lo que se oye del otro.
// No sabe cómo viaja la voz: call(stream) y hangup() la ponen en la conexión y la quitan.
const AUDIO = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
const REASONS = { NotAllowedError: 'denied', NotFoundError: 'missing' };
const GESTURES = ['pointerdown', 'pointerup', 'click', 'keydown']; // con el dedo, el permiso para sonar llega al levantarlo
const LOUD = 0.02, TAIL = 300; // nivel que cuenta como voz y ms que sigue encendido el indicador

// context() → AudioContext o null. changed() avisa de que state() cambió.
export function createVoice({ call, hangup, context, store, media, player, changed, gestures = globalThis }) {
  const saved = store.get('duelo-voz-volumen'), kept = saved ? Number(saved) : 100;
  let mic = 'off', reason = '', stream = null, request = 0; // mic: off | asking | ready
  let held = false, toggled = false, // el toque abre el micrófono o, si está siempre abierto, lo silencia
     hidden = false, always = store.get('duelo-voz-abierta') === '1';
  let volume = kept >= 0 && kept <= 100 ? kept : 100;
  let heard = null, source = null, analyser = null, samples = null, loudAt = -Infinity;

  const isOpen = () => mic === 'ready' && !hidden && (held || toggled !== always);
  // Única puerta de salida de la voz: la pista solo está encendida cuando el micrófono está abierto.
  function apply() {
    const open = isOpen();
    stream?.getAudioTracks().forEach(t => { t.enabled = open; });
    changed();
  }
  const free = s => s.getTracks().forEach(t => t.stop());

  async function enable() {
    if (mic !== 'off') return;
    if (!media?.getUserMedia) { reason = 'unsupported'; changed(); return; }
    const mine = ++request;
    mic = 'asking'; reason = ''; changed();
    let got;
    try { got = await media.getUserMedia({ audio: AUDIO }); } catch (err) {
      if (mine === request) { mic = 'off'; reason = REASONS[err.name] || 'busy'; changed(); }
      return;
    }
    if (mine !== request) return free(got); // salió de la sala antes de contestar
    stream = got; mic = 'ready';
    got.getAudioTracks().forEach(t => t.addEventListener('ended', () => { if (stream === got) disable('lost'); }));
    apply();
    context()?.resume?.().catch(() => {}); // iOS puede detener los efectos al abrir el micrófono
    call(got);
  }
  function disable(why = '') {
    const old = stream;
    request++; stream = null; mic = 'off'; reason = why; held = toggled = false;
    if (old) { free(old); hangup(); }
    changed();
  }

  function setVolume(value) {
    volume = value; player.volume = value / 100; player.muted = value === 0; // iOS ignora volume, pero no muted
    store.set('duelo-voz-volumen', String(value));
  }
  player.volume = volume / 100; player.muted = volume === 0;

  // El navegador puede exigir un toque antes de dejar sonar algo.
  const unblock = () => { GESTURES.forEach(g => gestures.removeEventListener(g, unblock)); play(); };
  function play() {
    if (!heard) return;
    player.play().catch(() => GESTURES.forEach(g => gestures.addEventListener(g, unblock)));
  }
  function hear(next) {
    source?.disconnect(); source = null; loudAt = -Infinity;
    heard = next; player.srcObject = next;
    if (next) play(); else player.pause();
  }
  // El analizador no va a los altavoces: el sonido sale solo por player.
  function level() {
    const audio = context();
    if (!heard || !audio) return 0;
    if (!source) {
      if (!analyser) { analyser = audio.createAnalyser(); analyser.fftSize = 1024; samples = new Float32Array(1024); }
      source = audio.createMediaStreamSource(heard); source.connect(analyser);
    }
    analyser.getFloatTimeDomainData(samples);
    return Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length);
  }

  return {
    state: () => ({ mic, reason, open: isOpen(), always, volume }),
    enable, disable: () => disable(), setVolume, hear,
    // Sin micrófono listo no cuentan: así, al dar permiso, nunca se abre por una tecla anterior.
    hold(on) { const next = on && mic === 'ready'; if (next !== held) { held = next; apply(); } },
    toggle() { if (mic === 'ready') { toggled = !toggled; apply(); } },
    setAlways(on) { always = on; toggled = false; store.set('duelo-voz-abierta', on ? '1' : '0'); apply(); },
    // Fuera de la página nunca se envía voz. Al volver solo se reabre si está siempre abierto.
    hide(on) { if (on === hidden) return; hidden = on; if (on) { held = false; toggled &&= always; } apply(); },
    close() { disable(); hear(null); },
    mateTalking() {
      const now = Date.now();
      try { if (level() > LOUD) loudAt = now; } catch { /* sin indicador, pero se sigue oyendo */ }
      return now - loudAt < TAIL;
    },
  };
}
