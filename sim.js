// Reglas del juego, sin DOM ni gráficos. El estado es JSON plano.
// Ejes: x a la derecha, z hacia la cámara. Con yaw = 0 se mira hacia -z.
const Sim = (() => {
  const ARENA = 26, BODY = 0.6, HEAL = 35, KIT_RESPAWN = 14;
  const EYE = 1.62, CHEST = 1.4, HUMAN_CHEST = 1.1, BOT_TOP = 2.5, WALL_TOP = 3.2, MAX_PITCH = 1.1;
  const PLAYER = { speed: 8, back: 6, side: 6.5, slowTurn: 0.8, fastTurn: 2.7, turnRamp: 0.35, cooldown: 0.27, bolt: 46, damage: 12 };
  const LEVELS = {
    facil:   { speed: 4.1, turn: 2.6, error: 0.085, react: 0.70, cooldown: 0.95, bolt: 24, damage: 8, lead: 0.5 },
    normal:  { speed: 5.0, turn: 3.6, error: 0.064, react: 0.44, cooldown: 0.70, bolt: 29, damage: 10, lead: 0.66 },
    dificil: { speed: 5.4, turn: 4.2, error: 0.060, react: 0.38, cooldown: 0.60, bolt: 32, damage: 11, lead: 0.75 },
  };
  const WINS = { duel: 3, pvp: 5 }; // rondas para ganar
  const COOP = { waves: [2, 3, 3, 4, 5], botHp: 60, cooldown: 2.1, rest: 40, reviveTime: 3, reviveHp: 50, reviveRange: 2.2 };
  const GATES = [[0, -20], [-9, -19], [9, -19], [-19, -7], [19, -7], [-19, 7], [19, 7], [-9, 19], [9, 19], [0, 21]].map(([x, z]) => ({ x, z }));
  const CHARGE = 0.22; // aviso visible antes de cada disparo del rival
  const MAPS = typeof Maps !== 'undefined' ? Maps : require('./maps.js');
  const layout = s => MAPS.get(s.map);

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
  const rayWall = (q, w, pad) => enter(slab(q.x, q.dx, w.x - w.w / 2 - pad, w.x + w.w / 2 + pad), slab(q.z, q.dz, w.z - w.d / 2 - pad, w.z + w.d / 2 + pad), slab(q.y, q.dy, 0, w.top ?? WALL_TOP));
  // L: la arena de la partida (layout).
  function rayCover(L, q, pad = 0) {
    let t = Infinity;
    for (const p of L.pillars) t = Math.min(t, rayColumn(q, p, p.r + pad, p.top));
    for (const w of L.walls) t = Math.min(t, rayWall(q, w, pad));
    return t;
  }
  function sees(s, a, b, pad = 0.1) {
    const d = dist(a, b) || 1e-6;
    return rayCover(layout(s), { x: a.x, y: 1.5, z: a.z, dx: (b.x - a.x) / d, dy: 0, dz: (b.z - a.z) / d }, pad) >= d;
  }

  function collide(s, p) {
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
  const N = ARENA * 2 + 1, id = (i, j) => j * N + i, grids = {};
  function grid(L) {
    if (grids[L.id]) return grids[L.id];
    const free = new Uint8Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const p = { x: i - ARENA, z: j - ARENA };
      free[id(i, j)] = Math.hypot(p.x, p.z) < ARENA - 1
        && L.pillars.every(c => dist(p, c) > c.r + BODY + 0.15)
        && L.walls.every(w => Math.max(Math.abs(p.x - w.x) - w.w / 2, Math.abs(p.z - w.z) - w.d / 2) > BODY + 0.15);
    }
    return (grids[L.id] = free);
  }
  const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const AROUND = [...SIDES, [1, 1], [1, -1], [-1, 1], [-1, -1]];
  function nearestFree(free, p) {
    let best = null, bd = Infinity;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (free[id(i, j)]) {
      const d = Math.hypot(i - ARENA - p.x, j - ARENA - p.z);
      if (d < bd) { bd = d; best = [i, j]; }
    }
    return best;
  }
  // Distancia en pasos desde la meta a cada celda libre (-1 si no se llega).
  function field(free, goal) {
    const [gi, gj] = nearestFree(free, goal), map = new Int32Array(N * N).fill(-1), queue = [[gi, gj]];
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
  function reach(s, from, goal) {
    const free = grid(layout(s)), [i, j] = nearestFree(free, from);
    return field(free, goal)[id(i, j)] >= 0;
  }
  function nextStep(s, from, goal) {
    const free = grid(layout(s)), map = field(free, goal);
    let [i, j] = nearestFree(free, from);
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

  // ---------- Partida ----------
  // s.players y s.bots son listas; quien tiene hp 0 está caído. s.winner vale 0 si ganan
  // los jugadores (o el jugador 0 en 1 contra 1) y 1 en el otro caso.
  const newPlayer = (x, z, yaw) => ({ x, z, yaw, pitch: 0, hp: 100, cool: 0, turnHeld: 0, vel: 0, side: 0, revive: 0, shots: 0, hits: 0 });
  const newBot = (x, z, hp) => ({
    x, z, hp, yaw: Math.atan2(x, z), cool: 1, charge: 0, seen: 0, strafe: Math.random() < 0.5 ? 1 : -1, strafeT: 1,
    think: 0, step: null, goal: { x: 0, z: 14 }, target: 0, retarget: 0, vx: 0, vz: 0,
  });
  const alive = list => list.filter(e => e.hp > 0);
  const foes = (s, i) => alive(s.mode === 'pvp' ? s.players.filter((_, j) => j !== i) : s.bots);

  function spawnPlayers(s, spots) {
    s.players = spots.map(([x, z, yaw], i) => Object.assign(newPlayer(x, z, yaw), s.players?.[i] && { shots: s.players[i].shots, hits: s.players[i].hits }));
    s.epoch++;
  }
  function placeRound(s) {
    s.bots = [];
    if (s.mode === 'pvp') spawnPlayers(s, [[0, 20, 0], [0, -20, Math.PI]]);
    else if (s.mode === 'duel') { spawnPlayers(s, [[0, 20, 0]]); s.bots = [newBot(0, -20, 100)]; }
    else {
      if (s.round === 1) spawnPlayers(s, [[-3, 20, 0], [3, 20, 0]]);
      else for (const p of s.players) { p.hp = p.hp > 0 ? Math.min(100, p.hp + COOP.rest) : COOP.reviveHp; p.revive = 0; }
      const room = p => Math.min(...s.players.map(q => dist(p, q)));
      s.bots = [...GATES].sort((a, b) => room(b) - room(a)).slice(0, COOP.waves[s.round - 1]).map(g => newBot(g.x, g.z, COOP.botHp));
    }
    s.bolts = []; s.kit = { ...layout(s).kit, wait: 0 };
    s.phase = 'countdown'; s.t = s.mode === 'duel' ? 2.4 : 3.4;
  }
  // map: id de arena (maps.js); hour: id de hora de luz, solo para el dibujo.
  function create({ mode = 'duel', level = 'normal', map = 'coliseo', hour = 'atardecer', id = 0 } = {}) {
    const s = { id, mode, level, map: MAPS.get(map).id, hour: typeof hour === 'string' ? hour : 'atardecer', score: [0, 0], round: 1, epoch: 0, winner: 0, events: [], time: 0 };
    placeRound(s);
    return s;
  }

  // ---------- Jugadores ----------
  function fire(s, kind, by, yaw, pitch, y, speed) {
    const p = (kind === 'player' ? s.players : s.bots)[by], flat = Math.cos(pitch);
    s.bolts.push({ x: p.x, y, z: p.z, dx: -Math.sin(yaw) * flat, dy: Math.sin(pitch), dz: -Math.cos(yaw) * flat, speed, kind, by, life: 2.5, age: 0 });
    s.events.push({ type: 'shot', kind, by, x: p.x, z: p.z });
  }

  // Velocidad en el mundo: avance (vel) más desplazamiento lateral (side).
  function velocity(p) {
    const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
    return { x: -sin * p.vel + cos * p.side, z: -cos * p.vel - sin * p.side };
  }

  // Entre oleadas del cooperativo se puede seguir caminando.
  const betweenWaves = s => s.mode === 'coop' && (s.phase === 'countdown' && s.round > 1 || s.phase === 'roundEnd' && s.winner === 0);
  const canWalk = (s, i) => s.players[i].hp > 0 && (s.phase === 'play' || betweenWaves(s));

  // Giro directo de la vista (mouse o dedo), en radianes.
  function look(s, i, yaw, pitch) {
    if (s.phase !== 'play' && s.phase !== 'countdown' && !betweenWaves(s)) return;
    const p = s.players[i];
    p.yaw = wrap(p.yaw + yaw);
    p.pitch = clamp(p.pitch + pitch, -MAX_PITCH, MAX_PITCH);
  }

  // Desvío entre la mira y el enemigo visible más centrado; null si no hay ninguno.
  function aimOffset(s, i) {
    const p = s.players[i], chest = s.mode === 'pvp' ? HUMAN_CHEST : CHEST;
    let best = null;
    for (const f of foes(s, i)) {
      const yaw = wrap(yawTo(p, f) - p.yaw);
      if ((!best || Math.abs(yaw) < Math.abs(best.yaw)) && sees(s, p, f)) best = { yaw, pitch: Math.atan2(chest - EYE, dist(p, f)) - p.pitch };
    }
    return best;
  }

  // input: moveX y moveY entre -1 y 1 (derecha y adelante), left y right para girar
  // con teclas, fire, y assist entre 0 y 1 para la ayuda de puntería.
  function walk(s, i, input, dt) {
    const p = s.players[i], turn = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    // El giro con teclas empieza lento para apuntar fino y acelera al mantenerlas.
    p.turnHeld = turn ? Math.min(PLAYER.turnRamp, p.turnHeld + dt) : 0;
    p.yaw = wrap(p.yaw + turn * dt * (PLAYER.slowTurn + (PLAYER.fastTurn - PLAYER.slowTurn) * p.turnHeld / PLAYER.turnRamp));
    const mx = input.moveX || 0, my = input.moveY || 0, norm = Math.max(1, Math.hypot(mx, my)), k = Math.min(1, dt * 11);
    p.vel += (my / norm * (my > 0 ? PLAYER.speed : PLAYER.back) - p.vel) * k;
    p.side += (mx / norm * PLAYER.side - p.side) * k;
    const v = velocity(p);
    p.x += v.x * dt; p.z += v.z * dt;
    collide(s, p);
  }

  // Coloca a un jugador que se mueve en otro dispositivo. Ignora datos que no sean números.
  function place(s, i, m) {
    const keys = ['x', 'z', 'yaw', 'pitch', 'vel', 'side'], p = s.players[i];
    if (!p || p.hp <= 0 || !keys.every(k => Number.isFinite(m[k]))) return;
    for (const k of keys) p[k] = m[k];
    p.pitch = clamp(p.pitch, -MAX_PITCH, MAX_PITCH); p.vel = clamp(p.vel, -PLAYER.speed, PLAYER.speed); p.side = clamp(p.side, -PLAYER.speed, PLAYER.speed);
    collide(s, p);
  }

  function shoot(s, i, input, dt) {
    const p = s.players[i];
    p.cool -= dt;
    if (!input.fire || p.cool > 0) return;
    p.cool = PLAYER.cooldown; p.shots++;
    const off = input.assist ? aimOffset(s, i) : null, near = off && Math.abs(off.yaw) < 0.07 && Math.abs(off.pitch) < 0.16, help = near ? 0.7 * input.assist : 0;
    fire(s, 'player', i, p.yaw + (near ? off.yaw * help : 0), p.pitch + (near ? off.pitch * help : 0), EYE, PLAYER.bolt);
    for (const b of s.bots) if (!b.seen) b.goal = { x: p.x, z: p.z };
  }

  function stepRevive(s, dt) {
    if (s.mode !== 'coop') return;
    s.players.forEach((p, i) => {
      if (p.hp > 0) return;
      const helped = s.players.some(q => q.hp > 0 && dist(p, q) < COOP.reviveRange);
      p.revive = clamp(p.revive + (helped ? dt : -dt), 0, COOP.reviveTime);
      if (p.revive >= COOP.reviveTime) { p.hp = COOP.reviveHp; p.revive = 0; s.events.push({ type: 'revive', by: i, x: p.x, z: p.z }); }
    });
  }

  // ---------- Robots ----------
  function chooseTarget(s, b, dt) {
    b.retarget -= dt;
    if (b.retarget > 0 && s.players[b.target].hp > 0) return s.players[b.target];
    b.retarget = 1;
    const rank = p => dist(b, p) + (sees(s, b, p) ? 0 : 100);
    const best = alive(s.players).sort((p, q) => rank(p) - rank(q))[0];
    b.target = s.players.indexOf(best);
    return best;
  }

  function stepBot(s, index, dt) {
    const b = s.bots[index], p = chooseTarget(s, b, dt), L = LEVELS[s.level], visible = sees(s, b, p), d = dist(b, p) || 1e-6;
    b.seen = visible ? b.seen + dt : 0;
    if (visible) b.goal = { x: p.x, z: p.z };
    const wantsKit = s.mode === 'duel' && b.hp <= 45 && s.kit.wait <= 0;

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
    const off = wrap(aim - b.yaw), rest = s.mode === 'coop' ? COOP.cooldown : 1;
    b.yaw = wrap(b.yaw + clamp(off, -L.turn * dt, L.turn * dt));
    b.cool -= dt;
    if (b.charge > 0) {
      b.charge -= dt;
      if (b.charge <= 0) { b.charge = 0; b.cool = L.cooldown * rest * (0.8 + Math.random() * 0.5); fire(s, 'bot', index, b.yaw + (Math.random() + Math.random() - 1) * L.error * 2, 0, CHEST, L.bolt); }
    } else if (b.seen > L.react && b.cool <= 0 && Math.abs(off) < 0.12) b.charge = CHARGE;
  }

  // ---------- Disparos, botiquín y fases ----------
  function stepBolts(s, dt) {
    for (const o of s.bolts) {
      const len = o.speed * dt, targets = o.kind === 'bot' ? alive(s.players) : foes(s, o.by), robots = o.kind === 'player' && s.mode !== 'pvp';
      let tt = Infinity, victim = null;
      for (const v of targets) {
        const t = rayColumn(o, v, robots ? 0.7 : 0.55, robots ? BOT_TOP : 1.9);
        if (t < tt) { tt = t; victim = v; }
      }
      const ts = Math.min(rayCover(layout(s), o, 0.05), o.dy < 0 ? o.y / -o.dy : Infinity), t = Math.min(tt, ts, len);
      o.x += o.dx * t; o.y += o.dy * t; o.z += o.dz * t; o.life -= dt; o.age += dt;
      if (tt <= len && tt < ts) {
        o.life = 0;
        victim.hp = Math.max(0, victim.hp - (o.kind === 'player' ? PLAYER.damage : LEVELS[s.level].damage));
        if (o.kind === 'player') s.players[o.by].hits++;
        const kind = robots ? 'bot' : 'player', target = (robots ? s.bots : s.players).indexOf(victim);
        s.events.push({ type: 'hit', kind, target, by: o.by, from: o.kind, x: o.x, y: o.y, z: o.z, dx: o.dx, dz: o.dz });
        if (victim.hp === 0) {
          s.events.push({ type: 'death', kind, target, x: victim.x, z: victim.z });
          if (kind === 'player') { victim.vel = victim.side = 0; victim.revive = 0; }
          if (settle(s, kind, target)) return;
        }
      } else if (ts <= len || Math.hypot(o.x, o.z) > ARENA + Math.max(0, o.y - 3.4) * 1.48) { // las gradas suben en pendiente
        o.life = 0; s.events.push({ type: 'wall', kind: o.kind, by: o.by, x: o.x, y: o.y, z: o.z });
      }
    }
    s.bolts = s.bolts.filter(o => o.life > 0);
  }

  // Tras una caída, decide si termina la ronda.
  function settle(s, kind, target) {
    if (s.mode === 'pvp') s.winner = 1 - target;
    else if (kind === 'bot' && !alive(s.bots).length) s.winner = 0;
    else if (kind === 'player' && !alive(s.players).length) s.winner = 1;
    else return false;
    s.score[s.winner]++;
    s.bolts = []; s.phase = 'roundEnd'; s.t = 2.6;
    return true;
  }
  function finished(s) {
    if (s.mode === 'coop') return s.winner === 1 || s.round >= COOP.waves.length;
    return Math.max(...s.score) >= WINS[s.mode];
  }

  function stepKit(s, dt) {
    if (s.kit.wait > 0) { s.kit.wait -= dt; return; }
    for (const [kind, list] of [['player', s.players], ['bot', s.mode === 'duel' ? s.bots : []]]) for (const e of list) {
      if (e.hp <= 0 || e.hp >= 100 || dist(e, s.kit) >= 1.3) continue;
      e.hp = Math.min(100, e.hp + HEAL); s.kit.wait = KIT_RESPAWN;
      s.events.push({ type: 'heal', kind, target: list.indexOf(e), x: s.kit.x, z: s.kit.z });
      return;
    }
  }

  // inputs: una entrada por jugador. Con remote, su posición llega por place().
  function step(s, inputs, dt) {
    if (s.phase === 'over') return;
    s.players.forEach((p, i) => { if (!inputs[i]?.remote && canWalk(s, i)) walk(s, i, inputs[i] || {}, dt); });
    if (s.phase !== 'play') {
      s.t -= dt;
      if (s.t > 0) return;
      if (s.phase === 'countdown') { s.phase = 'play'; s.events.push({ type: 'go' }); }
      else if (finished(s)) { s.phase = 'over'; s.events.push({ type: 'over' }); }
      else { s.round++; placeRound(s); s.events.push({ type: 'round' }); }
      return;
    }
    s.time += dt;
    s.players.forEach((p, i) => { if (p.hp > 0) shoot(s, i, inputs[i] || {}, dt); });
    s.bots.forEach((b, i) => { if (b.hp > 0) stepBot(s, i, dt); });
    stepRevive(s, dt); stepKit(s, dt); stepBolts(s, dt);
  }

  return {
    create, step, look, walk, place, canWalk, aimOffset, alive, foes, sees, collide, rayCover, nextStep, reach, layout, wrap, yawTo, dist,
    EYE, ARENA, BODY, WINS, COOP, PLAYER, GATES, LEVELS,
  };
})();
if (typeof module !== 'undefined') module.exports = Sim;
