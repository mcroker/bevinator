import { describe, expect, test } from 'vitest';
import { cleanSport } from '../../src/sanitize';
import { applySnapshot, snapshot } from '../../src/persistence';
import { state } from '../../src/state';

/* The match's sport (Phase 2): every match before there was a choice is
   rugby, and the sport is read before anything else in a file. */
describe('the match says its sport', () => {
  test('missing or unknown reads as rugby', () => {
    expect(cleanSport(undefined)).toBe('rugby');
    expect(cleanSport('rugby')).toBe('rugby');
    expect(cleanSport('curling')).toBe('rugby');
    expect(cleanSport(7)).toBe('rugby');
  });

  test('saved with the match, and read back', () => {
    const st = snapshot();
    expect(st.sport).toBe('rugby');
    applySnapshot({...st, sport: undefined});
    expect(state.sport).toBe('rugby');
    expect(JSON.parse(JSON.stringify(snapshot())).sport).toBe('rugby');
  });
});

/* A page runs one sport (chosen before the app loads): a match of another
   isn't read on it, the entry's handler reloads into it, or refuses one
   this build doesn't know. */
describe('a match of another sport', () => {
  test('reloads the page into it, without reading it', async () => {
    const {isPageSport, onOtherSport, sportFromSource, knownSport, matchSport} = await import('../../src/sports');
    const asked: (string | null)[] = [];
    onOtherSport(k => asked.push(k));
    try {
      expect(isPageSport(undefined)).toBe(true);
      expect(isPageSport('rugby')).toBe(true);
      state.team = 'Kept';
      expect(applySnapshot({events: [], team: 'Other', sport: 'curling'})).toBe(false);
      expect(state.team).toBe('Kept');
      expect(asked).toEqual([null]);
    } finally { onOtherSport(null); }
    // With no handler (tests, tools), any match is read on the page's sport.
    expect(isPageSport('curling')).toBe(true);
    expect(matchSport(undefined)).toBe('rugby');
    expect(knownSport('rugby')).toBe('rugby');
    expect(knownSport('curling')).toBe(null);
    expect(sportFromSource('veo', 'Rugby')).toBe('rugby'); // Veo's own value is "rugby"
    expect(sportFromSource('veo', 'curling')).toBe(null);
  });
});
