const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs');
const html = fs.readFileSync('index.html', 'utf8'), sw = fs.readFileSync('sw.js', 'utf8'), manifest = JSON.parse(fs.readFileSync('manifest.webmanifest', 'utf8'));

test('todo lo que usa la página está guardado para jugar sin conexión', () => {
  const files = [...sw.match(/FILES = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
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

test('las fotos del escenario pesan como mucho 4 MB y están guardadas para jugar sin conexión', () => {
  const arena = fs.readFileSync('arena.js', 'utf8'), files = [...sw.match(/FILES = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  const names = ['textures/cielo.jpg', ...[...arena.match(/PHOTOS = \[(.*?)\]/)[1].matchAll(/'(\w+)'/g)].flatMap(([, n]) => ['color', 'relieve', 'rugosidad'].map(k => `textures/${n}-${k}.jpg`))];
  assert.equal(names.length, 13);
  let total = 0;
  for (const f of names) { assert(files.includes(f), f); total += fs.statSync(f).size; }
  assert(total <= 4 * 1024 * 1024, `${total} bytes`);
});
