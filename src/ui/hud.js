// Lo que se ve encima de la partida: vida, marcador, avisos y radar.
import { Sim } from '../core/sim.ts';
import { Modes } from '../core/modes/index.ts';
import { Weapons } from '../content/weapons.ts';
import { createRadar } from './radar.js';

const HINTS = {
  click: 'Haz clic para capturar el mouse.',
  libre: 'El cursor no se puede capturar aquí. Mueve el mouse para mirar y llévalo al borde para seguir girando.',
};

// El aviso grande del centro.
export function message(s) {
  const { game, link } = s;
  if (!s.playing()) return '';
  if (link && !link.up) return `Reconectando con ${link.mate}…`;
  if (link?.matePaused) return `${link.mate} pausó`;
  if (game.phase === 'countdown') return game.t > 0.9 ? Modes.of(game).starting(game) : '¡Prepárate!';
  return game.phase === 'roundEnd' ? Modes.of(game).ended(game, s.me) : '';
}

// hint: 'click', 'libre' o '' según si falta capturar el cursor. voice: el chat de voz.
export function createHud(s, hint, voice) {
  const $ = id => document.getElementById(id), drawRadar = createRadar($('radar'));
  const put = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };

  // En PC, la lista de armas con su tecla; en el teléfono, el botón dice cuál llevas.
  const slots = Weapons.LIST.map(({ name }, i) => {
    const slot = document.createElement('li'), key = document.createElement('kbd');
    key.textContent = i + 1; slot.append(key, name);
    return slot;
  });
  $('arms').append(...slots);

  return function draw() {
    if (!s.inMatch()) return;
    const { game, me, link, fx } = s;
    const p = s.mine(), mode = Modes.of(game), { rescue } = mode;
    const other = game.players[1 - me], mate = other && !mode.versus, rival = mode.rival?.(game) || { name: link?.mate || '', hp: other.hp };
    $('hpMe').style.width = p.hp + '%'; $('hpOther').style.width = rival.hp + '%';
    $('other').classList.toggle('mate', !!mate);
    put('nameOther', rival.name);
    // El mío avisa de que me oyen, hable o no; el del otro, de que está hablando.
    const { mic, open } = voice.state();
    $('self').classList.toggle('talking', open); $('other').classList.toggle('talking', !!link && voice.mateTalking());
    $('touchMic').hidden = mic !== 'ready'; $('touchMic').classList.toggle('on', open);
    put('score', mode.score(game, me));
    put('sub', mode.left(game));
    const weapon = Weapons.get(p.weapon);
    slots.forEach((slot, i) => slot.classList.toggle('on', Weapons.LIST[i] === weapon));
    put('swap', weapon.name);
    for (const b of $('picker').children) b.classList.toggle('on', b.dataset.weapon === weapon.id);
    $('aim').style.scale = 1 + Weapons.spread(weapon.id, p.aim) * 8; // la cruz se abre con el desvío
    const scoped = !!weapon.aim.scope && p.hp > 0 && p.aim > 0.8;
    $('scope').hidden = !scoped; $('aim').classList.toggle('scoped', scoped);
    $('aim').classList.toggle('hit', fx.mark > 0);
    $('hurt').style.opacity = Math.max(0, fx.hurt) * 0.85;
    $('from').style.opacity = Math.min(1, Math.max(0, fx.from)); $('from').style.transform = `rotate(${Sim.wrap(p.yaw - fx.fromYaw)}rad)`;
    put('msg', message(s));
    const down = rescue && game.phase === 'play' && s.playing() ? [p, other].find(q => q.hp <= 0) : null;
    $('help').hidden = !down;
    if (down) {
      put('helpText', down === p ? `Has caído. ${link?.mate} puede reanimarte.` : Sim.dist(p, down) < rescue.range ? `Reanimando a ${link?.mate}…` : `${link?.mate} cayó. Acércate para reanimarlo.`);
      $('helpBar').style.width = down.revive / rescue.time * 100 + '%';
    }
    const tip = s.playing() ? HINTS[hint()] : '';
    $('hint').hidden = !tip; if (tip) put('hint', tip);
    drawRadar(s);
  };
}
