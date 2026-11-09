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
