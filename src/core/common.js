// Lo que comparten las reglas (sim.js) y los modos de juego (modes/).
export const GATES = [[0, -20], [-9, -19], [9, -19], [-19, -7], [19, -7], [-19, 7], [19, 7], [-9, 19], [9, 19], [0, 21]].map(([x, z]) => ({ x, z }));

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const yawTo = (a, b) => Math.atan2(a.x - b.x, a.z - b.z);
export const alive = list => list.filter(e => e.hp > 0); // quien tiene hp 0 está caído

const newPlayer = (x, z, yaw) => ({ x, z, yaw, pitch: 0, hp: 100, cool: 0, turnHeld: 0, vel: 0, side: 0, revive: 0, shots: 0, hits: 0 });
export const newBot = (x, z, hp) => ({
  x, z, hp, yaw: Math.atan2(x, z), cool: 1, charge: 0, seen: 0, strafe: Math.random() < 0.5 ? 1 : -1, strafeT: 1,
  think: 0, step: null, goal: { x: 0, z: 14 }, target: 0, retarget: 0, vx: 0, vz: 0,
});
// Coloca a los jugadores en sus salidas [x, z, yaw]; conservan su puntería acumulada.
export function spawnPlayers(s, spots) {
  s.players = spots.map(([x, z, yaw], i) => Object.assign(newPlayer(x, z, yaw), s.players?.[i] && { shots: s.players[i].shots, hits: s.players[i].hits }));
  s.epoch++;
}
