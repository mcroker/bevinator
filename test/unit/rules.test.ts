import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { SPORTS } from '../../src/sports';
import { STUB } from '../stubSport';

/* firestore.rules can't read the sports' config, so its limits drift from
   what the sanitiser accepts: football's extra time (periods 3 and 4) was
   refused by the server and the tags lost. Nothing runs the rules in the
   tests, so this reads their limit from the file. */
const rules = readFileSync(resolve(__dirname, '../../firestore.rules'), 'utf8');

describe('firestore.rules', () => {
  test("takes every period any sport's matches have", () => {
    const m = rules.match(/function period\(v\) \{ return v is int && v >= 1 && v <= (\d+); \}/);
    expect(m, 'period() in firestore.rules').not.toBeNull();
    const most = Number(m![1]);
    for(const p of [...Object.values(SPORTS), STUB]) expect(p.periods.max ?? p.periods.count).toBeLessThanOrEqual(most);
  });

  test('events and marks check their period with it', () => {
    expect(rules).not.toMatch(/half in \[/);
    expect(rules.match(/period\(data\(\)\.half\)/g)).toHaveLength(2);
  });
});
