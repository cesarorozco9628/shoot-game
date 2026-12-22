// Los modos de juego. Para añadir uno: crea su archivo junto a estos y ponlo en LIST.
// El menú, las reglas, el HUD y el dibujo leen de aquí todo lo que cambia entre modos.
//
// Cómo es:  id, name, about (texto del menú)
//   online     se juega con otra persona en una sala
//   levels     se puede elegir dificultad
//   versus     los jugadores son rivales; si no, son compañeros contra los robots
//   robots     cuántos robots puede haber a la vez
//   botsHeal   los robots usan el botiquín
//   botRest    por cuánto se multiplica la espera entre disparos de los robots
//   clearDead  los robots caídos desaparecen, para despejar la arena
//   countdown  segundos antes de cada ronda
//   rescue     { time, hp, range } si un compañero puede reanimar al caído; si no, null
// Qué hace (g: partida, me: qué jugador soy):
//   place(g)           coloca a jugadores y robots al empezar una ronda
//   finished(g)        si la ronda que acaba de terminar es la última
//   roams(g)           si se puede caminar fuera del combate
//   won(g, me)         si gané la partida o la ronda
// Qué se lee en pantalla:
//   score(g, me), left(g), starting(g), ended(g, me), progress(g, me), result(g, me)
import { duel } from './duel.js';
import { coop } from './coop.js';
import { pvp } from './pvp.js';

const LIST = [duel, coop, pvp];
export const Modes = {
  LIST,
  has: id => LIST.some(m => m.id === id),
  get: id => LIST.find(m => m.id === id) || duel,
  of: game => Modes.get(game.mode),
  maxRobots: Math.max(...LIST.map(m => m.robots)),
};
