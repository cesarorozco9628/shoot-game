const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs');
const html = fs.readFileSync('index.html', 'utf8'), sw = fs.readFileSync('sw.js', 'utf8'), manifest = JSON.parse(fs.readFileSync('manifest.webmanifest', 'utf8'));

test('todo lo que usa la página está guardado para jugar sin conexión', () => {
  const files = [...sw.match(/FILES = \[(.*)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  for (const f of files) assert(fs.existsSync(f), f);
  for (const [, url] of html.matchAll(/<(?:script src|link rel="(?:stylesheet|manifest|apple-touch-icon)" href)="([^"]+)"/g)) {
    assert(files.includes(url) || sw.includes(`'${url}'`), url);
  }
});

test('los iconos del manifiesto tienen el tamaño declarado', () => {
  for (const { src, sizes } of manifest.icons) {
    const png = fs.readFileSync(src);
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes);
  }
});

test('el escenario no descarga imágenes: todo se pinta en código', () => {
  const arena = fs.readFileSync('arena.js', 'utf8');
  assert.doesNotMatch(arena, /textures\/|\.(jpe?g|png|webp|hdr)\b|TextureLoader/);
});

test('los mapas y las horas se cargan antes que el juego y el escenario', () => {
  const order = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
  for (const first of ['maps.js', 'light.js']) for (const later of ['sim.js', 'arena.js', 'world.js']) {
    assert(order.indexOf(first) >= 0 && order.indexOf(first) < order.indexOf(later), `${first} antes que ${later}`);
  }
});
