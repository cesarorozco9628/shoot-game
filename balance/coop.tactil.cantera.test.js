import { test } from 'vitest';
import check from '../balance.js';

test('el cooperativo es progresivo con tactil en cantera', () => check('tactil', 'coop', 40, 'cantera'));
