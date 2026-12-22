// Las armas de los jugadores: solo números. Su forma está en render/weapon.js y su sonido en app/effects.js.
export type WeaponId = 'rayo' | 'avispa' | 'trueno' | 'jabalina' | 'aguila';
export interface WeaponSpec {
  id: WeaponId; name: string;
  cooldown: number;           // segundos entre disparos
  pellets: number; damage: number; // proyectiles por disparo y daño de cada uno
  speed: number;              // m/s
  spread: number;             // desvío máximo, en radianes
  assist: number;             // cuánto le vale la ayuda de puntería táctil, entre 0 y 1
  // Con la mira: aumento, segundos que tarda en subir y parte del desvío que queda. scope: visor que ocupa la vista.
  aim: { zoom: number; time: number; spread: number; scope?: boolean };
}

const LIST: WeaponSpec[] = [
  { id: 'rayo',     name: 'Rayo',     cooldown: 0.27, pellets: 1, damage: 12, speed: 46, spread: 0,     assist: 1, aim: { zoom: 1.25, time: 0.18, spread: 1 } },
  { id: 'avispa',   name: 'Avispa',   cooldown: 0.13, pellets: 1, damage: 7,  speed: 46, spread: 0.03,  assist: 1, aim: { zoom: 1.2, time: 0.16, spread: 0.45 } },
  { id: 'trueno',   name: 'Trueno',   cooldown: 0.95, pellets: 7, damage: 5,  speed: 38, spread: 0.12,  assist: 0.5, aim: { zoom: 1.15, time: 0.2, spread: 0.7 } },
  { id: 'jabalina', name: 'Jabalina', cooldown: 1.35, pellets: 1, damage: 34, speed: 70, spread: 0,     assist: 0.2, aim: { zoom: 1.8, time: 0.25, spread: 1 } },
  { id: 'aguila',   name: 'Águila',   cooldown: 1.7,  pellets: 1, damage: 58, speed: 120, spread: 0.1,  assist: 0.35, aim: { zoom: 3, time: 0.35, spread: 0, scope: true } },
];

const find = (id: unknown) => LIST.find(w => w.id === id);
export const Weapons = {
  // Cuánto acerca la vista con la mira a medio subir (aim entre 0 y 1).
  zoom: (id: unknown, aim: number) => 1 + (Weapons.get(id).aim.zoom - 1) * aim,
  spread(id: unknown, aim: number) { const w = Weapons.get(id); return w.spread * (1 + (w.aim.spread - 1) * aim); },
  LIST,
  has: (id: unknown): id is WeaponId => !!find(id),
  get: (id: unknown): WeaponSpec => find(id) ?? LIST[0], // una desconocida se usa como la primera
  // La que sigue (dir 1) o la anterior (dir -1), dando la vuelta.
  next: (id: unknown, dir: number) => LIST[(LIST.indexOf(Weapons.get(id)) + dir + LIST.length) % LIST.length].id as WeaponId,
};
