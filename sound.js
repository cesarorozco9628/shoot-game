// Preferencias guardadas en el dispositivo y sonido sintetizado.
export const Store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } },
};
export const Sound = (() => {
  let audio = null, muted = Store.get('duelo-mudo') === '1';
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
  function wake() {
    try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume().catch(() => {}); } catch { audio = null; }
  }
  function toggle() { muted = !muted; Store.set('duelo-mudo', muted ? '1' : '0'); return muted; }
  return { tone, noise, wake, toggle, isMuted: () => muted };
})();
