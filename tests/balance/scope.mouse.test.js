import { test } from 'vitest';
import { arsenal } from './balance.js';

test('el franco no domina a las demás armas con mouse', () => { arsenal('mouse', 60, true); });
