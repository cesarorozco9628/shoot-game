// Pantalla completa, instalación como aplicación y uso sin conexión.
const $ = id => document.getElementById(id);

// standalone: la página no está dentro de otra (un iframe), donde no se puede instalar.
export function setupInstall({ standalone }) {
  const full = document.documentElement;
  const installed = ['fullscreen', 'standalone'].some(d => matchMedia(`(display-mode: ${d})`).matches) || navigator.standalone === true;
  $('full').hidden = installed || !document.fullscreenEnabled || !full.requestFullscreen;
  $('full').addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else { await full.requestFullscreen(); await screen.orientation?.lock?.('landscape'); }
    } catch { /* el navegador puede no permitirlo */ }
  });

  // Android y PC avisan con un evento; en iPhone y iPad se hace desde Compartir.
  let installPrompt = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; $('install').hidden = false; });
  addEventListener('appinstalled', () => { $('install').hidden = true; });
  $('install').addEventListener('click', async () => {
    $('install').hidden = true;
    await installPrompt?.prompt(); installPrompt = null;
  });
  if (import.meta.env.PROD && standalone && isSecureContext && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(err => console.warn('Sin modo sin conexión:', err));
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    $('iosInstall').hidden = !ios || installed;
  }
}
