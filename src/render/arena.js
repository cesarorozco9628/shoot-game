// La arena: cielo, luz, suelo, coberturas, muro con portones, gradas y público, según el mapa
// (maps.ts) y la hora (light.ts). Todo se pinta en código (sin imágenes) y se fusiona por
// material para dibujar poco.
import * as T from 'three';
import { Sim } from '../core/sim.ts';
import { Maps } from '../content/maps.ts';
import { Light } from '../content/light.ts';

export const Arena = (() => {
  const TAU = Math.PI * 2;
  const color = hex => new T.Color(hex);
  // La niebla se mezcla con el color ya convertido a pantalla; así queda más oscura y saturada que su hex.
  const haze = hex => { const c = color(hex); return c.setRGB(c.r, c.g, c.b, T.SRGBColorSpace); };
  // Lo mate va con Lambert: con Standard, la luz del cielo le daría un brillo que lo blanquea.
  const mat = (hex, more = {}) => new T.MeshLambertMaterial({ color: color(hex), ...more });
  const metal = (hex, more) => new T.MeshStandardMaterial({ color: color(hex), ...more });
  const TEAL = '#0f6b70', RED = '#f0385a', GOLD = '#ffc65c', STONE = '#f0c79a', BRICK = '#cf6a48', CREAM = '#fff3dc';
  const LAMP = 4.2; // brasero de noche: con esta caída suave alumbra hasta el centro
  const SUN = new T.Vector3(-30, 34, -40); // fija el lado del palco, sea la hora que sea

  // Colores de cada tema. podium: [fondo, banda, línea, paño claro, paño oscuro].
  const THEMES = {
    coliseo: {
      ground: '#e2a765', grains: ['#c98a4c33', '#f7cf9444', '#a8683a22'], line: '#fff3dcaa', center: '#0f6b7055', emblem: true,
      podium: ['#b5472f', TEAL, GOLD, '#c2543a', '#a33d29'], frame: '#e5a070', steps: '#cf8f63', trim: '#e5a070', arcade: '#c67a52',
      dark: '#3c1a27', cream: STONE, accent: TEAL, accent2: RED, awning: [RED, CREAM], flags: [RED, GOLD],
      crowd: [TEAL, RED, GOLD, CREAM, '#7a3148', '#4fb3a9'], wall: '#c8693f',
    },
    jardin: {
      ground: '#cfbf98', grains: ['#b9a98033', '#f4ead044', '#9c8a6022'], line: '#ffffffb0', center: '#3f7a3a66', emblem: false,
      podium: ['#efe8da', '#2f6b3a', GOLD, '#e4dac8', '#f6f0e4'], frame: '#f2ece0', steps: '#e4dccb', trim: '#fbf7ee', arcade: '#d9cfbc',
      dark: '#1f3326', cream: '#f7f1e4', accent: '#2f6b3a', accent2: '#4f9a58', awning: ['#3f8a4a', '#f4efe2'], flags: ['#3f8a4a', '#f4efe2'],
      crowd: ['#2f6b3a', '#f4efe2', '#c9a227', '#7fb26a', '#a33d29', '#e6dccb'], wall: '#cfc6b2',
    },
    cantera: {
      ground: '#c4875a', grains: ['#9a5e3433', '#e6b48444', '#7a442622'], line: '#f0d2a880', center: '#7a3a2244', emblem: false,
      podium: ['#8a5a36', '#5a3a22', '#d8a050', '#94623c', '#7c4e2e'], frame: '#b07a4e', steps: '#9a6a42', trim: '#b98a5c', arcade: '#a65a3a',
      dark: '#2a1610', cream: '#d8c7a0', accent: '#6a4428', accent2: '#c0502e', awning: ['#d8c7a0', '#b89f74'], flags: ['#c0502e', '#d8c7a0'],
      crowd: ['#8a5a36', '#c0502e', '#d8c7a0', '#6a7a3a', '#a05030', '#e0c890'], wall: '#9a5a3a',
    },
  };

  function painted(w, h, draw, repeat = false) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
    if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
    return t;
  }

  // ---------- geometría ----------
  function flat(geo, matrix) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new T.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    return g;
  }
  const at = (x = 0, y = 0, z = 0, ry = 0, rx = 0) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, 0, 'YXZ')), new T.Vector3(1, 1, 1));
  const facing = (x, z) => Math.atan2(-x, -z); // giro para mirar al centro desde (x, z)
  const sized = (x, y, z, sx, sy, sz, ry = 0) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(0, ry, 0)), new T.Vector3(sx, sy, sz));
  const tint = (g, hex) => { const c = color(hex), a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) a.set([c.r, c.g, c.b], i); g.setAttribute('color', new T.BufferAttribute(a, 3)); return g; };

  // Coordenadas de textura en metros. box: por la cara dominante. ring: alrededor de (cx, cz).
  function project(g, size, mode = 'box', cx = 0, cz = 0, sizeV = size) {
    const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
    for (let t = 0; t < p.count; t += 3) {
      let nx = 0, ny = 0, nz = 0;
      for (let k = t; k < t + 3; k++) { nx += n.getX(k); ny += n.getY(k); nz += n.getZ(k); }
      const up = Math.abs(ny) > 0.7 * Math.hypot(nx, ny, nz), side = Math.abs(nx) > Math.abs(nz), ring = [];
      for (let k = t; k < t + 3; k++) {
        const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
        let u, v = y / sizeV;
        if (up) { u = x / size; v = z / size; }
        else if (mode === 'ring') { u = Math.atan2(z - cz, x - cx); ring.push([k, Math.hypot(x - cx, z - cz)]); }
        else u = (side ? z : x) / size;
        uv[k * 2] = u; uv[k * 2 + 1] = v;
      }
      if (ring.length === 3) { // que un triángulo no dé la vuelta entera en la costura
        const a = ring.map(([k]) => uv[k * 2]), wide = Math.max(...a) - Math.min(...a) > Math.PI;
        ring.forEach(([k, r], i) => { uv[k * 2] = (a[i] + (wide && a[i] < 0 ? TAU : 0)) * r / size; });
      }
    }
    g.setAttribute('uv', new T.BufferAttribute(uv, 2));
    return g;
  }

  function merge(list) {
    const out = new T.BufferGeometry(), size = list.reduce((s, g) => s + g.attributes.position.count, 0);
    const names = [['position', 3], ['normal', 3], ['uv', 2]];
    if (list.every(g => g.attributes.color)) names.push(['color', 3]);
    for (const [name, n] of names) {
      const data = new Float32Array(size * n); let o = 0;
      for (const g of list) { data.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
      out.setAttribute(name, new T.BufferAttribute(data, n));
    }
    out.computeBoundingSphere();
    return out;
  }
  function piece(scene, list, material, cast = false) {
    const m = new T.Mesh(merge(list), material);
    m.castShadow = cast; m.receiveShadow = true; scene.add(m);
    return m;
  }

  // ---------- cielo, luz y reflejos ----------
  function sky(scene, P, halo = true) {
    const map = painted(1024, 512, (g, w, h) => {
      const f = g.createLinearGradient(0, 0, 0, h * 0.56);
      P.sky.stops.forEach(s => f.addColorStop(...s));
      g.fillStyle = f; g.fillRect(0, 0, w, h);
      if (P.stars) for (let i = 0; i < 520; i++) {
        const x = (i * 7919) % w, y = ((i * 104729) % 1000) / 1000 * h * 0.5, b = 0.35 + ((i * 31) % 10) / 15;
        g.fillStyle = `rgba(235,240,255,${b.toFixed(2)})`; g.beginPath(); g.arc(x, y, i % 9 ? 0.55 : 1.1, 0, 7); g.fill();
      }
      for (let i = 0; i < 26; i++) {
        const x = (i * 397) % w, y = h * (0.24 + ((i * 53) % 20) / 100), r = 40 + (i * 31) % 90;
        g.fillStyle = P.sky.clouds[i % 2];
        for (const o of [-w, 0, w]) { g.beginPath(); g.ellipse(x + o, y, r, 4 + i % 6, 0, 0, 7); g.fill(); }
      }
    });
    scene.add(new T.Mesh(new T.SphereGeometry(180, 48, 24), new T.MeshBasicMaterial({ map, side: T.BackSide, fog: false, toneMapped: false })));
    const disc = new T.Mesh(new T.CircleGeometry(P.disc.size, 48), new T.MeshBasicMaterial({ color: color(P.disc.color), fog: false, toneMapped: false }));
    const d = new T.Vector3(...P.disc.at).setLength(160);
    disc.position.copy(d); disc.lookAt(0, 0, 0); scene.add(disc);
    if (P.stars && halo) { // halo de la luna
      const halo = new T.Sprite(new T.SpriteMaterial({ map: painted(64, 64, g => { const f = g.createRadialGradient(32, 32, 0, 32, 32, 32); f.addColorStop(0, '#dfe6ff60'); f.addColorStop(1, '#dfe6ff00'); g.fillStyle = f; g.fillRect(0, 0, 64, 64); }), fog: false, toneMapped: false, depthWrite: false, blending: T.AdditiveBlending }));
      halo.position.copy(d.clone().multiplyScalar(0.98)); halo.scale.setScalar(P.disc.size * 5); scene.add(halo);
    }
  }

  // Las intensidades de light.ts van multiplicadas por PI: three.js mide la luz en unidades físicas.
  function lights(scene, P) {
    scene.add(new T.HemisphereLight(color(P.hemi.sky), color(P.hemi.ground), P.hemi.intensity * Math.PI));
    const sun = new T.DirectionalLight(color(P.sun.color), P.sun.intensity * Math.PI);
    sun.position.set(...P.sun.at).setLength(Math.hypot(...SUN.toArray())); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
    Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 5, far: 110 });
    scene.add(sun);
  }

  // Lo que reflejan las armaduras y el arma: el cielo de la hora, la arena y las gradas.
  function reflections(renderer, P, TH) {
    const place = new T.Scene(), basic = (hex, power = 1, side = T.FrontSide) => new T.MeshBasicMaterial({ color: color(hex).multiplyScalar(power), side });
    const night = P.stars, dim = night ? 0.7 : 0.8;
    sky(place, P, false);
    const floor = new T.Mesh(new T.CircleGeometry(60, 32), basic(TH.ground, dim)); floor.rotation.x = -Math.PI / 2; floor.position.y = -1.5; place.add(floor);
    const wall = new T.Mesh(new T.CylinderGeometry(50, 40, 14, 32, 1, true), basic(TH.wall, dim, T.BackSide)); wall.position.y = 5; place.add(wall);
    // El sol (o la luna), y una luz suave enfrente para que el metal no se apague a contraluz.
    const [sx, sy, sz] = new T.Vector3(...P.sun.at).setLength(60).toArray();
    for (const [x, y, z, r, hex, power] of [[sx, sy, sz, 9, P.glow[0], night ? 9 : 14], [20, 24, 45, 14, P.glow[1], night ? 3.6 : 3.2], [45, 20, -10, 9, P.hemi.sky, night ? 3 : 2.4]]) { const m = new T.Mesh(new T.SphereGeometry(r, 16, 12), basic(hex, power)); m.position.set(x, y, z); place.add(m); }
    const maker = new T.PMREMGenerator(renderer), map = maker.fromScene(place, 0.02, 0.1, 400);
    maker.dispose(); release(place);
    return map;
  }

  // Libera la memoria de la GPU de todo lo que cuelga de root.
  function release(root) {
    root.traverse(o => {
      o.geometry?.dispose(); o.dispose?.(); // dispose: el mapa de sombras de la luz y las copias del público
      for (const m of [].concat(o.material || [])) { m.map?.dispose(); m.dispose(); }
    });
  }

  // ---------- suelo ----------
  const toWall = (x, z, w) => Math.max(Math.abs(x - w.x) - w.w / 2, Math.abs(z - w.z) - w.d / 2);
  function ground(scene, L, TH) {
    const R = Sim.ARENA + 1, map = painted(1024, 1024, (g, w) => {
      g.fillStyle = TH.ground; g.fillRect(0, 0, w, w);
      for (let i = 0; i < 9000; i++) {
        g.fillStyle = TH.grains[i % 3];
        const r = Math.random() * 4 + 1; g.fillRect(Math.random() * w, Math.random() * w, r, r);
      }
      const c = w / 2, u = w / (R * 2);
      // surcos de rastrillo en círculos, muy suaves
      g.strokeStyle = '#c98a4c1c'; g.lineWidth = 3;
      for (let r = 6; r < 22; r += 0.9) { g.beginPath(); g.arc(c, c, r * u, 0, 7); g.stroke(); }
      g.strokeStyle = TH.line; g.lineWidth = 7;
      for (const r of [4, 22.5]) { g.beginPath(); g.arc(c, c, r * u, 0, 7); g.stroke(); }
      g.fillStyle = TH.center; g.beginPath(); g.arc(c, c, 4 * u, 0, 7); g.fill();
      if (!TH.emblem) return;
      // emblema de oro en el centro
      g.strokeStyle = '#ffc65c99'; g.lineWidth = 6;
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; g.beginPath(); g.moveTo(c + Math.cos(a) * 1.1 * u, c + Math.sin(a) * 1.1 * u); g.lineTo(c + Math.cos(a) * 3.3 * u, c + Math.sin(a) * 3.3 * u); g.stroke(); }
      g.beginPath(); g.arc(c, c, 1.1 * u, 0, 7); g.stroke();
    });
    const geo = new T.RingGeometry(0.01, R, 180, 64), p = geo.attributes.position, shade = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = -p.getY(i), r = Math.hypot(x, z);
      let k = 1 + 0.05 * Math.sin(x * 0.31 + Math.sin(z * 0.23) * 2) * Math.cos(z * 0.27 - x * 0.11);
      k *= 1 - 0.3 * Math.exp(-Math.max(0, Sim.ARENA - r) / 0.8);
      for (const w of L.walls) k *= 1 - 0.32 * Math.exp(-Math.max(0, toWall(x, z, w)) / 0.5);
      for (const c of L.pillars) k *= 1 - 0.32 * Math.exp(-Math.max(0, Math.hypot(x - c.x, z - c.z) - c.r) / 0.45);
      shade.set([k, k * 0.97, k * 0.94], i * 3);
    }
    geo.setAttribute('color', new T.BufferAttribute(shade, 3));
    const floor = new T.Mesh(geo, new T.MeshLambertMaterial({ map, vertexColors: true }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  }

  // ---------- coberturas ----------
  // Sillares pintados: hiladas de bloques con juntas claras y tonos que varían.
  function blocks(base, joint, tones) {
    return painted(512, 512, (g, w) => {
      g.fillStyle = joint; g.fillRect(0, 0, w, w);
      const rows = 4, h = w / rows;
      for (let r = 0; r < rows; r++) {
        const n = 2, bw = w / n, off = r % 2 ? bw / 2 : 0;
        for (let i = -1; i <= n; i++) {
          const x = i * bw + off, k = (r * 7 + i * 13 + 20) % tones.length;
          g.fillStyle = tones[k]; g.fillRect(x + 4, r * h + 4, bw - 8, h - 8);
          g.fillStyle = '#ffffff1f'; g.fillRect(x + 4, r * h + 4, bw - 8, 6);   // canto iluminado
          g.fillStyle = '#0000001a'; g.fillRect(x + 4, r * h + h - 10, bw - 8, 6); // canto en sombra
        }
      }
    }, true);
  }

  function cover(scene, L, env) {
    if (L.theme === 'jardin') return garden(scene, L, env);
    if (L.theme === 'cantera') return quarry(scene, L);
    const brick = [], stone = [], teal = [], gold = [], marble = [];
    const box = (list, size, sw, sh, sd, x, y, z) => list.push(project(flat(new T.BoxGeometry(sw, sh, sd), at(x, y, z)), size));
    for (const w of L.walls) {
      const long = w.w > w.d;
      box(brick, 2, w.w, 2.5, w.d, w.x, 1.25, w.z);
      box(teal, 2, w.w + 0.12, 0.35, w.d + 0.12, w.x, 0.18, w.z);
      box(stone, 2, w.w + 0.22, 0.28, w.d + 0.22, w.x, 2.62, w.z);
      box(gold, 2, w.w + 0.24, 0.06, w.d + 0.24, w.x, 2.47, w.z);
      for (let i = -2; i <= 2; i++) {
        const x = w.x + (long ? i * 1.5 : 0), z = w.z + (long ? 0 : i * 1.5);
        box(stone, 2, long ? 0.75 : 1.15, 0.5, long ? 1.15 : 0.75, x, 3.01, z);
        box(stone, 2, long ? 0.85 : 1.25, 0.08, long ? 1.25 : 0.85, x, 3.3, z);
      }
    }
    for (const c of L.pillars) {
      const r = c.r, top = c.top, shaft = top - 1.35;
      teal.push(flat(new T.CylinderGeometry(r, r, 0.5, 32), at(c.x, 0.25, c.z)));
      gold.push(flat(new T.CylinderGeometry(r * 0.97, r * 0.97, 0.12, 32), at(c.x, 0.56, c.z)));
      const col = new T.CylinderGeometry(r * 0.84, r * 0.92, shaft, 48, 6), cp = col.attributes.position;
      for (let i = 0; i < cp.count; i++) {
        const x = cp.getX(i), z = cp.getZ(i), y = cp.getY(i), a = Math.atan2(z, x), h = y / shaft + 0.5;
        if (Math.hypot(x, z) < 1e-4) continue;
        const k = (1 - 0.05 * Math.pow(Math.abs(Math.sin(a * 8)), 0.7)) * (1 + 0.04 * Math.sin(h * Math.PI));
        cp.setX(i, x * k); cp.setZ(i, z * k);
      }
      marble.push(flat(col.toNonIndexed().applyMatrix4(at(c.x, 0.62 + shaft / 2, c.z))));
      gold.push(flat(new T.CylinderGeometry(r * 0.9, r * 0.9, 0.1, 32), at(c.x, 0.62 + shaft - 0.05, c.z)));
      const cap = new T.LatheGeometry([[0, 0], [r * 0.86, 0], [r * 0.92, 0.1], [r * 1.12, 0.45], [r * 1.12, 0.58], [0, 0.58]].map(([a, b]) => new T.Vector2(a, b)), 32);
      teal.push(flat(cap, at(c.x, 0.62 + shaft, c.z)));
      stone.push(project(flat(new T.BoxGeometry(r * 2.3, 0.3, r * 2.3), at(c.x, top - 0.15, c.z)), 2));
      gold.push(flat(new T.BoxGeometry(r * 2.32, 0.06, r * 2.32), at(c.x, top - 0.33, c.z)));
    }
    const blockMap = blocks(BRICK, '#e9b48c', ['#cf6a48', '#c76243', '#d5714d', '#c25d40', '#d97a55']);
    piece(scene, brick, new T.MeshLambertMaterial({ map: blockMap }), true);
    piece(scene, stone, mat(STONE, { flatShading: true }), true);
    piece(scene, marble, mat(STONE, { flatShading: true }), true);
    piece(scene, teal, mat(TEAL), true);
    piece(scene, gold, metal(GOLD, { metalness: 0.3, roughness: 0.45 }), true);
  }

  // Jardín: setos recortados sobre bordillo de mármol, cipreses en macetón y fuente baja con chorro.
  function garden(scene, L, env) {
    const leaves = [], curb = [], pots = [], trees = [];
    const leafy = painted(256, 256, (g, w) => {
      let seed = 7;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      g.fillStyle = '#3c7638'; g.fillRect(0, 0, w, w);
      for (let i = 0; i < 2600; i++) { // hojas sueltas, con luz arriba y sombra abajo
        const x = rnd() * w, y = rnd() * w, r = 2 + rnd() * 5, k = rnd();
        g.fillStyle = k < 0.3 ? '#2c5f2c' : k < 0.6 ? '#4b8a42' : k < 0.85 ? '#5f9e50' : '#79b462';
        for (const [ox, oy] of [[0, 0], [-w, 0], [0, -w], [w, 0], [0, w]]) { g.beginPath(); g.ellipse(x + ox, y + oy, r, r * 0.7, k * 3, 0, 7); g.fill(); }
      }
    }, true);
    const box = (list, sw, sh, sd, x, y, z) => list.push(project(flat(new T.BoxGeometry(sw, sh, sd), at(x, y, z)), 1.6));
    let jet = null;
    for (const w of L.walls) {
      const top = w.top ?? 3.2;
      box(curb, w.w + 0.16, 0.3, w.d + 0.16, w.x, 0.15, w.z);
      box(leaves, w.w - 0.04, top - 0.42, w.d - 0.04, w.x, 0.3 + (top - 0.42) / 2, w.z);
      box(leaves, w.w - 0.24, 0.16, w.d - 0.24, w.x, top - 0.06, w.z);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) // bolas de boj en las esquinas
        curb.push(flat(new T.SphereGeometry(0.16, 10, 8), at(w.x + sx * w.w / 2, 0.42, w.z + sz * w.d / 2)));
    }
    for (const c of L.pillars) {
      if (c.top < 2) { // fuente
        const rim = new T.LatheGeometry([[c.r * 0.82, 0], [c.r, 0], [c.r, c.top * 0.75], [c.r * 1.05, c.top * 0.8], [c.r * 1.05, c.top * 0.9], [c.r * 0.9, c.top * 0.9], [c.r * 0.9, 0.2], [0, 0.2]].map(([a, b]) => new T.Vector2(a, b)), 40);
        curb.push(flat(rim, at(c.x, 0, c.z)));
        curb.push(flat(new T.CylinderGeometry(0.2, 0.32, c.top + 0.5, 16), at(c.x, (c.top + 0.5) / 2, c.z)));
        curb.push(flat(new T.CylinderGeometry(0.55, 0.2, 0.18, 20), at(c.x, c.top + 0.55, c.z)));
        const water = new T.Mesh(new T.CircleGeometry(c.r * 0.9, 40), new T.MeshStandardMaterial({ color: color('#58b9c9'), roughness: 0.08, metalness: 0.2, envMap: env, envMapIntensity: 0.6, transparent: true, opacity: 0.85 }));
        water.rotation.x = -Math.PI / 2; water.position.set(c.x, c.top * 0.72, c.z); scene.add(water);
        const drop = painted(64, 64, g => { const f = g.createRadialGradient(32, 32, 0, 32, 32, 32); f.addColorStop(0, '#ffffffd0'); f.addColorStop(0.5, '#bff3ffa0'); f.addColorStop(1, '#bff3ff00'); g.fillStyle = f; g.fillRect(0, 0, 64, 64); });
        const n = 90, pos = new Float32Array(n * 3), seed = Array.from({ length: n }, (_, i) => ({ a: i / n * TAU * 7, k: (i * 37 % n) / n }));
        const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3));
        const spray = new T.Points(geo, new T.PointsMaterial({ map: drop, size: 0.22, transparent: true, depthWrite: false, color: color('#e6fbff') }));
        spray.frustumCulled = false; scene.add(spray);
        jet = t => { // parábola desde la boca del surtidor hasta el agua
          seed.forEach((d, i) => { const u = (d.k + t * 0.55) % 1, r = u * c.r * 0.75, y = c.top + 0.62 + u * 1.4 - u * u * 2.2; pos.set([c.x + Math.cos(d.a) * r, Math.max(c.top * 0.72, y), c.z + Math.sin(d.a) * r], i * 3); });
          geo.attributes.position.needsUpdate = true;
        };
        jet(0);
        continue;
      }
      pots.push(flat(new T.CylinderGeometry(c.r * 0.75, c.r * 0.55, 0.6, 16), at(c.x, 0.3, c.z)));
      pots.push(flat(new T.TorusGeometry(c.r * 0.75, 0.05, 6, 16), at(c.x, 0.6, c.z, 0, Math.PI / 2)));
      trees.push(flat(new T.SphereGeometry(1, 14, 12), sized(c.x, 0.5 + (c.top - 0.5) / 2, c.z, c.r, (c.top - 0.5) / 2 + 0.05, c.r)));
    }
    piece(scene, leaves, new T.MeshLambertMaterial({ map: leafy }), true);
    piece(scene, curb, mat('#f2ece0'), true);
    piece(scene, pots, mat('#c8643c'), true);
    piece(scene, trees.map(g => project(g, 1.4)), new T.MeshLambertMaterial({ map: leafy, color: color('#cfe8c0') }), true);
    return jet;
  }

  // Cantera: rocas facetadas e irregulares y bloques a medio cortar con marcas de cincel.
  function quarry(scene, L) {
    const rocks = [], cut = [];
    const noise = (x, y, z) => { const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return h - Math.floor(h); };
    L.pillars.forEach((c, n) => {
      const g = new T.IcosahedronGeometry(1, 1), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.82 + 0.3 * noise(Math.round(x * 50) + n, Math.round(y * 50), Math.round(z * 50));
        p.setXYZ(i, x * k, Math.max(-0.35, y) * k, z * k);
      }
      g.computeVertexNormals();
      const hy = c.top / 1.25;
      rocks.push(tint(flat(g, sized(c.x, hy * 0.36, c.z, c.r * 1.05, hy, c.r * 1.05, n * 1.7)), ['#d0a06c', '#bf8c5c', '#dcb07c'][n % 3]));
      // cascotes al pie, sin choque: solo adorno
      for (let k = 0; k < 3; k++) {
        const a = n * 2.1 + k * 2.3, r = c.r + 0.35, q = new T.IcosahedronGeometry(0.22 + 0.08 * k, 0);
        rocks.push(tint(flat(q, at(c.x + Math.cos(a) * r, 0.12, c.z + Math.sin(a) * r, a)), '#b4825a'));
      }
    });
    const chisel = painted(256, 256, (g, w) => {
      g.fillStyle = '#d8c29a'; g.fillRect(0, 0, w, w);
      g.strokeStyle = '#b89e7444'; g.lineWidth = 2;
      for (let i = 0; i < 90; i++) { const x = (i * 53) % w, y = (i * 97) % w; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 14, y + 10); g.stroke(); }
      g.fillStyle = '#ffffff22'; g.fillRect(0, 0, w, 10); g.fillStyle = '#00000018'; g.fillRect(0, w - 10, w, 10);
    }, true);
    for (const w of L.walls) {
      const top = w.top ?? 3.2;
      cut.push(project(flat(new T.BoxGeometry(w.w, top, w.d), at(w.x, top / 2, w.z)), 1.6));
      cut.push(project(flat(new T.BoxGeometry(w.w * 0.45, 0.5, w.d * 0.8), at(w.x - w.w * 0.22, top + 0.25, w.z)), 1.6)); // bloque a medio sacar
    }
    piece(scene, rocks, new T.MeshLambertMaterial({ vertexColors: true, flatShading: true }), true);
    piece(scene, cut, new T.MeshLambertMaterial({ map: chisel }), true);
    return null;
  }

  // ---------- muro del borde, portones, palco, gradas ----------
  const GATES = [[0, -20], [-9, -19], [9, -19], [-19, -7], [19, -7], [-19, 7], [19, 7], [-9, 19], [9, 19], [0, 21]].map(([x, z]) => Math.atan2(z, x));
  const BOX = Math.atan2(SUN.z, SUN.x) + Math.PI; // el palco, frente al sol

  function stands(scene, TH) {
    const R = Sim.ARENA + 0.3, dark = [], frame = [], gold = [], teal = [], red = [], cream = [], arcade = [], trim = [];
    // Podio: franjas rojas, banda turquesa y línea de oro (se repite cada dos paños).
    const stripes = painted(256, 128, (g, w, h) => {
      const [base, band, line, a, b] = TH.podium;
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      g.fillStyle = band; g.fillRect(0, 0, w, 22);
      g.fillStyle = line; g.fillRect(0, 22, w, 6);
      for (let i = 0; i < 2; i++) { g.fillStyle = i ? b : a; g.fillRect(i * w / 2, 36, w / 2 - 6, h - 36); }
    }, true);
    const podium = project(flat(new T.CylinderGeometry(R, R, 3.4, 144, 1, true), at(0, 1.7, 0)), 1, 'ring', 0, 0, 3.4);
    const uv = podium.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) / 5.2);
    const wall = new T.Mesh(merge([podium]), new T.MeshLambertMaterial({ map: stripes, side: T.BackSide }));
    wall.receiveShadow = true; scene.add(wall);

    // Portones: arco de piedra con clave de oro, hueco oscuro y rastrillo que se recoge.
    const gates = [], iron = metal('#1c2a30', { metalness: 0.5, roughness: 0.45 });
    const arch = (w, h, d, out) => {
      const s = new T.Shape(); s.moveTo(-w / 2 - out, 0); s.lineTo(w / 2 + out, 0); s.lineTo(w / 2 + out, h + w / 2 + out * 0.7); s.lineTo(-w / 2 - out, h + w / 2 + out * 0.7); s.lineTo(-w / 2 - out, 0);
      const hole = new T.Path(); hole.moveTo(-w / 2, 0); hole.lineTo(-w / 2, h); hole.absarc(0, h, w / 2, Math.PI, 0, true); hole.lineTo(w / 2, 0); hole.lineTo(-w / 2, 0);
      s.holes.push(hole);
      return new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 1, curveSegments: 12 });
    };
    for (const a of GATES) {
      const x = Math.cos(a), z = Math.sin(a), face = facing(x, z);
      frame.push(flat(arch(2.2, 2.0, 0.28, 0.42), at(x * (R - 0.05), 0, z * (R - 0.05), face)));
      gold.push(flat(new T.BoxGeometry(0.42, 0.5, 0.36), at(x * (R - 0.22), 3.15, z * (R - 0.22), face)));
      const back = new T.Shape(); back.moveTo(-1.1, 0); back.lineTo(-1.1, 2.0); back.absarc(0, 2.0, 1.1, Math.PI, 0, true); back.lineTo(1.1, 0);
      dark.push(flat(new T.ShapeGeometry(back, 12), at(x * (R - 0.03), 0, z * (R - 0.03), face)));
      const bars = [];
      for (let i = -4; i <= 4; i++) bars.push(flat(new T.BoxGeometry(0.07, 3.1, 0.07), at(i * 0.24, -1.55, 0)));
      for (const y of [0.5, 1.3, 2.1, 2.8]) bars.push(flat(new T.BoxGeometry(2.1, 0.08, 0.06), at(0, y - 3.1, 0)));
      for (let i = -4; i <= 4; i++) bars.push(flat(new T.ConeGeometry(0.07, 0.18, 4), at(i * 0.24, -3.19, 0, 0, Math.PI)));
      const grid = new T.Mesh(merge(bars), iron); grid.castShadow = true;
      const holder = new T.Group(); holder.position.set(x * (R - 0.12), 3.1, z * (R - 0.12)); holder.rotation.y = face; holder.add(grid); scene.add(holder);
      gates.push({ bars: grid, x: x * (R - 1), z: z * (R - 1), lift: 0 });
    }

    // Paños con disco de oro entre portones, como antes.
    const ring = [...GATES].sort((p, q) => p - q), between = ring.map((a, i) => (a + (ring[i + 1] ?? ring[0] + TAU)) / 2);
    between.forEach((a, i) => {
      const x = Math.cos(a), z = Math.sin(a), face = facing(x, z);
      (i % 2 ? teal : red).push(flat(new T.BoxGeometry(2.2, 2.3, 0.06), at(x * (R - 0.12), 1.85, z * (R - 0.12), face)));
      gold.push(flat(new T.CylinderGeometry(0.55, 0.55, 0.04, 24), at(x * (R - 0.17), 1.85, z * (R - 0.17), face, Math.PI / 2)));
    });

    // Gradas: el mismo perfil escalonado que usa sim.ts para los choques.
    const steps = [new T.Vector2(R, 3.4)];
    for (let i = 0; i < 7; i++) { const r = R + 0.8 + i * 1.7, y = 3.4 + i * 1.15; steps.push(new T.Vector2(r, y), new T.Vector2(r, y + 1.15)); }
    steps.push(new T.Vector2(R + 13, 11.45));
    const lathe = new T.Mesh(new T.LatheGeometry(steps, 72), mat(TH.steps, { side: T.DoubleSide, flatShading: true }));
    lathe.receiveShadow = true; scene.add(lathe);
    // borde claro de cada escalón
    for (let i = 0; i < 7; i++) {
      const r = R + 0.8 + i * 1.7, y = 3.4 + i * 1.15 + 1.15;
      trim.push(flat(new T.CylinderGeometry(r - 0.02, r - 0.02, 0.1, 72, 1, true), at(0, y - 0.05, 0)));
    }

    // Arcada superior: 36 arcos con hueco real, pilastras y cornisa; sombra detrás.
    const RA = R + 13, n = 36, bay = TAU * RA / n;
    for (let i = 0; i < n; i++) {
      const a = (i + 0.5) / n * TAU, w = bay * 0.56, spring = 3.4, s = new T.Shape();
      s.moveTo(-bay / 2, 0); s.lineTo(bay / 2, 0); s.lineTo(bay / 2, 8.5); s.lineTo(-bay / 2, 8.5); s.lineTo(-bay / 2, 0);
      const hole = new T.Path(); hole.moveTo(-w / 2, 0.6); hole.lineTo(-w / 2, spring); hole.absarc(0, spring, w / 2, Math.PI, 0, true); hole.lineTo(w / 2, 0.6); hole.lineTo(-w / 2, 0.6);
      s.holes.push(hole);
      arcade.push(flat(new T.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, curveSegments: 10 }), at(Math.cos(a) * (RA + 1), 11.35, Math.sin(a) * (RA + 1), facing(Math.cos(a), Math.sin(a)))));
      const b = i / n * TAU;
      trim.push(flat(new T.BoxGeometry(0.75, 8.5, 0.3), at(Math.cos(b) * (RA - 0.1), 15.6, Math.sin(b) * (RA - 0.1), facing(Math.cos(b), Math.sin(b)))));
      // clave de oro sobre cada arco
      gold.push(flat(new T.BoxGeometry(0.4, 0.55, 0.2), at(Math.cos(a) * (RA - 0.08), 11.35 + spring + w / 2 + 0.2, Math.sin(a) * (RA - 0.08), facing(Math.cos(a), Math.sin(a)))));
    }
    trim.push(flat(new T.CylinderGeometry(RA - 0.25, RA - 0.25, 0.6, 144, 1, true), at(0, 19.6, 0)));
    trim.push(flat(new T.CylinderGeometry(RA - 0.2, RA - 0.2, 0.35, 144, 1, true), at(0, 11.5, 0)));
    dark.push(flat(new T.CylinderGeometry(RA + 4, RA + 4, 9, 72, 1, true), at(0, 15.8, 0)));
    dark.push(flat(new T.RingGeometry(RA, RA + 4, 72, 1), at(0, 11.36, 0, 0, -Math.PI / 2)));

    // Palco del emperador sobre el podio, con toldo turquesa y paño rojo.
    const bx = Math.cos(BOX), bz = Math.sin(BOX), face = facing(bx, bz), P = (r, y, s = 0) => [bx * r - bz * s, y, bz * r + bx * s];
    cream.push(flat(new T.BoxGeometry(7.4, 0.5, 3.6), at(...P(R + 1, 3.65), face)));
    cream.push(flat(new T.BoxGeometry(7.4, 1, 0.3), at(...P(R - 0.6, 4.4), face)));
    for (const s of [-3.3, -1.1, 1.1, 3.3]) cream.push(flat(new T.CylinderGeometry(0.2, 0.24, 3, 14), at(...P(R - 0.45, 5.4, s))));
    teal.push(flat(new T.BoxGeometry(8, 0.45, 4), at(...P(R + 1, 7.1), face)));
    const roof = new T.Shape(); roof.moveTo(-4.1, 0); roof.lineTo(4.1, 0); roof.lineTo(0, 1.4); roof.lineTo(-4.1, 0);
    teal.push(flat(new T.ExtrudeGeometry(roof, { depth: 4, bevelEnabled: false }), at(...P(R + 3, 7.32), face)));
    gold.push(flat(new T.BoxGeometry(8.1, 0.1, 4.1), at(...P(R + 1, 6.86), face)));
    red.push(flat(new T.BoxGeometry(6.6, 1.7, 0.05), at(...P(R - 0.78, 4.05), face)));
    gold.push(flat(new T.CylinderGeometry(0.5, 0.5, 0.04, 24), at(...P(R - 0.82, 4.05), face, Math.PI / 2)));

    piece(scene, frame, mat(TH.frame, { flatShading: true }), true);
    piece(scene, arcade, mat(TH.arcade, { side: T.DoubleSide }));
    piece(scene, trim, mat(TH.trim, { side: T.DoubleSide }));
    piece(scene, dark, new T.MeshBasicMaterial({ color: color(TH.dark), side: T.DoubleSide }));
    piece(scene, cream, mat(TH.cream, { flatShading: true }));
    piece(scene, teal, mat(TH.accent, { side: T.DoubleSide }));
    piece(scene, red, mat(TH.accent2, { side: T.DoubleSide }));
    piece(scene, gold, metal(GOLD, { metalness: 0.3, roughness: 0.45 }));
    return gates;
  }

  // Toldo a rayas en lo alto, solo en media vuelta.
  function awning(scene, TH) {
    const RA = Sim.ARENA + 13, sails = [], n = 16;
    for (let i = 0; i < n; i++) {
      const a0 = BOX + Math.PI * 0.3 + i / n * Math.PI * 1.2, a1 = a0 + Math.PI * 1.2 / n * 0.9, mid = (a0 + a1) / 2;
      const P = (a, r, y) => [Math.cos(a) * r, y, Math.sin(a) * r];
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(new Float32Array([...P(a0, RA, 20.2), ...P(a1, RA, 20.2), ...P(mid, RA - 8, 17.6)]), 3));
      g.computeVertexNormals(); g.setAttribute('uv', new T.BufferAttribute(new Float32Array(6), 2));
      const c = color(TH.awning[i % 2]); g.setAttribute('color', new T.BufferAttribute(new Float32Array([c.r, c.g, c.b, c.r, c.g, c.b, c.r, c.g, c.b]), 3));
      sails.push(g);
    }
    piece(scene, sails, new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true }));
  }

  // Braseros de bronce sobre el podio; la llama parpadea en update().
  // fires: 0..1, cuánto lucen; con 1 (de noche) cuatro braseros alumbran de verdad la arena.
  function braziers(scene, fires) {
    const R = Sim.ARENA + 0.1, bowls = [], flames = [], lamps = [];
    const fire = painted(64, 64, g => {
      const f = g.createRadialGradient(32, 40, 2, 32, 36, 30);
      [[0, '#fff6d8'], [0.25, '#ffc35a'], [0.6, '#ff6a1c88'], [1, '#ff3a0000']].forEach(s => f.addColorStop(...s));
      g.fillStyle = f; g.fillRect(0, 0, 64, 64);
    });
    const ring = [...GATES].sort((p, q) => p - q);
    ring.forEach((a0, i) => {
      const a = (a0 + (ring[i + 1] ?? ring[0] + TAU)) / 2, x = Math.cos(a) * R, z = Math.sin(a) * R;
      bowls.push(flat(new T.CylinderGeometry(0.45, 0.22, 0.34, 12), at(x, 4.15, z)));
      bowls.push(flat(new T.CylinderGeometry(0.07, 0.12, 0.62, 8), at(x, 3.7, z)));
      const s = new T.Sprite(new T.SpriteMaterial({ map: fire, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }));
      s.position.set(x, 4.7, z); s.base = 0.4 + 0.86 * fires; s.scale.set(0.95 * s.base, 1.35 * s.base, 1); scene.add(s); flames.push(s);
      if (fires >= 1 && i % 3 === 0) {
        const lamp = new T.PointLight(color('#ff9a4a'), LAMP, 30, 0.5); lamp.position.set(x * 0.94, 5.4, z * 0.94); scene.add(lamp); lamps.push(lamp);
      }
    });
    piece(scene, bowls, metal('#ffb84d', { metalness: 0.5, roughness: 0.35 }));
    return { flames, lamps };
  }

  function flags(scene, TH) {
    const R = Sim.ARENA + 13.3, list = [], poles = [];
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * TAU, x = Math.cos(a), z = Math.sin(a);
      poles.push(flat(new T.CylinderGeometry(0.09, 0.09, 5, 6), at(x * R, 22, z * R)));
      const shape = new T.Shape(); shape.moveTo(0, 0); shape.lineTo(3.4, -0.9); shape.lineTo(0, -1.8);
      const flag = new T.Mesh(new T.ShapeGeometry(shape), mat(TH.flags[i % 2], { side: T.DoubleSide }));
      flag.position.set(x * R, 24.4, z * R); scene.add(flag); list.push(flag);
    }
    piece(scene, poles, mat('#5a2a38'));
    return list;
  }

  function crowd(scene, TH, night) {
    const groups = [], o = new T.Object3D(), tones = TH.crowd, skin = ['#8a5238', '#c98a62', '#f0bd94', '#5f3527'];
    const inBox = a => Math.abs(Math.atan2(Math.sin(a - BOX), Math.cos(a - BOX))) < 0.17;
    for (let k = 0; k < 3; k++) {
      const n = 330, body = new T.InstancedMesh(new T.CylinderGeometry(0.26, 0.4, 0.85, 7), mat('#ffffff'), n), head = new T.InstancedMesh(new T.IcosahedronGeometry(0.25, 1), mat('#ffffff'), n), g = new T.Group();
      for (let i = 0; i < n; i++) {
        let a; do a = Math.random() * TAU; while (inBox(a));
        const row = Math.floor(Math.random() * 7), r = Sim.ARENA + 1.95 + row * 1.7, y = 4.55 + row * 1.15, s = 0.82 + Math.random() * 0.36;
        o.scale.set(s, s, s); o.position.set(Math.cos(a) * r, y + 0.4 * s, Math.sin(a) * r); o.updateMatrix(); body.setMatrixAt(i, o.matrix); body.setColorAt(i, color(tones[Math.floor(Math.random() * 6)]));
        o.position.y = y + 1.02 * s; o.updateMatrix(); head.setMatrixAt(i, o.matrix); head.setColorAt(i, color(skin[i % 4]));
      }
      body.frustumCulled = head.frustumCulled = false;
      g.add(body, head); scene.add(g); groups.push(g);
    }
    if (night) { // farolillos entre el público
      const n = 90, pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        let a; do a = Math.random() * TAU; while (inBox(a));
        const row = Math.floor(Math.random() * 7), r = Sim.ARENA + 1.95 + row * 1.7;
        pos.set([Math.cos(a) * r, 4.55 + row * 1.15 + 1.5, Math.sin(a) * r], i * 3);
      }
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3));
      const dot = painted(32, 32, g => { const f = g.createRadialGradient(16, 16, 0, 16, 16, 16); f.addColorStop(0, '#fff2c8'); f.addColorStop(0.3, '#ffb050c0'); f.addColorStop(1, '#ff803000'); g.fillStyle = f; g.fillRect(0, 0, 32, 32); });
      const lanterns = new T.Points(geo, new T.PointsMaterial({ map: dot, size: 0.9, transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false }));
      lanterns.frustumCulled = false; scene.add(lanterns);
    }
    return groups;
  }

  // Motas de polvo dorado flotando en la luz del atardecer.
  function dust(scene, tone, count = 170) {
    const pos = new Float32Array(count * 3), seed = [];
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * 23;
      seed.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, y: 0.4 + Math.random() * 6, p: Math.random() * TAU });
    }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    const dot = painted(32, 32, g => { const f = g.createRadialGradient(16, 16, 0, 16, 16, 16); f.addColorStop(0, '#fff4d0'); f.addColorStop(1, '#fff4d000'); g.fillStyle = f; g.fillRect(0, 0, 32, 32); });
    const points = new T.Points(geo, new T.PointsMaterial({ map: dot, size: 0.12, transparent: true, opacity: 0.75, depthWrite: false, blending: T.AdditiveBlending, color: color(tone) }));
    points.frustumCulled = false; scene.add(points);
    return t => {
      seed.forEach((d, i) => pos.set([d.x + Math.sin(t * 0.21 + d.p) * 1.2, d.y + Math.sin(t * 0.37 + d.p * 2) * 0.5, d.z + Math.cos(t * 0.17 + d.p) * 1.2], i * 3));
      geo.attributes.position.needsUpdate = true;
    };
  }

  // mapId: maps.ts; hourId: light.ts. Todo cuelga de group; dispose() lo quita y libera.
  function build(scene, renderer, mapId = 'coliseo', hourId = 'atardecer') {
    const L = Maps.get(mapId), TH = THEMES[L.theme], P = Light.preset(hourId), group = new T.Group();
    scene.add(group);
    scene.fog = new T.Fog(haze(P.fog.color), P.fog.near, P.fog.far);
    renderer.toneMappingExposure = P.exposure;
    const mirror = reflections(renderer, P, TH), environment = mirror.texture;
    sky(group, P); lights(group, P); ground(group, L, TH);
    const jet = cover(group, L, environment);
    const gates = stands(group, TH); awning(group, TH);
    const { flames, lamps } = braziers(group, P.fires), banners = flags(group, TH), fans = crowd(group, TH, P.stars);
    const drift = dust(group, P.stars ? '#b8c8ff' : '#ffd79a', P.stars ? 90 : 170);
    drift(0);
    return {
      map: L.id, hour: Light.resolve(hourId), group, environment, flags: banners, fans, gates,
      // foes: robots vivos [{x, z}]; un portón se abre si hay uno cerca. calm: reducir movimiento.
      update(t, dt, foes = [], calm = false) {
        if (!calm) {
          drift(t); jet?.(t);
          flames.forEach((s, i) => { const k = 1 + 0.12 * Math.sin(t * 13 + i * 1.7) + 0.08 * Math.sin(t * 23 + i); s.scale.set(0.95 * k * s.base, 1.35 * (2 - k) * s.base, 1); });
          lamps.forEach((l, i) => { l.intensity = LAMP * (1 + 0.08 * Math.sin(t * 11 + i * 2.3)); });
        }
        for (const g of gates) {
          const near = foes.some(f => Math.hypot(f.x - g.x, f.z - g.z) < 7.5);
          g.lift += ((near ? 2.5 : 0) - g.lift) * Math.min(1, dt * 3);
          g.bars.scale.y = 1 - g.lift / 3.1;
        }
      },
      dispose() { scene.remove(group); release(group); mirror.dispose(); },
    };
  }

  return { build };
})();
