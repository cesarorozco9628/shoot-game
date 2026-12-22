import { test } from 'vitest';
import assert from 'node:assert';
import fs from 'node:fs';
const html = fs.readFileSync('index.html', 'utf8'), sw = fs.readFileSync('src/platform/sw.js', 'utf8');
const manifest = JSON.parse(fs.readFileSync('public/manifest.webmanifest', 'utf8'));

test('la página carga el juego como un solo módulo, sin scripts globales', () => {
  const scripts = [...html.matchAll(/<script[^>]*>/g)].map(m => m[0]);
  assert.deepEqual(scripts, ['<script type="module" src="./src/app/main.js">']);
});

test('lo que enlaza la página existe en public', () => {
  for (const [, url] of html.matchAll(/<link rel="(?:manifest|apple-touch-icon|icon)" href="([^"]+)"/g)) assert(fs.existsSync('public/' + url), url);
});

test('la caché sin conexión se rellena al compilar', () => {
  assert.match(sw, /const CACHE = 'duelo-__VERSION__';/);
  assert.match(sw, /const FILES = __FILES__;/);
});

test('los iconos del manifiesto tienen el tamaño declarado', () => {
  for (const { src, sizes } of manifest.icons) {
    const png = fs.readFileSync('public/' + src);
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes);
  }
});

test('el escenario no descarga imágenes: todo se pinta en código', () => {
  const arena = fs.readFileSync('src/render/arena.js', 'utf8');
  assert.doesNotMatch(arena, /textures\/|\.(jpe?g|png|webp|hdr)\b|TextureLoader/);
});
