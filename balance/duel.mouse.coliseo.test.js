import { test } from 'vitest';
import check from '../balance.js';

test('la dificultad es progresiva con mouse en coliseo', () => check('mouse', 'duel', 60, 'coliseo'));
