import { test } from 'vitest';
import check from '../balance.js';

test('el cooperativo es progresivo con mouse en coliseo', () => check('mouse', 'coop', 40, 'coliseo'));
