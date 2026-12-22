// Lo común a los modos que se ganan por rondas: gana quien llega antes a wins.
import type { Mode } from '../types.ts';

type Rounds = Pick<Mode, 'finished' | 'roams' | 'won' | 'score' | 'left' | 'starting' | 'ended' | 'progress' | 'result'>;
export const rounds = (wins: number): Rounds => ({
  finished: g => Math.max(...g.score) >= wins,
  roams: () => false,
  won: (g, me) => g.winner === me,

  score: (g, me) => `${g.score[me]}–${g.score[1 - me]}`,
  left: () => '',
  starting: g => `Ronda ${g.round}`,
  ended: (g, me) => g.winner === me ? '¡Ronda ganada!' : 'Ronda perdida',
  progress: (g, me) => `Ronda ${g.round}. Vas ${g.score[me]} a ${g.score[1 - me]}.`,
  result: (g, me) => `Resultado: ${g.score[me]} a ${g.score[1 - me]}.`,
});
