import { test } from 'vitest';
import { SIGHTED, sights } from './balance.js';

test.each(SIGHTED)('la mira de %s ayuda sin ser obligatoria en táctil', id => { sights('tactil', id); });
