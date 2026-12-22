import { defineConfig } from 'vite';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Escribe sw.js con la lista de archivos de la compilación y una versión sacada de su contenido:
// cada cambio publicado renueva la caché sin conexión sin tocar nada a mano.
function offline() {
  const files = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? files(full) : [full];
  });
  return {
    name: 'duelo-offline',
    apply: 'build',
    generateBundle(_, bundle) {
      const pub = files('public').map(f => path.relative('public', f).split(path.sep).join('/'));
      const built = Object.keys(bundle);
      const list = ['./', ...new Set([...built, ...pub])].sort();
      const hash = createHash('sha256');
      for (const name of built.sort()) { const b = bundle[name]; hash.update(name).update(b.type === 'chunk' ? b.code : b.source); }
      for (const f of pub) hash.update(f).update(fs.readFileSync(path.join('public', f)));
      const source = fs.readFileSync('src/platform/sw.js', 'utf8');
      if (!source.includes('__VERSION__') || !source.includes('__FILES__')) throw new Error('sw.js ya no tiene __VERSION__ y __FILES__');
      const code = source.replace('__VERSION__', hash.digest('hex').slice(0, 10)).replace('__FILES__', JSON.stringify(list.filter(f => f !== 'icons/icon.svg')));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: code });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [offline()],
  build: {
    target: 'es2020',
    // three.js va aparte: cambia poco, así una actualización del juego no vuelve a descargarlo.
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'three', test: /node_modules[\\/]three/ }] } } },
    chunkSizeWarningLimit: 700,
  },
  test: { testTimeout: 120000, include: ['**/*.test.js'], exclude: ['node_modules/**', 'dist/**'] },
});
