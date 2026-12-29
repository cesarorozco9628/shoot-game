// La sala con un PeerJS de mentira: conexiones y llamadas las mueve la prueba.
import { afterEach, beforeEach, test, vi } from 'vitest';
import assert from 'node:assert';

class Emitter {
  handlers = {};
  on(name, fn) { (this.handlers[name] ||= []).push(fn); }
  emit(name, ...args) { for (const fn of this.handlers[name] || []) fn(...args); }
}
class Link extends Emitter {
  constructor(peer) { super(); this.peer = peer; this.open = true; this.sent = []; this.closed = 0; this.answered = []; }
  send(text) { this.sent.push(JSON.parse(text)); }
  answer(...args) { this.answered.push(args); }
  close() { this.closed++; }
}
let peer, Net;
class FakePeer extends Emitter {
  constructor(id) { super(); this.id = id; this.disconnected = false; this.destroyed = false; this.calls = []; peer = this; }
  call(to, stream) { const c = new Link(to); this.calls.push({ to, stream, c }); return c; }
  connect(to) { this.dialed = new Link(to); return this.dialed; }
  reconnect() {} disconnect() {} destroy() { this.destroyed = true; }
}

beforeEach(async () => {
  vi.useFakeTimers(); vi.resetModules();
  vi.stubGlobal('window', { Peer: FakePeer }); vi.stubGlobal('document', { hidden: false, addEventListener() {} });
  ({ Net } = await import('./net.js'));
});
afterEach(() => { Net.leave(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const wait = ms => vi.advanceTimersByTimeAsync(ms);
const MIC = { id: 'micrófono' };
async function room() {
  const log = [], on = Object.fromEntries(['room', 'absent', 'up', 'data', 'down', 'gone', 'voice'].map(k => [k, v => log.push([k, v])]));
  Net.host('Ana', on); await wait(0); peer.emit('open');
  const enter = () => { const c = new Link('beto-1'); peer.emit('connection', c); c.emit('data', JSON.stringify({ t: 'hola', v: 3, token: 'T', name: 'Beto' })); return c; };
  // Mantiene viva la partida mientras pasa el tiempo.
  const live = async (c, ms) => { for (let t = 0; t < ms; t += 1000) { c.emit('data', '{"t":"latido"}'); await wait(1000); } };
  return { log, enter, live, count: name => log.filter(e => e[0] === name).length, last: name => log.filter(e => e[0] === name).at(-1)?.[1] };
}

test('llama al activar el micrófono y solo si la partida está conectada', async () => {
  const r = await room(); Net.call(MIC); await wait(2000); assert.equal(peer.calls.length, 0);
  const c = r.enter(); await r.live(c, 2000);
  assert.equal(peer.calls.length, 1); assert.equal(peer.calls[0].to, 'beto-1'); assert.equal(peer.calls[0].stream, MIC);
});

test('el invitado llama a quien creó la sala', async () => {
  Net.join('K7PXM', 'Beto', { up() {}, voice() {}, down() {}, gone() {} }); await wait(0); peer.emit('open');
  const c = peer.dialed; c.emit('open'); c.emit('data', '{"t":"pasa","name":"Ana"}'); Net.call(MIC); await wait(1000);
  assert.equal(peer.calls[0].to, 'duelo-arena-K7PXM');
});

test('sin contacto con el intermediario espera para llamar', async () => {
  const r = await room(), c = r.enter(); peer.disconnected = true; Net.call(MIC); await r.live(c, 3000); assert.equal(peer.calls.length, 0);
  peer.disconnected = false; await r.live(c, 1000); assert.equal(peer.calls.length, 1);
});

test('quien no comparte su micrófono contesta sin enviar nada', async () => {
  const r = await room(); r.enter(); const voice = {}, k = new Link('beto-1'); peer.emit('call', k);
  assert.deepEqual(k.answered, [[]]); k.emit('stream', voice); assert.equal(r.last('voice'), voice);
  k.emit('close'); assert.equal(r.last('voice'), null); assert.equal(peer.calls.length, 0);
});

test('rechaza la llamada de quien no está en la sala', async () => {
  const r = await room(), early = new Link('beto-1'); peer.emit('call', early); assert.equal(early.closed, 1); assert.equal(early.answered.length, 0);
  r.enter(); const stranger = new Link('otro'); peer.emit('call', stranger); assert.equal(stranger.closed, 1); assert.equal(stranger.answered.length, 0);
});

test('tras un corte vuelve a llamar sin pedir permiso otra vez', async () => {
  const r = await room(), c = r.enter(); Net.call(MIC); await r.live(c, 1000);
  const k = new Link('beto-1'); peer.emit('call', k); k.emit('stream', {});
  c.emit('close'); assert.equal(r.count('down'), 1); assert.equal(r.last('voice'), null); assert.equal(k.closed, 1); assert.equal(peer.calls[0].c.closed, 1);
  const again = r.enter(); await r.live(again, 1000); assert.equal(peer.calls.length, 2); assert.equal(peer.calls[1].stream, MIC);
});

test('si la llamada no conecta, reintenta a los 8 segundos y la partida sigue', async () => {
  const r = await room(), c = r.enter(); Net.call(MIC); await r.live(c, 7000); assert.equal(peer.calls.length, 1);
  await r.live(c, 3000); assert.equal(peer.calls.length, 2); assert.equal(peer.calls[0].c.closed, 1);
  peer.calls[1].c.emit('iceStateChanged', 'connected'); await r.live(c, 20000); assert.equal(peer.calls.length, 2);
  peer.calls[1].c.emit('error', new Error('x')); peer.calls[1].c.emit('close'); await r.live(c, 1000); assert.equal(peer.calls.length, 3);
  assert.equal(r.count('down'), 0); assert.equal(r.count('gone'), 0);
});

test('colgar no vuelve a llamar', async () => {
  const r = await room(), c = r.enter(); Net.call(MIC); await r.live(c, 1000); const { c: k } = peer.calls[0];
  Net.hangup(); assert.equal(k.closed, 1); k.emit('close'); await r.live(c, 20000); assert.equal(peer.calls.length, 1);
});

test('al salir de la sala se cuelga y se olvida el micrófono', async () => {
  const r = await room(), c = r.enter(); Net.call(MIC); await r.live(c, 1000); const { c: k } = peer.calls[0];
  Net.leave(); assert.equal(k.closed, 1);
  const s = await room(); await s.live(s.enter(), 3000); assert.equal(peer.calls.length, 0);
});

test('una llamada nueva reemplaza a la anterior', async () => {
  const r = await room(); r.enter(); const a = new Link('beto-1'), b = new Link('beto-1'), voice = {};
  peer.emit('call', a); a.emit('stream', {}); peer.emit('call', b); assert.equal(a.closed, 1); b.emit('stream', voice);
  a.emit('close'); a.emit('stream', {}); assert.equal(r.last('voice'), voice);
});

test('si el otro recarga la página y vuelve, se le llama en su nueva dirección', async () => {
  const r = await room(), c = r.enter(); Net.call(MIC); await r.live(c, 1000); peer.calls[0].c.emit('iceStateChanged', 'connected');
  const back = new Link('beto-2'); peer.emit('connection', back); back.emit('data', JSON.stringify({ t: 'hola', v: 3, token: 'T', name: 'Beto' }));
  await r.live(back, 1000); assert.equal(peer.calls[0].c.closed, 1); assert.equal(peer.calls.at(-1).to, 'beto-2');
});
