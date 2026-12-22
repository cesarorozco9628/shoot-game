import { test } from 'vitest';
import { arsenal } from './balance.js';

test('el franco no domina a las demás armas en táctil', () => { arsenal('tactil', 60, true); });
