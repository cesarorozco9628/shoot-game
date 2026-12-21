// Reglas del juego, sin DOM ni gráficos. El estado es JSON plano.
// Ejes: x a la derecha, z hacia la cámara. Con yaw = 0 se mira hacia -z.
const Sim = (() => {
  const ARENA = 26, BODY = 0.6, WINS = 3, HEAL = 35, KIT_RESPAWN = 14;
  const EYE = 1.62, CHEST = 1.4, BOT_TOP = 2.5, WALL_TOP = 3.2, MAX_PITCH = 1.1;
  const PLAYER = { speed: 8, back: 6, side: 6.5, slowTurn: 0.8, fastTurn: 2.7, turnRamp: 0.35, cooldown: 0.27, bolt: 46, damage: 12 };
  const LEVELS = {
    facil:   { speed: 4.1, turn: 2.6, error: 0.085, react: 0.70, cooldown: 0.95, bolt: 24, damage: 8, lead: 0.5 },
    normal:  { speed: 5.0, turn: 3.6, error: 0.064, react: 0.44, cooldown: 0.70, bolt: 29, damage: 10, lead: 0.66 },
    dificil: { speed: 5.4, turn: 4.2, error: 0.060, react: 0.38, cooldown: 0.60, bolt: 32, damage: 11, lead: 0.75 },
  };
  const CHARGE = 0.22; // aviso visible antes de cada disparo del rival
  const PILLARS = [
    ...[[-6, -6], [6, -6], [-6, 6], [6, 6]].map(([x, z]) => ({ x, z, r: 1.1, top: 6.2 })),
    ...[[-14, -13], [14, -13], [-14, 13], [14, 13]].map(([x, z]) => ({ x, z, r: 1.4, top: 7.7 })),
  ];
  const WALLS = [
    { x: 0, z: -11, w: 7, d: 1.2 }, { x: 0, z: 11, w: 7, d: 1.2 },
    { x: -13, z: 0, w: 1.2, d: 7 }, { x: 13, z: 0, w: 1.2, d: 7 },
  ];

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const yawTo = (a, b) => Math.atan2(a.x - b.x, a.z - b.z);

  // Un rayo {x,y,z,dx,dy,dz} (dirección unitaria) contra volúmenes verticales que nacen
  // en el suelo. Cada función devuelve el tramo [entrada, salida] que queda dentro.
  const MISS = [Infinity, -Infinity];
  function slab(o, d, min, max) {
    if (Math.abs(d) < 1e-9) return o < min || o > max ? MISS : [-Infinity, Infinity];
    const a = (min - o) / d, b = (max - o) / d;
    return a < b ? [a, b] : [b, a];
  }
  function circle(q, c, r) {
    const ox = q.x - c.x, oz = q.z - c.z, a = q.dx * q.dx + q.dz * q.dz, k = ox * ox + oz * oz - r * r;
    if (a < 1e-9) return k > 0 ? MISS : [-Infinity, Infinity];
    const b = ox * q.dx + oz * q.dz, disc = b * b - a * k;
    if (disc < 0) return MISS;
    const root = Math.sqrt(disc);
    return [(-b - root) / a, (-b + root) / a];
  }
  function enter(...spans) {
    const near = Math.max(0, ...spans.map(t => t[0])), far = Math.min(...spans.map(t => t[1]));
    return near <= far ? near : Infinity;
  }
  const rayColumn = (q, c, r, h) => enter(circle(q, c, r), slab(q.y, q.dy, 0, h));
  const rayWall = (q, w, pad) => enter(slab(q.x, q.dx, w.x - w.w / 2 - pad, w.x + w.w / 2 + pad), slab(q.z, q.dz, w.z - w.d / 2 - pad, w.z + w.d / 2 + pad), slab(q.y, q.dy, 0, WALL_TOP));
  function rayCover(q, pad = 0) {
    let t = Infinity;
    for (const p of PILLARS) t = Math.min(t, rayColumn(q, p, p.r + pad, p.top));
    for (const w of WALLS) t = Math.min(t, rayWall(q, w, pad));
    return t;
  }
  function sees(a, b, pad = 0.1) {
    const d = dist(a, b) || 1e-6;
    return rayCover({ x: a.x, y: 1.5, z: a.z, dx: (b.x - a.x) / d, dy: 0, dz: (b.z - a.z) / d }, pad) >= d;
  }

  function collide(p) {
    for (const c of PILLARS) {
      const d = dist(p, c), min = c.r + BODY;
      if (d < min) { const k = min / (d || 1e-6); p.x = c.x + (p.x - c.x) * k; p.z = c.z + (p.z - c.z) * k; }
    }
    for (const w of WALLS) {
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

  // Navegación del rival: mapa de distancias sobre una rejilla de 1 m.
  const N = ARENA * 2 + 1, cell = v => clamp(Math.round(v) + ARENA, 0, N - 1), id = (i, j) => j * N + i;
  const free = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const p = { x: i - ARENA, z: j - ARENA };
    free[id(i, j)] = Math.hypot(p.x, p.z) < ARENA - 1
      && PILLARS.every(c => dist(p, c) > c.r + BODY + 0.15)
      && WALLS.every(w => Math.max(Math.abs(p.x - w.x) - w.w / 2, Math.abs(p.z - w.z) - w.d / 2) > BODY + 0.15);
  }
  const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const AROUND = [...SIDES, [1, 1], [1, -1], [-1, 1], [-1, -1]];
  function nearestFree(p) {
    let best = null, bd = Infinity;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (free[id(i, j)]) {
      const d = Math.hypot(i - ARENA - p.x, j - ARENA - p.z);
      if (d < bd) { bd = d; best = [i, j]; }
    }
    return best;
  }
  function nextStep(from, goal) {
    const [gi, gj] = nearestFree(goal), map = new Int32Array(N * N).fill(-1), queue = [[gi, gj]];
    map[id(gi, gj)] = 0;
    for (let q = 0; q < queue.length; q++) {
      const [i, j] = queue[q];
      for (const [a, b] of SIDES) {
        const u = i + a, v = j + b;
        if (u < 0 || v < 0 || u >= N || v >= N || !free[id(u, v)] || map[id(u, v)] >= 0) continue;
        map[id(u, v)] = map[id(i, j)] + 1; queue.push([u, v]);
      }
    }
    let [i, j] = nearestFree(from);
    for (let n = 0; n < 2; n++) {
      let best = map[id(i, j)], to = null;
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

  function placeRound(s) {
    s.player = { x: 0, z: 20, yaw: 0, pitch: 0, hp: 100, cool: 0, turnHeld: 0, vel: 0, side: 0 };
    s.bot = { x: 0, z: -20, yaw: Math.PI, hp: 100, cool: 1, charge: 0, seen: 0, strafe: Math.random() < 0.5 ? 1 : -1, strafeT: 1, think: 0, step: null, goal: { x: 0, z: 14 }, vx: 0, vz: 0 };
    s.bolts = []; s.kit = { x: 0, z: 0, wait: 0 };
    s.phase = 'countdown'; s.t = 2.4;
  }
  function create(level = 'normal') {
    const s = { level, score: [0, 0], round: 1, events: [], shots: 0, hits: 0, time: 0 };
    placeRound(s);
    return s;
  }

  function fire(s, who, yaw, pitch, y, speed) {
    const p = s[who], flat = Math.cos(pitch);
    s.bolts.push({ x: p.x, y, z: p.z, dx: -Math.sin(yaw) * flat, dy: Math.sin(pitch), dz: -Math.cos(yaw) * flat, speed, who, life: 2.5, age: 0 });
    s.events.push({ type: 'shot', who, x: p.x, z: p.z });
  }

  // Velocidad en el mundo: avance (vel) más desplazamiento lateral (side).
  function velocity(p) {
    const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
    return { x: -sin * p.vel + cos * p.side, z: -cos * p.vel - sin * p.side };
  }

  // Giro directo de la vista (mouse o dedo), en radianes.
  function look(s, yaw, pitch) {
    if (s.phase !== 'play' && s.phase !== 'countdown') return;
    s.player.yaw = wrap(s.player.yaw + yaw);
    s.player.pitch = clamp(s.player.pitch + pitch, -MAX_PITCH, MAX_PITCH);
  }

  // Desvío entre la mira y el pecho del rival; null si no está a la vista.
  function aimOffset(s) {
    const p = s.player, b = s.bot;
    if (!sees(p, b)) return null;
    return { yaw: wrap(yawTo(p, b) - p.yaw), pitch: Math.atan2(CHEST - EYE, dist(p, b)) - p.pitch };
  }

  // input: moveX y moveY entre -1 y 1 (derecha y adelante), left y right para girar
  // con teclas, fire, y assist entre 0 y 1 para la ayuda de puntería.
  function stepPlayer(s, input, dt) {
    const p = s.player, turn = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    // El giro con teclas empieza lento para apuntar fino y acelera al mantenerlas.
    p.turnHeld = turn ? Math.min(PLAYER.turnRamp, p.turnHeld + dt) : 0;
    p.yaw = wrap(p.yaw + turn * dt * (PLAYER.slowTurn + (PLAYER.fastTurn - PLAYER.slowTurn) * p.turnHeld / PLAYER.turnRamp));
    const mx = input.moveX || 0, my = input.moveY || 0, norm = Math.max(1, Math.hypot(mx, my)), k = Math.min(1, dt * 11);
    p.vel += (my / norm * (my > 0 ? PLAYER.speed : PLAYER.back) - p.vel) * k;
    p.side += (mx / norm * PLAYER.side - p.side) * k;
    const v = velocity(p);
    p.x += v.x * dt; p.z += v.z * dt;
    collide(p);
    p.cool -= dt;
    if (input.fire && p.cool <= 0) {
      p.cool = PLAYER.cooldown; s.shots++;
      const off = input.assist ? aimOffset(s) : null, near = off && Math.abs(off.yaw) < 0.07 && Math.abs(off.pitch) < 0.16, help = near ? 0.7 * input.assist : 0;
      fire(s, 'player', p.yaw + (near ? off.yaw * help : 0), p.pitch + (near ? off.pitch * help : 0), EYE, PLAYER.bolt);
      s.bot.goal = { x: p.x, z: p.z };
    }
  }

  function stepBot(s, dt) {
    const b = s.bot, p = s.player, L = LEVELS[s.level], visible = sees(b, p), d = dist(b, p);
    b.seen = visible ? b.seen + dt : 0;
    if (visible) b.goal = { x: p.x, z: p.z };
    const wantsKit = b.hp <= 45 && s.kit.wait <= 0;

    let mx = 0, mz = 0;
    b.strafeT -= dt;
    if (b.strafeT <= 0) { b.strafe *= -1; b.strafeT = 0.8 + Math.random() * 1.6; }
    if (visible && !wantsKit) {
      const ux = (p.x - b.x) / d, uz = (p.z - b.z) / d, push = d > 14 ? 0.8 : d < 8 ? -0.9 : 0;
      mx = ux * push - uz * b.strafe; mz = uz * push + ux * b.strafe;
      b.think = 0;
    } else {
      b.think -= dt;
      if (b.think <= 0) {
        b.think = 0.25;
        if (!wantsKit && dist(b, b.goal) < 2) b.goal = { x: p.x + (Math.random() - 0.5) * 10, z: p.z + (Math.random() - 0.5) * 10 };
        b.step = nextStep(b, wantsKit ? s.kit : b.goal);
      }
      mx = b.step.x - b.x; mz = b.step.z - b.z;
      if (wantsKit && dist(b, s.kit) < 1.5) { mx = s.kit.x - b.x; mz = s.kit.z - b.z; }
    }
    const m = Math.hypot(mx, mz), k = Math.min(1, dt * 8), v = m > 0.05 ? L.speed / m : 0;
    b.vx += (mx * v - b.vx) * k; b.vz += (mz * v - b.vz) * k;
    const ox = b.x, oz = b.z;
    b.x += b.vx * dt; b.z += b.vz * dt;
    collide(b);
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
      if (b.charge <= 0) { b.charge = 0; b.cool = L.cooldown * (0.8 + Math.random() * 0.5); fire(s, 'bot', b.yaw + (Math.random() + Math.random() - 1) * L.error * 2, 0, CHEST, L.bolt); }
    } else if (b.seen > L.react && b.cool <= 0 && Math.abs(off) < 0.12) b.charge = CHARGE;
  }

  function stepBolts(s, dt) {
    for (const o of s.bolts) {
      const target = o.who === 'player' ? 'bot' : 'player', len = o.speed * dt;
      const tt = rayColumn(o, s[target], target === 'bot' ? 0.7 : 0.55, target === 'bot' ? BOT_TOP : 1.85);
      const ts = Math.min(rayCover(o, 0.05), o.dy < 0 ? o.y / -o.dy : Infinity), t = Math.min(tt, ts, len);
      o.x += o.dx * t; o.y += o.dy * t; o.z += o.dz * t; o.life -= dt; o.age += dt;
      if (tt <= len && tt < ts) {
        const v = s[target], damage = target === 'bot' ? PLAYER.damage : LEVELS[s.level].damage;
        v.hp = Math.max(0, v.hp - damage); o.life = 0;
        if (target === 'bot') s.hits++;
        s.events.push({ type: 'hit', who: target, x: o.x, y: o.y, z: o.z, dx: o.dx, dz: o.dz });
        if (v.hp === 0) { endRound(s, target); return; }
      } else if (ts <= len || Math.hypot(o.x, o.z) > ARENA + Math.max(0, o.y - 3.4) * 1.48) { // las gradas suben en pendiente
        o.life = 0; s.events.push({ type: 'wall', who: o.who, x: o.x, y: o.y, z: o.z });
      }
    }
    s.bolts = s.bolts.filter(o => o.life > 0);
  }

  function endRound(s, loser) {
    s.score[loser === 'bot' ? 0 : 1]++;
    s.bolts = []; s.loser = loser; s.phase = 'roundEnd'; s.t = 2.6;
    s.events.push({ type: 'death', who: loser, x: s[loser].x, z: s[loser].z });
  }

  function stepKit(s, dt) {
    if (s.kit.wait > 0) { s.kit.wait -= dt; return; }
    for (const who of ['player', 'bot']) if (s[who].hp < 100 && dist(s[who], s.kit) < 1.3) {
      s[who].hp = Math.min(100, s[who].hp + HEAL); s.kit.wait = KIT_RESPAWN;
      s.events.push({ type: 'heal', who, x: 0, z: 0 });
      return;
    }
  }

  function step(s, input, dt) {
    if (s.phase === 'over') return;
    if (s.phase !== 'play') {
      s.t -= dt;
      if (s.t > 0) return;
      if (s.phase === 'countdown') { s.phase = 'play'; s.events.push({ type: 'go' }); }
      else if (Math.max(...s.score) >= WINS) { s.phase = 'over'; s.events.push({ type: 'over' }); }
      else { s.round++; placeRound(s); s.events.push({ type: 'round' }); }
      return;
    }
    s.time += dt;
    stepPlayer(s, input, dt); stepBot(s, dt); stepKit(s, dt); stepBolts(s, dt);
  }

  return { create, step, look, aimOffset, sees, collide, rayCover, nextStep, wrap, yawTo, dist, EYE, ARENA, BODY, WINS, PILLARS, WALLS, LEVELS };
})();
if (typeof module !== 'undefined') module.exports = Sim;
