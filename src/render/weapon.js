// Las armas del jugador: energía con acabado de gladiador. Todas comparten la mano y la celda de carga.
// pose() y place() son cálculos puros (se prueban en Node); build() arma el modelo en three.js.
import * as T from 'three';
import { Weapons } from '../content/weapons.ts';

export const Weapon = (() => {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const toward = (v, goal, rate, dt) => v + (goal - v) * Math.min(1, rate * dt);

  // Cómo se ve cada arma: esmalte, luz, fuerza del culatazo, boca (dónde nace el destello), su disparo
  // (grosor y largo) y sight, la altura que queda en el centro al apuntar.
  const LOOKS = {
    rayo:     { enamel: '#0f7f83', light: '#4fe3d2', pale: '#c8fff6', kick: 1,    muzzle: -0.6,   flash: 1,    bolt: [1, 5], sight: 0.185 },
    avispa:   { enamel: '#d98a12', light: '#d9f25a', pale: '#f7ffd0', kick: 0.45, muzzle: -0.55,  flash: 0.7,  bolt: [0.65, 4], sight: 0.185 },
    trueno:   { enamel: '#8f1d2c', light: '#ff9a3c', pale: '#ffe9c8', kick: 1.7,  muzzle: -0.53,  flash: 1.9,  bolt: [0.7, 1.5], sight: 0.2 },
    jabalina: { enamel: '#4a3f9c', light: '#a9b8ff', pale: '#eef1ff', kick: 1.5,  muzzle: -0.92,  flash: 1.3,  bolt: [0.75, 12], sight: 0.205 },
    aguila:   { enamel: '#1d5a3c', light: '#8dffb0', pale: '#e6fff0', kick: 2,    muzzle: -1.05,  flash: 1.6,  bolt: [0.9, 26], sight: 0.225 },
  };
  const look = id => LOOKS[Weapons.get(id).id];
  const SCALE = 0.92;
  const RAISE = 0.35; // segundos que tarda en subir el arma nueva

  const rest = () => ({ raise: 0, kick: 0, kickV: 0, sway: 0, lagX: 0, lagY: 0, tilt: 0, time: 0 });

  // input: { fire, kick (fuerza del culatazo), swapped (acaba de cambiar de arma), turn (rad/s de giro horizontal), pitchTurn (rad/s vertical), side (-1..1), pace (m/s), calm }
  function pose(s, input, dt) {
    dt = clamp(dt || 0, 0, 0.1);
    const { fire = false, kick = 1, swapped = false, turn = 0, pitchTurn = 0, side = 0, calm = false } = input;
    if (fire) s.kickV += 7 * kick;
    s.raise = swapped ? 1 : Math.max(0, s.raise - dt / RAISE);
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
  // aim: 0 en la cadera, 1 con la mira en el centro; sight: altura de la mira del arma.
  function place(s, home, calm, aim = 0, sight = 0) {
    const still = calm ? 0 : 1 - 0.8 * aim, mix = (a, b) => a + (b - a) * aim;
    return {
      x: mix(home, 0) + s.lagX * still,
      y: mix(-0.25, -sight * SCALE) - 0.4 * s.raise ** 2 + (s.sway + s.lagY) * still,
      z: mix(-0.72, -0.95) + s.kick * 0.2,
      rx: s.kick * mix(0.55, 0.16),
      ry: mix(0.06, 0) + s.lagX * 1.5 * still,
      rz: -s.tilt * still,
    };
  }

  const color = hex => new T.Color(hex);

  // ---------- modelos ----------
  const cyl = (a, b, h, n = 18) => new T.CylinderGeometry(a, b, h, n);
  const box = (w, h, d) => new T.BoxGeometry(w, h, d);
  const ring = (r, t, n = 22) => new T.TorusGeometry(r, t, 8, n);
  const along = Math.PI / 2;               // girar un cilindro para que apunte hacia delante (-z)
  const W = 0.12, cx = -(W / 2 + 0.032);   // ancho del cuerpo y sitio de la celda de carga

  // Junta piezas por acabado: menos llamadas de dibujo.
  function kit(finishes) {
    const parts = {};
    return {
      add(finish, geo, [x = 0, y = 0, z = 0] = [], [rx = 0, ry = 0, rz = 0] = []) {
        const g = geo.index ? geo.toNonIndexed() : geo.clone();
        g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(1, 1, 1)));
        if (!g.attributes.normal) g.computeVertexNormals();
        (parts[finish] ||= []).push(g);
      },
      into(group) { for (const [k, list] of Object.entries(parts)) group.add(new T.Mesh(merge(list), finishes[k])); },
    };
  }
  // Cuerpo a partir de su perfil lateral, extruido con bisel.
  function shell(p, width = W) {
    const body = new T.ExtrudeGeometry(p, { depth: width, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 3, curveSegments: 8 });
    body.rotateY(Math.PI / 2); body.translate(-width / 2, 0, 0.01);
    return body;
  }

  const MODELS = {
    // Rayo: la pistola redondeada de siempre.
    rayo(add) {
      // Cuerpo: perfil lateral redondeado, extruido con bisel.
      const p = new T.Shape();
      p.moveTo(-0.24, -0.05); p.lineTo(0.2, -0.05); p.lineTo(0.26, -0.012); p.lineTo(0.26, 0.045);
      p.quadraticCurveTo(0.23, 0.082, 0.15, 0.082); p.lineTo(-0.15, 0.082); p.quadraticCurveTo(-0.265, 0.08, -0.27, 0.02); p.lineTo(-0.24, -0.05);
      add('enamel', shell(p));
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
    },
    // Avispa: corta, dos cañones finos, bandas oscuras en el cuerpo, tambor debajo y alas a los lados.
    avispa(add) {
      const p = new T.Shape();
      p.moveTo(-0.2, -0.05); p.lineTo(0.16, -0.05); p.lineTo(0.3, 0.0); p.quadraticCurveTo(0.24, 0.075, 0.12, 0.085);
      p.quadraticCurveTo(-0.02, 0.105, -0.12, 0.08); p.quadraticCurveTo(-0.24, 0.07, -0.26, 0.01); p.lineTo(-0.2, -0.05);
      add('enamel', shell(p));
      for (const [z, top] of [[0.2, 0.08], [0.13, 0.094], [0.06, 0.105], [-0.01, 0.107]]) add('dark', box(W + 0.027, top + 0.066, 0.02), [0, (top - 0.062) / 2, z]);
      for (const x of [-0.032, 0.032]) {
        add('dark', cyl(0.018, 0.02, 0.3, 14), [x, 0.026, -0.38], [along, 0, 0]);
        add('gold', cyl(0.027, 0.023, 0.05, 16), [x, 0.026, -0.52], [along, 0, 0]);
      }
      add('gold', box(0.115, 0.02, 0.03), [0, 0.026, -0.4]);
      add('gold', cyl(0.055, 0.055, 0.085, 20), [0, -0.075, -0.1], [0, 0, along]); // tambor
      add('dark', cyl(0.034, 0.034, 0.092, 16), [0, -0.075, -0.1], [0, 0, along]);
      for (const s of [-1, 1]) for (const [y, tilt] of [[0.085, 0.7], [0.055, 0.35]]) add('bronze', box(0.075, 0.006, 0.09), [s * 0.095, y, -0.13], [0.1, s * 0.6, s * tilt]);
      add('gold', box(0.028, 0.014, 0.26), [0, 0.117, 0.04]);
      add('light', box(0.012, 0.014, 0.012), [0, 0.13, 0.12]);
    },
    // Trueno: ancho y corto, dos bocas acampanadas de bronce y un cargador de anillos.
    trueno(add) {
      const p = new T.Shape();
      p.moveTo(-0.2, -0.06); p.lineTo(0.18, -0.06); p.lineTo(0.22, -0.02); p.lineTo(0.22, 0.07); p.quadraticCurveTo(0.2, 0.1, 0.12, 0.1);
      p.lineTo(-0.12, 0.1); p.quadraticCurveTo(-0.27, 0.095, -0.27, 0.01); p.lineTo(-0.2, -0.06);
      add('enamel', shell(p));
      for (const x of [-0.047, 0.047]) {
        add('bronze', cyl(0.042, 0.046, 0.24, 20), [x, 0.03, -0.32], [along, 0, 0]);
        // La boca se abre en tres pasos, con el borde oscuro.
        add('bronze', cyl(0.05, 0.043, 0.05, 24), [x * 1.2, 0.03, -0.455], [-along, 0, 0]);
        add('gold', cyl(0.062, 0.05, 0.03, 24), [x * 1.35, 0.03, -0.495], [-along, 0, 0]);
        add('dark', ring(0.064, 0.01, 26), [x * 1.35, 0.03, -0.513]);
      }
      for (const z of [-0.25, -0.36]) add('gold', box(0.2, 0.108, 0.022), [0, 0.03, z]);
      add('dark', box(0.09, 0.055, 0.2), [0, -0.05, -0.3]);                         // guardamano
      for (const z of [-0.36, -0.3, -0.24]) add('leather', box(0.1, 0.04, 0.03), [0, -0.06, z]);
      for (const s of [-1, 1]) add('gold', box(0.008, 0.018, 0.4), [s * (W / 2 + 0.013), 0.066, 0]);
      for (const z of [-0.1, 0, 0.1]) add('gold', new T.SphereGeometry(0.014, 10, 8), [-(W / 2 + 0.014), -0.03, z]);
      add('dark', box(0.05, 0.026, 0.05), [0, 0.125, 0.15]); add('light', box(0.012, 0.012, 0.012), [0, 0.143, 0.15]);
    },
    // Jabalina: larga y fina, asta con aros y punta de lanza abierta de donde sale el disparo.
    jabalina(add) {
      const p = new T.Shape();
      p.moveTo(-0.24, -0.045); p.lineTo(0.22, -0.045); p.lineTo(0.36, 0.0); p.lineTo(0.34, 0.035); p.lineTo(0.12, 0.075);
      p.lineTo(-0.14, 0.075); p.quadraticCurveTo(-0.28, 0.07, -0.29, 0.01); p.lineTo(-0.24, -0.045);
      add('enamel', shell(p, 0.1));
      add('dark', cyl(0.02, 0.028, 0.5, 16), [0, 0.014, -0.52], [along, 0, 0]);
      for (const [i, z] of [-0.38, -0.47, -0.56, -0.65].entries()) add('gold', ring(0.032 - i * 0.002, 0.007), [0, 0.014, z]);
      add('gold', cyl(0.04, 0.026, 0.05, 20), [0, 0.014, -0.72], [along, 0, 0]);
      // Hojas de la punta: dos rombos separados por la luz.
      const blade = new T.Shape(); blade.moveTo(0, 0); blade.lineTo(0.115, -0.03); blade.lineTo(0.085, 0.05); blade.lineTo(0.03, 0.23); blade.lineTo(0.014, 0.06); blade.lineTo(0, 0);
      for (const s of [0, Math.PI]) {
        const g = new T.ExtrudeGeometry(blade, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 1 });
        g.translate(0.006, 0, -0.006); g.rotateX(-along); g.rotateZ(s);
        add('gold', g, [0, 0.014, -0.72]);
      }
      for (const s of [-1, 1]) add('gold', box(0.008, 0.012, 0.5), [s * 0.066, 0.02, -0.04]);
      add('dark', cyl(0.021, 0.021, 0.2, 16), [0, 0.128, 0.03], [along, 0, 0]);      // mira larga
      for (const z of [-0.07, 0.13]) add('gold', cyl(0.027, 0.027, 0.02, 18), [0, 0.128, z], [along, 0, 0]);
      for (const z of [-0.03, 0.09]) add('gold', box(0.016, 0.04, 0.02), [0, 0.095, z]);
      add('light', cyl(0.015, 0.015, 0.004, 14), [0, 0.128, 0.142], [along, 0, 0]);
    },
    // Águila: rifle largo de esmalte verde, visor grande y alas de oro abiertas junto a la boca.
    aguila(add) {
      const p = new T.Shape();
      p.moveTo(-0.25, -0.06); p.lineTo(-0.1, -0.035); p.lineTo(0.26, -0.045); p.lineTo(0.42, -0.005); p.lineTo(0.4, 0.03); p.lineTo(0.14, 0.07);
      p.lineTo(-0.16, 0.07); p.quadraticCurveTo(-0.29, 0.07, -0.3, 0.01); p.lineTo(-0.25, -0.06);
      add('enamel', shell(p, 0.09));
      add('dark', cyl(0.017, 0.024, 0.62, 16), [0, 0.014, -0.68], [along, 0, 0]);
      for (const z of [-0.45, -0.6, -0.75]) add('gold', ring(0.026, 0.007), [0, 0.014, z]);
      add('gold', cyl(0.034, 0.028, 0.09, 20), [0, 0.014, -1], [along, 0, 0]);
      // Tres plumas por ala, de mayor a menor.
      for (const s of [-1, 1]) for (const [i, long] of [0.15, 0.115, 0.08].entries())
        add('gold', box(long, 0.008, 0.032), [s * (long / 2 + 0.02), 0.035 - i * 0.02, -0.86 + i * 0.03], [0, s * -0.35, s * (0.55 - i * 0.2)]);
      for (const s of [-1, 1]) add('gold', box(0.008, 0.012, 0.56), [s * 0.061, 0.02, -0.06]);
      add('dark', cyl(0.028, 0.028, 0.26, 20), [0, 0.142, 0], [along, 0, 0]);        // visor
      add('gold', cyl(0.042, 0.03, 0.06, 22), [0, 0.142, -0.15], [-along, 0, 0]);
      add('gold', cyl(0.036, 0.036, 0.03, 22), [0, 0.142, 0.13], [along, 0, 0]);
      add('light', cyl(0.027, 0.027, 0.004, 18), [0, 0.142, 0.146], [along, 0, 0]);
      for (const z of [-0.07, 0.07]) add('gold', box(0.022, 0.055, 0.026), [0, 0.095, z]);
    },
  };

  // Destello: dos estrellas cruzadas que se suman a la luz.
  function star({ light, pale }) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), f = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    [[0, '#ffffff'], [0.18, pale], [0.45, light + '44'], [1, light + '00']].forEach(s => f.addColorStop(...s));
    g.fillStyle = f; g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#e8fffb';
    for (const a of [0, Math.PI / 2]) { g.save(); g.translate(64, 64); g.rotate(a); g.beginPath(); g.moveTo(-62, 0); g.lineTo(0, -7); g.lineTo(62, 0); g.lineTo(0, 7); g.fill(); g.restore(); }
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
  }

  function buildOne(id, environment, hand) {
    const { enamel, light, pale, muzzle, flash: burst } = LOOKS[id], metal = (hex, metalness, roughness, envMapIntensity) => new T.MeshStandardMaterial({ color: color(hex), metalness, roughness, envMap: environment, envMapIntensity });
    // El metal ya recibe el brillo del cielo de la luz ambiente; el reflejo completa el resto.
    const finishes = { ...hand, enamel: metal(enamel, 0.45, 0.3, 0.6), light: new T.MeshBasicMaterial({ color: color(light), toneMapped: false }) };
    const group = new T.Group(), { add, into } = kit(finishes);
    MODELS[id](add);
    // Celda de carga en el costado que ve la cámara: vidrio, tapas de oro y núcleo que se llena.
    add('gold', cyl(0.032, 0.032, 0.018), [cx, 0.022, 0.07], [along, 0, 0]);
    add('gold', cyl(0.032, 0.032, 0.018), [cx, 0.022, -0.13], [along, 0, 0]);
    add('dark', box(0.012, 0.03, 0.22), [-(W / 2 + 0.008), 0.022, -0.03]);
    into(group);
    // Núcleo de la celda (se estira con la carga) y vidrio.
    const core = new T.Mesh(cyl(0.017, 0.017, 1, 12), new T.MeshBasicMaterial({ color: color(light), toneMapped: false }));
    core.rotation.x = along; core.position.set(cx, 0.022, -0.03); group.add(core);
    const glass = new T.Mesh(cyl(0.026, 0.026, 0.19, 16), new T.MeshStandardMaterial({ color: color(pale), transparent: true, opacity: 0.32, roughness: 0.1, metalness: 0.2, envMap: environment, envMapIntensity: 0.6, depthWrite: false }));
    glass.rotation.x = along; glass.position.set(cx, 0.022, -0.03); group.add(glass);
    // Anillo del emisor: se enciende al disparar.
    const emitter = new T.Mesh(ring(0.03, 0.008), finishes.light.clone()); emitter.position.set(0, 0.012, muzzle + 0.002); group.add(emitter);

    const map = star(LOOKS[id]), flash = new T.Group(); flash.position.set(0, 0.012, muzzle - 0.04); group.add(flash);
    const sprites = [0, Math.PI / 4].map(rot => {
      const s = new T.Sprite(new T.SpriteMaterial({ map, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, rotation: rot }));
      s.scale.setScalar(0.34 * burst); flash.add(s); return s;
    });
    flash.visible = false;

    const dim = color(light).multiplyScalar(0.3), full = color(light), hot = color(pale);
    return {
      group,
      // charge: 0 recién disparada … 1 lista; flash: segundos que le quedan al destello.
      show(charge, flashing, spin) {
        const c = clamp(charge, 0, 1);
        core.scale.y = 0.02 + 0.17 * c;
        core.position.z = 0.055 - 0.085 * c;
        core.material.color.copy(dim).lerp(c >= 1 ? hot : full, c >= 1 ? 0.35 : c);
        flash.visible = flashing;
        emitter.material.color.copy(full).lerp(hot, flashing ? 1 : 0);
        if (flashing) sprites.forEach((s, i) => { s.material.rotation = spin + i * Math.PI / 4; s.scale.setScalar((0.3 + Math.random() * 0.1) * burst); });
      },
    };
  }

  // Las cuatro armas en una sola mano; solo se ve la que se lleva.
  function build(environment) {
    const metal = (hex, metalness, roughness, envMapIntensity) => new T.MeshStandardMaterial({ color: color(hex), metalness, roughness, envMap: environment, envMapIntensity });
    const hand = {
      gold: metal('#ffc65c', 0.8, 0.28, 0.66), bronze: metal('#ffb84d', 0.75, 0.32, 0.6), dark: metal('#1c2a30', 0.5, 0.4, 0.54),
      leather: new T.MeshLambertMaterial({ color: color('#5a2f1c') }),
    };
    const group = new T.Group(), { add, into } = kit(hand);
    // Empuñadura de cuero oscuro con guardamonte de oro.
    add('dark', box(0.07, 0.2, 0.095), [0, -0.14, 0.12], [0.3, 0, 0]);
    const guard = new T.TorusGeometry(0.045, 0.007, 6, 16, Math.PI);
    add('gold', guard, [0, -0.07, 0.03], [0, Math.PI / 2, Math.PI]);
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

    into(group);

    const models = Object.fromEntries(Weapons.LIST.map(({ id }) => [id, buildOne(id, environment, hand)]));
    for (const m of Object.values(models)) group.add(m.group);
    group.traverse(o => { o.castShadow = o.receiveShadow = false; });
    group.scale.setScalar(SCALE);
    const api = {
      group,
      show(id, charge, flashing, spin) {
        for (const [k, m] of Object.entries(models)) m.group.visible = k === id;
        models[id].show(charge, flashing, spin);
      },
    };
    api.show(Weapons.get().id, 1, false, 0);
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

  return { rest, pose, place, build, look };
})();
