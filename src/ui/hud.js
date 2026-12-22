// Lo que se ve encima de la partida: vida, marcador, avisos y radar.
import { Sim } from '../core/sim.js';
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
  const coop = game.mode === 'coop';
  if (game.phase === 'countdown') return game.t > 0.9 ? `${coop ? 'Oleada' : 'Ronda'} ${game.round}` : '¡Prepárate!';
  if (game.phase !== 'roundEnd') return '';
  if (coop) return game.winner === 0 ? '¡Oleada superada!' : 'Cayeron los dos';
  return game.winner === s.me ? '¡Ronda ganada!' : 'Ronda perdida';
}

// hint: 'click', 'libre' o '' según si falta capturar el cursor.
export function createHud(s, hint) {
  const $ = id => document.getElementById(id), drawRadar = createRadar($('radar'));
  const put = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };

  return function draw() {
    if (!s.inMatch()) return;
    const { game, me, link, fx } = s;
    const p = s.mine(), coop = game.mode === 'coop', other = game.mode === 'duel' ? game.bots[0] : game.players[1 - me];
    $('hpMe').style.width = p.hp + '%'; $('hpOther').style.width = other.hp + '%';
    $('other').classList.toggle('mate', coop);
    put('nameOther', link ? link.mate : 'Máximo, el robot');
    put('score', coop ? `${game.round}/${Sim.COOP.waves.length}` : `${game.score[me]}–${game.score[1 - me]}`);
    const left = Sim.alive(game.bots).length;
    put('sub', coop ? (left === 1 ? 'Queda 1 robot' : `Quedan ${left} robots`) : '');
    $('aim').classList.toggle('hit', fx.mark > 0);
    $('hurt').style.opacity = Math.max(0, fx.hurt) * 0.85;
    $('from').style.opacity = Math.min(1, Math.max(0, fx.from)); $('from').style.transform = `rotate(${Sim.wrap(p.yaw - fx.fromYaw)}rad)`;
    put('msg', message(s));
    const down = coop && game.phase === 'play' && s.playing() ? [p, other].find(q => q.hp <= 0) : null;
    $('help').hidden = !down;
    if (down) {
      put('helpText', down === p ? `Has caído. ${link?.mate} puede reanimarte.` : Sim.dist(p, down) < Sim.COOP.reviveRange ? `Reanimando a ${link?.mate}…` : `${link?.mate} cayó. Acércate para reanimarlo.`);
      $('helpBar').style.width = down.revive / Sim.COOP.reviveTime * 100 + '%';
    }
    const tip = s.playing() ? HINTS[hint()] : '';
    $('hint').hidden = !tip; if (tip) put('hint', tip);
    drawRadar(s);
  };
}
