import { describe, expect, test } from 'vitest';
import { cleanEvent, cleanMark } from '../../../../sanitize';
import { validId } from '../../../../ids';

describe('loaded data is untrusted', () => {
  test('ids', () => {
    expect(validId(12)).toBe('12');
    expect(validId('auto-lo-1-303')).toBe('auto-lo-1-303');
    expect(validId('a/b')).toBeNull();
    expect(validId('<x>')).toBeNull();
    expect(validId('x'.repeat(65))).toBeNull();
    expect(validId(NaN)).toBeNull();
  });

  test('an event needs an id, a period and a known type', () => {
    expect(cleanEvent({id: 1, type: 'tackle', half: 1, time: '01:00'})).toEqual({id: '1', type: 'tackle', half: 1, time: '01:00'});
    // A period's number: a whole number from 1 to the sport's most (rugby's two).
    expect(cleanEvent({id: 1, type: 'tackle', half: 0, time: '01:00'})).toBeNull();
    expect(cleanEvent({id: 1, type: 'tackle', half: 1.5, time: '01:00'})).toBeNull();
    expect(cleanEvent({id: 1, type: 'tackle', half: 3, time: '01:00'})).toBeNull();
    expect(cleanEvent({id: 'a b', type: 'tackle', half: 1})).toBeNull();
    expect(cleanEvent({id: 1, type: 'noSuchType', half: 1})).toBeNull();
    expect(cleanEvent('tackle')).toBeNull();
  });

  test('unknown outcomes and details are dropped', () => {
    expect(cleanEvent({id: 'a', type: 'tackle', half: 1, time: '', outcome: 'nope', attrs: {side: 'them', x: 'y'}}))
      .toEqual({id: 'a', type: 'tackle', half: 1, time: ''});
  });

  test('before v14 the outcome was in the type', () => {
    expect(cleanEvent({id: 1, type: 'lineoutWon', half: 1, time: ''})).toMatchObject({type: 'lineout', outcome: 'won'});
    expect(cleanEvent({id: 1, type: 'scrumAgainstHead', half: 1, time: ''})).toMatchObject({type: 'scrum', outcome: 'won', attrs: {feed: 'opp'}});
    expect(cleanEvent({id: 1, type: 'ourConv', half: 2, time: ''})).toMatchObject({type: 'goalKick', outcome: 'made', attrs: {side: 'us', kind: 'conversion'}});
    expect(cleanEvent({id: 1, type: 'oppEntry22', half: 1, time: ''})).toMatchObject({type: 'entry22', attrs: {side: 'opp'}});
  });

  test('a kick\'s old detail is its outcome; none was no advantage', () => {
    expect(cleanEvent({id: 1, type: 'kick', half: 1, time: '', detail: 'territorialGain'})).toMatchObject({outcome: 'territorialGain'});
    expect(cleanEvent({id: 1, type: 'kick', half: 1, time: '', detail: null})).toMatchObject({outcome: 'none'});
  });

  test('a scrum\'s old penalty is its award', () => {
    expect(cleanEvent({id: 1, type: 'scrum', half: 1, time: '', outcome: 'lost', attrs: {penalty: 'against'}}))
      .toMatchObject({outcome: 'lost', attrs: {award: 'penalty'}});
  });

  test('a mark needs a known kind', () => {
    expect(cleanMark({id: 'm1', kind: 'zone', value: 'opp22', poss: 'us', half: 1, t: 12.5, time: '00:12'})).toMatchObject({kind: 'zone', value: 'opp22', poss: 'us'});
    expect(cleanMark({id: 'm1', kind: 'nope', value: 'x', half: 1, t: 1})).toBeNull();
  });
});
