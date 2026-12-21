// El arma del jugador: una pistola de energía con acabado de gladiador.
// pose() y place() son cálculos puros (se prueban en Node); build() arma el modelo en three.js.
const Weapon = (() => {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const toward = (v, goal, rate, dt) => v + (goal - v) * Math.min(1, rate * dt);

  const rest = () => ({ kick: 0, kickV: 0, sway: 0, lagX: 0, lagY: 0, tilt: 0, time: 0 });

  // input: { fire, turn (rad/s de giro horizontal), pitchTurn (rad/s vertical), side (-1..1), pace (m/s), calm }
  function pose(s, input, dt) {
    dt = clamp(dt || 0, 0, 0.1);
    const { fire = false, turn = 0, pitchTurn = 0, side = 0, calm = false } = input;
    if (fire) s.kickV += 7;
    // Culatazo: un muelle; con «reducir movimiento», amortiguado sin rebote.
    const k = 260, damp = calm ? 2 * Math.sqrt(k) : 22, steps = Math.max(1, Math.ceil(dt * 240)), h = dt / steps;
    for (let i = 0; i < steps; i++) {
      s.kickV += (-k * s.kick - damp * s.kickV) * h;
      s.kick = clamp(s.kick + s.kickV * h, -0.3, 1.2);
    }
    s.time += dt;
    if (calm) { s.sway = s.tilt = s.lagX = s.lagY = 0; return s; }
    s.sway = Math.sin(s.time * 1.6) * 0.006;
    s.tilt = toward(s.tilt, clamp(side, -1, 1) * 0.12, 8, dt);
    s.lagX = toward(s.lagX, clamp(-turn * 0.012, -0.05, 0.05), 10, dt);
    s.lagY = toward(s.lagY, clamp(pitchTurn * 0.01, -0.04, 0.04), 10, dt);
    return s;
  }

  // Posición y giro del arma respecto a la cámara.
  function place(s, home, calm) {
    const still = calm ? 0 : 1;
    return {
      x: home + s.lagX * still,
      y: -0.25 + (s.sway + s.lagY) * still,
      z: -0.72 + s.kick * 0.2,
      rx: s.kick * 0.55,
      ry: 0.06 + s.lagX * 1.5 * still,
      rz: -s.tilt * still,
    };
  }

  const T = typeof window !== 'undefined' ? window.THREE : null;
  if (!T) return { rest, pose, place };
  const color = hex => new T.Color(hex).convertSRGBToLinear();

  // ---------- modelo ----------
  function build(environment) {
    const finishes = {
      enamel: new T.MeshStandardMaterial({ color: color('#0f7f83'), metalness: 0.45, roughness: 0.3, envMap: environment, envMapIntensity: 1 }),
      gold: new T.MeshStandardMaterial({ color: color('#ffc65c'), metalness: 0.8, roughness: 0.28, envMap: environment, envMapIntensity: 1.1 }),
      bronze: new T.MeshStandardMaterial({ color: color('#ffb84d'), metalness: 0.75, roughness: 0.32, envMap: environment, envMapIntensity: 1 }),
      dark: new T.MeshStandardMaterial({ color: color('#1c2a30'), metalness: 0.5, roughness: 0.4, envMap: environment, envMapIntensity: 0.9 }),
      leather: new T.MeshStandardMaterial({ color: color('#5a2f1c'), roughness: 0.75 }),
      light: new T.MeshBasicMaterial({ color: color('#4fe3d2'), toneMapped: false }),
    };
    const parts = Object.fromEntries(Object.keys(finishes).map(k => [k, []]));
    const add = (finish, geo, [x = 0, y = 0, z = 0] = [], [rx = 0, ry = 0, rz = 0] = []) => {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(1, 1, 1)));
      if (!g.attributes.normal) g.computeVertexNormals();
      parts[finish].push(g);
    };
    const cyl = (a, b, h, n = 18) => new T.CylinderGeometry(a, b, h, n);
    const box = (w, h, d) => new T.BoxGeometry(w, h, d);
    const ring = (r, t, n = 22) => new T.TorusGeometry(r, t, 8, n);
    const along = Math.PI / 2; // girar un cilindro para que apunte hacia delante (-z)

    // Cuerpo: perfil lateral redondeado, extruido con bisel.
    const W = 0.12, p = new T.Shape();
    p.moveTo(-0.24, -0.05); p.lineTo(0.2, -0.05); p.lineTo(0.26, -0.012); p.lineTo(0.26, 0.045);
    p.quadraticCurveTo(0.23, 0.082, 0.15, 0.082); p.lineTo(-0.15, 0.082); p.quadraticCurveTo(-0.265, 0.08, -0.27, 0.02); p.lineTo(-0.24, -0.05);
    const body = new T.ExtrudeGeometry(p, { depth: W, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 3, curveSegments: 8 });
    body.rotateY(Math.PI / 2); body.translate(-W / 2, 0, 0.01);
    add('enamel', body);
    // Ribetes de oro a los lados, raíl superior y mira trasera.
    for (const s of [-1, 1]) {
      add('gold', box(0.008, 0.014, 0.46), [s * (W / 2 + 0.013), 0.012, -0.01]);
      add('gold', box(0.008, 0.01, 0.4), [s * (W / 2 + 0.013), -0.038, 0]);
    }
    add('gold', box(0.034, 0.016, 0.32), [0, 0.1, -0.02]);
    add('dark', box(0.05, 0.03, 0.05), [0, 0.11, 0.17]);
    add('light', box(0.012, 0.012, 0.012), [0, 0.13, 0.17]);
    // Cañón con aros a su medida y emisor con anillo de luz.
    add('dark', cyl(0.031, 0.034, 0.3), [0, 0.012, -0.4], [along, 0, 0]);
    for (const z of [-0.32, -0.4, -0.48]) add('gold', ring(0.038, 0.009), [0, 0.012, z]);
    add('gold', cyl(0.05, 0.044, 0.06, 22), [0, 0.012, -0.565], [along, 0, 0]);
    add('dark', cyl(0.036, 0.036, 0.062, 22), [0, 0.012, -0.566], [along, 0, 0]);
    // Empuñadura de cuero oscuro con guardamonte de oro.
    add('dark', box(0.07, 0.2, 0.095), [0, -0.14, 0.12], [0.3, 0, 0]);
    const guard = new T.TorusGeometry(0.045, 0.007, 6, 16, Math.PI);
    add('gold', guard, [0, -0.07, 0.03], [0, Math.PI / 2, Math.PI]);
    // Celda de carga en el costado que ve la cámara: vidrio, tapas de oro y núcleo que se llena.
    const cx = -(W / 2 + 0.032);
    add('gold', cyl(0.032, 0.032, 0.018), [cx, 0.022, 0.07], [along, 0, 0]);
    add('gold', cyl(0.032, 0.032, 0.018), [cx, 0.022, -0.13], [along, 0, 0]);
    add('dark', box(0.012, 0.03, 0.22), [-(W / 2 + 0.008), 0.022, -0.03]);

    // Guantelete: guante de cuero, placa de bronce en el dorso, dedos alrededor y manga de láminas.
    add('leather', new T.SphereGeometry(0.06, 14, 10), [0.012, -0.12, 0.15]);
    add('bronze', box(0.03, 0.09, 0.11), [0.055, -0.115, 0.15], [0.3, 0, 0]);
    for (let i = 0; i < 4; i++) {
      const y = -0.09 - i * 0.04;
      add('leather', cyl(0.019, 0.019, 0.09, 10), [0.0, y, 0.065 + i * 0.012], [0, 0, along]);
      add('leather', new T.SphereGeometry(0.02, 8, 6), [-0.045, y, 0.07 + i * 0.012]);
    }
    add('leather', cyl(0.02, 0.022, 0.11, 10), [-0.05, -0.04, 0.12], [0.9, 0, 0.35]); // pulgar
    add('bronze', cyl(0.075, 0.072, 0.07, 20), [0.03, -0.21, 0.26], [1.2, 0, 0]);   // muñequera
    add('gold', ring(0.075, 0.008), [0.03, -0.205, 0.245], [1.2 - along, 0, 0]);
    for (let i = 0; i < 4; i++) {
      const d = 0.09 + i * 0.1, y = -0.24 - Math.cos(1.2) * d, z = 0.29 + Math.sin(1.2) * d;
      add('bronze', cyl(0.082 + i * 0.008, 0.092 + i * 0.008, 0.085, 20), [0.04 + i * 0.006, y, z], [1.2, 0, 0]);
      add('leather', cyl(0.079 + i * 0.008, 0.083 + i * 0.008, 0.11, 16), [0.04 + i * 0.006, y - 0.006, z + 0.01], [1.2, 0, 0]);
    }

    const group = new T.Group();
    for (const [k, list] of Object.entries(parts)) group.add(new T.Mesh(merge(list), finishes[k]));

    // Núcleo de la celda (se estira con la carga) y vidrio.
    const core = new T.Mesh(cyl(0.017, 0.017, 1, 12), new T.MeshBasicMaterial({ color: color('#4fe3d2'), toneMapped: false }));
    core.rotation.x = along; core.position.set(cx, 0.022, -0.03); group.add(core);
    const glass = new T.Mesh(cyl(0.026, 0.026, 0.19, 16), new T.MeshStandardMaterial({ color: color('#bff7ef'), transparent: true, opacity: 0.32, roughness: 0.1, metalness: 0.2, envMap: environment, depthWrite: false }));
    glass.rotation.x = along; glass.position.set(cx, 0.022, -0.03); group.add(glass);
    // Anillo del emisor: se enciende al disparar.
    const emitter = new T.Mesh(ring(0.03, 0.008), finishes.light.clone()); emitter.position.set(0, 0.012, -0.598); group.add(emitter);

    // Destello: dos estrellas cruzadas que se suman a la luz.
    const star = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const g = c.getContext('2d'), f = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      [[0, '#ffffff'], [0.18, '#c8fff6'], [0.45, '#4fe3d244'], [1, '#4fe3d200']].forEach(s => f.addColorStop(...s));
      g.fillStyle = f; g.fillRect(0, 0, 128, 128);
      g.fillStyle = '#e8fffb';
      for (const a of [0, Math.PI / 2]) { g.save(); g.translate(64, 64); g.rotate(a); g.beginPath(); g.moveTo(-62, 0); g.lineTo(0, -7); g.lineTo(62, 0); g.lineTo(0, 7); g.fill(); g.restore(); }
      const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; return t;
    })();
    const flash = new T.Group(); flash.position.set(0, 0.012, -0.64); group.add(flash);
    const sprites = [0, Math.PI / 4].map(rot => {
      const s = new T.Sprite(new T.SpriteMaterial({ map: star, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, rotation: rot }));
      s.scale.setScalar(0.34); flash.add(s); return s;
    });
    flash.visible = false;

    group.traverse(o => { o.castShadow = o.receiveShadow = false; });
    group.scale.setScalar(0.92);

    const dim = color('#1f6f68'), full = color('#4fe3d2'), hot = color('#e8fffb');
    const api = {
      group, flash,
      // charge: 0 recién disparada … 1 lista; flash: segundos que le quedan al destello.
      show(charge, flashing, spin) {
        const c = clamp(charge, 0, 1);
        core.scale.y = 0.02 + 0.17 * c;
        core.position.z = 0.055 - 0.085 * c;
        core.material.color.copy(dim).lerp(c >= 1 ? hot : full, c >= 1 ? 0.35 : c);
        flash.visible = flashing;
        emitter.material.color.copy(full).lerp(hot, flashing ? 1 : 0);
        if (flashing) sprites.forEach((s, i) => { s.material.rotation = spin + i * Math.PI / 4; s.scale.setScalar(0.3 + Math.random() * 0.1); });
      },
    };
    api.show(1, false, 0);
    return api;
  }

  function merge(list) {
    const out = new T.BufferGeometry(), n = list.reduce((s, g) => s + g.attributes.position.count, 0);
    for (const name of ['position', 'normal']) {
      const data = new Float32Array(n * 3); let o = 0;
      for (const g of list) { data.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
      out.setAttribute(name, new T.BufferAttribute(data, 3));
    }
    out.computeBoundingSphere();
    return out;
  }

  return { rest, pose, place, build };
})();
if (typeof module !== 'undefined') module.exports = Weapon;
