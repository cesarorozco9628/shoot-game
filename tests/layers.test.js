// Vigila la arquitectura: cada capa de src/ solo importa las que tiene permitidas (docs/adr/0001).
import { test } from 'vitest';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

const LAYERS = {
  content:  { layers: [], packages: [] },
  core:     { layers: ['content'], packages: [] },
  render:   { layers: ['core', 'content'], packages: ['three'] },
  platform: { layers: ['core', 'content'], packages: [] },
  ui:       { layers: ['core', 'content'], packages: [] },
  app:      { layers: ['content', 'core', 'render', 'platform', 'ui'], packages: [] },
};
const PURE = ['content', 'core']; // sin navegador: se prueban en Node y sirven a los dos jugadores
const BROWSER = /(?<![.\w$])(?:window|document|navigator|localStorage|sessionStorage|location|matchMedia|requestAnimationFrame|fetch|performance)\b(?!\s*:)/;

// Devuelve lo que un archivo hace contra las reglas; file es relativo a src/.
function problems(file, source) {
  const layer = file.split('/')[0], rule = LAYERS[layer], found = [];
  if (!rule || !file.includes('/')) return [`${file}: no está en ninguna capa`];
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
  const imports = [
    ...code.matchAll(/^\s*(?:import\s*|(?:import|export)\s[^'"=;]*?from\s*)['"]([^'"]+)['"]/gm),
    ...code.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]/g),
  ];
  for (const [, target] of imports) {
    if (!target.startsWith('.')) { if (!rule.packages.includes(target)) found.push(`${file}: no puede usar el paquete ${target}`); continue; }
    const to = path.posix.join(path.posix.dirname(file), target).split('/')[0];
    if (to !== layer && !rule.layers.includes(to)) found.push(`${file}: ${layer} no puede importar ${to}`);
  }
  if (PURE.includes(layer) && BROWSER.test(code)) found.push(`${file}: usa ${code.match(BROWSER)[0]}, que solo existe en el navegador`);
  return found;
}

test('cada capa importa solo lo que tiene permitido', () => {
  const files = fs.readdirSync('src', { recursive: true }).map(f => f.split(path.sep).join('/')).filter(f => /\.[jt]s$/.test(f) && !/\.test\.[jt]s$/.test(f));
  assert(files.length > 10, 'no se encontraron los archivos de src');
  assert.deepEqual(files.flatMap(f => problems(f, fs.readFileSync('src/' + f, 'utf8'))), []);
});

test('la vigilancia detecta las infracciones', () => {
  const bad = (file, source) => assert.equal(problems(file, source).length, 1, `${file}: ${source}`);
  bad('core/sim.js', "import { World } from '../render/world.js';");
  bad('core/modes/duel.js', "import { Net } from '../../platform/net.js';");
  bad('core/sim.js', "import * as THREE from 'three';");
  bad('core/sim.js', 'const t = performance.now();');
  bad('content/maps.js', "import { Sim } from '../core/sim.js';");
  bad('render/world.js', "import '../app/main.js';");
  bad('platform/net.js', "const w = import('../render/world.js');");
  bad('core/sim.js', "import {\n  World,\n} from '../render/world.js';");
  bad('core/sim.js', "export { World } from '../render/world.js';");
  bad('core/sim.ts', "import type { State } from '../app/state.ts';");
  bad('suelto.js', '');
  assert.deepEqual(problems('core/modes/duel.js', "// window\nimport { Maps } from '../../content/maps.js';\nimport { Sim } from '../sim.js';"), []);
});
