import { test } from 'vitest';
import { endurance } from './balance.js';

test('supervivencia se endurece con mouse en coliseo', () => endurance('mouse', 40, 'coliseo'));
