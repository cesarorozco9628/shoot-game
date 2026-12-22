// Dibuja cada cuadro: cámara, personajes, disparos, arma y ambiente de la arena.
import { Sim } from '../core/sim.ts';
import { Modes } from '../core/modes/index.ts';
import { Weapons } from '../content/weapons.ts';
import { Weapon } from './weapon.js';
import { drawBody } from './actors.js';

export function createView(s) {
  const aim = { state: Weapon.rest(), yaw: 0, pitch: 0, weapon: null }; // movimiento del arma
  let walk = 0, fallen = 0, fov = 70, shown = 0; // fov: el de la pantalla, sin mira; shown: el que tiene la cámara

  function resize() {
    const { world } = s, w = innerWidth, h = innerHeight, c = world.camera;
    world.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75)); world.renderer.setSize(w, h, false);
    c.aspect = w / h;
    fov = shown = c.fov = c.aspect > 1.25 ? 66 : Math.min(88, 2 * Math.atan(Math.tan(0.68) / c.aspect) * 180 / Math.PI);
    c.updateProjectionMatrix();
    world.gun.home = Math.min(0.3, 0.12 + c.aspect * 0.11);
  }

  // Acerca la vista cerrando el campo de visión.
  function zoomTo(zoom) {
    const next = 2 * Math.atan(Math.tan(fov * Math.PI / 360) / zoom) * 180 / Math.PI, c = s.world.camera;
    if (Math.abs(next - shown) < 1e-3) return;
    shown = c.fov = next; c.updateProjectionMatrix();
  }

  function drawActors(dt) {
    const { world, game, me, link, clock, calm, fx } = s, pose = { calm, clock, running: s.running() }, { versus, rescue, clearDead } = Modes.of(game);
    const { bots, mate, rival, tag, kit, bolts, boltMat, gun } = world, p = s.mine(), cam = world.camera;
    for (const a of [...bots, mate, rival]) a.group.visible = false;
    tag.sprite.visible = false; cam.rotation.order = 'YXZ';
    kit.visible = game.kit.wait <= 0; kit.position.set(game.kit.x, 0.75 + (calm ? 0 : Math.sin(clock * 2.4) * 0.12), game.kit.z); kit.rotation.y = clock * (calm ? 0 : 1.1);

    if (!s.inMatch()) {
      zoomTo(1);
      // Fuera de la partida, la cámara presenta al rival a la luz del atardecer.
      const a = calm ? 0.5 : 0.5 + Math.sin(clock * 0.22) * 0.35, x = 8, z = -17, r = 5.2;
      drawBody(bots[0], { x, z, yaw: Math.PI + 0.45, hp: 100, vx: 0, vz: 0 }, dt, pose);
      cam.position.set(x + Math.sin(a) * r, 1.35, z + Math.cos(a) * r); cam.lookAt(x, 1.55, z);
      if (innerWidth > 560) cam.rotateY(Math.atan(0.52 * cam.aspect * Math.tan(cam.fov * Math.PI / 360)));
      bolts.forEach(m => { m.visible = false; }); gun.group.visible = false;
      return;
    }

    game.bots.forEach((b, i) => {
      drawBody(bots[i], b, dt, pose, s.guest());
      if (bots[i].gone > 2.2 && clearDead) bots[i].group.visible = false; // despeja la arena
    });
    game.players.forEach((q, i) => {
      if (i === me) return;
      const a = world.actor('player', i, me, versus);
      drawBody(a, q, dt, pose, true);
      tag.set(link?.mate || '', versus ? '#ff8fa3' : '#ffc65c');
      // Al rival solo se le ve el nombre si no hay un muro en medio; a la pareja, siempre.
      tag.sprite.material.depthTest = versus; tag.sprite.visible = true;
      tag.sprite.position.set(a.x, q.hp > 0 ? 2.35 : 1.1, a.z);
      // De cerca no tapa la vista y de lejos sigue siendo legible.
      const near = Math.hypot(a.x - p.x, a.z - p.z), size = Math.min(1, near / 6) * Math.max(1, near / 14);
      tag.sprite.scale.set(2.4 * size, 0.45 * size, 1);
    });

    bolts.forEach((m, i) => {
      const o = game.bolts[i]; m.visible = !!o;
      if (!o) return;
      // Sale de la boca del arma y converge con la línea de tiro.
      const k = Math.max(0, 1 - o.age * 9), side = 0.35 * k, own = o.kind === 'player' && o.by === me, [thick, long] = o.weapon ? Weapon.look(o.weapon).bolt : [1, 5];
      m.position.set(o.x - o.dz * side, o.y - (o.kind === 'player' ? 0.24 * k : 0), o.z + o.dx * side);
      m.material = s.isFriend(o) ? boltMat.friend : boltMat.foe;
      m.lookAt(m.position.x + o.dx, m.position.y + o.dy, m.position.z + o.dz); m.scale.set(thick, thick, long);
      if (own && o.age < 0.055) m.visible = false;
    });

    // Si te pueden reanimar, se puede mirar alrededor mientras se espera la reanimación.
    const dead = p.hp <= 0;
    fallen = dead ? Math.min(1, fallen + (s.running() ? dt * 1.8 : 0)) : 0;
    const fall = fallen ** 2, jolt = calm ? 0 : fx.shake * 0.02, pace = Math.hypot(p.vel, p.side);
    gun.group.visible = !dead;
    walk += pace * dt * (s.running() ? 1.35 : 0);
    const bob = calm ? 0 : Math.sin(walk) * 0.035 * Math.min(1, pace / 5);
    cam.position.set(p.x, Sim.EYE + bob - fall * (rescue ? 0.95 : 1.2), p.z);
    cam.rotation.set(p.pitch * (rescue ? 1 : 1 - fall) + (Math.random() - 0.5) * jolt, p.yaw + (Math.random() - 0.5) * jolt, fall * (rescue ? 0.2 : 1.1));
    // El arma se retrasa al girar, se inclina de lado y da el culatazo con rebote.
    const d = Math.max(dt, 1e-3), turn = Math.atan2(Math.sin(p.yaw - aim.yaw), Math.cos(p.yaw - aim.yaw)) / d;
    const held = Weapons.get(p.weapon), swapped = aim.weapon !== null && aim.weapon !== held.id;
    Weapon.pose(aim.state, { fire: fx.fired, kick: Weapon.look(held.id).kick, swapped, turn, pitchTurn: (p.pitch - aim.pitch) / d, side: p.side / Sim.PLAYER.side, calm }, dt);
    aim.yaw = p.yaw; aim.pitch = p.pitch; aim.weapon = held.id; fx.fired = false;
    // Suaviza el principio y el final; con «reducir movimiento», la vista salta sin recorrido.
    const up = p.hp > 0 ? p.aim : 0, eased = calm ? Math.round(up) : up * up * (3 - 2 * up);
    zoomTo(Weapons.zoom(held.id, eased));
    if (held.aim.scope && up > 0.8) gun.group.visible = false; // lo sustituye el visor
    const w = Weapon.place(aim.state, gun.home, calm, eased, Weapon.look(held.id).sight);
    gun.group.position.set(w.x + (calm ? 0 : Math.cos(walk / 2) * 0.012), w.y + bob * 0.4, w.z);
    gun.group.rotation.set(w.rx, w.ry, w.rz);
    gun.show(held.id, 1 - Math.max(0, s.guest() ? fx.cool : p.cool) / held.cooldown, fx.flash > 0, clock * 40);
  }

  return {
    resize,
    draw(dt) {
      const { world, game, clock, calm, fx } = s;
      if (!calm) {
        world.fans.forEach((g, i) => { g.position.y = Math.abs(Math.sin(clock * (fx.cheer ? 9 : 2) + i * 2.1)) * (fx.cheer ? 0.45 : 0.06); });
        world.flags.forEach((f, i) => { f.rotation.y = Math.sin(clock * 1.6 + i) * 0.35 + 0.4; });
      }
      world.arena.update(clock, dt, game.bots.filter(b => b.hp > 0), calm);
      drawActors(dt); world.sparks.update(s.view === 'paused' ? 0 : dt);
      world.renderer.render(world.scene, world.camera);
    },
  };
}
