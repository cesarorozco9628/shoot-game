// Lo que se envían los dos dispositivos durante una partida. Si cambia, hay que subir
// VERSION en platform/net.js para que no se mezclen dos versiones del juego.
import type { BotBody, Game, GameEvent, Player } from './types.ts';

// La partida tal como viaja: los sucesos van aparte y de los robots solo va lo visible.
export type WireGame = Omit<Game, 'events' | 'bots'> & { bots: BotBody[] };

// De quien creó la sala, que calcula la partida.
export interface HostMessage { t: 'partida'; n: number; paused: boolean; game: WireGame; events: GameEvent[] }

// Del invitado, que solo decide sobre su propio jugador. at: partida y colocación que conoce.
export interface GuestMessage extends Pick<Player, 'x' | 'z' | 'yaw' | 'pitch' | 'vel' | 'side'> {
  t: 'yo'; n: number; paused: boolean; at: string; fire: boolean; assist?: number; weapon: string; aim: boolean;
}

export type Message = HostMessage | GuestMessage;
