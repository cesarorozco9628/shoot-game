import { test } from 'vitest';
import check from '../balance.js';

test('la dificultad es progresiva con tactil en coliseo', () => check('tactil', 'duel', 60, 'coliseo'));
