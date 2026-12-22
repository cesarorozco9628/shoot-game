// Lo común a los modos que se ganan por rondas: gana quien llega antes a wins.
export const rounds = wins => ({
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
