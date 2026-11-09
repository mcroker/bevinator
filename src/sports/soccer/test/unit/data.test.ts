/* Football's data holds together: its keys, reasons, restarts, cues,
   zones and pitch, read straight from the plugin. */

import { describe, expect, test, vi } from 'vitest';
import { soccer } from '../../index';
import { APP_KEYS } from '../../../../keys';

describe("football's plugin", () => {
  const defs = Object.entries(soccer.catalogue);

  test('every Tag button and reason has its own key, none the app\'s', () => {
    const keys = soccer.keys as Record<string, string>;
    const named = [...defs.flatMap(([, d]) => (('ptag' in d ? d.ptag : undefined) ?? []).map(p => p.key)),
      ...Object.values(soccer.deadReasons).flatMap(r => r.key ? [r.key] : [])];
    expect(named.filter(k => !keys[k])).toEqual([]);
    const letters = Object.values(keys);
    expect(letters.filter((l, i) => letters.indexOf(l) !== i)).toEqual([]);
    const app = new Set(Object.values(APP_KEYS).flatMap(k => [k, k.toLowerCase(), k.toUpperCase()]));
    expect(letters.filter(l => app.has(l))).toEqual([]);
  });

  test('restarts, reasons and cues name what exists', () => {
    const hows = Object.keys(soccer.restarts), kinds = Object.values(soccer.restarts).map(h => h.kind);
    expect(defs.flatMap(([t, d]) => 'restarts' in d && d.restarts && !hows.includes(d.restarts) ? [t] : [])).toEqual([]);
    expect(Object.entries(soccer.deadReasons).flatMap(([k, r]) => r.restarts.filter(([kind]) => kind !== 'play' && !kinds.includes(kind)).map(() => k))).toEqual([]);
    expect(Object.values(soccer.cues).filter(c => !(c.type in soccer.catalogue))).toEqual([]);
  });

  test('thirds cover the pitch, goal line to goal line; the landmark is the penalty area', () => {
    const z = soccer.zones;
    expect(z.map(x => x.key)).toEqual(['attThird', 'midThird', 'defThird']);
    expect([z[0].from, ...z.map(x => x.to)]).toEqual([75, 425, 775, 1125]);
    expect(soccer.pitch.landmark).toEqual({name: 'penalty area', metres: 36, y: [240, 960]});
    expect(soccer.pitch.markings()).toContain('r="91.5"');
  });
});

describe('the app on football', () => {
  test("Trace's pad: three thirds, then a blank, Ball dead (or the clock) in the bottom row's last key", async () => {
    vi.resetModules();
    const sports = await import('../../../index');
    sports.useSport(soccer);
    await sports.activateSport();
    const {simVeo} = await import('../../../../../test/sim/veo');
    const {padKeys} = await import('../../../../ext/passes');
    const v = await simVeo([{label: 'Kickoff', seconds: 60}]);
    v.view('track').at(62).click('midThird', 'us');
    const row = padKeys('track').slice(0, 5).map(k => k?.id ?? null);
    expect(row.slice(0, 3).every(id => id?.startsWith('zone-'))).toBe(true);
    expect(row[3]).toBeNull();
    // Ball dead while live, the clock while dead: where rugby's is.
    expect(['dead', 'clock']).toContain(row[4]);
  });
});
