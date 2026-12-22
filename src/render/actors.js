// Mueve un personaje hacia su estado: camina, se inclina, dispara y cae.
import { Sim } from '../core/sim.js';

// Los que llegan por la red avanzan suavizados (smooth).
export function drawBody(a, e, dt, { calm, clock, running }, smooth) {
  a.group.visible = true;
  const k = smooth && Math.hypot(e.x - a.x, e.z - a.z) < 4 ? 1 - Math.exp(-dt * 16) : 1;
  a.x += (e.x - a.x) * k; a.z += (e.z - a.z) * k; a.yaw += Sim.wrap(e.yaw - a.yaw) * k;
  const down = e.hp <= 0, walking = running && !down, local = 'vel' in e;
  // Avance y desplazamiento lateral respecto a donde mira.
  const ahead = !walking ? 0 : local ? e.vel : -e.vx * Math.sin(e.yaw) - e.vz * Math.cos(e.yaw), aside = !walking ? 0 : local ? e.side : e.vx * Math.cos(e.yaw) - e.vz * Math.sin(e.yaw);
  const speed = Math.hypot(ahead, aside), ease = 1 - Math.exp(-dt * 9), swing = Math.min(0.75, speed * 0.14), breath = calm ? 0 : Math.sin(clock * 2 + a.x);
  a.fall = down ? Math.min(1, a.fall + (running ? dt * 1.5 : 0)) : 0;
  a.gone = down ? a.gone + (running ? dt : 0) : 0;
  a.stride += speed * dt * 2.2 * (ahead < -0.5 ? -1 : 1); a.flash = Math.max(0, a.flash - dt); a.hit = Math.max(0, a.hit - dt * 5);
  a.lean += (ahead * 0.022 - a.lean) * ease; a.tilt += (aside * 0.022 - a.tilt) * ease;

  // Al caer, primero se le doblan las rodillas y luego se desploma.
  const kneel = Math.min(1, a.fall * 2), drop = Math.max(0, a.fall * 1.6 - 0.6) ** 2;
  a.group.position.set(a.x, -0.3 * kneel * (1 - drop) * a.group.scale.y, a.z); a.group.rotation.y = a.yaw; a.group.rotation.x = drop * 1.45;
  a.legs.forEach((l, i) => {
    const phase = Math.sin(a.stride + i * Math.PI), lift = Math.max(0, Math.cos(a.stride + i * Math.PI));
    l.rotation.x = phase * swing + 0.06 + kneel * 0.75 * (1 - drop); a.shins[i].rotation.x = -(0.1 + lift * swing * 1.3 + kneel * 1.5 * (1 - drop * 0.8));
  });
  const kick = Math.min(1, a.flash * 10);
  a.top.position.y = 0.95 - Math.abs(Math.sin(a.stride)) * swing * 0.06 + breath * 0.01;
  a.top.rotation.set(-a.lean - kneel * 0.25 + a.hit * 0.16, Math.sin(a.stride) * swing * 0.16, -a.tilt);
  a.head.rotation.set(a.lean * 0.8 + kneel * 0.4, -Math.sin(a.stride) * swing * 0.16 + (speed < 0.5 ? breath * 0.05 : 0), a.tilt * 0.6);
  a.arm.position.z = -0.08 + kick * 0.09; a.arm.rotation.x = a.lean + kick * 0.1 - kneel * 0.6;
  a.shield.rotation.x = Math.sin(a.stride) * swing * 0.18 + breath * 0.015;
  a.cape.rotation.x = -(0.05 + Math.max(0, ahead) * 0.075 + (calm ? 0 : Math.sin(clock * 5 + a.stride) * (0.02 + speed * 0.012)));
  a.muzzle.scale.setScalar(e.charge > 0 || a.flash > 0 ? 1.9 : 0.8);
}
