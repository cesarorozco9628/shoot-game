// El panel: menú, sala, pausa y resultado. Enseña lo que le dicen y avisa de lo que se pulsa.
import { Sim } from '../core/sim.ts';
import { Modes } from '../core/modes/index.ts';

const $ = id => document.getElementById(id);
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

  return {
    setLevel,
    choices: () => ({ mode: picked('mode'), level: picked('level'), map: $('arena').value, hour: $('hora').value }),
    name: () => $('name').value,
    restore({ level, map, hour, name }) { setLevel(level); pick($('arena'), map); pick($('hora'), hour); $('name').value = name || ''; },
    about: () => ({ title: 'Duelo en la arena', text: mode().about, play: mode().online ? 'Crear sala' : 'Jugar' }),

    // Cambia de pantalla. leave es el texto del botón de salida; sin él, no se muestra.
    show(next, { title, text, play, ready = true, leave = '' } = {}) {
      const { link } = s;
      setup(false);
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

    // on: { play(), menu(), pause(), sound(), share(), mode(), level(), map(id), hour(id), join(texto) → si el código vale }
    listen(on) {
      for (const id of ['play', 'menu', 'pause', 'sound', 'share']) $(id).addEventListener('click', () => on[id]());
      document.querySelectorAll('[name=mode]').forEach(r => r.addEventListener('change', () => on.mode()));
      document.querySelectorAll('[name=level]').forEach(r => r.addEventListener('change', () => on.level()));
      $('arena').addEventListener('change', () => on.map($('arena').value));
      $('hora').addEventListener('change', () => on.hour($('hora').value));
      $('join').addEventListener('submit', e => {
        e.preventDefault();
        if (!on.join($('code').value)) { $('text').textContent = 'El código tiene cinco letras y números, como K7PXM. Revísalo.'; $('code').focus(); }
      });
    },
  };
}
