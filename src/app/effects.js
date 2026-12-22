// Reacciones a lo que ocurre en la partida: sonido, chispas y efectos en pantalla.
import { Sim } from '../core/sim.ts';
import { Modes } from '../core/modes/index.ts';

// Cómo suena cada arma: tono que cae de from a to, y un golpe de ruido.
export const SHOTS = {
  rayo:     { from: 880, to: 190, time: 0.13, hiss: [0.07, 0.12, 3000] },
  avispa:   { from: 1250, to: 520, time: 0.07, gain: 0.08, hiss: [0.04, 0.07, 5000] },
  trueno:   { from: 230, to: 48, time: 0.32, type: 'sawtooth', gain: 0.18, hiss: [0.3, 0.42, 1400] },
  jabalina: { from: 1900, to: 110, time: 0.3, type: 'sawtooth', gain: 0.11, hiss: [0.16, 0.16, 6000] },
  aguila:   { from: 520, to: 38, time: 0.55, type: 'sawtooth', gain: 0.2, hiss: [0.5, 0.45, 2600] },
};

export function createEffects({ s, sound, over }) {
  const { fx } = s, { tone, noise } = sound;
  const isMe = e => e.kind === 'player' && (e.by ?? e.target) === s.me;
  const body = (kind, i) => s.world.actor(kind, i, s.me, Modes.of(s.game).versus);
  const chime = (notes, step = 0.08, time = 0.16) => notes.forEach((f, i) => tone({ from: f, to: f * 1.01, time, type: 'triangle', delay: i * step, gain: 0.17 }));
  function myShot(weapon) { const { hiss, ...note } = SHOTS[weapon] || SHOTS.rayo; fx.flash = 0.06; fx.fired = true; tone(note); noise(...hiss); }
  const swap = () => { tone({ from: 300, to: 620, time: 0.08, type: 'triangle', gain: 0.14 }); noise(0.05, 0.1, 2500); };

  const react = {
    shot(e) {
      if (isMe(e)) { if (!s.guest()) myShot(e.weapon); return; } // el invitado ya lo oyó al pulsar
      const a = body(e.kind, e.by); if (a) a.flash = 0.1;
      const far = Sim.dist(e, s.mine()) * 0.003;
      if (e.kind === 'bot') tone({ from: 420, to: 90, time: 0.2, type: 'sawtooth', gain: Math.max(0.03, 0.14 - far) });
      else { const { from, to, time, type } = SHOTS[e.weapon] || SHOTS.rayo; tone({ from: from * 0.86, to: to * 0.86, time, type, gain: Math.max(0.02, 0.09 - far) }); }
    },
    wall(e) { s.world.sparks.burst(e.x, e.y, e.z, s.isFriend(e) ? '#8ff8ea' : '#ff8fa3', 8, 3); },
    hit(e) {
      if (e.kind === 'player' && e.target === s.me) {
        const again = fx.hurt > 0.93; // otro proyectil del mismo disparo: no se repite el sonido
        fx.hurt = 1; fx.shake = 1; fx.from = 1.1; fx.fromYaw = Math.atan2(e.dx, e.dz);
        if (!again) { tone({ from: 160, to: 45, time: 0.28, type: 'sawtooth', gain: 0.2 }); noise(0.2, 0.3, 700); }
        return;
      }
      const struck = body(e.kind, e.target); if (struck) struck.hit = 1;
      s.world.sparks.burst(e.x, e.y, e.z, '#ffc65c', 16, 5); fx.cheer = Math.max(fx.cheer, 0.5);
      if (e.from === 'player' && e.by === s.me) { if (fx.mark < 0.11) tone({ from: 1300, to: 1700, time: 0.07, type: 'triangle', gain: 0.2 }); fx.mark = 0.14; }
    },
    heal(e) { s.world.sparks.burst(e.x, 1, e.z, '#fff3dc', 24, 4); if (isMe(e)) chime([520, 660, 880]); },
    revive(e) { s.world.sparks.burst(e.x, 1, e.z, '#ffc65c', 30, 5); chime([440, 660, 880]); },
    death(e) {
      fx.cheer = 2.6; noise(0.9, 0.4, 900);
      if (e.kind === 'bot' || e.target !== s.me) for (const y of [0.7, 1.4, 2]) s.world.sparks.burst(e.x, y, e.z, ['#ffc65c', '#f0385a', '#fff3dc'][Math.floor(y)], e.kind === 'bot' ? 34 : 14, 8);
    },
    go() { tone({ from: 700, to: 720, time: 0.35, type: 'triangle', gain: 0.2 }); },
    over,
  };

  return {
    chime, myShot, swap,
    handle(events) { for (const e of events) react[e.type]?.(e); },
    fade(dt) {
      fx.shake = Math.max(0, fx.shake - dt * 4); fx.hurt = Math.max(0, fx.hurt - dt * 2.2);
      fx.from -= dt; fx.mark -= dt; fx.flash -= dt; fx.cheer = Math.max(0, fx.cheer - dt);
    },
  };
}
