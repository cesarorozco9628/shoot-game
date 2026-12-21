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
    scene.add(camera);
    const arena = Arena.build(scene, renderer, environment => Fighter.reflect(environment));
    const gun = blaster(), kit = medkit(scene), sparks = particles(scene);
    const metal = arena.environment, red = '#d3203f';
    const types = [
      { armor: '#a3183a', trim: '#ffcf70', plain: '#d08b3c', cloth: red, light: '#ff4a6b', crest: 'largo' },   // murmillo de bronce
      { armor: '#7d1230', trim: '#e0a04a', plain: '#9aa3b2', cloth: red, light: '#ff4a6b', crest: 'ancho' },   // centurión de acero
      { armor: '#3b3440', trim: '#ffb84d', plain: '#8a3b2a', cloth: '#ff6a2b', light: '#ff4a6b', crest: 'plumas' }, // tracio de hierro oscuro
    ];
    const bots = Array.from({ length: Math.max(...Sim.COOP.waves) }, (_, i) => Fighter.build(metal, types[i % types.length]));
    // Las personas son del tamaño de su zona de impacto: 1,9 m.
    const mate = Fighter.build(metal, { armor: '#0b8f8c', trim: '#ffcf70', plain: '#c9d3d6', cloth: '#25c9b8', light: '#5ff5e2', crest: 'largo' }, 0.76);
    const rival = Fighter.build(metal, { armor: '#6a2aa0', trim: '#ffcf70', plain: '#b9bcc9', cloth: '#a13be0', light: '#ff4a6b', crest: 'ancho' }, 0.76), tag = nameTag(scene);
    for (const a of [...bots, mate, rival]) scene.add(a.group);
    camera.add(gun.group);
    const boltGeo = new T.SphereGeometry(0.13, 10, 8), boltMat = { friend: glow('#5ff5e2'), foe: glow('#ff3d63') }, bolts = [];
    for (let i = 0; i < 60; i++) { const b = new T.Mesh(boltGeo, boltMat.friend); b.visible = false; scene.add(b); bolts.push(b); }
    return { renderer, scene, camera, arena, flags: arena.flags, fans: arena.fans, bots, mate, rival, tag, gun, kit, sparks, bolts, boltMat };
  }
  return { build };
})();
