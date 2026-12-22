import { test } from 'vitest';
import check from '../balance.js';

test('el cooperativo es progresivo con tactil en jardin', () => check('tactil', 'coop', 40, 'jardin'));
