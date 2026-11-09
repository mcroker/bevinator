import { expect, test } from 'vitest';
import { chooseField } from '../../src/fields';
import { attrOf } from '../../src/catalogue';
import type { TagEvent } from '../../src/types';

/* A question an event was left with (`needs`: whose penalty, when Tag
   couldn't tell) is answered by choosing it: off `needs`, so it's no
   longer to do, and read from then on. Till then even its assumed value
   is unknown (attrOf), so it counts for neither side. */
test('answering a detail takes it off what the event still needs', () => {
  const e: TagEvent = {id: 'p1', type: 'penalty', half: 1, time: '10:00', needs: ['side']};
  expect(attrOf(e, 'side')).toBeUndefined();
  chooseField(e, 'attr:side:opp');
  expect(e.needs).toBeUndefined();
  expect(attrOf(e, 'side')).toBe('opp');
});
