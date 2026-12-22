import { test } from 'vitest';
import { endurance } from './balance.js';

test('supervivencia se endurece con tactil en coliseo', () => endurance('tactil', 40, 'coliseo'));
