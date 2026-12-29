import { describe, expect, test } from 'vitest';
import { CATALOGUE, EVENT_TYPES, eventLabel, eventSide, meets, PLAYER_TYPES, winnerOf } from '../../../../catalogue';
import { KEY } from '../../../../keys';
import { zoneAt } from '../../../../track';
import type { TagEvent } from '../../../../types';

const ev = (e: Partial<TagEvent>): TagEvent => ({id: 'e', type: 'tackle', half: 1, time: '00:00', ...e});

describe('the catalogue', () => {
  test('every Tag button has a key in KEY, and no two share one', () => {
    const used = new Map<string, string>();
    for(const t of EVENT_TYPES) for(const b of CATALOGUE[t].ptag ?? []){
      expect(KEY[b.key], t+'.'+b.label).toBeDefined();
      expect(used.get(b.key), 'key '+b.key+' on '+t+' and '+used.get(b.key)).toBeUndefined();
      used.set(b.key, t);
    }
  });

  test('a letter means one thing', () => {
    const letters = Object.values(KEY).filter(k => /^[a-z]$/i.test(k));
    expect(new Set(letters).size).toBe(letters.length);
  });

  test('each outcome and option key is unique within its type', () => {
    for(const t of EVENT_TYPES){
      const d = CATALOGUE[t];
      expect(new Set(d.outcomes.map(o => o.key)).size, t).toBe(d.outcomes.length);
      for(const a of d.attrs) expect(new Set(a.options.map(o => o[0])).size, t+'.'+a.key).toBe(a.options.length);
    }
  });

  test('who won a set piece, and whose event it is', () => {
    expect(winnerOf('lineout', 'won')).toBe('us');
    expect(winnerOf('lineout', 'lost')).toBe('opp');
    expect(winnerOf('scrum', 'notCompleted')).toBe('none');
    expect(eventSide(ev({type: 'lineout', outcome: 'lost', attrs: {throw: 'us'}}))).toBe('opp');
    expect(eventSide(ev({type: 'try', attrs: {side: 'opp'}}))).toBe('opp');
    expect(eventSide(ev({type: 'carry'}))).toBe('us');
  });

  test('a lineout\'s zone is asked only on our throw', () => {
    const lo = (thrw: string) => ev({type: 'lineout', outcome: 'won', attrs: {throw: thrw}});
    expect(meets(lo('us'), {putIn: 'us'})).toBe(true);
    expect(meets(lo('opp'), {putIn: 'us'})).toBe(false);
  });

  test('labels', () => {
    expect(eventLabel(ev({type: 'lineout', outcome: 'lost', attrs: {throw: 'us'}}))).toMatchInlineSnapshot(`"Lineout · thrown by us · won by them"`);
    expect(eventLabel(ev({type: 'tackle', outcome: 'missed', attrs: {side: 'us'}}))).toMatchInlineSnapshot(`"Tackle · Missed · by us"`);
    expect(eventLabel(ev({type: 'goalKick', outcome: 'made', attrs: {side: 'opp', kind: 'conversion'}}))).toMatchInlineSnapshot(`"Goal kick · Made · kicked by them · Conversion"`);
  });

  test('Setup offers the types that name players', () => {
    expect(PLAYER_TYPES.length).toBeGreaterThan(0);
  });

  test('zones along the pitch, our attack up', () => {
    expect([0, 319, 320, 599, 600, 879, 880, 1200].map(zoneAt)).toEqual(['opp22', 'opp22', 'oppHalf', 'oppHalf', 'ourHalf', 'ourHalf', 'our22', 'our22']);
  });
});
