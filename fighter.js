// Modelo de los gladiadores. Cada zona que se anima por separado se funde en una malla por
// acabado (metal, tela o luz) con el color en los vértices: mucho detalle y pocos dibujos.
const Fighter = (() => {
  const T = window.THREE;
  if (!T) return null;
  const PI = Math.PI;
  const linear = hex => new T.Color(hex).convertSRGBToLinear();

  // ---------- Formas ----------
  const ball = (r, w = 12, h = 8) => new T.SphereGeometry(r, w, h);
  const tube = (a, b, h, n = 10) => new T.CylinderGeometry(a, b, h, n);
  const ring = (r, t) => new T.TorusGeometry(r, t, 4, 12);
  const turned = (points, n = 16) => new T.LatheGeometry(points.map(p => new T.Vector2(...p)), n);
  function plate(points, depth, bevel = 0.012) {
    const g = new T.ExtrudeGeometry(new T.Shape(points.map(p => new T.Vector2(...p))), { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 1 });
    return g.translate(0, 0, -depth / 2);
  }
  const slab = (w, h, d, bevel) => plate([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], d, bevel);
  // Chapa curva de radio r centrada en el frente (-z), que abarca de a0 a a1 radianes.
  function curved(r, thick, a0, a1, h, bevel = 0.01) {
    const n = Math.max(2, Math.ceil((a1 - a0) / 0.26)), out = [], back = [];
    for (let i = 0; i <= n; i++) {
      const a = a0 + (a1 - a0) * i / n;
      out.push([Math.sin(a) * r, -Math.cos(a) * r]); back.unshift([Math.sin(a) * (r - thick), -Math.cos(a) * (r - thick)]);
    }
    return plate([...out, ...back], h, bevel).rotateX(PI / 2);
  }
  // Cresta de crin: una media luna con el borde irregular.
  function mane(inner, outer, from, to, thick) {
    const top = [], low = [], n = 22;
    for (let i = 0; i <= n; i++) {
      const a = from + (to - from) * i / n, r = outer - (i % 2) * 0.03;
      top.push([Math.cos(a) * r, Math.sin(a) * r]); low.unshift([Math.cos(a) * inner, Math.sin(a) * inner]);
    }
    return plate([...top, ...low], thick, 0.015);
  }

  // Reúne piezas y las funde al final.
  function workshop(finish) {
    const parts = { metal: [], cloth: [], light: [] };
    const add = (kind, geo, hex, [x = 0, y = 0, z = 0] = [], [rx = 0, ry = 0, rz = 0] = [], scale = [1, 1, 1]) => {
      const m = new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ')), new T.Vector3(...scale));
      parts[kind].push({ geo: (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(m), tint: linear(hex) });
    };
    const bake = group => {
      for (const [kind, list] of Object.entries(parts)) {
        if (!list.length) continue;
        const count = list.reduce((n, p) => n + p.geo.attributes.position.count, 0), all = new T.BufferGeometry();
        const position = new Float32Array(count * 3), normal = new Float32Array(count * 3), color = new Float32Array(count * 3);
        let at = 0;
        for (const { geo, tint } of list) {
          position.set(geo.attributes.position.array, at); normal.set(geo.attributes.normal.array, at);
          for (let i = 0; i < geo.attributes.position.count; i++) tint.toArray(color, at + i * 3);
          at += geo.attributes.position.array.length;
        }
        for (const [name, data] of Object.entries({ position, normal, color })) all.setAttribute(name, new T.BufferAttribute(data, 3));
        const m = new T.Mesh(all, finish[kind]);
        m.castShadow = kind !== 'light'; m.receiveShadow = kind !== 'light';
        group.add(m);
      }
      return group;
    };
    return { metal: (...a) => add('metal', ...a), cloth: (...a) => add('cloth', ...a), light: (...a) => add('light', ...a), bake };
  }

  const group = (parent, x = 0, y = 0, z = 0) => { const g = new T.Group(); g.position.set(x, y, z); parent.add(g); return g; };
  let shared = null;

  // look: armor (esmalte), trim (ribetes), plain (chapa), cloth, light, crest: 'largo' | 'ancho' | 'plumas'
  function build(environment, look, size = 1) {
    if (shared?.metal.envMap !== environment) shared = {
      metal: new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.62, roughness: 0.33, envMap: environment, envMapIntensity: 0.95 }),
      cloth: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: T.DoubleSide }),
      light: new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    };
    const { armor, trim, plain, cloth, light, crest } = look, dark = '#3a3541', leather = '#5a2f1c', root = new T.Group(), kit = () => workshop(shared);

    // Piernas: muslo, rodillera, greba y sandalia blindada.
    const shins = [], legs = [-1, 1].map(side => {
      const leg = group(root, side * 0.2, 0.95), k = kit();
      k.metal(ball(0.13), dark); k.metal(tube(0.135, 0.1, 0.42), dark, [0, -0.22]);
      k.metal(curved(0.155, 0.025, -0.95, 0.95, 0.24), plain, [0, -0.2], [0.05]);
      k.bake(leg);
      const shin = group(leg, 0, -0.45), s = kit();
      s.metal(ball(0.1), dark); s.metal(tube(0.085, 0.06, 0.38), dark, [0, -0.2, 0.02]);
      s.metal(ball(0.1), trim, [0, 0.01, -0.07], [], [1, 1.1, 0.7]);
      s.metal(turned([[0.075, -0.19], [0.105, -0.1], [0.135, 0.06], [0.12, 0.17]], 14), plain, [0, -0.2, 0]);
      s.metal(slab(0.035, 0.3, 0.03), trim, [0, -0.21, -0.125], [-0.1]);
      for (const y of [-0.05, -0.36]) s.metal(ring(y > -0.1 ? 0.122 : 0.08, 0.018), trim, [0, y, 0], [PI / 2]);
      s.metal(plate([[-0.085, -0.13], [0.085, -0.13], [0.1, 0.1], [0.055, 0.24], [-0.055, 0.24], [-0.1, 0.1]], 0.07, 0.02), dark, [0, -0.45, -0.03], [-PI / 2]);
      for (const z of [-0.04, -0.13]) s.metal(slab(0.17, 0.035, 0.05), trim, [0, -0.4, z], [0.35]);
      shins.push(shin); s.bake(shin);
      return leg;
    });

    // Torso: coraza musculada, cinturón y faldellín de tiras.
    const top = group(root, 0, 0.95), t = kit(), flat = [1, 1, 0.74];
    t.metal(ball(0.24), dark, [0, 0.02, 0], [], [1.1, 0.8, 0.8]);
    for (const [n, r, len, y, hex, tip] of [[13, 0.35, 0.36, -0.13, leather, trim], [11, 0.375, 0.2, -0.04, cloth, plain]]) for (let i = 0; i < n; i++) {
      const a = i / n * PI * 2, at = [Math.sin(a) * r, y, Math.cos(a) * r * 0.8];
      t.cloth(slab(0.13, len, 0.018, 0), hex, at, [-0.16, a]);
      t.metal(slab(0.085, 0.055, 0.03, 0), tip, [Math.sin(a) * (r + 0.02), y - len * 0.34, Math.cos(a) * (r * 0.8 + 0.02)], [-0.16, a]);
    }
    t.cloth(plate([[-0.11, 0.2], [0.11, 0.2], [0.13, -0.24], [0, -0.33], [-0.13, -0.24]], 0.02, 0.006), cloth, [0, -0.15, -0.34], [0.1]);
    t.metal(turned([[0.31, -0.05], [0.345, -0.03], [0.345, 0.05], [0.31, 0.07]]), trim, [0, 0.06, 0], [], flat);
    t.metal(tube(0.085, 0.1, 0.05, 6), plain, [0, 0.07, -0.27], [PI / 2]);
    t.metal(turned([[0.3, 0.08], [0.285, 0.18], [0.33, 0.32], [0.415, 0.5], [0.425, 0.62], [0.36, 0.76], [0.2, 0.86], [0.14, 0.88]], 20), armor, [], [], flat);
    for (const x of [-1, 1]) {
      t.metal(ball(0.19), armor, [x * 0.17, 0.59, -0.2], [0, 0, x * 0.2], [1, 0.82, 0.62]);
      for (let i = 0; i < 3; i++) t.metal(ball(0.085, 8, 6), armor, [x * 0.075, 0.4 - i * 0.105, -0.262 + i * 0.028], [], [0.95, 0.62, 0.4]);
      t.metal(slab(0.07, 0.34, 0.03, 0), trim, [x * 0.25, 0.77, -0.13], [-0.75, 0, x * 0.3]); // correas del hombro
    }
    t.metal(tube(0.105, 0.12, 0.05, 8), trim, [0, 0.5, -0.33], [PI / 2]); // núcleo de energía
    t.light(tube(0.07, 0.07, 0.03, 8), light, [0, 0.5, -0.352], [PI / 2]);
    t.metal(ring(0.17, 0.035), trim, [0, 0.86, 0], [PI / 2]); t.metal(tube(0.09, 0.11, 0.2), dark, [0, 0.93, 0]);

    // Hombreras de tres láminas con el borde ribeteado.
    for (const x of [-1, 1]) {
      t.metal(ball(0.12), dark, [x * 0.46, 0.66, 0]);
      for (let i = 2; i >= 0; i--) {
        const r = 0.235 - i * 0.022, at = [x * (0.43 + i * 0.05), 0.68 - i * 0.075, 0], turn = [0, 0, -x * (0.4 + i * 0.22)];
        t.metal(turned([[r * 0.96, -0.02], [r, 0.03], [r * 0.9, r * 0.5], [r * 0.55, r * 0.86], [0, r]], 14), i === 0 ? plain : armor, at, turn);
        t.metal(turned([[r * 0.95, -0.03], [r + 0.016, -0.022], [r + 0.016, 0.018], [r * 0.95, 0.03]], 14), trim, at, turn);
      }
    }
    t.bake(top);

    // Capa, con su propio eje para que ondee.
    const cape = group(top, 0, 0.8, 0.29), c = kit(), wide = 7, tall = 5, verts = [], faces = [];
    for (let j = 0; j <= tall; j++) for (let i = 0; i <= wide; i++) {
      const u = i / wide * 2 - 1, v = j / tall;
      verts.push(u * (0.3 + v * 0.16), -v * 1.12 - (i % 2 && j === tall ? 0.05 : 0), 0.05 + v * 0.13 + Math.cos(u * PI * 2.5) * 0.035 * (0.3 + v) - u * u * 0.12);
      if (i < wide && j < tall) { const a = j * (wide + 1) + i; faces.push(a, a + wide + 1, a + 1, a + 1, a + wide + 1, a + wide + 2); }
    }
    const sheet = new T.BufferGeometry(); sheet.setAttribute('position', new T.BufferAttribute(new Float32Array(verts), 3)); sheet.setIndex(faces); sheet.computeVertexNormals();
    c.cloth(sheet, cloth);
    for (const x of [-0.28, 0.28]) c.metal(tube(0.06, 0.06, 0.04, 10), trim, [x, 0, -0.02], [PI / 2]);
    c.bake(cape);

    // Brazo derecho: «manica» de aros y cañón.
    const arm = group(top, 0.55, 0.42, -0.08), g = kit();
    g.metal(tube(0.075, 0.085, 0.26), dark, [0, 0.12, 0.05]);
    for (let i = 0; i < 4; i++) g.metal(ring(0.092, 0.022), i % 2 ? trim : plain, [0, 0.21 - i * 0.055, 0.05], [PI / 2]);
    g.metal(ball(0.115), dark, [0, 0, 0.05]);
    g.metal(tube(0.1, 0.135, 0.34, 14), plain, [0, 0, -0.14], [-PI / 2]);
    g.metal(tube(0.082, 0.082, 0.36, 14), dark, [0, 0, -0.42], [PI / 2]);
    for (const z of [-0.31, -0.6]) g.metal(turned([[0.08, -0.03], [0.12, -0.02], [0.12, 0.02], [0.08, 0.03]], 16), trim, [0, 0, z], [PI / 2]);
    for (const z of [-0.39, -0.45, -0.51]) g.light(ring(0.084, 0.013), light, [0, 0, z]);
    g.metal(slab(0.05, 0.07, 0.3), armor, [0, 0.13, -0.2], [0.08]);
    g.bake(arm);
    const muzzle = group(arm, 0, 0, -0.62), z = kit(); z.light(ball(0.085, 12, 8), light); z.bake(muzzle);

    // Brazo izquierdo: escudo curvo con umbo, alas y rayos.
    const shield = group(top, -0.55, 0.4, -0.06), e = kit(), R = 0.5, front = (a, r = R) => [Math.sin(a) * r, 0, -Math.cos(a) * r + 0.22];
    e.metal(tube(0.07, 0.08, 0.28), dark, [0, 0.13, 0.04]); e.metal(ball(0.1), dark, [0, 0, 0.02]); e.metal(tube(0.07, 0.07, 0.26), dark, [0, 0, -0.12], [PI / 2]);
    e.metal(curved(R, 0.035, -0.62, 0.62, 0.92), armor, [0, -0.02, 0.22]);
    for (const y of [-0.5, 0.46]) e.metal(curved(R + 0.015, 0.06, -0.66, 0.66, 0.045), trim, [0, y, 0.22]);
    for (const a of [-0.65, 0.65]) { const p = front(a, R - 0.012); e.metal(slab(0.05, 0.98, 0.06), trim, [p[0], -0.02, p[2]], [0, -a]); }
    e.metal(turned([[0.16, 0], [0.12, 0], [0.11, 0.04], [0.07, 0.085], [0, 0.1]], 18), trim, [0, -0.02, -0.285], [-PI / 2]);
    e.light(ball(0.035, 10, 8), light, [0, -0.02, -0.385]);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { // alas junto al umbo
      const a = s * (0.36 + i * 0.015), p = front(a, R + 0.008);
      e.metal(plate([[-0.11, -0.022], [0.09, -0.03], [0.13, 0.02], [-0.11, 0.022]].map(([x, y]) => [x * s, y])[s > 0 ? 'slice' : 'reverse'](), 0.018, 0.006), trim, [p[0], 0.05 - i * 0.07, p[2]], [0, -a, s * (0.42 - i * 0.42)]);
    }
    for (const s of [-1, 1]) e.metal(plate([[-0.035, 0], [0.01, 0.02], [-0.01, 0.1], [0.045, 0.1], [-0.02, 0.24], [0, 0.13], [-0.05, 0.13]], 0.018, 0.006), trim, [0, s > 0 ? 0.15 : -0.19, -0.29], [0, 0, s > 0 ? 0 : PI]);
    shield.rotation.y = 0.5;
    e.bake(shield);

    // Casco de murmillo: ala ancha, carrilleras y visera en T con los ojos encendidos.
    const head = group(top, 0, 1.12), h = kit();
    h.metal(ball(0.2, 10, 8), '#17141c', [0, 0.02, 0], [], [1, 1.15, 1]);
    h.metal(turned([[0.268, 0.08], [0.27, 0.16], [0.235, 0.28], [0.15, 0.365], [0, 0.4]], 20), plain);
    h.metal(curved(0.268, 0.03, 0.95, 2 * PI - 0.95, 0.34), plain, [0, -0.06, 0]);
    h.metal(turned([[0.25, 0.1], [0.33, 0.085], [0.43, 0.03], [0.435, 0.045], [0.34, 0.12], [0.26, 0.15]], 20), trim, [0, 0.06, 0.02], [0.1, 0, 0], [0.9, 1, 1]);
    for (const x of [-1, 1]) {
      h.metal(plate([[0.05, 0.02], [0.2, 0.06], [0.23, -0.06], [0.16, -0.24], [0.045, -0.29]].map(([a, b]) => [a * x, b])[x > 0 ? 'reverse' : 'slice'](), 0.025, 0.012), plain, [x * 0.012, -0.03, -0.225], [0.06, -x * 0.5]);
      h.metal(slab(0.022, 0.24, 0.035), trim, [x * 0.055, -0.16, -0.262], [0.06, -x * 0.3]);
      h.light(plate([[0.03, -0.018], [0.165, 0.012], [0.16, 0.05], [0.035, 0.022]].map(([a, b]) => [a * x, b])[x > 0 ? 'slice' : 'reverse'](), 0.02, 0.004), light, [0, 0.045, -0.222], [0, -x * 0.42]);
      h.metal(tube(0.055, 0.065, 0.04, 10), trim, [x * 0.275, 0.02, 0.01], [0, 0, PI / 2]);
    }
    h.metal(slab(0.036, 0.2, 0.04), trim, [0, 0.04, -0.265], [-0.04]);
    h.metal(curved(0.33, 0.03, PI - 0.9, PI + 0.9, 0.05), plain, [0, -0.2, 0], [-0.05]);
    if (crest === 'plumas') for (const x of [-1, 1]) {
      h.metal(tube(0.03, 0.045, 0.14, 8), trim, [x * 0.2, 0.3, 0], [0, 0, -x * 0.3]);
      for (let i = 0; i < 3; i++) h.cloth(plate([[-0.03, 0], [0.03, 0], [0.055, 0.22], [0, 0.34], [-0.055, 0.22]], 0.02, 0.008), cloth, [x * 0.22, 0.34, (i - 1) * 0.04], [(i - 1) * 0.35, PI / 2 * x, 0], [1, 0.92, 1]);
      h.metal(mane(0.36, 0.42, 0.5, PI - 0.5, 0.03), trim, [0, 0, 0], [0, PI / 2]);
    } else {
      const across = crest === 'ancho', turn = [0, across ? 0 : PI / 2], from = across ? 0.25 : 0.4, to = across ? PI - 0.25 : PI + 0.45;
      h.metal(mane(0.32, 0.41, from + 0.1, to - 0.05, 0.05), trim, [0, 0.01, 0], turn);
      h.cloth(mane(0.4, 0.57, from, to, 0.085), cloth, [0, 0.01, 0], turn);
    }
    h.bake(head);

    root.scale.setScalar(size); root.rotation.order = 'YXZ'; root.visible = false;
    return { group: root, legs, shins, top, cape, arm, shield, head, muzzle, x: 0, z: 0, yaw: 0, stride: 0, lean: 0, tilt: 0, fall: 0, gone: 0, flash: 0, hit: 0 };
  }
  // El cielo de foto llega después de crear a los luchadores: se cambia el reflejo del metal.
  function reflect(environment) { if (shared) { shared.metal.envMap = environment; shared.metal.needsUpdate = true; } }
  return { build, reflect };
})();
