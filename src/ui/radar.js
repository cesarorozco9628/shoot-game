// El radar: la arena vista desde arriba, girada hacia donde miro.
import { Sim } from '../core/sim.js';
import { Modes } from '../core/modes/index.js';

export function createRadar(canvas) {
  const g = canvas.getContext('2d');
  return function draw({ game, me, clock, calm }) {
    const p = game.players[me], k = 120 / Sim.ARENA;
    // Quien queda fuera del radar se marca en el borde.
    const dot = (e, fill, size) => {
      const far = Math.min(1, 140 / (Sim.dist(e, p) * k || 1));
      g.fillStyle = fill; g.beginPath(); g.arc((p.x + (e.x - p.x) * far) * k, (p.z + (e.z - p.z) * far) * k, size, 0, 7); g.fill();
    };
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 264, 264); g.translate(132, 132);
    g.fillStyle = '#0a2a33d9'; g.beginPath(); g.arc(0, 0, 130, 0, 7); g.fill();
    g.save(); g.beginPath(); g.arc(0, 0, 126, 0, 7); g.clip();
    g.scale(0.8, 0.8); g.rotate(p.yaw); g.translate(-p.x * k, -p.z * k);
    g.fillStyle = '#ffffff1c'; g.beginPath(); g.arc(0, 0, Sim.ARENA * k, 0, 7); g.fill();
    g.fillStyle = '#e5a070';
    const L = Sim.layout(game);
    for (const c of L.pillars) { g.beginPath(); g.arc(c.x * k, c.z * k, c.r * k, 0, 7); g.fill(); }
    for (const w of L.walls) g.fillRect((w.x - w.w / 2) * k, (w.z - w.d / 2) * k, w.w * k, w.d * k);
    if (game.kit.wait <= 0) { const x = game.kit.x * k, z = game.kit.z * k; g.fillStyle = '#fff3dc'; g.fillRect(x - 9, z - 3, 18, 6); g.fillRect(x - 3, z - 9, 6, 18); }
    for (const f of Sim.foes(game, me)) dot(f, '#f0385a', 11);
    if (!Modes.of(game).versus) for (const q of game.players) if (q !== p) dot(q, '#ffc65c', q.hp > 0 || calm ? 11 : 11 + Math.sin(clock * 8) * 5);
    g.restore();
    g.fillStyle = '#4fe3d2'; g.beginPath(); g.moveTo(0, -14); g.lineTo(10, 11); g.lineTo(0, 5); g.lineTo(-10, 11); g.fill();
  };
}
