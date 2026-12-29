// El micrófono, el altavoz y el contexto de audio son de mentira.
import { afterEach, beforeEach, test, vi } from 'vitest';
import assert from 'node:assert';
import { createVoice } from './voice.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const refusal = name => Object.assign(new Error(name), { name });
function setup({ saved = {}, media, play } = {}) {
  const calls = [], tracks = [], gestures = new EventTarget(), sound = { level: 0 };
  const track = () => {
    const t = Object.assign(new EventTarget(), { enabled: true, stopped: 0, stop() { this.stopped++; } });
    tracks.push(t); return t;
  };
  const stream = () => { const t = track(); return { getAudioTracks: () => [t], getTracks: () => [t] }; };
  const ears = { srcObject: null, volume: 1, muted: false, plays: 0, async play() { this.plays++; if (play) return play(); }, pause() {} };
  const context = { createAnalyser: () => ({ fftSize: 0, getFloatTimeDomainData: d => d.fill(sound.level) }), createMediaStreamSource() { if (sound.broken) throw new Error('sin medidor'); return { connect() {}, disconnect() {} }; } };
  const devices = media === undefined ? { asked: [], async getUserMedia(what) { this.asked.push(what); return stream(); } } : media;
  let told = 0;
  const voice = createVoice({
    call: s => calls.push(['call', s]), hangup: () => calls.push(['hangup']), context: () => context,
    store: { get: k => saved[k] ?? null, set(k, v) { saved[k] = v; } }, media: devices, player: ears, gestures, changed: () => told++,
  });
  return { voice, calls, tracks, stream, ears, devices, saved, sound, gestures, told: () => told, hangups: () => calls.filter(c => c[0] === 'hangup').length };
}

test('el micrófono empieza cerrado y V lo abre solo mientras se mantiene', async () => {
  const { voice, tracks, calls, devices } = setup(); assert.equal(voice.state().mic, 'off');
  await voice.enable();
  assert.equal(voice.state().mic, 'ready'); assert.equal(tracks[0].enabled, false); assert.equal(calls.length, 1); assert.equal(calls[0][0], 'call');
  assert.deepEqual(devices.asked, [{ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }]);
  voice.hold(true); assert.equal(tracks[0].enabled, true); assert(voice.state().open);
  voice.hold(false); assert.equal(tracks[0].enabled, false); assert(!voice.state().open);
});

test('V sin micrófono activado no pide permiso ni abre nada', async () => {
  const { voice, devices } = setup(); voice.hold(true); voice.toggle();
  assert.equal(devices.asked.length, 0); assert(!voice.state().open);
  voice.hold(false); await voice.enable(); assert(!voice.state().open);
});

test('un toque lo abre y otro lo cierra', async () => {
  const { voice, tracks } = setup(); await voice.enable();
  voice.toggle(); assert(tracks[0].enabled); voice.toggle(); assert(!tracks[0].enabled);
});

test('siempre abierto lo abre sin tocar nada y se recuerda', async () => {
  const { voice, tracks, saved } = setup(); await voice.enable();
  voice.setAlways(true); assert(tracks[0].enabled); assert.equal(saved['duelo-voz-abierta'], '1');
  const again = setup({ saved }); assert(again.voice.state().always); await again.voice.enable(); assert(again.tracks[0].enabled);
  voice.setAlways(false); assert(!tracks[0].enabled); assert.equal(saved['duelo-voz-abierta'], '0');
});

test('ocultar la página lo cierra; al volver sigue lo que había', async () => {
  const a = setup(); await a.voice.enable(); a.voice.setAlways(true);
  a.voice.hide(true); assert(!a.tracks[0].enabled); a.voice.hide(false); assert(a.tracks[0].enabled);
  const b = setup(); await b.voice.enable(); b.voice.toggle(); b.voice.hide(true); b.voice.hide(false); assert(!b.tracks[0].enabled);
});

test('sin permiso o sin micrófono se explica y se puede reintentar', async () => {
  let next = 'NotAllowedError'; const { stream } = setup();
  const { voice } = setup({ media: { async getUserMedia() { if (next) throw refusal(next); return stream(); } } });
  for (const [name, reason] of [['NotAllowedError', 'denied'], ['NotFoundError', 'missing'], ['NotReadableError', 'busy']]) {
    next = name; await voice.enable(); assert.equal(voice.state().mic, 'off'); assert.equal(voice.state().reason, reason);
  }
  next = null; await voice.enable(); assert.equal(voice.state().mic, 'ready'); assert.equal(voice.state().reason, '');
  const none = setup({ media: null }); await none.voice.enable(); assert.equal(none.voice.state().reason, 'unsupported');
});

test('salir mientras se pide el permiso apaga el micrófono', async () => {
  let grant; const { stream, tracks } = setup();
  const { voice, calls } = setup({ media: { getUserMedia: () => new Promise(r => { grant = r; }) } });
  const asking = voice.enable(); assert.equal(voice.state().mic, 'asking');
  voice.close(); grant(stream()); await asking;
  assert.equal(tracks[0].stopped, 1); assert(!calls.some(c => c[0] === 'call')); assert.equal(voice.state().mic, 'off');
});

test('si se desconecta el micrófono, avisa y cuelga', async () => {
  const { voice, tracks, hangups } = setup(); await voice.enable(); voice.toggle();
  tracks[0].dispatchEvent(new Event('ended'));
  assert.equal(voice.state().mic, 'off'); assert.equal(voice.state().reason, 'lost'); assert.equal(hangups(), 1);
  await voice.enable(); assert.equal(voice.state().mic, 'ready'); assert(!voice.state().open);
});

test('cerrar suelta todo', async () => {
  const { voice, tracks, stream, ears, hangups } = setup(); await voice.enable(); voice.toggle(); voice.hold(true); voice.hear(stream());
  assert(ears.srcObject); voice.close();
  assert.equal(tracks[0].stopped, 1); assert.equal(hangups(), 1); assert.equal(ears.srcObject, null);
  await voice.enable(); assert(!voice.state().open);
});

test('el volumen se recuerda y en cero silencia', () => {
  const { voice, ears, saved } = setup();
  voice.setVolume(40); assert.equal(ears.volume, 0.4); assert.equal(ears.muted, false); assert.equal(saved['duelo-voz-volumen'], '40');
  voice.setVolume(0); assert.equal(ears.muted, true);
  assert.equal(setup({ saved }).ears.muted, true);
  for (const [kept, volume] of [['abc', 100], ['', 100], ['500', 100], ['0', 0]]) assert.equal(setup({ saved: { 'duelo-voz-volumen': kept } }).voice.state().volume, volume);
});

test('si el navegador bloquea el audio, suena en el siguiente toque', async () => {
  let blocked = true; const { voice, ears, stream, gestures } = setup({ play: () => { if (blocked) throw refusal('NotAllowedError'); } });
  voice.hear(stream()); await vi.advanceTimersByTimeAsync(0); assert.equal(ears.plays, 1);
  blocked = false; gestures.dispatchEvent(new Event('pointerdown')); await vi.advanceTimersByTimeAsync(0); assert.equal(ears.plays, 2);
  gestures.dispatchEvent(new Event('pointerdown')); assert.equal(ears.plays, 2);
});

test('se sabe si el otro habla', () => {
  const { voice, stream, sound } = setup(); assert(!voice.mateTalking());
  voice.hear(stream()); sound.level = 0.3; assert(voice.mateTalking());
  sound.level = 0; vi.advanceTimersByTime(200); assert(voice.mateTalking()); vi.advanceTimersByTime(200); assert(!voice.mateTalking());
  sound.level = 0.3; voice.hear(null); assert(!voice.mateTalking());
});

test('con el micrófono siempre abierto, un toque silencia y ocultar la página no lo reabre', async () => {
  const { voice, tracks } = setup(); await voice.enable(); voice.setAlways(true);
  voice.toggle(); assert(!tracks[0].enabled); voice.hide(true); voice.hide(false); assert(!tracks[0].enabled);
  voice.hold(true); assert(tracks[0].enabled); voice.hold(false); assert(!tracks[0].enabled);
  voice.toggle(); assert(tracks[0].enabled); voice.toggle(); voice.setAlways(false); assert(!tracks[0].enabled);
});

test('en el teléfono el audio bloqueado se reintenta al levantar el dedo', async () => {
  let blocked = true; const { voice, ears, stream, gestures } = setup({ play: () => { if (blocked) throw refusal('NotAllowedError'); } });
  voice.hear(stream()); await vi.advanceTimersByTimeAsync(0);
  gestures.dispatchEvent(new Event('pointerdown')); await vi.advanceTimersByTimeAsync(0); assert.equal(ears.plays, 2); // aún no cuenta como toque
  blocked = false; gestures.dispatchEvent(new Event('pointerup')); await vi.advanceTimersByTimeAsync(0); assert.equal(ears.plays, 3);
  gestures.dispatchEvent(new Event('click')); assert.equal(ears.plays, 3);
});

test('si el medidor de voz falla, el marcador sigue y se sigue oyendo', () => {
  const { voice, stream, ears, sound } = setup(); sound.broken = true; voice.hear(stream());
  assert.equal(voice.mateTalking(), false); assert(ears.srcObject);
});
