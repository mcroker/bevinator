import { describe, expect, test } from 'vitest';
import { state } from '../../../../state';
import { veoCue } from '../../../../ext/veo';
import { cuePeriodStarts, cueTrackMarks, cueWindowMarkers, periodStarts as cueHalves, whenFrom } from '../../../../ext/cues';

/* Veo's markers, read as Veo's source reads them (veoCue), then through
   the host's generic cue code. */
type M = {label: string; seconds: number};
const cues = (ms: M[]) => ms.map(veoCue);
const veoIdOf = (m: M) => veoCue(m).id;
const veoTrackMarks = (ms: M[]) => cueTrackMarks(cues(ms));
const veoHalfStarts = (ms: M[]) => cuePeriodStarts(cues(ms));
const periodStarts = (ms: M[]) => cueHalves(cues(ms));
const veoWindowMarkers = (ms: M[]) => cueWindowMarkers(cues(ms));
import { periodOf, videoLabelAt } from '../../../../session/video';

const MS = [
  {label: 'Half start', seconds: 60}, {label: 'Lineout', seconds: 300}, {label: 'Try', seconds: 500},
  {label: 'Half start', seconds: 2700}, {label: 'Scrum', seconds: 3000}, {label: 'Shot', seconds: 3100},
];

describe('Veo markers', () => {
  test('ids by kind and Veo\'s own tenth of a second', () => {
    expect(MS.map(veoIdOf)).toEqual(['veo-half-600', 'veo-lo-3000', 'veo-score-5000', 'veo-half-27000', 'veo-sc-30000', null]);
  });

  test('as Trace\'s marks: delayed 3 s but half starts, halves from the starts', () => {
    state.veoTimes = {}; state.dismissed = [];
    expect(veoTrackMarks(MS).map(m => [m.id, m.kind, m.value, m.how ?? m.label ?? '', m.half, m.t, m.time])).toEqual([
      ['veo-half-600', 'period', 'start', '', 1, 60, '00:00'],
      ['veo-lo-3000', 'ball', 'live', 'throw', 1, 303, '04:03'],
      ['veo-score-5000', 'ball', 'dead', 'Try', 1, 503, '07:23'],
      ['veo-half-27000', 'period', 'start', '', 2, 2700, '00:00'],
      ['veo-sc-30000', 'ball', 'live', 'feed', 2, 3003, '05:03'],
    ]);
  });

  test('a corrected time counts, keeping Veo\'s own as veoT; the windows get it less the delay', () => {
    state.veoTimes = {'veo-lo-3000': 290}; state.dismissed = [];
    const lo = veoTrackMarks(MS).find(m => m.id === 'veo-lo-3000')!;
    expect([lo.t, lo.veoT]).toEqual([290, 303]);
    expect(veoWindowMarkers(MS)[1]).toEqual({label: 'Lineout', seconds: 287});
    state.veoTimes = {};
  });

  test('a rejected half start doesn\'t set the halves', () => {
    state.veoTimes = {};
    state.dismissed = [];
    expect(veoHalfStarts(MS)).toEqual([60, 2700]);
    state.dismissed = ['veo-half-27000'];
    expect(veoHalfStarts(MS)).toEqual([60]);
    state.dismissed = [];
  });

  test('with one Veo half start, Trace\'s own second-half start sets the halves', () => {
    state.veoTimes = {}; state.dismissed = [];
    const one = MS.filter(m => m.seconds !== 2700);
    const h2 = {id: 'h2', kind: 'period' as const, value: 'start', half: 2 as const, t: 2690, time: '00:00'};
    state.marks = [];
    expect(periodStarts(one)).toEqual([60]);
    state.marks = [h2];
    expect(periodStarts(one)).toEqual([60, 2690]);
    // So Veo's second-half scrum is the second half's.
    expect(veoTrackMarks(one).find(m => m.id === 'veo-sc-30000')).toMatchObject({half: 2, time: '05:13'});
    // Veo's start after Trace's H2 isn't H1's: Trace's own H1 start, else the video's.
    state.marks = [h2, {...h2, id: 'h1', half: 1, t: 50}];
    expect(periodStarts([{label: 'Half start', seconds: 2800}])).toEqual([50, 2690]);
    state.marks = [h2];
    expect(periodStarts([{label: 'Half start', seconds: 2800}])).toEqual([0, 2690]);
    state.marks = [];
  });

  test('match time within the half', () => {
    expect(periodOf(2699, [60, 2700])).toBe(1);
    expect(periodOf(2700, [60, 2700])).toBe(2);
    expect(periodOf(4000, [60])).toBe(1);
    expect(videoLabelAt(2760, [60, 2700])).toBe('01:00');
    expect(videoLabelAt(90, [])).toBe('01:30');
  });
});

describe('A source without Veo\'s extras', () => {
  test('no cues: no marks, and the halves from Trace\'s own starts', () => {
    state.veoTimes = {}; state.dismissed = [];
    expect(cueTrackMarks([])).toEqual([]);
    state.marks = [];
    expect(cueHalves([])).toEqual([]);
    const h = (id: string, half: 1 | 2, t: number) => ({id, kind: 'period' as const, value: 'start', half, t, time: '00:00'});
    state.marks = [h('h1', 1, 40), h('h2', 2, 2650)];
    expect(cueHalves([])).toEqual([40, 2650]);
    state.marks = [];
  });

  test('a cue with no kind is shown to the windows but makes no mark', () => {
    state.veoTimes = {}; state.dismissed = [];
    const shot = veoCue({label: 'Shot', seconds: 100});
    expect([shot.id, shot.kind]).toEqual([null, null]);
    expect(cueTrackMarks([shot])).toEqual([]);
    expect(cueWindowMarkers([shot])).toEqual([{label: 'Shot', seconds: 100}]);
  });

  test('marks carry their cue\'s kind', () => {
    state.veoTimes = {}; state.dismissed = [];
    expect(veoTrackMarks(MS).map(m => m.cue)).toEqual(['halfStart', 'lineout', 'try', 'halfStart', 'scrum']);
  });
});

describe('Date and kick-off from the source\'s records', () => {
  const at10 = new Date(2026, 9, 4, 10, 19, 56).getTime();
  test('the recording\'s start plus the first half\'s', () => {
    expect(whenFrom({recordedFrom: at10}, 2430)).toEqual({date: '2026-10-04', time: '11:00'});
  });
  test('no first half yet: the date only', () => {
    expect(whenFrom({recordedFrom: at10}, undefined)).toEqual({date: '2026-10-04', time: ''});
  });
  test('no recording time: the source\'s own date, if any', () => {
    expect(whenFrom({date: '2026-10-04'}, 2430)).toEqual({date: '2026-10-04', time: ''});
    expect(whenFrom({}, 2430)).toEqual({date: '', time: ''});
  });
  test('past midnight, the next day', () => {
    expect(whenFrom({recordedFrom: new Date(2026, 9, 4, 23, 50).getTime()}, 1200)).toEqual({date: '2026-10-05', time: '00:10'});
  });
});
