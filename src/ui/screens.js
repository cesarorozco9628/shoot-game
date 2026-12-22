// El panel: menú, sala, pausa y resultado. Enseña lo que le dicen y avisa de lo que se pulsa.
import { Sim } from '../core/sim.js';

const $ = id => document.getElementById(id);
const MENU = {
  duel: ['Tú contra un robot gladiador. Cúbrete tras las columnas, esquiva sus disparos y gana tres rondas antes que él. El botiquín cura al primero que llegue.', 'Jugar'],
  coop: ['Tú y otra persona contra cinco oleadas de robots. Si uno cae, el otro lo reanima quedándose a su lado tres segundos.', 'Crear sala'],
  pvp: ['Tú contra otra persona. Gana quien consiga antes cinco rondas. El botiquín cura al primero que llegue.', 'Crear sala'],
};

export function createScreens(s) {
  const picked = name => document.querySelector(`[name=${name}]:checked`).value;
  const pick = (select, value) => { if ([...select.options].some(o => o.value === value)) select.value = value; };
  const setLevel = level => { if (Sim.LEVELS[level]) $('level-' + level).checked = true; };

  return {
    setLevel,
    choices: () => ({ mode: picked('mode'), level: picked('level'), map: $('arena').value, hour: $('hora').value }),
    name: () => $('name').value,
    restore({ level, map, hour, name }) { setLevel(level); pick($('arena'), map); pick($('hora'), hour); $('name').value = name || ''; },
    about() { const [text, play] = MENU[picked('mode')]; return { title: 'Duelo en la arena', text, play }; },

    // Cambia de pantalla. leave es el texto del botón de salida; sin él, no se muestra.
    show(next, { title, text, play, ready = true, leave = '' } = {}) {
      const { link } = s;
      $('panel').hidden = next === 'playing'; $('hud').hidden = !s.inMatch();
      document.body.classList.toggle('playing', next === 'playing');
      if (next === 'playing') { document.activeElement?.blur(); return; }
      const online = next === 'menu' && picked('mode') !== 'duel';
      $('modes').hidden = next !== 'menu' || !s.canPlayOnline;
      $('levels').hidden = !(next === 'menu' && picked('mode') !== 'pvp' || next === 'over' && !link);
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

    // on: { play(), menu(), pause(), sound(), share(), mode(), map(id), hour(id), join(texto) → si el código vale }
    listen(on) {
      for (const id of ['play', 'menu', 'pause', 'sound', 'share']) $(id).addEventListener('click', () => on[id]());
      document.querySelectorAll('[name=mode]').forEach(r => r.addEventListener('change', () => on.mode()));
      $('arena').addEventListener('change', () => on.map($('arena').value));
      $('hora').addEventListener('change', () => on.hour($('hora').value));
      $('join').addEventListener('submit', e => {
        e.preventDefault();
        if (!on.join($('code').value)) { $('text').textContent = 'El código tiene cinco letras y números, como K7PXM. Revísalo.'; $('code').focus(); }
      });
    },
  };
}
