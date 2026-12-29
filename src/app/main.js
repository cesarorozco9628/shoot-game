// Une las piezas y las pone en marcha: estado, dibujo, controles, pantallas, sesión y bucle principal.
import { Sim } from '../core/sim.ts';
import { Weapons } from '../content/weapons.ts';
import { World } from '../render/world.js';
import { createView } from '../render/view.js';
import { Store } from '../platform/storage.js';
import { Sound } from '../platform/sound.js';
import { Net } from '../platform/net.js';
import { createVoice } from '../platform/voice.js';
import { Address } from '../platform/address.js';
import { createInput } from '../platform/input.js';
import { setupInstall } from '../platform/install.js';
import { createScreens } from '../ui/screens.js';
import { createHud } from '../ui/hud.js';
import { createState } from './state.ts';
import { createSession } from './session.js';

const standalone = self === top;
const s = createState({ calm: matchMedia('(prefers-reduced-motion: reduce)').matches, canPlayOnline: standalone });
const screens = createScreens(s), view = createView(s);
const toggleSound = () => screens.soundLabel(Sound.toggle());
const voice = createVoice({
  call: Net.call, hangup: Net.hangup, context: Sound.context, store: Store,
  media: navigator.mediaDevices, player: new Audio(), changed: () => screens.voice(voice.state()),
});
const input = createInput({
  playing: s.playing, toggleSound,
  pause: () => session.pause(), blur: () => session.blur(), confirm: () => session.confirm(),
  look: (yaw, pitch) => session.look(yaw, pitch), weapon: which => session.takeWeapon(which),
  talk: voice.hold, talkToggle: voice.toggle,
  sight: () => Weapons.zoom(s.mine().weapon, s.mine().aim),
  aimOffset: () => Sim.aimOffset(s.game, s.me),
});
const session = createSession({ s, input, screens, net: Net, sound: Sound, store: Store, address: Address, voice });
const drawHud = createHud(s, input.hint, voice);

setupInstall({ standalone });
screens.soundLabel(Sound.isMuted()); screens.voice(voice.state());
screens.restore({ level: Store.get('duelo-nivel'), map: Store.get('duelo-arena'), hour: Store.get('duelo-hora'), name: Store.get('duelo-nombre') });
screens.listen({
  play: session.start, menu: () => session.toMenu(), pause: session.pause, sound: toggleSound, share: session.share, mode: () => session.toMenu(), level: session.levelChanged,
  map(id) { Store.set('duelo-arena', id); session.preview(); },
  hour(id) { Store.set('duelo-hora', id); session.preview(); },
  mic: () => { const { mic } = voice.state(); if (mic === 'off') voice.enable(); else if (mic === 'ready') voice.disable(); }, talk: voice.toggle, always: voice.setAlways, volume: voice.setVolume,
  join(text) { const code = Net.readCode(text); if (code) session.joinRoom(code); return !!code; },
});
addEventListener('hashchange', session.hashChanged);
addEventListener('pagehide', session.closing);
// En otra ventana o aplicación no se envía voz. Un toque también cuenta como volver, por si no llega el aviso de foco.
document.addEventListener('visibilitychange', () => voice.hide(document.hidden || !document.hasFocus()));
addEventListener('blur', () => voice.hide(true));
for (const back of ['focus', 'pointerdown', 'keydown']) addEventListener(back, () => voice.hide(false), true);

let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now;
  session.tick(dt); view.draw(dt); drawHud();
}

function boot(data) {
  try { s.world = World.build(document.getElementById('view')); } catch (err) {
    console.error(err);
    screens.fail('No se pudo iniciar el 3D. Comprueba la conexión y que la aceleración gráfica (WebGL) esté activada, y recarga la página.');
    return;
  }
  view.resize(); addEventListener('resize', view.resize);
  session.toMenuOrInvite(); session.restore(data?.game);
  requestAnimationFrame(frame);
}

// Solo en desarrollo: deja las piezas a mano en la consola y en las pruebas del navegador.
if (import.meta.env.DEV) Object.assign(window, { Sim, World, Net, voice, state: s });
const hot = window.claude?.hot;
hot?.snapshot?.(session.snapshot);
if (hot?.ready) hot.ready(boot); else boot(hot?.data ?? {});
