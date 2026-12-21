// Une reglas (Sim) y gráficos (World): teclado, HUD, sonido y bucle principal.
{
  const $ = id => document.getElementById(id);
  const STEP = 1 / 120, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const KEYS = {
    KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'slideLeft', KeyD: 'slideRight',
    ArrowLeft: 'turnLeft', ArrowRight: 'turnRight', Space: 'fire',
  };
  const MOUSE_TURN = 0.0021, TOUCH_TURN = 0.0062, STICK = 52; // radianes por píxel y radio del joystick en píxeles
  const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } } };

  let world = null, game = Sim.create('normal'), mode = 'menu'; // menu | playing | paused | over
  let held = {}, spare = 0, last = 0, clock = 0, endedAt = -9;
  const fx = { recoil: 0, shake: 0, hurt: 0, from: 0, fromYaw: 0, mark: 0, cheer: 0, walk: 0, stride: 0, fall: 0, flash: 0 };

  // ---------- Sonido sintetizado ----------
  let audio = null, muted = store.get('duelo-mudo') === '1';
  function tone({ from, to, time, type = 'square', gain = 0.12, delay = 0 }) {
    if (!audio || muted) return;
    const t = audio.currentTime + delay, o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + time);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + time);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + time);
  }
  function noise(time, gain, freq) {
    if (!audio || muted) return;
    const n = Math.floor(audio.sampleRate * time), b = audio.createBuffer(1, n, audio.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
    const s = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain();
    s.buffer = b; f.type = 'lowpass'; f.frequency.value = freq; g.gain.value = gain;
    s.connect(f).connect(g).connect(audio.destination); s.start();
  }
  function wakeAudio() {
    try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume().catch(() => {}); } catch { audio = null; }
  }

  // ---------- Reacciones a lo que ocurre en la partida ----------
  const react = {
    shot(e) {
      if (e.who === 'player') { fx.recoil = 1; fx.flash = 0.05; tone({ from: 880, to: 190, time: 0.13 }); noise(0.07, 0.12, 3000); }
      else tone({ from: 420, to: 90, time: 0.2, type: 'sawtooth', gain: Math.max(0.03, 0.14 - Sim.dist(e, game.player) * 0.003) });
    },
    wall(e) { world.sparks.burst(e.x, e.y, e.z, e.who === 'player' ? '#8ff8ea' : '#ff8fa3', 8, 3); },
    hit(e) {
      if (e.who === 'bot') {
        world.sparks.burst(e.x, e.y, e.z, '#ffc65c', 16, 5); fx.mark = 0.14; fx.cheer = Math.max(fx.cheer, 0.5);
        tone({ from: 1300, to: 1700, time: 0.07, type: 'triangle', gain: 0.2 });
      } else {
        fx.hurt = 1; fx.shake = 1; fx.from = 1.1; fx.fromYaw = Math.atan2(e.dx, e.dz);
        tone({ from: 160, to: 45, time: 0.28, type: 'sawtooth', gain: 0.2 }); noise(0.2, 0.3, 700);
      }
    },
    heal(e) {
      world.sparks.burst(0, 1, 0, '#fff3dc', 24, 4);
      if (e.who === 'player') [520, 660, 880].forEach((f, i) => tone({ from: f, to: f * 1.01, time: 0.16, type: 'triangle', delay: i * 0.08, gain: 0.16 }));
    },
    death(e) {
      fx.cheer = 2.6; fx.fall = 0; noise(0.9, 0.4, 900);
      if (e.who === 'bot') for (const y of [0.7, 1.4, 2]) world.sparks.burst(e.x, y, e.z, ['#ffc65c', '#f0385a', '#fff3dc'][Math.floor(y)], 34, 8);
    },
    go() { tone({ from: 700, to: 720, time: 0.35, type: 'triangle', gain: 0.2 }); },
    round() { fx.fall = 0; },
    over() { finish(); },
  };

  // ---------- Pantallas ----------
  const level = () => document.querySelector('[name=level]:checked').value;
  function show(next) {
    mode = next; releaseAll();
    if (next !== 'playing' && document.pointerLockElement) { wasLocked = false; document.exitPointerLock(); }
    $('panel').hidden = next === 'playing'; $('hud').hidden = next === 'menu';
    document.body.classList.toggle('playing', next === 'playing');
    $('levels').hidden = next === 'paused'; $('menu').hidden = next !== 'paused';
    if (next === 'playing') document.activeElement?.blur();
  }
  function start() {
    wakeAudio(); lockMouse();
    if (mode === 'paused') return show('playing');
    game = Sim.create(level()); store.set('duelo-nivel', game.level); fx.fall = 0;
    show('playing');
  }
  function pause() {
    if (mode !== 'playing') return;
    show('paused');
    $('title').textContent = 'En pausa'; $('text').textContent = `Ronda ${game.round}. Vas ${game.score[0]} a ${game.score[1]}.`; $('play').textContent = 'Seguir jugando';
    $('play').focus({ preventScroll: true });
  }
  function toMenu() {
    show('menu');
    $('title').textContent = 'Duelo en la arena'; $('text').textContent = 'Tú contra un robot gladiador. Cúbrete tras las columnas, esquiva sus disparos y gana tres rondas antes que él. El botiquín del centro cura al primero que llegue.'; $('play').textContent = 'Jugar';
  }
  function finish() {
    const won = game.score[0] > game.score[1], aim = game.shots ? Math.round(game.hits / game.shots * 100) : 0;
    show('over'); endedAt = clock;
    $('title').textContent = won ? '¡Victoria!' : 'Has caído';
    $('text').textContent = `Resultado: ${game.score[0]} a ${game.score[1]}. Acertaste el ${aim} % de tus disparos en ${Math.round(game.time)} segundos de combate.`;
    $('play').textContent = 'Jugar otra vez';
    (won ? [523, 659, 784, 1047] : [392, 330, 262, 196]).forEach((f, i) => tone({ from: f, to: f, time: 0.3, type: 'triangle', delay: i * 0.15, gain: 0.18 }));
  }

  // ---------- Controles ----------
  const canvas = $('view'), stick = { id: null, x: 0, y: 0, ox: 0, oy: 0 }, fingers = new Map(), firing = new Set();
  let aimBy = 'mouse', mouseFire = false, cursor = null, hintUntil = 0, wasLocked = false, locked = false;

  function releaseAll() {
    held = {}; mouseFire = false; cursor = null; stick.id = null; stick.x = stick.y = 0; fingers.clear(); firing.clear();
    document.querySelectorAll('#touch .on').forEach(b => b.classList.remove('on'));
    drawStick();
  }
  function controls() {
    return {
      moveX: (held.slideRight ? 1 : 0) - (held.slideLeft ? 1 : 0) + stick.x,
      moveY: (held.up ? 1 : 0) - (held.down ? 1 : 0) + stick.y,
      left: held.turnLeft, right: held.turnRight,
      fire: held.fire || mouseFire || firing.size > 0,
      assist: aimBy === 'mouse' ? 0 : 1,
    };
  }
  function turnView(dx, dy, perPixel) {
    const k = perPixel * sensitivity();
    Sim.look(game, -dx * k, -dy * k * ($('invert').checked ? -1 : 1));
  }

  // Ajustes que se recuerdan entre partidas.
  const sensitivity = () => Number($('sens').value) / 100;
  const savedSens = Number(store.get('duelo-sensibilidad'));
  if (savedSens >= 20 && savedSens <= 300) $('sens').value = savedSens;
  $('invert').checked = store.get('duelo-invertir') === '1';
  const showSens = () => { $('sensOut').textContent = $('sens').value + ' %'; };
  $('sens').addEventListener('input', () => { store.set('duelo-sensibilidad', $('sens').value); showSens(); });
  $('invert').addEventListener('change', () => store.set('duelo-invertir', $('invert').checked ? '1' : '0'));
  showSens();

  // Teclado
  function toggleSound() { muted = !muted; store.set('duelo-mudo', muted ? '1' : '0'); label(); }
  addEventListener('keydown', e => {
    if (!world || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = KEYS[e.code];
    if (mode === 'playing') {
      if (k) {
        held[k] = true; e.preventDefault();
        if (k === 'turnLeft' || k === 'turnRight') aimBy = 'keys';
      } else if (e.code === 'KeyP' || e.code === 'Escape') { pause(); e.preventDefault(); }
      else if (e.code === 'KeyM' && !e.repeat) toggleSound();
    } else if (!e.repeat && (e.code === 'Space' || e.code === 'Enter') && e.target.tagName !== 'BUTTON' && e.target.type !== 'checkbox') {
      // Margen para que un disparo tardío no se salte el resultado.
      if (clock - endedAt > 1.2) start();
      e.preventDefault();
    }
  });
  addEventListener('keyup', e => { const k = KEYS[e.code]; if (k) { held[k] = false; if (mode === 'playing') e.preventDefault(); } });
  // macOS no avisa al soltar teclas mientras Cmd está pulsada: se sueltan todas.
  addEventListener('keyup', e => { if (e.key === 'Meta') held = {}; });
  addEventListener('blur', pause);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

  // Mouse: con el cursor capturado mueve la vista; si el navegador no lo permite,
  // también la mueve, y al llegar al borde sigue girando.
  function lockMouse() {
    if (document.body.classList.contains('touch') || !canvas.requestPointerLock) return;
    try { canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* queda el mouse libre */ }
  }
  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === canvas;
    document.body.classList.toggle('locked', locked);
    if (locked) { wasLocked = true; if (mode !== 'playing') document.exitPointerLock(); }
    else if (wasLocked) { wasLocked = false; pause(); } // Esc libera el cursor
  });
  addEventListener('mousemove', e => {
    if (mode !== 'playing' || document.body.classList.contains('touch')) return;
    cursor = { x: e.clientX, y: e.clientY };
    // Algunos navegadores envían saltos enormes aislados: se descartan.
    if (Math.abs(e.movementX) > 500 || Math.abs(e.movementY) > 500) return;
    if (e.movementX || e.movementY) aimBy = 'mouse';
    turnView(e.movementX, e.movementY, MOUSE_TURN);
  });
  canvas.addEventListener('mousedown', e => {
    if (mode !== 'playing' || document.body.classList.contains('touch')) return;
    e.preventDefault();
    if (e.button === 0) { mouseFire = true; aimBy = 'mouse'; }
    if (!locked) lockMouse();
  });
  addEventListener('mouseup', e => { if (e.button === 0) mouseFire = false; });
  document.addEventListener('mouseleave', () => { cursor = null; });
  document.addEventListener('pointerlockerror', () => { if (mode === 'playing' && !hintUntil) hintUntil = clock + 9; });
  function turnAtEdge(dt) {
    if (locked || !cursor || aimBy !== 'mouse') return;
    const push = (v, size) => { const t = v / size * 2 - 1; return Math.sign(t) * Math.max(0, Math.abs(t) - 0.72) / 0.28; };
    turnView(push(cursor.x, innerWidth) * 1300 * dt, push(cursor.y, innerHeight) * 500 * dt, MOUSE_TURN);
  }
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  // Táctil: el pulgar izquierdo mueve, el derecho mira, y el botón de fuego también mira al arrastrarlo.
  function drawStick() {
    const b = $('stick'), on = stick.id !== null;
    b.classList.toggle('on', on);
    b.style.left = on ? stick.ox + 'px' : ''; b.style.top = on ? stick.oy + 'px' : '';
    $('knob').style.transform = `translate(${stick.x * STICK}px,${-stick.y * STICK}px)`;
  }
  function moveStick(e) {
    let dx = (e.clientX - stick.ox) / STICK, dy = (stick.oy - e.clientY) / STICK;
    const d = Math.hypot(dx, dy);
    if (d > 1) { dx /= d; dy /= d; }
    stick.x = d < 0.12 ? 0 : dx; stick.y = d < 0.12 ? 0 : dy;
    drawStick();
  }
  function onTouchArea(el, { down, move, up }) {
    el.addEventListener('pointerdown', e => {
      if (mode !== 'playing') return;
      e.preventDefault(); aimBy = 'touch';
      try { el.setPointerCapture(e.pointerId); } catch { /* puntero ya liberado */ }
      down(e);
    });
    el.addEventListener('pointermove', e => { if (mode === 'playing') move(e); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, up);
    el.addEventListener('contextmenu', e => e.preventDefault());
  }
  onTouchArea($('moveZone'), {
    down(e) {
      if (stick.id !== null) return;
      stick.id = e.pointerId; stick.ox = Math.max(STICK + 8, e.clientX); stick.oy = Math.min(innerHeight - STICK - 8, e.clientY); moveStick(e);
    },
    move(e) { if (e.pointerId === stick.id) moveStick(e); },
    up(e) { if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; drawStick(); } },
  });
  const lookDown = e => fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  const lookUp = e => fingers.delete(e.pointerId);
  function lookMove(e) {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    // La mira frena un poco al pasar sobre el rival.
    const off = Sim.aimOffset(game), slow = off && Math.abs(off.yaw) < 0.09 && Math.abs(off.pitch) < 0.2 ? 0.6 : 1;
    turnView(e.clientX - f.x, e.clientY - f.y, TOUCH_TURN * slow);
    f.x = e.clientX; f.y = e.clientY;
  }
  onTouchArea($('lookZone'), { down: lookDown, move: lookMove, up: lookUp });
  for (const b of [$('fireRight'), $('fireLeft')]) onTouchArea(b, {
    down(e) { lookDown(e); firing.add(e.pointerId); b.classList.add('on'); },
    move: lookMove,
    up(e) { lookUp(e); firing.delete(e.pointerId); b.classList.remove('on'); },
  });
  const useTouch = on => document.body.classList.toggle('touch', on);
  useTouch(matchMedia('(pointer: coarse)').matches);
  addEventListener('pointerdown', e => { if (mode !== 'playing') useTouch(e.pointerType === 'touch'); }, true);
  const full = document.documentElement;
  const installed = ['fullscreen', 'standalone'].some(d => matchMedia(`(display-mode: ${d})`).matches) || navigator.standalone === true;
  $('full').hidden = installed || !document.fullscreenEnabled || !full.requestFullscreen;
  $('full').addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else { await full.requestFullscreen(); await screen.orientation?.lock?.('landscape'); }
    } catch { /* el navegador puede no permitirlo */ }
  });

  // Instalación como aplicación: Android y PC avisan con un evento; en iPhone y iPad se hace desde Compartir.
  let installPrompt = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; $('install').hidden = false; });
  addEventListener('appinstalled', () => { $('install').hidden = true; });
  $('install').addEventListener('click', async () => {
    $('install').hidden = true;
    await installPrompt?.prompt(); installPrompt = null;
  });
  // Dentro de otra página (un iframe) no se puede instalar ni guardar para usar sin conexión.
  if (self === top && isSecureContext && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(err => console.warn('Sin modo sin conexión:', err));
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    $('iosInstall').hidden = !ios || installed;
  }

  const label = () => { $('sound').textContent = muted ? 'Sonido: no' : 'Sonido: sí'; };
  $('sound').addEventListener('click', toggleSound);
  $('pause').addEventListener('click', pause); $('play').addEventListener('click', start); $('menu').addEventListener('click', toMenu);
  label();
  const saved = store.get('duelo-nivel');
  if (Sim.LEVELS[saved]) $('level-' + saved).checked = true;

  // ---------- Dibujo ----------
  function resize() {
    const w = innerWidth, h = innerHeight, c = world.camera;
    world.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75)); world.renderer.setSize(w, h, false);
    c.aspect = w / h;
    c.fov = c.aspect > 1.25 ? 66 : Math.min(88, 2 * Math.atan(Math.tan(0.68) / c.aspect) * 180 / Math.PI);
    c.updateProjectionMatrix();
    world.gun.home = Math.min(0.3, 0.12 + c.aspect * 0.11);
  }

  function drawActors(dt) {
    const { bot, kit, bolts, boltMat, gun } = world, b = game.bot, p = game.player, dead = who => game.phase === 'roundEnd' && game.loser === who || game.phase === 'over' && game.loser === who;
    const speed = Math.hypot(b.vx, b.vz), moving = game.phase === 'play' && mode === 'playing' ? speed : 0;
    fx.stride += moving * dt * 2.2;
    bot.group.position.set(b.x, 0, b.z); bot.group.rotation.y = b.yaw;
    bot.legs.forEach((l, i) => { l.rotation.x = Math.sin(fx.stride + i * Math.PI) * Math.min(0.7, moving * 0.14); });
    bot.top.position.y = 0.95 + Math.abs(Math.sin(fx.stride)) * 0.05 + (calm ? 0 : Math.sin(clock * 2) * 0.012);
    bot.muzzle.scale.setScalar(b.charge > 0 ? 2.1 : 0.8);
    if (game.phase === 'roundEnd' && mode === 'playing') fx.fall = Math.min(1, fx.fall + dt * 1.8);
    bot.group.rotation.order = 'YXZ'; bot.group.rotation.x = dead('bot') ? fx.fall ** 2 * 1.45 : 0;

    kit.visible = game.kit.wait <= 0; kit.position.set(0, 0.75 + (calm ? 0 : Math.sin(clock * 2.4) * 0.12), 0); kit.rotation.y = clock * (calm ? 0 : 1.1);
    bolts.forEach((m, i) => {
      const o = game.bolts[i]; m.visible = !!o && mode !== 'menu';
      if (!o) return;
      // Sale de la boca del arma y converge con la línea de tiro.
      const k = Math.max(0, 1 - o.age * 9), side = 0.35 * k, sx = -o.dz * side, sz = o.dx * side;
      m.position.set(o.x + sx, o.y - (o.who === 'player' ? 0.24 * k : 0), o.z + sz);
      m.material = boltMat[o.who]; m.lookAt(m.position.x + o.dx, m.position.y + o.dy, m.position.z + o.dz); m.scale.set(1, 1, 5);
      if (o.who === 'player' && o.age < 0.055) m.visible = false;
    });

    const cam = world.camera; cam.rotation.order = 'YXZ'; gun.group.visible = mode !== 'menu' && !dead('player');
    if (mode === 'menu') {
      // En el menú la cámara presenta al rival en su pedestal de luz.
      const a = calm ? 0.5 : 0.5 + Math.sin(clock * 0.22) * 0.35, wide = innerWidth > 560, r = 5.2;
      const bx = 8, bz = -17; bot.group.position.set(bx, 0, bz); bot.group.rotation.y = Math.PI + 0.45;
      cam.position.set(bx + Math.sin(a) * r, 1.35, bz + Math.cos(a) * r); cam.lookAt(bx, 1.55, bz);
      if (wide) cam.rotateY(Math.atan(0.52 * cam.aspect * Math.tan(cam.fov * Math.PI / 360)));
      return;
    }
    const fall = dead('player') ? fx.fall ** 2 : 0, jolt = calm ? 0 : fx.shake * 0.02;
    fx.walk += Math.hypot(p.vel, p.side) * dt * (mode === 'playing' && game.phase === 'play' ? 1.35 : 0);
    const bob = calm ? 0 : Math.sin(fx.walk) * 0.035 * Math.min(1, Math.hypot(p.vel, p.side) / 5);
    cam.position.set(p.x, Sim.EYE + bob - fall * 1.2, p.z);
    cam.rotation.set(p.pitch * (1 - fall) + (Math.random() - 0.5) * jolt, p.yaw + (Math.random() - 0.5) * jolt, fall * 1.1);
    gun.group.position.set(gun.home + (calm ? 0 : Math.cos(fx.walk / 2) * 0.012), -0.25 + bob * 0.4, -0.72 + fx.recoil * 0.09);
    gun.group.rotation.set(fx.recoil * 0.14, 0.06, 0);
    gun.flash.visible = fx.flash > 0; gun.flash.rotation.z = clock * 40;
  }

  const radar = $('radar').getContext('2d');
  function drawRadar() {
    const g = radar, p = game.player, k = 120 / Sim.ARENA;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 264, 264); g.translate(132, 132);
    g.fillStyle = '#0a2a33d9'; g.beginPath(); g.arc(0, 0, 130, 0, 7); g.fill();
    g.save(); g.beginPath(); g.arc(0, 0, 126, 0, 7); g.clip();
    g.scale(0.8, 0.8); g.rotate(p.yaw); g.translate(-p.x * k, -p.z * k);
    g.fillStyle = '#ffffff1c'; g.beginPath(); g.arc(0, 0, Sim.ARENA * k, 0, 7); g.fill();
    g.fillStyle = '#e5a070';
    for (const c of Sim.PILLARS) { g.beginPath(); g.arc(c.x * k, c.z * k, c.r * k, 0, 7); g.fill(); }
    for (const w of Sim.WALLS) g.fillRect((w.x - w.w / 2) * k, (w.z - w.d / 2) * k, w.w * k, w.d * k);
    if (game.kit.wait <= 0) { g.fillStyle = '#fff3dc'; g.fillRect(-9, -3, 18, 6); g.fillRect(-3, -9, 6, 18); }
    // Si el rival queda fuera del radar, se marca en el borde.
    const far = Math.min(1, 140 / (Sim.dist(game.bot, p) * k || 1)), bx = p.x + (game.bot.x - p.x) * far, bz = p.z + (game.bot.z - p.z) * far;
    g.fillStyle = '#f0385a'; g.beginPath(); g.arc(bx * k, bz * k, 11, 0, 7); g.fill();
    g.restore();
    g.fillStyle = '#4fe3d2'; g.beginPath(); g.moveTo(0, -14); g.lineTo(10, 11); g.lineTo(0, 5); g.lineTo(-10, 11); g.fill();
  }

  function drawHud() {
    if (mode === 'menu') return;
    $('hpMe').style.width = game.player.hp + '%'; $('hpBot').style.width = game.bot.hp + '%';
    const score = game.score.join('–'); if ($('score').textContent !== score) $('score').textContent = score;
    $('aim').classList.toggle('hit', fx.mark > 0);
    $('hurt').style.opacity = Math.max(0, fx.hurt) * 0.85;
    $('from').style.opacity = Math.min(1, Math.max(0, fx.from)); $('from').style.transform = `rotate(${Sim.wrap(game.player.yaw - fx.fromYaw)}rad)`;
    let m = '';
    if (mode === 'playing') {
      if (game.phase === 'countdown') m = game.t > 0.9 ? `Ronda ${game.round}` : '¡Prepárate!';
      else if (game.phase === 'roundEnd') m = game.loser === 'bot' ? '¡Ronda ganada!' : 'Ronda perdida';
    }
    if ($('msg').textContent !== m) $('msg').textContent = m;
    $('hint').hidden = locked || clock > hintUntil;
    drawRadar();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now; clock += dt;
    if (mode === 'playing') {
      turnAtEdge(dt); spare += dt;
      while (spare >= STEP && mode === 'playing') {
        spare -= STEP; Sim.step(game, controls(), STEP);
        const events = game.events; game.events = [];
        for (const e of events) react[e.type]?.(e);
      }
    }
    fx.recoil = Math.max(0, fx.recoil - dt * 8); fx.shake = Math.max(0, fx.shake - dt * 4); fx.hurt = Math.max(0, fx.hurt - dt * 2.2);
    fx.from -= dt; fx.mark -= dt; fx.flash -= dt; fx.cheer = Math.max(0, fx.cheer - dt);
    if (!calm) {
      world.fans.forEach((g, i) => { g.position.y = Math.abs(Math.sin(clock * (fx.cheer ? 9 : 2) + i * 2.1)) * (fx.cheer ? 0.45 : 0.06); });
      world.flags.forEach((f, i) => { f.rotation.y = Math.sin(clock * 1.6 + i) * 0.35 + 0.4; });
    }
    drawActors(dt); world.sparks.update(mode === 'paused' ? 0 : dt); drawHud();
    world.renderer.render(world.scene, world.camera);
  }

  // Al republicar la página se recupera la partida, en pausa.
  function boot(data) {
    try {
      if (!World) throw new Error('three.js no cargó');
      world = World.build($('view'));
    } catch (err) {
      console.error(err);
      $('play').textContent = 'No disponible';
      $('text').textContent = 'No se pudo iniciar el 3D. Comprueba la conexión y que la aceleración gráfica (WebGL) esté activada, y recarga la página.';
      return;
    }
    resize(); addEventListener('resize', resize);
    $('play').disabled = false; $('play').textContent = 'Jugar';
    if (data?.game && data.game.phase !== 'over' && 'pitch' in data.game.player) { game = data.game; $('level-' + game.level).checked = true; mode = 'playing'; pause(); }
    requestAnimationFrame(frame);
  }
  const hot = window.claude?.hot;
  hot?.snapshot?.(() => mode === 'playing' || mode === 'paused' ? { game } : {});
  if (hot?.ready) hot.ready(boot); else boot(hot?.data ?? {});
}
