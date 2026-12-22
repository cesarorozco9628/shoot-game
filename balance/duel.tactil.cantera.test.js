import { test } from 'vitest';
import check from '../balance.js';

test('la dificultad es progresiva con tactil en cantera', () => check('tactil', 'duel', 60, 'cantera'));
