import { test } from 'vitest';
import check from '../balance.js';

test('la dificultad es progresiva con mouse en jardin', () => check('mouse', 'duel', 60, 'jardin'));
