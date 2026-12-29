// Teclado, mouse y pantalla táctil.
// on: { playing(), look(yaw, pitch), weapon(id o ±1), sight() → aumento de la vista, aimOffset(), pause(), blur(), confirm(), toggleSound(), talk(sí o no), talkToggle() }
import { Weapons } from '../content/weapons.ts';
import { Store } from './storage.js';

export function createInput(on) {
  const $ = id => document.getElementById(id);
  const KEYS = {
    KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'slideLeft', KeyD: 'slideRight',
    ArrowLeft: 'turnLeft', ArrowRight: 'turnRight', Space: 'fire', ShiftLeft: 'aim', ShiftRight: 'aim',
  };
  const MOUSE_TURN = 0.0021, TOUCH_TURN = 0.0062, STICK = 52; // radianes por píxel y radio del joystick en píxeles

  const canvas = $('view'), stick = { id: null, x: 0, y: 0, ox: 0, oy: 0 }, fingers = new Map(), firing = new Set();
  let held = {}, aimBy = 'mouse', mouseFire = false, mouseAim = false, sighted = false, cursor = null, hintUntil = 0, wasLocked = false, locked = false;

  function release() {
    held = {}; mouseFire = mouseAim = sighted = false; cursor = null; stick.id = null; stick.x = stick.y = 0; fingers.clear(); firing.clear(); openPicker(false);
    document.querySelectorAll('#touch .on').forEach(b => b.classList.remove('on'));
    drawStick();
  }
  function controls() {
    return {
      moveX: (held.slideRight ? 1 : 0) - (held.slideLeft ? 1 : 0) + stick.x,
      moveY: (held.up ? 1 : 0) - (held.down ? 1 : 0) + stick.y,
      left: held.turnLeft, right: held.turnRight,
      fire: held.fire || mouseFire || firing.size > 0,
      aim: !!held.aim || mouseAim || sighted,
      assist: aimBy === 'mouse' ? 0 : 1,
    };
  }
  function turnView(dx, dy, perPixel) {
    // Con la mira se gira más despacio, en proporción a lo que acerca la vista.
    const zoom = on.sight(), k = perPixel * sensitivity() * (zoom > 1.01 ? $('aimSens').value / 100 / zoom : 1);
    on.look(-dx * k, -dy * k * ($('invert').checked ? -1 : 1));
  }

  // Ajustes que se recuerdan entre partidas.
  const sensitivity = () => Number($('sens').value) / 100;
  const savedSens = Number(Store.get('duelo-sensibilidad'));
  if (savedSens >= 20 && savedSens <= 300) $('sens').value = savedSens;
  const savedAim = Number(Store.get('duelo-sensibilidad-mira'));
  if (savedAim >= 20 && savedAim <= 300) $('aimSens').value = savedAim;
  $('invert').checked = Store.get('duelo-invertir') === '1';
  const showSens = () => { for (const id of ['sens', 'aimSens']) $(id + 'Out').textContent = $(id).value + ' %'; };
  $('sens').addEventListener('input', () => { Store.set('duelo-sensibilidad', $('sens').value); showSens(); });
  $('aimSens').addEventListener('input', () => { Store.set('duelo-sensibilidad-mira', $('aimSens').value); showSens(); });
  $('invert').addEventListener('change', () => Store.set('duelo-invertir', $('invert').checked ? '1' : '0'));
  showSens();

  // Teclado
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // Se puede hablar también en la sala, en pausa y en el resultado.
    if (e.code === 'KeyV' && e.target.type !== 'text') { if (!e.repeat) on.talk(true); return; }
    const k = KEYS[e.code];
    if (on.playing()) {
      if (k) {
        held[k] = true; e.preventDefault();
        if (k === 'turnLeft' || k === 'turnRight') aimBy = 'keys';
      } else if (e.code === 'KeyQ' && !e.repeat) on.weapon(1);
      else if (/^Digit[1-9]$/.test(e.code)) on.weapon(Weapons.LIST[e.code[5] - 1]?.id);
      else if (e.code === 'KeyP' || e.code === 'Escape') { on.pause(); e.preventDefault(); }
      else if (e.code === 'KeyM' && !e.repeat) on.toggleSound();
    } else if (!e.repeat && (e.code === 'Space' || e.code === 'Enter') && e.target.tagName !== 'BUTTON' && !/checkbox|text/.test(e.target.type)) { on.confirm(); e.preventDefault(); }
  });
  addEventListener('keyup', e => { if (e.code === 'KeyV') on.talk(false); });
  addEventListener('keyup', e => { const k = KEYS[e.code]; if (k) { held[k] = false; if (on.playing()) e.preventDefault(); } });
  // macOS no avisa al soltar teclas mientras Cmd está pulsada: se sueltan todas.
  addEventListener('keyup', e => { if (e.key === 'Meta') { held = {}; on.talk(false); } });
  addEventListener('blur', () => { on.talk(false); on.blur(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) on.pause(); });

  // Mouse: con el cursor capturado mueve la vista; si el navegador no lo permite,
  // también la mueve, y al llegar al borde sigue girando.
  function lockMouse() {
    if (document.body.classList.contains('touch') || !canvas.requestPointerLock) return;
    try { canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* queda el mouse libre */ }
  }
  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === canvas;
    document.body.classList.toggle('locked', locked);
    if (locked) { wasLocked = true; if (!on.playing()) document.exitPointerLock(); }
    else if (wasLocked) { wasLocked = false; on.pause(); } // Esc libera el cursor
  });
  addEventListener('mousemove', e => {
    if (!on.playing() || document.body.classList.contains('touch')) return;
    cursor = { x: e.clientX, y: e.clientY };
    // Algunos navegadores envían saltos enormes aislados: se descartan.
    if (Math.abs(e.movementX) > 500 || Math.abs(e.movementY) > 500) return;
    if (e.movementX || e.movementY) aimBy = 'mouse';
    turnView(e.movementX, e.movementY, MOUSE_TURN);
  });
  canvas.addEventListener('mousedown', e => {
    if (!on.playing() || document.body.classList.contains('touch')) return;
    e.preventDefault();
    if (e.button === 0) { mouseFire = true; aimBy = 'mouse'; }
    if (e.button === 2) mouseAim = true;
    if (!locked) lockMouse();
  });
  addEventListener('mouseup', e => { if (e.button === 0) mouseFire = false; if (e.button === 2) mouseAim = false; });
  // La rueda pasa de arma en arma; un panel táctil envía muchos avisos seguidos y cuentan como uno.
  let wheelAt = -Infinity;
  addEventListener('wheel', e => {
    if (!on.playing() || !e.deltaY || e.timeStamp - wheelAt < 180) return;
    wheelAt = e.timeStamp; on.weapon(Math.sign(e.deltaY));
  }, { passive: true });
  document.addEventListener('mouseleave', () => { cursor = null; });
  document.addEventListener('pointerlockerror', () => { if (on.playing() && !hintUntil) hintUntil = performance.now() + 9000; });
  function edge(dt) {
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
      if (!on.playing()) return;
      e.preventDefault(); aimBy = 'touch';
      try { el.setPointerCapture(e.pointerId); } catch { /* puntero ya liberado */ }
      down(e);
    });
    el.addEventListener('pointermove', e => { if (on.playing()) move(e); });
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
    const off = on.aimOffset(), zoom = on.sight(), slow = off && Math.abs(off.yaw) < 0.09 / zoom && Math.abs(off.pitch) < 0.2 / zoom ? 0.6 : 1;
    turnView(e.clientX - f.x, e.clientY - f.y, TOUCH_TURN * slow);
    f.x = e.clientX; f.y = e.clientY;
  }
  onTouchArea($('lookZone'), { down: lookDown, move: lookMove, up: lookUp });
  for (const b of [$('fireRight'), $('fireLeft')]) onTouchArea(b, {
    down(e) { lookDown(e); firing.add(e.pointerId); openPicker(false); b.classList.add('on'); },
    move: lookMove,
    up(e) { lookUp(e); firing.delete(e.pointerId); b.classList.remove('on'); },
  });
  // Mira: un toque la sube y otro la baja. El arma: al tocarla se abren todas para elegir.
  const tap = (el, down) => onTouchArea(el, { down, move() {}, up() {} });
  function setSighted(value) { sighted = value; $('sight').classList.toggle('on', value); }
  function openPicker(open) { $('picker').hidden = !open; $('swap').classList.toggle('on', open); }
  tap($('sight'), () => setSighted(!sighted));
  tap($('touchMic'), on.talkToggle);
  tap($('swap'), () => openPicker($('picker').hidden));
  for (const { id, name } of Weapons.LIST) {
    const b = document.createElement('button'); b.type = 'button'; b.tabIndex = -1; b.textContent = name; b.dataset.weapon = id;
    tap(b, () => { on.weapon(id); openPicker(false); }); $('picker').append(b);
  }
  screen.orientation?.addEventListener?.('change', () => setSighted(false));
  const useTouch = on => document.body.classList.toggle('touch', on);
  useTouch(matchMedia('(pointer: coarse)').matches);
  addEventListener('pointerdown', e => { if (!on.playing()) useTouch(e.pointerType === 'touch'); }, true);

  function unlock() { if (document.pointerLockElement) { wasLocked = false; document.exitPointerLock(); } }
  return {
    controls, release, edge, lock: lockMouse, unlock,
    isTouch: () => document.body.classList.contains('touch'),
    // 'click' si falta capturar el cursor, 'libre' si el navegador no lo permite.
    hint: () => locked || document.body.classList.contains('touch') ? '' : performance.now() < hintUntil ? 'libre' : hintUntil ? '' : 'click',
  };
}
