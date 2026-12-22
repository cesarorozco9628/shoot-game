import { test } from 'vitest';
import check from '../balance.js';

test('el cooperativo es progresivo con mouse en jardin', () => check('mouse', 'coop', 40, 'jardin'));
