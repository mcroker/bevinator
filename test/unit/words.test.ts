/* Every {key:action} in a sport's words names a key that exists, for
   that sport: a key renamed in KEY leaves its words showing a blank (the
   Timing tip's {key:noRuck} after the action became noneAfter). */

import { describe, expect, it } from 'vitest';
import { APP_KEYS } from '../../src/keys';
import { SPORTS } from '../../src/sports';
// The real sports (the stub borrows rugby's words, keys it hasn't got and all).
const plugins = SPORTS as unknown as Record<string, {words?: Record<string, string>; keys: Record<string, string>}>;

describe.each(Object.entries(plugins))('%s', (_k, p) => {
  it("names only keys it has in its words", () => {
    const keys = {...APP_KEYS, ...p.keys};
    const missing = Object.entries(p.words ?? {}).flatMap(([w, text]) =>
      [...text.matchAll(/\{key:(\w+)\}/g)].map(m => m[1]).filter(a => !(a in keys)).map(a => w+': '+a));
    expect(missing).toEqual([]);
  });
});
