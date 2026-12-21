// Modelos y escenario en three.js. Solo construye objetos: no conoce las reglas.
const World = (() => {
  const T = window.THREE;
  if (!T) return null;
  const color = hex => new T.Color(hex).convertSRGBToLinear();
  const mat = (hex, more = {}) => new T.MeshStandardMaterial({ color: color(hex), roughness: 0.8, ...more });
  const glow = hex => new T.MeshBasicMaterial({ color: color(hex), toneMapped: false });
  const mesh = (geo, material, x = 0, y = 0, z = 0, parent) => {
    const m = new T.Mesh(geo, material);
    m.position.set(x, y, z); m.castShadow = m.receiveShadow = true;
    if (parent) parent.add(m);
    return m;
  };
  const box = (w, h, d) => new T.BoxGeometry(w, h, d);
  const cyl = (a, b, h, n = 20) => new T.CylinderGeometry(a, b, h, n);

  function painted(w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c);
    t.encoding = T.sRGBEncoding; t.anisotropy = 8;
    return t;
  }

  function sky(scene) {
    const map = painted(1024, 512, (g, w, h) => {
      const f = g.createLinearGradient(0, 0, 0, h * 0.56);
      [[0, '#0e5266'], [0.45, '#2f8f96'], [0.72, '#f6b27a'], [0.9, '#ff8a5c'], [1, '#f2644f']].forEach(s => f.addColorStop(...s));
      g.fillStyle = f; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 26; i++) {
        const x = (i * 397) % w, y = h * (0.24 + ((i * 53) % 20) / 100), r = 40 + (i * 31) % 90;
        g.fillStyle = i % 2 ? '#ffe1b840' : '#ff9d8240';
        for (const o of [-w, 0, w]) { g.beginPath(); g.ellipse(x + o, y, r, 4 + i % 6, 0, 0, 7); g.fill(); }
      }
    });
    const dome = new T.Mesh(new T.SphereGeometry(180, 48, 24), new T.MeshBasicMaterial({ map, side: T.BackSide, fog: false, toneMapped: false }));
    scene.add(dome);
    const sun = new T.Mesh(new T.CircleGeometry(15, 48), new T.MeshBasicMaterial({ color: color('#fff0c0'), fog: false, toneMapped: false }));
    sun.position.set(-95, 52, -125); sun.lookAt(0, 0, 0); scene.add(sun);
  }

  function lights(scene) {
    scene.add(new T.HemisphereLight(color('#bfe6e6'), color('#d08a55'), 0.75));
    const sun = new T.DirectionalLight(color('#ffd9a0'), 1.95);
    sun.position.set(-30, 34, -40); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
    Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 5, far: 110 });
    scene.add(sun);
  }

  function ground(scene) {
    const map = painted(1024, 1024, (g, w) => {
      g.fillStyle = '#e2a765'; g.fillRect(0, 0, w, w);
      for (let i = 0; i < 9000; i++) {
        g.fillStyle = ['#c98a4c33', '#f7cf9444', '#a8683a22'][i % 3];
        const r = Math.random() * 4 + 1; g.fillRect(Math.random() * w, Math.random() * w, r, r);
      }
      const c = w / 2, u = w / (Sim.ARENA * 2);
      g.strokeStyle = '#fff3dcaa'; g.lineWidth = 7;
      for (const r of [4, 22.5]) { g.beginPath(); g.arc(c, c, r * u, 0, 7); g.stroke(); }
      g.fillStyle = '#0f6b7055'; g.beginPath(); g.arc(c, c, 4 * u, 0, 7); g.fill();
    });
    const floor = new T.Mesh(new T.CircleGeometry(Sim.ARENA + 1, 72), new T.MeshStandardMaterial({ map, roughness: 1 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  }

  function stands(scene) {
    const R = Sim.ARENA + 0.3, inner = painted(2048, 128, (g, w, h) => {
      g.fillStyle = '#b5472f'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#0f6b70'; g.fillRect(0, 0, w, 22);
      g.fillStyle = '#ffc65c'; g.fillRect(0, 22, w, 6);
      for (let i = 0; i < 64; i++) { g.fillStyle = i % 2 ? '#a33d29' : '#c2543a'; g.fillRect(i * w / 64, 36, w / 64 - 3, h - 36); }
    });
    const wall = new T.Mesh(new T.CylinderGeometry(R, R, 3.4, 72, 1, true), new T.MeshStandardMaterial({ map: inner, side: T.BackSide, roughness: 0.9 }));
    wall.position.y = 1.7; wall.receiveShadow = true; scene.add(wall);

    const steps = [new T.Vector2(R, 3.4)];
    for (let i = 0; i < 7; i++) { const r = R + 0.8 + i * 1.7, y = 3.4 + i * 1.15; steps.push(new T.Vector2(r, y), new T.Vector2(r, y + 1.15)); }
    steps.push(new T.Vector2(R + 13, 11.45));
    scene.add(new T.Mesh(new T.LatheGeometry(steps, 72), mat('#cf8f63', { side: T.DoubleSide, flatShading: true })));

    const arches = painted(4096, 512, (g, w, h) => {
      g.fillStyle = '#c67a52'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#e5a070'; g.fillRect(0, 0, w, 44); g.fillRect(0, h - 30, w, 30);
      const n = 36, s = w / n;
      for (let i = 0; i < n; i++) {
        const x = i * s, f = g.createLinearGradient(0, 100, 0, h);
        f.addColorStop(0, '#5a2a38'); f.addColorStop(1, '#a34a43'); g.fillStyle = f;
        g.beginPath(); g.moveTo(x + s * .22, h - 30); g.lineTo(x + s * .22, 200); g.arc(x + s / 2, 200, s * .28, Math.PI, 0); g.lineTo(x + s * .78, h - 30); g.fill();
        g.fillStyle = '#e5a070'; g.fillRect(x - 9, 44, 18, h);
      }
    });
    const upper = new T.Mesh(new T.CylinderGeometry(R + 13, R + 13, 8.5, 72, 1, true), new T.MeshStandardMaterial({ map: arches, side: T.BackSide, roughness: 1 }));
    upper.position.y = 15.6; scene.add(upper);

    const flags = [];
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * Math.PI * 2, x = Math.cos(a), z = Math.sin(a);
      const pole = mesh(cyl(0.09, 0.09, 5, 6), mat('#5a2a38'), x * (R + 13), 22, z * (R + 13), scene);
      pole.castShadow = false;
      const shape = new T.Shape(); shape.moveTo(0, 0); shape.lineTo(3.4, -0.9); shape.lineTo(0, -1.8);
      const flag = new T.Mesh(new T.ShapeGeometry(shape), mat(i % 2 ? '#f0385a' : '#ffc65c', { side: T.DoubleSide }));
      flag.position.set(x * (R + 13), 24.4, z * (R + 13)); scene.add(flag); flags.push(flag);
      if (i % 3) continue;
      const cloth = mesh(box(2.4, 2.5, 0.06), mat(i % 2 ? '#0f6b70' : '#f0385a'), x * (R - 0.12), 1.75, z * (R - 0.12), scene);
      cloth.lookAt(0, 1.75, 0);
      const disc = mesh(new T.CircleGeometry(0.62, 24), mat('#ffc65c'), 0, 0.1, 0.05, cloth); disc.castShadow = false;
    }
    return flags;
  }

  function crowd(scene) {
    const groups = [], o = new T.Object3D(), tones = ['#0f6b70', '#f0385a', '#ffc65c', '#fff3dc', '#7a3148', '#4fb3a9'], skin = ['#8a5238', '#c98a62', '#f0bd94', '#5f3527'];
    for (let k = 0; k < 3; k++) {
      const n = 330, body = new T.InstancedMesh(new T.CylinderGeometry(0.26, 0.4, 0.85, 7), mat('#ffffff'), n), head = new T.InstancedMesh(new T.IcosahedronGeometry(0.25, 1), mat('#ffffff'), n), g = new T.Group();
      for (let i = 0; i < n; i++) {
        const row = Math.floor(Math.random() * 7), a = Math.random() * Math.PI * 2, r = Sim.ARENA + 1.95 + row * 1.7, y = 4.55 + row * 1.15;
        o.position.set(Math.cos(a) * r, y + 0.4, Math.sin(a) * r); o.updateMatrix(); body.setMatrixAt(i, o.matrix); body.setColorAt(i, color(tones[Math.floor(Math.random() * 6)]));
        o.position.y = y + 1.02; o.updateMatrix(); head.setMatrixAt(i, o.matrix); head.setColorAt(i, color(skin[i % 4]));
      }
      body.frustumCulled = head.frustumCulled = false;
      g.add(body, head); scene.add(g); groups.push(g);
    }
    return groups;
  }

  function cover(scene) {
    const stone = mat('#f0c79a'), trim = mat('#0f6b70'), gold = mat('#ffc65c', { metalness: 0.3, roughness: 0.45 }), brick = mat('#cf6a48');
    for (const p of Sim.PILLARS) {
      const g = new T.Group(), h = p.r > 1.2 ? 6.5 : 5; g.position.set(p.x, 0, p.z); scene.add(g);
      mesh(cyl(p.r, p.r, 0.7, 24), trim, 0, 0.35, 0, g);
      mesh(cyl(p.r * 0.8, p.r * 0.9, h, 16), Object.assign(stone.clone(), { flatShading: true }), 0, h / 2 + 0.5, 0, g);
      mesh(cyl(p.r * 0.94, p.r * 0.94, 0.16, 24), gold, 0, 0.85, 0, g);
      mesh(cyl(p.r * 1.1, p.r * 0.82, 0.6, 24), trim, 0, h + 0.6, 0, g);
      mesh(box(p.r * 2.2, 0.35, p.r * 2.2), stone, 0, h + 1.05, 0, g);
    }
    for (const w of Sim.WALLS) {
      const g = new T.Group(); g.position.set(w.x, 0, w.z); scene.add(g);
      mesh(box(w.w, 2.5, w.d), brick, 0, 1.25, 0, g);
      mesh(box(w.w + 0.2, 0.3, w.d + 0.2), stone, 0, 2.6, 0, g);
      mesh(box(w.w + 0.12, 0.35, w.d + 0.12), trim, 0, 0.18, 0, g);
      const long = w.w > w.d;
      for (let i = -2; i <= 2; i++) mesh(box(long ? 0.75 : 1.2, 0.55, long ? 1.2 : 0.75), stone, long ? i * 1.5 : 0, 3, long ? 0 : i * 1.5, g);
    }
  }

  // Une las piezas fijas de un grupo que comparten material: con varios robots en pantalla
  // reduce mucho lo que la tarjeta gráfica dibuja por separado.
  function fuse(group, keep = []) {
    const byMaterial = new Map();
    for (const m of [...group.children]) {
      if (!m.isMesh || keep.includes(m)) continue;
      m.updateMatrix();
      const geo = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix);
      byMaterial.set(m.material, [...(byMaterial.get(m.material) || []), geo]); group.remove(m);
    }
    for (const [material, parts] of byMaterial) {
      const all = new T.BufferGeometry();
      for (const name of ['position', 'normal']) {
        const data = new Float32Array(parts.reduce((n, p) => n + p.attributes[name].array.length, 0));
        let at = 0;
        for (const p of parts) { data.set(p.attributes[name].array, at); at += p.attributes[name].array.length; }
        all.setAttribute(name, new T.BufferAttribute(data, 3));
      }
      mesh(all, material, 0, 0, 0, group);
    }
  }

  // Cartel con el nombre de la otra persona, siempre de cara a la cámara.
  function nameTag(scene) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 96;
    const map = new T.CanvasTexture(c); map.encoding = T.sRGBEncoding;
    const sprite = new T.Sprite(new T.SpriteMaterial({ map, fog: false, toneMapped: false, transparent: true }));
    sprite.scale.set(2.4, 0.45, 1); sprite.visible = false; scene.add(sprite);
    let shown = '';
    return {
      sprite,
      set(text, hex) {
        if (shown === text + hex) return;
        shown = text + hex;
        const g = c.getContext('2d'); g.clearRect(0, 0, 512, 96);
        g.font = '700 60px Barlow, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
        g.lineWidth = 14; g.strokeStyle = '#0a2a33'; g.strokeText(text, 256, 50); g.fillStyle = hex; g.fillText(text, 256, 50);
        map.needsUpdate = true;
      },
    };
  }

  // El personaje mira hacia -z, igual que la cámara, para compartir el mismo yaw.
  function robot({ hull: hullHex = '#7a1f3d', light = '#ff4a6b', crest = '#f0385a', size = 1 } = {}) {
    const g = new T.Group(), hull = mat(hullHex, { metalness: 0.45, roughness: 0.4 }), bronze = mat('#ffb84d', { metalness: 0.6, roughness: 0.35 }), dark = mat('#26222e', { metalness: 0.5, roughness: 0.5 }), eye = glow(light);
    const legs = [-0.27, 0.27].map(x => {
      const l = new T.Group(); l.position.set(x, 0.95, 0); g.add(l);
      mesh(cyl(0.15, 0.13, 0.5, 10), dark, 0, -0.22, 0, l); mesh(cyl(0.2, 0.15, 0.45, 10), bronze, 0, -0.62, 0, l); mesh(box(0.3, 0.16, 0.5), dark, 0, -0.87, -0.08, l);
      return l;
    });
    const top = new T.Group(); top.position.y = 0.95; g.add(top);
    for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2, s = mesh(box(0.27, 0.42, 0.07), i % 2 ? hull : bronze, Math.sin(a) * 0.4, 0, Math.cos(a) * 0.33, top); s.rotation.y = a; }
    mesh(cyl(0.52, 0.36, 0.78, 8), hull, 0, 0.5, 0, top);
    mesh(cyl(0.2, 0.2, 0.09, 20), eye, 0, 0.55, -0.47, top).rotation.x = Math.PI / 2;
    mesh(new T.TorusGeometry(0.22, 0.05, 8, 24), bronze, 0, 0.55, -0.49, top);
    for (const x of [-0.62, 0.62]) mesh(new T.SphereGeometry(0.27, 16, 12), bronze, x, 0.76, 0, top);
    mesh(cyl(0.12, 0.12, 0.5, 10), dark, -0.66, 0.42, 0, top); mesh(cyl(0.44, 0.44, 0.09, 24), bronze, -0.74, 0.25, -0.25, top).rotation.x = Math.PI / 2;
    const gun = new T.Group(); gun.position.set(0.66, 0.42, -0.1); top.add(gun);
    mesh(cyl(0.17, 0.2, 0.75, 12), dark, 0, 0, -0.25, gun).rotation.x = Math.PI / 2; mesh(cyl(0.2, 0.2, 0.12, 12), bronze, 0, 0, -0.55, gun).rotation.x = Math.PI / 2;
    const muzzle = mesh(new T.SphereGeometry(0.15, 12, 10), eye, 0, 0, -0.66, gun);
    const head = new T.Group(); head.position.y = 1.12; top.add(head);
    mesh(new T.SphereGeometry(0.32, 20, 14), bronze, 0, 0.08, 0, head); mesh(cyl(0.32, 0.26, 0.3, 16), bronze, 0, -0.08, 0, head);
    mesh(box(0.44, 0.1, 0.12), eye, 0, 0.04, -0.27, head); mesh(box(0.08, 0.36, 0.1), bronze, 0, -0.05, -0.32, head);
    const plume = mat(crest);
    for (let i = 0; i < 9; i++) { const a = -0.9 + i * 0.3, p = mesh(box(0.1, 0.32, 0.17), plume, 0, 0.08 + Math.cos(a) * 0.46, Math.sin(a) * 0.46, head); p.rotation.x = a; }
    for (const l of [...legs, top, head]) fuse(l);
    fuse(gun, [muzzle]);
    g.scale.setScalar(size); g.rotation.order = 'YXZ'; g.visible = false;
    return { group: g, legs, top, muzzle, x: 0, z: 0, yaw: 0, stride: 0, fall: 0, gone: 0, flash: 0 };
  }

  function blaster() {
    const g = new T.Group(), shell = mat('#0f7f83', { metalness: 0.4, roughness: 0.35 }), bronze = mat('#ffb84d', { metalness: 0.5, roughness: 0.35 }), dark = mat('#1c2a30', { metalness: 0.4, roughness: 0.5 }), light = glow('#4fe3d2');
    mesh(box(0.15, 0.17, 0.52), shell, 0, 0, 0, g); mesh(box(0.1, 0.05, 0.42), dark, 0, 0.11, -0.02, g);
    mesh(cyl(0.05, 0.06, 0.34, 14), dark, 0, 0.01, -0.4, g).rotation.x = Math.PI / 2;
    for (const z of [-0.3, -0.4, -0.5]) mesh(new T.TorusGeometry(0.068, 0.016, 8, 20), bronze, 0, 0.01, z, g);
    mesh(cyl(0.035, 0.035, 0.02, 14), light, 0, 0.01, -0.575, g).rotation.x = Math.PI / 2;
    mesh(box(0.165, 0.035, 0.3), light, 0, 0.03, 0.02, g);
    const grip = mesh(box(0.09, 0.26, 0.12), dark, 0, -0.18, 0.14, g); grip.rotation.x = 0.3;
    mesh(new T.SphereGeometry(0.095, 14, 10), mat('#b5472f'), 0.01, -0.17, 0.15, g); mesh(cyl(0.09, 0.13, 0.55, 14), bronze, 0.05, -0.26, 0.42, g).rotation.x = 1.2;
    const flash = mesh(new T.IcosahedronGeometry(0.11, 0), glow('#c8fff6'), 0, 0.01, -0.66, g); flash.visible = false;
    g.traverse(o => { o.castShadow = o.receiveShadow = false; });
    g.scale.setScalar(0.8);
    return { group: g, flash };
  }

  function medkit(scene) {
    const g = new T.Group(); scene.add(g);
    mesh(box(0.95, 0.65, 0.65), mat('#fff3dc'), 0, 0, 0, g);
    const red = mat('#f0385a', { emissive: color('#f0385a'), emissiveIntensity: 0.5 });
    mesh(box(0.42, 0.14, 0.69), red, 0, 0, 0, g); mesh(box(0.14, 0.42, 0.69), red, 0, 0, 0, g); mesh(box(0.35, 0.1, 0.1), mat('#26222e'), 0, 0.38, 0, g);
    return g;
  }

  function particles(scene, max = 220) {
    const inst = new T.InstancedMesh(box(1, 1, 1), new T.MeshBasicMaterial({ toneMapped: false }), max), o = new T.Object3D(), list = [];
    inst.frustumCulled = false; scene.add(inst);
    for (let i = 0; i < max; i++) { inst.setColorAt(i, color('#ffffff')); list.push({ life: 0 }); }
    let at = 0;
    return {
      burst(x, y, z, hex, n, speed = 4) {
        for (let k = 0; k < n; k++) {
          const a = Math.random() * 7, u = Math.random() * 1.6 - 0.5, v = speed * (0.3 + Math.random());
          list[at] = { x, y, z, vx: Math.cos(a) * v, vy: u * v, vz: Math.sin(a) * v, life: 0.35 + Math.random() * 0.5, size: 0.05 + Math.random() * 0.11 };
          inst.setColorAt(at, color(hex)); at = (at + 1) % max;
        }
        inst.instanceColor.needsUpdate = true;
      },
      update(dt) {
        list.forEach((p, i) => {
          if (p.life > 0) {
            p.life -= dt; p.vy -= 11 * dt; p.x += p.vx * dt; p.z += p.vz * dt; p.y = Math.max(0.05, p.y + p.vy * dt);
            o.position.set(p.x, p.y, p.z); o.rotation.set(p.x * 3, p.y * 4, 0); o.scale.setScalar(p.size * Math.min(1, Math.max(0, p.life) * 4) + 1e-5);
          } else o.scale.setScalar(0);
          o.updateMatrix(); inst.setMatrixAt(i, o.matrix);
        });
        inst.instanceMatrix.needsUpdate = true;
      },
    };
  }

  function build(canvas) {
    const renderer = new T.WebGLRenderer({ canvas, antialias: true });
    renderer.outputEncoding = T.sRGBEncoding; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(70, 1, 0.05, 400);
    scene.fog = new T.Fog(color('#f2a077'), 45, 150); scene.add(camera);
    sky(scene); lights(scene); ground(scene); cover(scene);
    const flags = stands(scene), fans = crowd(scene), gun = blaster(), kit = medkit(scene), sparks = particles(scene);
    const bots = Array.from({ length: Math.max(...Sim.COOP.waves) }, () => robot());
    // Las personas son del tamaño de su zona de impacto: 1,9 m.
    const mate = robot({ hull: '#0f7f83', light: '#5ff5e2', crest: '#4fe3d2', size: 0.76 }), rival = robot({ hull: '#5b2a7a', size: 0.76 }), tag = nameTag(scene);
    for (const a of [...bots, mate, rival]) scene.add(a.group);
    camera.add(gun.group);
    const boltGeo = new T.SphereGeometry(0.13, 10, 8), boltMat = { friend: glow('#5ff5e2'), foe: glow('#ff3d63') }, bolts = [];
    for (let i = 0; i < 60; i++) { const b = new T.Mesh(boltGeo, boltMat.friend); b.visible = false; scene.add(b); bolts.push(b); }
    return { renderer, scene, camera, flags, fans, bots, mate, rival, tag, gun, kit, sparks, bolts, boltMat };
  }
  return { build };
})();
