// El coliseo: cielo, luz, suelo, coberturas, muro con portones, gradas y público.
// Las texturas son fotos de Poly Haven (CC0). Se piden en segundo plano: hasta que
// llegan, cada material se ve de un color liso parecido al de su foto.
const Arena = (() => {
  const T = window.THREE;
  if (!T) return null;
  const TAU = Math.PI * 2;
  const color = hex => new T.Color(hex).convertSRGBToLinear();
  const PHOTOS = ['arena', 'arenisca', 'marmol', 'enlucido'];
  const FILES = ['textures/cielo.jpg', ...PHOTOS.flatMap(n => ['color', 'relieve', 'rugosidad'].map(k => `textures/${n}-${k}.jpg`))];
  // Dirección del sol del cielo de foto (mismo rumbo), más alto para que la arena quede iluminada.
  const SUN = new T.Vector3(0.759, 0.72, 0.651).normalize();

  // ---------- geometría ----------
  // Todo se fusiona por material: pocas llamadas de dibujo aunque haya muchas piezas.
  function flat(geo, matrix) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    if (!g.attributes.normal) g.computeVertexNormals();
    return g;
  }
  const at = (x = 0, y = 0, z = 0, ry = 0, rx = 0) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, 0)), new T.Vector3(1, 1, 1));

  // Coordenadas de textura en metros (size = metros que ocupa la foto).
  // box: proyección por la cara dominante. ring: alrededor del eje vertical (cx, cz).
  function project(g, size, mode = 'box', cx = 0, cz = 0) {
    const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
    for (let t = 0; t < p.count; t += 3) {
      let nx = 0, ny = 0, nz = 0;
      for (let k = t; k < t + 3; k++) { nx += n.getX(k); ny += n.getY(k); nz += n.getZ(k); }
      const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz), up = ay > 0.7 * Math.hypot(nx, ny, nz);
      const us = [];
      for (let k = t; k < t + 3; k++) {
        const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
        let u, v;
        if (up) { u = x; v = z; }
        else if (mode === 'ring') { const r = Math.hypot(x - cx, z - cz); u = Math.atan2(z - cz, x - cx); us.push([k, r]); v = y; }
        else if (ax > az) { u = z; v = y; } else { u = x; v = y; }
        uv[k * 2] = u / size; uv[k * 2 + 1] = v / size;
      }
      if (us.length === 3) { // la costura de atan2: que un triángulo no dé la vuelta entera
        const a = us.map(([k]) => uv[k * 2]), lo = Math.min(...a), hi = Math.max(...a);
        us.forEach(([k, r], i) => { let u = a[i]; if (hi - lo > Math.PI && u < 0) u += TAU; uv[k * 2] = u * r / size; });
      }
    }
    g.setAttribute('uv', new T.BufferAttribute(uv, 2));
    return g;
  }

  function merge(list) {
    const out = new T.BufferGeometry(), size = list.reduce((s, g) => s + g.attributes.position.count, 0);
    for (const [name, n] of [['position', 3], ['normal', 3], ['uv', 2]]) {
      const data = new Float32Array(size * n); let o = 0;
      for (const g of list) { data.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
      out.setAttribute(name, new T.BufferAttribute(data, n));
    }
    if (list.every(g => g.attributes.color)) {
      const data = new Float32Array(size * 3); let o = 0;
      for (const g of list) { data.set(g.attributes.color.array, o); o += g.attributes.color.array.length; }
      out.setAttribute('color', new T.BufferAttribute(data, 3));
    }
    out.computeBoundingSphere();
    return out;
  }

  function piece(list, material, { cast = false, receive = true } = {}) {
    const m = new T.Mesh(merge(list), material);
    m.castShadow = cast; m.receiveShadow = receive;
    return m;
  }

  // ---------- materiales de foto ----------
  function photos(renderer) {
    const loader = new T.TextureLoader(), aniso = Math.min(renderer.capabilities.getMaxAnisotropy(), matchMedia('(pointer: coarse)').matches ? 4 : 8);
    const bases = { arena: '#b9a27a', arenisca: '#b59f80', marmol: '#c4b192', enlucido: '#9a6a52' };
    const sets = {};
    for (const name of PHOTOS) {
      const set = sets[name] = { color: null, relieve: null, rugosidad: null, users: [] };
      for (const kind of ['color', 'relieve', 'rugosidad']) {
        loader.load(`textures/${name}-${kind}.jpg`, t => {
          t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = aniso;
          if (kind === 'color') t.encoding = T.sRGBEncoding;
          set[kind] = t;
          for (const m of set.users) dress(m, set);
        }, undefined, () => { /* sin foto: se queda el color liso */ });
      }
    }
    function dress(m, set) {
      if (set.color && !m.map) { m.map = set.color; m.color.copy(m.userData.tint); }
      if (set.relieve && !m.normalMap) { m.normalMap = set.relieve; m.normalScale.set(m.userData.bump, m.userData.bump); }
      if (set.rugosidad && !m.roughnessMap) { m.roughnessMap = set.rugosidad; m.roughness = 1; }
      m.needsUpdate = true;
    }
    // tint multiplica la foto (sombrear o teñir); bump es la fuerza del relieve.
    return (name, { tint = '#ffffff', bump = 1, side = T.FrontSide, vertexColors = false } = {}) => {
      const m = new T.MeshStandardMaterial({ color: color(bases[name]).multiply(color(tint)), roughness: 0.92, side, vertexColors });
      m.userData = { tint: color(tint), bump };
      sets[name].users.push(m); dress(m, sets[name]);
      return m;
    };
  }

  // ---------- cielo, luz y reflejos ----------
  function sky(scene, renderer, onEnvironment) {
    // Mientras llega la foto: un degradado de atardecer con el mismo tono.
    const c = document.createElement('canvas'); c.width = 512; c.height = 256;
    const g = c.getContext('2d'), f = g.createLinearGradient(0, 0, 0, 256);
    [[0, '#5d86b5'], [0.38, '#9fb7cf'], [0.49, '#e9d2b4'], [0.53, '#b9b0a6'], [1, '#6f7787']].forEach(s => f.addColorStop(...s));
    g.fillStyle = f; g.fillRect(0, 0, 512, 256);
    const fallback = new T.CanvasTexture(c); fallback.encoding = T.sRGBEncoding; fallback.mapping = T.EquirectangularReflectionMapping;
    scene.background = fallback;
    const maker = new T.PMREMGenerator(renderer);
    const environment = maker.fromEquirectangular(fallback).texture;
    new T.TextureLoader().load('textures/cielo.jpg', t => {
      t.encoding = T.sRGBEncoding; t.mapping = T.EquirectangularReflectionMapping;
      scene.background = t;
      onEnvironment(maker.fromEquirectangular(t).texture);
      maker.dispose();
    }, undefined, () => maker.dispose());
    return environment;
  }

  function lights(scene) {
    scene.add(new T.HemisphereLight(color('#b7cbe0'), color('#9c7f5e'), 0.62));
    const sun = new T.DirectionalLight(color('#ffdcb0'), 2.35);
    sun.position.copy(SUN).multiplyScalar(60); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
    Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 5, far: 130 });
    scene.add(sun);
  }

  // ---------- suelo ----------
  // Distancia con signo a una cobertura (negativa dentro): para oscurecer su pie.
  const toWall = (x, z, w) => Math.max(Math.abs(x - w.x) - w.w / 2, Math.abs(z - w.z) - w.d / 2);
  function ground(scene, photo) {
    const R = Sim.ARENA + 1, geo = new T.RingGeometry(0.01, R, 180, 64), p = geo.attributes.position, shade = new Float32Array(p.count * 3);
    geo.rotateX(-Math.PI / 2);
    const uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z);
      uv.setXY(i, x / 2.4, z / 2.4);
      // Manchas grandes de arena removida y apisonada, para que no se note la repetición.
      let k = 1 + 0.07 * Math.sin(x * 0.31 + Math.sin(z * 0.23) * 2) * Math.cos(z * 0.27 - x * 0.11) + 0.05 * Math.sin(x * 0.9 + z * 1.3) * Math.sin(z * 0.7 - x * 0.4);
      k *= 1 - 0.07 * Math.exp(-(((r - 13) / 4) ** 2)); // anillo pisado entre columnas
      // Sombra suave al pie del muro y de cada cobertura.
      k *= 1 - 0.38 * Math.exp(-Math.max(0, Sim.ARENA - r) / 0.9);
      for (const w of Sim.WALLS) k *= 1 - 0.42 * Math.exp(-Math.max(0, toWall(x, z, w)) / 0.55);
      for (const c of Sim.PILLARS) k *= 1 - 0.42 * Math.exp(-Math.max(0, Math.hypot(x - c.x, z - c.z) - c.r) / 0.5);
      shade.set([k, k * 0.985, k * 0.97], i * 3);
    }
    geo.setAttribute('color', new T.BufferAttribute(shade, 3));
    const floor = new T.Mesh(geo, photo('arena', { bump: 0.55, vertexColors: true }));
    floor.receiveShadow = true; scene.add(floor);
    // Líneas de cal gastadas.
    const lime = new T.MeshStandardMaterial({ color: color('#efe6d2'), roughness: 1, transparent: true, opacity: 0.42, depthWrite: false });
    for (const r of [4, 22.5]) {
      const ring = new T.Mesh(new T.RingGeometry(r - 0.07, r + 0.07, 128), lime);
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.012; ring.receiveShadow = true; scene.add(ring);
    }
  }

  // ---------- coberturas ----------
  // Mismas medidas que los volúmenes de choque de sim.js.
  function cover(scene, photo) {
    const stone = [], marble = [];
    for (const w of Sim.WALLS) {
      const long = w.w > w.d, add = (sw, sh, sd, x, y, z) => stone.push(project(flat(new T.BoxGeometry(sw, sh, sd), at(w.x + x, y, w.z + z)), 3));
      add(w.w, 2.5, w.d, 0, 1.25, 0);
      add(w.w + 0.16, 0.26, w.d + 0.16, 0, 2.62, 0);            // remate
      add(w.w + 0.1, 0.3, w.d + 0.1, 0, 0.15, 0);                // zócalo
      for (let i = -2; i <= 2; i++) add(long ? 0.72 : 1.05, 0.5, long ? 1.05 : 0.72, long ? i * 1.5 : 0, 3, long ? 0 : i * 1.5); // almenas
    }
    for (const c of Sim.PILLARS) {
      // Base de dos escalones redondos, fuste estriado con éntasis, capitel toscano y ábaco.
      const r = c.r, top = c.top, shaft = top - 1.25;
      stone.push(project(flat(new T.CylinderGeometry(r, r, 0.28, 40), at(c.x, 0.14, c.z)), 3, 'ring', c.x, c.z));
      stone.push(project(flat(new T.CylinderGeometry(r * 0.9, r * 0.94, 0.24, 40), at(c.x, 0.4, c.z)), 3, 'ring', c.x, c.z));
      const col = new T.CylinderGeometry(r * 0.86, r * 0.94, shaft, 64, 8), cp = col.attributes.position;
      for (let i = 0; i < cp.count; i++) {
        const x = cp.getX(i), z = cp.getZ(i), y = cp.getY(i), a = Math.atan2(z, x), h = (y + shaft / 2) / shaft;
        if (Math.abs(Math.abs(y) - shaft / 2) < 1e-4 && Math.hypot(x, z) < 1e-4) continue; // centro de las tapas
        const flute = 1 - 0.045 * Math.pow(Math.abs(Math.sin(a * 10)), 0.6), bulge = 1 + 0.035 * Math.sin(h * Math.PI);
        cp.setX(i, x * flute * bulge); cp.setZ(i, z * flute * bulge);
      }
      col.computeVertexNormals();
      marble.push(project(flat(col, at(c.x, 0.52 + shaft / 2, c.z)), 1.5, 'ring', c.x, c.z));
      const cap = new T.LatheGeometry([[0, 0], [r * 0.88, 0], [r * 0.94, 0.08], [r * 0.9, 0.14], [r * 0.95, 0.2], [r * 1.08, 0.5], [r * 1.08, 0.56], [0, 0.56]].map(([a, b]) => new T.Vector2(a, b)), 40);
      marble.push(project(flat(cap, at(c.x, 0.52 + shaft, c.z)), 1.5, 'ring', c.x, c.z));
      marble.push(project(flat(new T.BoxGeometry(r * 2.2, 0.17, r * 2.2), at(c.x, top - 0.085, c.z)), 1.5));
    }
    scene.add(piece(stone, photo('arenisca', { tint: '#f3e6d4', bump: 1.1 }), { cast: true }));
    scene.add(piece(marble, photo('marmol', { tint: '#f6efe4', bump: 0.6 }), { cast: true }));
  }

  // ---------- muro del borde, portones, palco y gradas ----------
  const GATES = [[0, -20], [-9, -19], [9, -19], [-19, -7], [19, -7], [-19, 7], [19, 7], [-9, 19], [9, 19], [0, 21]].map(([x, z]) => Math.atan2(z, x));
  const BOX = Math.atan2(-SUN.z, -SUN.x); // el palco mira al sol

  function stands(scene, photo) {
    const R = Sim.ARENA + 0.3, stone = [], dark = [], plaster = [], marble = [], cloth = [];
    // Podio: muro enlucido con cornisa y zócalo de piedra.
    plaster.push(project(flat(new T.CylinderGeometry(R, R, 3.4, 144, 1, true), at(0, 1.7, 0)), 2, 'ring'));
    stone.push(project(flat(new T.CylinderGeometry(R - 0.16, R - 0.16, 0.36, 144, 1, true), at(0, 3.25, 0)), 3, 'ring'));
    stone.push(project(flat(new T.CylinderGeometry(R - 0.08, R - 0.08, 0.4, 144, 1, true), at(0, 0.2, 0)), 3, 'ring'));

    // Portones: marco de piedra en arco, hueco oscuro y rastrillo de hierro (animado aparte).
    const gates = [], iron = new T.MeshStandardMaterial({ color: color('#2b2724'), metalness: 0.7, roughness: 0.55 });
    const arch = (w, h, d) => { // panel con hueco en arco
      const s = new T.Shape(); s.moveTo(-w / 2 - 0.55, 0); s.lineTo(w / 2 + 0.55, 0); s.lineTo(w / 2 + 0.55, h + w / 2 + 0.35); s.lineTo(-w / 2 - 0.55, h + w / 2 + 0.35); s.lineTo(-w / 2 - 0.55, 0);
      const hole = new T.Path(); hole.moveTo(-w / 2, 0); hole.lineTo(-w / 2, h); hole.absarc(0, h, w / 2, Math.PI, 0, true); hole.lineTo(w / 2, 0); hole.lineTo(-w / 2, 0);
      s.holes.push(hole);
      return new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 12 });
    };
    for (const a of GATES) {
      const x = Math.cos(a), z = Math.sin(a), face = Math.atan2(-x, -z), m = at(x * (R - 0.22), 0, z * (R - 0.22), face);
      stone.push(project(flat(arch(2.2, 2.05, 0.3), m), 3, 'ring'));
      const back = new T.Shape(); back.moveTo(-1.1, 0); back.lineTo(-1.1, 2.05); back.absarc(0, 2.05, 1.1, Math.PI, 0, true); back.lineTo(1.1, 0);
      dark.push(project(flat(new T.ShapeGeometry(back, 12), at(x * (R - 0.04), 0, z * (R - 0.04), face)), 2, 'ring'));
      const bars = [];
      // colgado desde arriba (y = 3,1): al abrirse se recoge hacia el dintel
      for (let i = -4; i <= 4; i++) bars.push(flat(new T.BoxGeometry(0.06, 3.1, 0.06), at(i * 0.24, -1.55, 0)));
      for (const y of [0.55, 1.35, 2.15, 2.85]) bars.push(flat(new T.BoxGeometry(2.1, 0.07, 0.05), at(0, y - 3.1, 0)));
      for (const g of bars) g.setAttribute('uv', new T.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      const grid = new T.Mesh(merge(bars), iron); grid.castShadow = true;
      const holder = new T.Group(); holder.position.set(x * (R - 0.14), 3.1, z * (R - 0.14)); holder.rotation.y = face; holder.add(grid); scene.add(holder);
      gates.push({ bars: grid, x: x * (R - 1), z: z * (R - 1), lift: 0 });
    }

    // Gradas: el mismo perfil escalonado que usa sim.js para los choques.
    const steps = [new T.Vector2(R, 3.4)];
    for (let i = 0; i < 7; i++) { const r = R + 0.8 + i * 1.7, y = 3.4 + i * 1.15; steps.push(new T.Vector2(r, y), new T.Vector2(r, y + 1.15)); }
    steps.push(new T.Vector2(R + 13, 11.45));
    const lathe = new T.LatheGeometry(steps, 96).toNonIndexed(); lathe.computeVertexNormals(); // caras planas
    stone.push(project(lathe, 3, 'ring'));

    // Arcada superior: 36 arcos con hueco real y una pared en sombra detrás.
    const RA = R + 13, n = 36, bay = TAU * RA / n;
    for (let i = 0; i < n; i++) {
      const a = (i + 0.5) / n * TAU, s = new T.Shape(), w = bay * 0.56, spring = 3.6;
      s.moveTo(-bay / 2, 0); s.lineTo(bay / 2, 0); s.lineTo(bay / 2, 8.5); s.lineTo(-bay / 2, 8.5); s.lineTo(-bay / 2, 0);
      const hole = new T.Path(); hole.moveTo(-w / 2, 0.5); hole.lineTo(-w / 2, spring); hole.absarc(0, spring, w / 2, Math.PI, 0, true); hole.lineTo(w / 2, 0.5); hole.lineTo(-w / 2, 0.5);
      s.holes.push(hole);
      const g = new T.ExtrudeGeometry(s, { depth: 1.1, bevelEnabled: false, curveSegments: 10 });
      stone.push(project(flat(g, at(Math.cos(a) * RA, 11.35, Math.sin(a) * RA, Math.atan2(-Math.cos(a), -Math.sin(a)) + Math.PI)), 3, 'ring'));
      // pilastra adosada entre arcos
      const b = i / n * TAU;
      stone.push(project(flat(new T.BoxGeometry(0.7, 8.5, 0.35), at(Math.cos(b) * (RA - 0.15), 15.6, Math.sin(b) * (RA - 0.15), Math.atan2(-Math.cos(b), -Math.sin(b)))), 3));
    }
    stone.push(project(flat(new T.CylinderGeometry(RA - 0.3, RA - 0.3, 0.5, 144, 1, true), at(0, 19.6, 0)), 3, 'ring')); // cornisa
    dark.push(project(flat(new T.CylinderGeometry(RA + 3.5, RA + 3.5, 9, 72, 1, true), at(0, 15.8, 0)), 3, 'ring'));
    dark.push(project(flat(new T.RingGeometry(RA, RA + 3.5, 72, 1), at(0, 11.36, 0, 0, -Math.PI / 2)), 3));

    // Palco del emperador sobre el podio, de cara al sol.
    const bx = Math.cos(BOX), bz = Math.sin(BOX), face = Math.atan2(-bx, -bz), P = (r, y, side = 0) => [bx * r - bz * side, y, bz * r + bx * side];
    stone.push(project(flat(new T.BoxGeometry(7, 0.45, 3.2), at(...P(R + 0.9, 3.6), face)), 3));
    stone.push(project(flat(new T.BoxGeometry(7, 1, 0.3), at(...P(R - 0.55, 4.3), face)), 3));
    for (const s of [-3.1, -1.05, 1.05, 3.1]) marble.push(project(flat(new T.CylinderGeometry(0.2, 0.23, 3, 20), at(...P(R - 0.4, 5.3, s))), 1.5, 'ring', ...[P(R - 0.4, 0, s)[0], P(R - 0.4, 0, s)[2]]));
    stone.push(project(flat(new T.BoxGeometry(7.6, 0.5, 3.6), at(...P(R + 0.9, 7.05), face)), 3));
    const roof = new T.Shape(); roof.moveTo(-3.9, 0); roof.lineTo(3.9, 0); roof.lineTo(0, 1.3); roof.lineTo(-3.9, 0);
    stone.push(project(flat(new T.ExtrudeGeometry(roof, { depth: 3.6, bevelEnabled: false }), at(...P(R - 0.9, 7.3), face + Math.PI)), 3));
    cloth.push(flat(new T.PlaneGeometry(6.4, 1.6), at(...P(R - 0.72, 4.1), face + Math.PI)));
    cloth.push(flat(new T.PlaneGeometry(6.6, 2.6, 1, 1), at(...P(R + 2.3, 5.2), face + Math.PI)));
    for (const g of cloth) project(g, 2);

    // Se ven desde dentro del anillo: doble cara.
    const both = T.DoubleSide;
    scene.add(piece(plaster, photo('enlucido', { tint: '#e8d6c8', bump: 1, side: both })));
    scene.add(piece(stone, photo('arenisca', { tint: '#efe2d0', bump: 1, side: both })));
    scene.add(piece(marble, photo('marmol', { tint: '#f3ebe0', bump: 0.6, side: both })));
    scene.add(piece(dark, new T.MeshStandardMaterial({ color: color('#2a211c'), roughness: 1, side: T.DoubleSide }), { receive: false }));
    scene.add(piece(cloth, new T.MeshStandardMaterial({ color: color('#6b1d2a'), roughness: 0.9, side: T.DoubleSide })));
    return gates;
  }

  // Toldo de lona: velas en la parte alta, separadas, solo en media vuelta.
  function awning(scene) {
    const RA = Sim.ARENA + 13.3, sails = [], n = 14;
    for (let i = 0; i < n; i++) {
      const a0 = BOX + Math.PI * 0.35 + i / n * Math.PI * 1.1, a1 = a0 + Math.PI * 1.1 / n * 0.86;
      const g = new T.BufferGeometry(), pts = [];
      const outer = a => [Math.cos(a) * RA, 20, Math.sin(a) * RA], inner = a => [Math.cos(a) * (RA - 8.5), 17.2, Math.sin(a) * (RA - 8.5)], mid = (a0 + a1) / 2;
      pts.push(...outer(a0), ...outer(a1), ...inner(mid));
      g.setAttribute('position', new T.BufferAttribute(new Float32Array(pts), 3)); g.computeVertexNormals();
      g.setAttribute('uv', new T.BufferAttribute(new Float32Array(6), 2));
      const k = i % 2 ? 1 : 0.88; g.setAttribute('color', new T.BufferAttribute(new Float32Array([k, k, k, k, k, k, k, k, k]), 3));
      sails.push(g);
    }
    const m = new T.Mesh(merge(sails), new T.MeshStandardMaterial({ color: color('#d8c7a6'), roughness: 1, side: T.DoubleSide, vertexColors: true }));
    m.receiveShadow = true; scene.add(m);
  }

  // Braseros sobre el podio, entre los portones; la llama parpadea en update().
  function braziers(scene) {
    const R = Sim.ARENA + 0.05, bowls = [], flames = [];
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), f = g.createRadialGradient(32, 40, 2, 32, 36, 30);
    [[0, '#fff6d8'], [0.25, '#ffc35a'], [0.6, '#ff6a1c88'], [1, '#ff3a0000']].forEach(s => f.addColorStop(...s));
    g.fillStyle = f; g.fillRect(0, 0, 64, 64);
    const fire = new T.CanvasTexture(c); fire.encoding = T.sRGBEncoding;
    const ring = [...GATES].sort((a, b) => a - b);
    for (let i = 0; i < ring.length; i++) {
      const a = (ring[i] + (ring[i + 1] ?? ring[0] + TAU)) / 2;
      const x = Math.cos(a) * R, z = Math.sin(a) * R;
      bowls.push(flat(new T.CylinderGeometry(0.42, 0.22, 0.32, 16, 1, true), at(x, 4.15, z)));
      bowls.push(flat(new T.CylinderGeometry(0.06, 0.1, 0.62, 8), at(x, 3.7, z)));
      const s = new T.Sprite(new T.SpriteMaterial({ map: fire, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, color: color('#ffd7a0') }));
      s.position.set(x, 4.65, z); s.scale.set(0.9, 1.3, 1); scene.add(s); flames.push(s);
    }
    for (const b of bowls) b.setAttribute('uv', new T.BufferAttribute(new Float32Array(b.attributes.position.count * 2), 2));
    scene.add(piece(bowls, new T.MeshStandardMaterial({ color: color('#3b2b22'), metalness: 0.6, roughness: 0.5, side: T.DoubleSide })));
    return flames;
  }

  function flags(scene) {
    const R = Sim.ARENA + 13.3, list = [], poles = [];
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * TAU, x = Math.cos(a), z = Math.sin(a);
      poles.push(flat(new T.CylinderGeometry(0.07, 0.09, 5, 6), at(x * R, 22.3, z * R)));
      const shape = new T.Shape(); shape.moveTo(0, 0); shape.lineTo(3, -0.7); shape.lineTo(0, -1.5);
      const flag = new T.Mesh(new T.ShapeGeometry(shape), new T.MeshStandardMaterial({ color: color(i % 2 ? '#7d2230' : '#b08a4a'), roughness: 0.9, side: T.DoubleSide }));
      flag.position.set(x * R, 24.6, z * R); scene.add(flag); list.push(flag);
    }
    for (const p of poles) p.setAttribute('uv', new T.BufferAttribute(new Float32Array(p.attributes.position.count * 2), 2));
    scene.add(piece(poles, new T.MeshStandardMaterial({ color: color('#3d2c22'), roughness: 0.8 })));
    return list;
  }

  function crowd(scene) {
    const groups = [], o = new T.Object3D(), tones = ['#7a5a43', '#a0846a', '#5c4a3f', '#c9b9a0', '#6e3b34', '#8b7a5c', '#4b5560', '#9a5f45', '#e0d6c2', '#5d6b4f'], skin = ['#8a5238', '#c98a62', '#e0b08c', '#5f3527'];
    const box = a => Math.abs(Math.atan2(Math.sin(a - BOX), Math.cos(a - BOX))) < 0.16;
    for (let k = 0; k < 3; k++) {
      const n = 330, body = new T.InstancedMesh(new T.CylinderGeometry(0.24, 0.36, 0.85, 7), new T.MeshStandardMaterial({ roughness: 1 }), n), head = new T.InstancedMesh(new T.IcosahedronGeometry(0.2, 1), new T.MeshStandardMaterial({ roughness: 0.8 }), n), g = new T.Group();
      for (let i = 0; i < n; i++) {
        let a; do a = Math.random() * TAU; while (box(a));
        const row = Math.floor(Math.random() * 7), r = Sim.ARENA + 1.95 + row * 1.7, y = 4.55 + row * 1.15, s = 0.85 + Math.random() * 0.3;
        o.scale.set(s, s, s); o.position.set(Math.cos(a) * r, y + 0.4 * s, Math.sin(a) * r); o.updateMatrix(); body.setMatrixAt(i, o.matrix); body.setColorAt(i, color(tones[Math.floor(Math.random() * tones.length)]));
        o.position.y = y + 0.98 * s; o.updateMatrix(); head.setMatrixAt(i, o.matrix); head.setColorAt(i, color(skin[i % 4]));
      }
      body.frustumCulled = head.frustumCulled = false;
      g.add(body, head); scene.add(g); groups.push(g);
    }
    return groups;
  }

  // onEnvironment(texture): se llama cuando el cielo de foto está listo para reflejarse.
  function build(scene, renderer, onEnvironment = () => {}) {
    scene.fog = new T.Fog(color('#c4b7a6'), 70, 260);
    const environment = sky(scene, renderer, onEnvironment), photo = photos(renderer);
    lights(scene); ground(scene, photo); cover(scene, photo);
    const gates = stands(scene, photo); awning(scene);
    const flames = braziers(scene), banners = flags(scene), fans = crowd(scene);
    return {
      environment, flags: banners, fans, gates,
      // foes: robots vivos [{x, z}]; un portón se abre si hay uno cerca.
      update(t, dt, foes = []) {
        flames.forEach((s, i) => { const k = 1 + 0.12 * Math.sin(t * 13 + i * 1.7) + 0.08 * Math.sin(t * 23 + i); s.scale.set(0.9 * k, 1.3 * (2 - k), 1); });
        for (const g of gates) {
          const near = foes.some(f => Math.hypot(f.x - g.x, f.z - g.z) < 7.5);
          g.lift += ((near ? 2.5 : 0) - g.lift) * Math.min(1, dt * 3);
          g.bars.scale.y = 1 - g.lift / 3.1;
        }
      },
    };
  }

  return { build, FILES, SUN };
})();
