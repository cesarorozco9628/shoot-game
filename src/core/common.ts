// Lo que comparten las reglas (sim.ts) y los modos de juego (modes/).
import type { Bot, Game, Player, Point } from './types.ts';

export const GATES: Point[] = [[0, -20], [-9, -19], [9, -19], [-19, -7], [19, -7], [-19, 7], [19, 7], [-9, 19], [9, 19], [0, 21]].map(([x, z]) => ({ x, z }));

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
export const yawTo = (a: Point, b: Point) => Math.atan2(a.x - b.x, a.z - b.z);
export const alive = <T extends { hp: number }>(list: T[]) => list.filter(e => e.hp > 0); // quien tiene hp 0 está caído

const newPlayer = (x: number, z: number, yaw: number): Player => ({ x, z, yaw, pitch: 0, hp: 100, weapon: 'rayo', aim: 0, cool: 0, turnHeld: 0, vel: 0, side: 0, revive: 0, shots: 0, hits: 0 });
export const newBot = (x: number, z: number, hp: number): Bot => ({
  x, z, hp, yaw: Math.atan2(x, z), cool: 1, charge: 0, seen: 0, strafe: Math.random() < 0.5 ? 1 : -1, strafeT: 1,
  think: 0, step: null, goal: { x: 0, z: 14 }, target: 0, retarget: 0, vx: 0, vz: 0,
});
// Coloca a los jugadores en sus salidas [x, z, yaw]; conservan su arma y su puntería acumulada.
export function spawnPlayers(s: Game, spots: [number, number, number][]) {
  s.players = spots.map(([x, z, yaw], i) => Object.assign(newPlayer(x, z, yaw), s.players[i] && { weapon: s.players[i].weapon, shots: s.players[i].shots, hits: s.players[i].hits }));
  s.epoch++;
}
// Saca n robots por las puertas más alejadas de los jugadores.
export function spawnBots(s: Game, n: number, hp: number) {
  const room = (p: Point) => Math.min(...s.players.map(q => dist(p, q)));
  s.bots = [...GATES].sort((a, b) => room(b) - room(a)).slice(0, n).map(d => newBot(d.x, d.z, hp));
}
