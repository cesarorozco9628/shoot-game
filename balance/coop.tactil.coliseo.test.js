import { test } from 'vitest';
import check from '../balance.js';

test('el cooperativo es progresivo con tactil en coliseo', () => check('tactil', 'coop', 40, 'coliseo'));
