import { test } from 'vitest';
import check from '../balance.js';

test('la dificultad es progresiva con mouse en cantera', () => check('mouse', 'duel', 60, 'cantera'));
