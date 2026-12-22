// Reglas del juego, sin DOM ni gráficos. El estado es JSON plano.
// Ejes: x a la derecha, z hacia la cámara. Con yaw = 0 se mira hacia -z.
import { Maps } from '../content/maps.ts';
import { Weapons } from '../content/weapons.ts';
import { GATES, alive, clamp, dist, wrap, yawTo } from './common.ts';
import { Modes } from './modes/index.ts';
import type { ArenaMap, Pillar, Wall } from '../content/maps.ts';
import type { WeaponId } from '../content/weapons.ts';
import type { Bot, Fighter, Game, Input, Kind, Level, Player, Point, Ray } from './types.ts';

type Cell = [number, number];           // celda de la rejilla
type Span = readonly [number, number];  // tramo de un rayo: entrada y salida
interface Options { mode?: string; level?: Level; map?: string; hour?: unknown; id?: number }

export const Sim = (() => {
  const ARENA = 26, BODY = 0.6, HEAL = 35, KIT_RESPAWN = 14;
  const EYE = 1.62, CHEST = 1.4, HUMAN_CHEST = 1.1, BOT_TOP = 2.5, WALL_TOP = 3.2, MAX_PITCH = 1.1;
  const PLAYER = { speed: 8, back: 6, side: 6.5, slowTurn: 0.8, fastTurn: 2.7, turnRamp: 0.35, aiming: 0.92 }; // aiming: a qué parte de la velocidad se camina con la mira
  const SWAP = 0.35;    // pausa al cambiar de arma
  const LATENCY = 0.06; // margen para que un disparo que llega por la red un poco pronto no se pierda
  interface Skill { speed: number; turn: number; error: number; react: number; cooldown: number; bolt: number; damage: number; lead: number }
  const LEVELS: Record<Level, Skill> = {
    facil:   { speed: 4.1, turn: 2.6, error: 0.085, react: 0.70, cooldown: 0.95, bolt: 24, damage: 8, lead: 0.5 },
    normal:  { speed: 5.0, turn: 3.6, error: 0.064, react: 0.44, cooldown: 0.70, bolt: 29, damage: 10, lead: 0.66 },
    dificil: { speed: 5.4, turn: 4.2, error: 0.060, react: 0.38, cooldown: 0.60, bolt: 32, damage: 11, lead: 0.75 },
  };
  const CHARGE = 0.22; // aviso visible antes de cada disparo del rival
  const layout = (s: Game) => Maps.get(s.map);

  // Un rayo {x,y,z,dx,dy,dz} (dirección unitaria) contra volúmenes verticales que nacen
  // en el suelo. Cada función devuelve el tramo [entrada, salida] que queda dentro.
  const MISS: Span = [Infinity, -Infinity];
  function slab(o: number, d: number, min: number, max: number): Span {
    if (Math.abs(d) < 1e-9) return o < min || o > max ? MISS : [-Infinity, Infinity];
    const a = (min - o) / d, b = (max - o) / d;
    return a < b ? [a, b] : [b, a];
  }
  function circle(q: Ray, c: Point, r: number): Span {
    const ox = q.x - c.x, oz = q.z - c.z, a = q.dx * q.dx + q.dz * q.dz, k = ox * ox + oz * oz - r * r;
    if (a < 1e-9) return k > 0 ? MISS : [-Infinity, Infinity];
    const b = ox * q.dx + oz * q.dz, disc = b * b - a * k;
    if (disc < 0) return MISS;
    const root = Math.sqrt(disc);
    return [(-b - root) / a, (-b + root) / a];
  }
  function enter(...spans: Span[]) {
    const near = Math.max(0, ...spans.map(t => t[0])), far = Math.min(...spans.map(t => t[1]));
    return near <= far ? near : Infinity;
  }
  const rayColumn = (q: Ray, c: Point, r: number, h: number) => enter(circle(q, c, r), slab(q.y, q.dy, 0, h));
  const rayWall = (q: Ray, w: Wall, pad: number) => enter(slab(q.x, q.dx, w.x - w.w / 2 - pad, w.x + w.w / 2 + pad), slab(q.z, q.dz, w.z - w.d / 2 - pad, w.z + w.d / 2 + pad), slab(q.y, q.dy, 0, w.top ?? WALL_TOP));
  // L: la arena de la partida (layout).
  function rayCover(L: { pillars: Pillar[]; walls: Wall[] }, q: Ray, pad = 0) {
    let t = Infinity;
    for (const p of L.pillars) t = Math.min(t, rayColumn(q, p, p.r + pad, p.top));
    for (const w of L.walls) t = Math.min(t, rayWall(q, w, pad));
    return t;
  }
  function sees(s: Game, a: Point, b: Point, pad = 0.1) {
    const d = dist(a, b) || 1e-6;
    return rayCover(layout(s), { x: a.x, y: 1.5, z: a.z, dx: (b.x - a.x) / d, dy: 0, dz: (b.z - a.z) / d }, pad) >= d;
  }

  function collide(s: Game, p: Point) {
    const L = layout(s);
    for (const c of L.pillars) {
      const d = dist(p, c), min = c.r + BODY;
      if (d < min) { const k = min / (d || 1e-6); p.x = c.x + (p.x - c.x) * k; p.z = c.z + (p.z - c.z) * k; }
    }
    for (const w of L.walls) {
      const hx = w.w / 2, hz = w.d / 2, lx = p.x - w.x, lz = p.z - w.z;
      const cx = clamp(lx, -hx, hx), cz = clamp(lz, -hz, hz), ex = lx - cx, ez = lz - cz, d = Math.hypot(ex, ez);
      if (d >= BODY) continue;
      if (d > 1e-6) { p.x = w.x + cx + ex / d * BODY; p.z = w.z + cz + ez / d * BODY; }
      else if (hx - Math.abs(lx) < hz - Math.abs(lz)) p.x = w.x + (Math.sign(lx) || 1) * (hx + BODY);
      else p.z = w.z + (Math.sign(lz) || 1) * (hz + BODY);
    }
    const r = Math.hypot(p.x, p.z), max = ARENA - BODY;
    if (r > max) { p.x *= max / r; p.z *= max / r; }
  }

  // Navegación de los robots: mapa de distancias sobre una rejilla de 1 m, una por arena.
  const N = ARENA * 2 + 1, id = (i: number, j: number) => j * N + i, grids: Partial<Record<string, Uint8Array>> = {};
  function grid(L: ArenaMap) {
    const known = grids[L.id];
    if (known) return known;
    const free = new Uint8Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const p = { x: i - ARENA, z: j - ARENA };
      free[id(i, j)] = +(Math.hypot(p.x, p.z) < ARENA - 1
        && L.pillars.every(c => dist(p, c) > c.r + BODY + 0.15)
        && L.walls.every(w => Math.max(Math.abs(p.x - w.x) - w.w / 2, Math.abs(p.z - w.z) - w.d / 2) > BODY + 0.15));
    }
    return (grids[L.id] = free);
  }
  const SIDES: Cell[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const AROUND: Cell[] = [...SIDES, [1, 1], [1, -1], [-1, 1], [-1, -1]];
  function nearestFree(free: Uint8Array, p: Point): Cell {
    let best: Cell = [ARENA, ARENA], bd = Infinity;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (free[id(i, j)]) {
      const d = Math.hypot(i - ARENA - p.x, j - ARENA - p.z);
      if (d < bd) { bd = d; best = [i, j]; }
    }
    return best;
  }
  // Distancia en pasos desde la meta a cada celda libre (-1 si no se llega).
  function field(free: Uint8Array, goal: Point) {
    const [gi, gj] = nearestFree(free, goal), map = new Int32Array(N * N).fill(-1), queue: Cell[] = [[gi, gj]];
    map[id(gi, gj)] = 0;
    for (let q = 0; q < queue.length; q++) {
      const [i, j] = queue[q];
      for (const [a, b] of SIDES) {
        const u = i + a, v = j + b;
        if (u < 0 || v < 0 || u >= N || v >= N || !free[id(u, v)] || map[id(u, v)] >= 0) continue;
        map[id(u, v)] = map[id(i, j)] + 1; queue.push([u, v]);
      }
    }
    return map;
  }
  function reach(s: Game, from: Point, goal: Point) {
    const free = grid(layout(s)), [i, j] = nearestFree(free, from);
    return field(free, goal)[id(i, j)] >= 0;
  }
  function nextStep(s: Game, from: Point, goal: Point): Point {
    const free = grid(layout(s)), map = field(free, goal);
    let [i, j] = nearestFree(free, from);
    for (let n = 0; n < 2; n++) {
      let best = map[id(i, j)], to: Cell | null = null;
      for (const [a, b] of AROUND) {
        const u = i + a, v = j + b;
        if (u < 0 || v < 0 || u >= N || v >= N || !free[id(u, v)]) continue;
        if (a && b && !(free[id(u, j)] && free[id(i, v)])) continue;
        if (map[id(u, v)] < best) { best = map[id(u, v)]; to = [u, v]; }
      }
      if (!to) break;
      [i, j] = to;
    }
    return { x: i - ARENA, z: j - ARENA };
  }

  // ---------- Partida ----------
  // s.players y s.bots son listas; quien tiene hp 0 está caído. s.winner vale 0 si ganan
  // los jugadores (o el jugador 0 si son rivales) y 1 en el otro caso. Lo propio de cada
  // modo (salidas, robots, cuándo termina) está en modes/.
  const foes = (s: Game, i: number) => alive<Fighter>(Modes.of(s).versus ? s.players.filter((_, j) => j !== i) : s.bots);

  function placeRound(s: Game) {
    const mode = Modes.of(s);
    s.bots = []; mode.place(s);
    s.bolts = []; s.kit = { ...layout(s).kit, wait: 0 };
    s.phase = 'countdown'; s.t = mode.countdown;
  }
  // map: id de arena (maps.ts); hour: id de hora de luz, solo para el dibujo.
  function create({ mode = 'duel', level = 'normal', map = 'coliseo', hour = 'atardecer', id = 0 }: Options = {}): Game {
    const arena = Maps.get(map);
    const s: Game = {
      id, mode: Modes.get(mode).id, level, map: arena.id, hour: typeof hour === 'string' ? hour as Game['hour'] : 'atardecer',
      score: [0, 0], round: 1, epoch: 0, winner: 0, events: [], time: 0,
      bots: [], players: [], bolts: [], kit: { ...arena.kit, wait: 0 }, phase: 'countdown', t: 0,
    };
    placeRound(s);
    return s;
  }

  // ---------- Jugadores ----------
  function fire(s: Game, kind: Kind, by: number, yaw: number, pitch: number, y: number, speed: number, weapon: WeaponId | null = null) {
    const p = (kind === 'player' ? s.players : s.bots)[by], flat = Math.cos(pitch);
    s.bolts.push({ x: p.x, y, z: p.z, dx: -Math.sin(yaw) * flat, dy: Math.sin(pitch), dz: -Math.cos(yaw) * flat, speed, kind, by, weapon, life: 2.5, age: 0 });
  }

  // Velocidad en el mundo: avance (vel) más desplazamiento lateral (side).
  function velocity(p: Player): Point {
    const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
    return { x: -sin * p.vel + cos * p.side, z: -cos * p.vel - sin * p.side };
  }

  const canWalk = (s: Game, i: number) => s.players[i].hp > 0 && (s.phase === 'play' || Modes.of(s).roams(s));

  // Giro directo de la vista (mouse o dedo), en radianes.
  function look(s: Game, i: number, yaw: number, pitch: number) {
    if (s.phase !== 'play' && s.phase !== 'countdown' && !Modes.of(s).roams(s)) return;
    const p = s.players[i];
    p.yaw = wrap(p.yaw + yaw);
    p.pitch = clamp(p.pitch + pitch, -MAX_PITCH, MAX_PITCH);
  }

  // Desvío entre la mira y el enemigo visible más centrado; null si no hay ninguno.
  function aimOffset(s: Game, i: number) {
    const p = s.players[i], chest = Modes.of(s).versus ? HUMAN_CHEST : CHEST;
    let best: { yaw: number; pitch: number } | null = null;
    for (const f of foes(s, i)) {
      const yaw = wrap(yawTo(p, f) - p.yaw);
      if ((!best || Math.abs(yaw) < Math.abs(best.yaw)) && sees(s, p, f)) best = { yaw, pitch: Math.atan2(chest - EYE, dist(p, f)) - p.pitch };
    }
    return best;
  }

  function walk(s: Game, i: number, input: Input, dt: number) {
    const p = s.players[i], turn = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    // El giro con teclas empieza lento para apuntar fino y acelera al mantenerlas.
    p.turnHeld = turn ? Math.min(PLAYER.turnRamp, p.turnHeld + dt) : 0;
    p.yaw = wrap(p.yaw + turn * dt * (PLAYER.slowTurn + (PLAYER.fastTurn - PLAYER.slowTurn) * p.turnHeld / PLAYER.turnRamp));
    const mx = input.moveX || 0, my = input.moveY || 0, norm = Math.max(1, Math.hypot(mx, my)), k = Math.min(1, dt * 11);
    const pace = 1 + (PLAYER.aiming - 1) * p.aim;
    p.vel += (my / norm * (my > 0 ? PLAYER.speed : PLAYER.back) * pace - p.vel) * k;
    p.side += (mx / norm * PLAYER.side * pace - p.side) * k;
    const v = velocity(p);
    p.x += v.x * dt; p.z += v.z * dt;
    collide(s, p);
  }

  // Coloca a un jugador que se mueve en otro dispositivo. Ignora datos que no sean números.
  type Own = 'x' | 'z' | 'yaw' | 'pitch' | 'vel' | 'side';
  function place(s: Game, i: number, m: Partial<Record<Own, unknown>>) {
    const keys: Own[] = ['x', 'z', 'yaw', 'pitch', 'vel', 'side'], p = s.players[i];
    if (!p || p.hp <= 0 || !keys.every(k => Number.isFinite(m[k]))) return;
    for (const k of keys) p[k] = m[k] as number;
    p.pitch = clamp(p.pitch, -MAX_PITCH, MAX_PITCH); p.vel = clamp(p.vel, -PLAYER.speed, PLAYER.speed); p.side = clamp(p.side, -PLAYER.speed, PLAYER.speed);
    collide(s, p);
  }

  // Cambia de arma; dice si cambió. En combate cuesta una pausa, y la espera del último disparo no se perdona.
  function arm(s: Game, i: number, weapon: unknown) {
    const p = s.players[i];
    if (!Weapons.has(weapon) || p.weapon === weapon) return false;
    p.weapon = weapon; p.aim = 0;
    if (s.phase === 'play') p.cool = Math.max(p.cool, SWAP);
    return true;
  }

  // Sube la mira mientras se pide; si no, o si no se puede jugar, la baja.
  function raise(s: Game, i: number, wants: unknown, dt: number) {
    const p = s.players[i], up = wants === true && p.hp > 0 && (s.phase !== 'roundEnd' || Modes.of(s).roams(s));
    p.aim = clamp(p.aim + (up ? dt : -dt) / Weapons.get(p.weapon).aim.time, 0, 1);
  }

  function shoot(s: Game, i: number, input: Input, dt: number) {
    const p = s.players[i], w = Weapons.get(p.weapon);
    p.cool -= dt;
    if (!input.fire || p.cool > (input.remote ? LATENCY : 0)) return;
    p.cool = Math.max(0, p.cool) + w.cooldown; p.shots++;
    const off = input.assist ? aimOffset(s, i) : null, near = off && Math.abs(off.yaw) < 0.07 && Math.abs(off.pitch) < 0.16, help = near ? 0.7 * w.assist * (input.assist || 0) : 0;
    const yaw = p.yaw + (near ? off.yaw * help : 0), pitch = p.pitch + (near ? off.pitch * help : 0);
    const wide = Weapons.spread(w.id, p.aim);
    for (let n = 0; n < w.pellets; n++) {
      const angle = w.spread && Math.random() * 2 * Math.PI, far = w.spread && Math.sqrt(Math.random()) * wide; // reparto parejo en un círculo
      fire(s, 'player', i, yaw + Math.cos(angle) * far, pitch + Math.sin(angle) * far, EYE, w.speed, w.id);
    }
    s.events.push({ type: 'shot', kind: 'player', by: i, weapon: w.id, x: p.x, z: p.z });
    for (const b of s.bots) if (!b.seen) b.goal = { x: p.x, z: p.z };
  }

  function stepRevive(s: Game, dt: number) {
    const { rescue } = Modes.of(s);
    if (!rescue) return;
    s.players.forEach((p, i) => {
      if (p.hp > 0) return;
      const helped = s.players.some(q => q.hp > 0 && dist(p, q) < rescue.range);
      p.revive = clamp(p.revive + (helped ? dt : -dt), 0, rescue.time);
      if (p.revive >= rescue.time) { p.hp = rescue.hp; p.revive = 0; s.events.push({ type: 'revive', by: i, x: p.x, z: p.z }); }
    });
  }

  // ---------- Robots ----------
  function chooseTarget(s: Game, b: Bot, dt: number) {
    b.retarget -= dt;
    if (b.retarget > 0 && s.players[b.target].hp > 0) return s.players[b.target];
    b.retarget = 1;
    const rank = (p: Player) => dist(b, p) + (sees(s, b, p) ? 0 : 100);
    const best = alive(s.players).sort((p, q) => rank(p) - rank(q))[0];
    b.target = s.players.indexOf(best);
    return best;
  }

  function stepBot(s: Game, index: number, dt: number) {
    const b = s.bots[index], p = chooseTarget(s, b, dt), L = LEVELS[s.level], visible = sees(s, b, p), d = dist(b, p) || 1e-6;
    b.seen = visible ? b.seen + dt : 0;
    if (visible) b.goal = { x: p.x, z: p.z };
    const wantsKit = Modes.of(s).botsHeal && b.hp <= 45 && s.kit.wait <= 0;

    let mx = 0, mz = 0;
    b.strafeT -= dt;
    if (b.strafeT <= 0) { b.strafe *= -1; b.strafeT = 0.8 + Math.random() * 1.6; }
    if (visible && !wantsKit) {
      const ux = (p.x - b.x) / d, uz = (p.z - b.z) / d, push = d > 14 ? 0.8 : d < 8 ? -0.9 : 0;
      mx = ux * push - uz * b.strafe; mz = uz * push + ux * b.strafe;
      b.think = 0;
    } else {
      b.think -= dt;
      if (b.think <= 0 || !b.step) {
        b.think = 0.25;
        if (!wantsKit && dist(b, b.goal) < 2) b.goal = { x: p.x + (Math.random() - 0.5) * 10, z: p.z + (Math.random() - 0.5) * 10 };
        b.step = nextStep(s, b, wantsKit ? s.kit : b.goal);
      }
      mx = b.step.x - b.x; mz = b.step.z - b.z;
      if (wantsKit && dist(b, s.kit) < 1.5) { mx = s.kit.x - b.x; mz = s.kit.z - b.z; }
    }
    const m = Math.hypot(mx, mz), k = Math.min(1, dt * 8), v = m > 0.05 ? L.speed / m : 0;
    b.vx += (mx * v - b.vx) * k; b.vz += (mz * v - b.vz) * k;
    const ox = b.x, oz = b.z;
    b.x += b.vx * dt; b.z += b.vz * dt;
    // Los robots no se amontonan.
    for (const o of s.bots) if (o !== b && o.hp > 0) {
      const gap = dist(b, o);
      if (gap < 1.5 && gap > 1e-6) { b.x += (b.x - o.x) / gap * (1.5 - gap) * 0.5; b.z += (b.z - o.z) / gap * (1.5 - gap) * 0.5; }
    }
    collide(s, b);
    if (visible && Math.hypot(b.x - ox, b.z - oz) < L.speed * dt * 0.25 && b.strafeT < 0.7) b.strafeT = 0;

    let aim = b.yaw;
    if (visible) {
      // Apunta un poco por delante si el jugador se mueve.
      const lead = d / L.bolt * L.lead, v = velocity(p);
      aim = yawTo(b, { x: p.x + v.x * lead, z: p.z + v.z * lead });
    } else if (m > 0.05) aim = Math.atan2(-mx, -mz);
    const off = wrap(aim - b.yaw);
    b.yaw = wrap(b.yaw + clamp(off, -L.turn * dt, L.turn * dt));
    b.cool -= dt;
    if (b.charge > 0) {
      b.charge -= dt;
      if (b.charge <= 0) { b.charge = 0; b.cool = L.cooldown * Modes.of(s).botRest(s) * (0.8 + Math.random() * 0.5); fire(s, 'bot', index, b.yaw + (Math.random() + Math.random() - 1) * L.error * 2, 0, CHEST, L.bolt); s.events.push({ type: 'shot', kind: 'bot', by: index, weapon: null, x: b.x, z: b.z }); }
    } else if (b.seen > L.react && b.cool <= 0 && Math.abs(off) < 0.12) b.charge = CHARGE;
  }

  // ---------- Disparos, botiquín y fases ----------
  function stepBolts(s: Game, dt: number) {
    const { versus } = Modes.of(s);
    for (const o of s.bolts) {
      const len = o.speed * dt, weapon = Weapons.get(o.weapon), targets: Fighter[] = o.kind === 'bot' ? alive(s.players) : foes(s, o.by), robots = o.kind === 'player' && !versus;
      let tt = Infinity, victim: Fighter | null = null;
      for (const v of targets) {
        const t = rayColumn(o, v, robots ? 0.7 : 0.55, robots ? BOT_TOP : 1.9);
        if (t < tt) { tt = t; victim = v; }
      }
      const ts = Math.min(rayCover(layout(s), o, 0.05), o.dy < 0 ? o.y / -o.dy : Infinity), t = Math.min(tt, ts, len);
      o.x += o.dx * t; o.y += o.dy * t; o.z += o.dz * t; o.life -= dt; o.age += dt;
      if (victim && tt <= len && tt < ts) {
        o.life = 0;
        victim.hp = Math.max(0, victim.hp - (o.kind === 'player' ? weapon.damage : LEVELS[s.level].damage));
        if (o.kind === 'player') s.players[o.by].hits += 1 / weapon.pellets;
        const kind = robots ? 'bot' : 'player', target = (robots ? s.bots : s.players as Fighter[]).indexOf(victim);
        s.events.push({ type: 'hit', kind, target, by: o.by, from: o.kind, x: o.x, y: o.y, z: o.z, dx: o.dx, dz: o.dz });
        if (victim.hp === 0) {
          s.events.push({ type: 'death', kind, target, x: victim.x, z: victim.z });
          if ('vel' in victim) { victim.vel = victim.side = 0; victim.revive = 0; }
          if (settle(s, kind, target)) return;
        }
      } else if (ts <= len || Math.hypot(o.x, o.z) > ARENA + Math.max(0, o.y - 3.4) * 1.48) { // las gradas suben en pendiente
        o.life = 0; s.events.push({ type: 'wall', kind: o.kind, by: o.by, x: o.x, y: o.y, z: o.z });
      }
    }
    s.bolts = s.bolts.filter(o => o.life > 0);
  }

  // Tras una caída, decide si termina la ronda.
  function settle(s: Game, kind: Kind, target: number) {
    if (Modes.of(s).versus) s.winner = 1 - target;
    else if (kind === 'bot' && !alive(s.bots).length) s.winner = 0;
    else if (kind === 'player' && !alive(s.players).length) s.winner = 1;
    else return false;
    s.score[s.winner]++;
    s.bolts = []; s.phase = 'roundEnd'; s.t = 2.6;
    return true;
  }
  function stepKit(s: Game, dt: number) {
    if (s.kit.wait > 0) { s.kit.wait -= dt; return; }
    const lists: [Kind, Fighter[]][] = [['player', s.players], ['bot', Modes.of(s).botsHeal ? s.bots : []]];
    for (const [kind, list] of lists) for (const e of list) {
      if (e.hp <= 0 || e.hp >= 100 || dist(e, s.kit) >= 1.3) continue;
      e.hp = Math.min(100, e.hp + HEAL); s.kit.wait = KIT_RESPAWN;
      s.events.push({ type: 'heal', kind, target: list.indexOf(e), x: s.kit.x, z: s.kit.z });
      return;
    }
  }

  // inputs: una entrada por jugador. Con remote, su posición llega por place().
  function step(s: Game, inputs: (Input | undefined)[], dt: number) {
    if (s.phase === 'over') return;
    s.players.forEach((_, i) => { arm(s, i, inputs[i]?.weapon); raise(s, i, inputs[i]?.aim, dt); });
    s.players.forEach((_, i) => { if (!inputs[i]?.remote && canWalk(s, i)) walk(s, i, inputs[i] || {}, dt); });
    if (s.phase !== 'play') {
      s.t -= dt;
      if (s.t > 0) return;
      if (s.phase === 'countdown') { s.phase = 'play'; s.events.push({ type: 'go' }); }
      else if (Modes.of(s).finished(s)) { s.phase = 'over'; s.events.push({ type: 'over' }); }
      else { s.round++; placeRound(s); s.events.push({ type: 'round' }); }
      return;
    }
    s.time += dt;
    s.players.forEach((p, i) => { if (p.hp > 0) shoot(s, i, inputs[i] || {}, dt); });
    s.bots.forEach((b, i) => { if (b.hp > 0) stepBot(s, i, dt); });
    stepRevive(s, dt); stepKit(s, dt); stepBolts(s, dt);
  }

  return {
    create, step, look, walk, place, arm, raise, canWalk, aimOffset, alive, foes, sees, collide, rayCover, nextStep, reach, layout, wrap, yawTo, dist,
    EYE, ARENA, BODY, PLAYER, SWAP, GATES, LEVELS,
  };
})();
