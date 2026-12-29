// El panel: menú, sala, pausa y resultado. Enseña lo que le dicen y avisa de lo que se pulsa.
import { Sim } from '../core/sim.ts';
import { Modes } from '../core/modes/index.ts';

const $ = id => document.getElementById(id);
const MIC = { off: 'Activar micrófono', asking: 'Pidiendo permiso…', ready: 'Apagar micrófono' };
const TROUBLE = {
  denied: 'El navegador no dio permiso. Actívalo en los ajustes del sitio e inténtalo de nuevo.',
  missing: 'No se encontró ningún micrófono.',
  busy: 'No se pudo abrir el micrófono. Quizá lo está usando otra aplicación.',
  lost: 'Se desconectó el micrófono. Actívalo otra vez.',
  unsupported: 'Este navegador no permite usar el micrófono aquí.',
};
export function createScreens(s) {
  const picked = name => document.querySelector(`[name=${name}]:checked`).value;
  const pick = (select, value) => { if ([...select.options].some(o => o.value === value)) select.value = value; };
  const mode = () => Modes.get(picked('mode'));
  // Un botón por modo; el primero viene elegido. Sin conexión posible, solo los que se juegan a solas.
  $('modes').append(...Modes.LIST.filter(m => s.canPlayOnline || !m.online).map(({ id, name }, i) => {
    const label = document.createElement('label'), input = document.createElement('input'), text = document.createElement('span');
    Object.assign(input, { type: 'radio', name: 'mode', id: 'mode-' + id, value: id, checked: i === 0, defaultChecked: i === 0 });
    text.textContent = name; label.append(input, text);
    return label;
  }));
  const setLevel = level => { if (Sim.LEVELS[level]) $('level-' + level).checked = true; };

  // En el teléfono, los ajustes y los controles van en su propia pantalla.
  function setup(open) {
    document.querySelector('.card').classList.toggle('setup', open); $('gear').setAttribute('aria-expanded', open);
    $('panel').scrollTop = 0;
  }
  $('gear').addEventListener('click', () => { setup(true); $('back').focus({ preventScroll: true }); });
  $('back').addEventListener('click', () => { setup(false); $('gear').focus({ preventScroll: true }); });

  // Chat de voz: con la otra persona ya en la sala, fuera de la acción.
  let voice = { mic: 'off', reason: '', open: false, always: false, volume: 100 };
  function micNote({ mic, reason, open, always }, mate) {
    if (mic === 'asking') return 'Acepta el permiso que pide el navegador.';
    if (mic === 'off') return TROUBLE[reason] || `Actívalo para hablar con ${mate}. Si no, igual lo escuchas.`;
    if (open) return `Tu micrófono está abierto: ${mate} te escucha.`;
    if (always) return `Te silenciaste: ${mate} no te escucha.`;
    const how = document.body.classList.contains('touch') ? 'Toca «Hablar» para abrir y cerrar el micrófono.' : 'Mantén V para hablar.';
    return `${how} Con audífonos se oye mejor.`;
  }
  function drawVoice() {
    const { mic, open, always, volume } = voice, { link } = s;
    $('voice').hidden = !(link?.mate && ['lobby', 'paused', 'over'].includes(s.view));
    $('mic').textContent = MIC[mic]; $('mic').setAttribute('aria-disabled', mic === 'asking'); // deshabilitarlo de verdad perdería el foco
    $('talk').hidden = mic !== 'ready'; $('talk').textContent = open ? 'Dejar de hablar' : 'Hablar';
    $('voice').classList.toggle('open', open); $('talk').classList.toggle('tact', !always);
    if (link) $('micNote').textContent = micNote(voice, link.mate);
    $('voiceAlways').checked = always; $('voiceVolume').value = volume; $('voiceVolumeOut').textContent = volume + ' %';
  }
  $('voiceOptions').hidden = !s.canPlayOnline;

  return {
    setLevel,
    voice(state) { voice = state; drawVoice(); },
    choices: () => ({ mode: picked('mode'), level: picked('level'), map: $('arena').value, hour: $('hora').value }),
    name: () => $('name').value,
    restore({ level, map, hour, name }) { setLevel(level); pick($('arena'), map); pick($('hora'), hour); $('name').value = name || ''; },
    about: () => ({ title: 'Duelo en la arena', text: mode().about, play: mode().online ? 'Crear sala' : 'Jugar' }),

    // Cambia de pantalla. leave es el texto del botón de salida; sin él, no se muestra.
    show(next, { title, text, play, ready = true, leave = '' } = {}) {
      const { link } = s;
      setup(false); drawVoice();
      $('panel').hidden = next === 'playing'; $('hud').hidden = !s.inMatch();
      document.body.classList.toggle('playing', next === 'playing');
      if (next === 'playing') { document.activeElement?.blur(); return; }
      const online = next === 'menu' && mode().online;
      $('modes').hidden = next !== 'menu';
      $('levels').hidden = !(next === 'menu' && mode().levels || next === 'over' && !link);
      $('place').hidden = !(next === 'menu' || next === 'over' && !link);
      $('online').hidden = !(online || next === 'invited'); $('join').hidden = !online;
      $('lobby').hidden = !(next === 'lobby' && link?.host && link.code && !link.up);
      $('title').textContent = title; $('text').textContent = text;
      $('play').hidden = !play; $('play').disabled = !ready; $('play').textContent = play || '';
      $('menu').hidden = !leave; $('menu').textContent = leave;
    },
    room(code, url, share) { $('room').textContent = code; $('link').textContent = url; $('share').textContent = share; },
    shareText(text) { $('share').textContent = text; },
    soundLabel(muted) { $('sound').textContent = muted ? 'Sonido: no' : 'Sonido: sí'; },
    canPlay: () => !$('play').hidden && !$('play').disabled,
    focusPlay() { $('play').focus({ preventScroll: true }); },
    fail(text) { $('play').textContent = 'No disponible'; $('text').textContent = text; },

    // on: { play(), menu(), pause(), sound(), share(), mic(), talk(), always(sí o no), volume(0 a 100), mode(), level(), map(id), hour(id), join(texto) → si el código vale }
    listen(on) {
      for (const id of ['play', 'menu', 'pause', 'sound', 'share', 'mic', 'talk']) $(id).addEventListener('click', () => on[id]());
      document.querySelectorAll('[name=mode]').forEach(r => r.addEventListener('change', () => on.mode()));
      document.querySelectorAll('[name=level]').forEach(r => r.addEventListener('change', () => on.level()));
      $('voiceAlways').addEventListener('change', () => on.always($('voiceAlways').checked));
      $('voiceVolume').addEventListener('input', () => on.volume(Number($('voiceVolume').value)));
      $('arena').addEventListener('change', () => on.map($('arena').value));
      $('hora').addEventListener('change', () => on.hour($('hora').value));
      $('join').addEventListener('submit', e => {
        e.preventDefault();
        if (!on.join($('code').value)) { $('text').textContent = 'El código tiene cinco letras y números, como K7PXM. Revísalo.'; $('code').focus(); }
      });
    },
  };
}
