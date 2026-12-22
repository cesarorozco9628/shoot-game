// Las horas del día: qué luz, cielo y niebla tiene la arena en cada una.
// Solo datos y cálculos; arena.js los dibuja.
export type HourId = 'amanecer' | 'dia' | 'atardecer' | 'noche';
type Vec = [number, number, number];
export interface HourPreset {
  sky: { stops: [number, string][]; clouds: [string, string] };
  disc: { at: Vec; size: number; color: string };
  sun: { at: Vec; color: string; intensity: number };
  hemi: { sky: string; ground: string; intensity: number };
  fog: { color: string; near: number; far: number };
  exposure: number; fires: number; stars: boolean;
  glow: [string, string];
}

export const Light = (() => {
  const HOURS: HourId[] = ['amanecer', 'dia', 'atardecer', 'noche'];

  // sky.stops: degradado de arriba (0) al horizonte (1); clouds: dos tonos de nubes.
  // disc: el sol o la luna pintados en el cielo. sun: la luz que da sombras.
  // fires: 0..1, cuánto lucen braseros y antorchas. stars: cielo estrellado.
  const PRESETS: Record<HourId, HourPreset> = {
    amanecer: {
      sky: { stops: [[0, '#2b4f7a'], [0.45, '#8fa6c8'], [0.72, '#f5c3c8'], [0.9, '#ffcaa4'], [1, '#f2a0a0']], clouds: ['#ffd8e650', '#c4b6e050'] },
      disc: { at: [110, 42, -100], size: 13, color: '#ffe2c8' },
      sun: { at: [38, 16, -35], color: '#ffc7b0', intensity: 1.55 },
      hemi: { sky: '#c9d8f0', ground: '#b98a80', intensity: 0.85 },
      fog: { color: '#e9bcbc', near: 40, far: 150 },
      exposure: 1.02, fires: 0.45, stars: false,
      glow: ['#ffd0c0', '#c9d8f0'],
    },
    dia: {
      sky: { stops: [[0, '#2f7fc4'], [0.45, '#76bfe4'], [0.72, '#cdeaf2'], [0.9, '#f8ecd2'], [1, '#f4d9ae']], clouds: ['#ffffff80', '#eaf6ff70'] },
      disc: { at: [-50, 150, -60], size: 12, color: '#fffbe8' },
      sun: { at: [-14, 62, -18], color: '#fff3df', intensity: 2.2 },
      hemi: { sky: '#d6eeff', ground: '#d9a66a', intensity: 0.9 },
      fog: { color: '#cfe3e6', near: 60, far: 185 },
      exposure: 0.98, fires: 0.25, stars: false,
      glow: ['#fff6e0', '#d6eeff'],
    },
    atardecer: {
      sky: { stops: [[0, '#0e5266'], [0.45, '#2f8f96'], [0.72, '#f6b27a'], [0.9, '#ff8a5c'], [1, '#f2644f']], clouds: ['#ffe1b840', '#ff9d8240'] },
      disc: { at: [-95, 52, -125], size: 15, color: '#fff0c0' },
      sun: { at: [-30, 34, -40], color: '#ffd9a0', intensity: 1.95 },
      hemi: { sky: '#bfe6e6', ground: '#d08a55', intensity: 0.75 },
      fog: { color: '#f2a077', near: 45, far: 150 },
      exposure: 1.05, fires: 0.7, stars: false,
      glow: ['#ffe0a8', '#bfe6e6'],
    },
    noche: {
      sky: { stops: [[0, '#050a1c'], [0.45, '#0f1d42'], [0.72, '#22325e'], [0.9, '#3a3a68'], [1, '#4c3e66']], clouds: ['#7d8cc022', '#9a8cc018'] },
      disc: { at: [70, 60, -110], size: 9, color: '#eef2ff' },
      sun: { at: [26, 40, -36], color: '#a8bcff', intensity: 0.6 },
      hemi: { sky: '#6c84c8', ground: '#4a3438', intensity: 0.7 },
      fog: { color: '#1d2446', near: 40, far: 140 },
      exposure: 1.1, fires: 1, stars: true,
      glow: ['#c8d4ff', '#ff9c50'],
    },
  };

  function resolve(choice: unknown, date = new Date()): HourId {
    if (choice === 'auto') {
      const h = date.getHours();
      return h >= 5 && h < 8 ? 'amanecer' : h >= 8 && h < 17 ? 'dia' : h >= 17 && h < 20 ? 'atardecer' : 'noche';
    }
    return HOURS.includes(choice as HourId) ? choice as HourId : 'atardecer';
  }
  const preset = (id: unknown): HourPreset => JSON.parse(JSON.stringify(PRESETS[resolve(id)]));

  return { HOURS, resolve, preset };
})();
