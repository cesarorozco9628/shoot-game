import { test } from 'vitest';
import check from '../balance.js';

test('la dificultad es progresiva con tactil en jardin', () => check('tactil', 'duel', 60, 'jardin'));
