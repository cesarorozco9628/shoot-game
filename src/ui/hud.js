// Lo que se ve encima de la partida: vida, marcador, avisos y radar.
import { Sim } from '../core/sim.ts';
import { Modes } from '../core/modes/index.ts';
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

// hint: 'click', 'libre' o '' según si falta capturar el cursor.
export function createHud(s, hint) {
  const $ = id => document.getElementById(id), drawRadar = createRadar($('radar'));
  const put = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };

  return function draw() {
    if (!s.inMatch()) return;
    const { game, me, link, fx } = s;
    const p = s.mine(), mode = Modes.of(game), { rescue } = mode;
    const other = game.players[1 - me], mate = other && !mode.versus, rival = mode.rival?.(game) || { name: link?.mate || '', hp: other.hp };
    $('hpMe').style.width = p.hp + '%'; $('hpOther').style.width = rival.hp + '%';
    $('other').classList.toggle('mate', !!mate);
    put('nameOther', rival.name);
    put('score', mode.score(game, me));
    put('sub', mode.left(game));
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
