import { afterEach, describe, expect, test, vi } from 'vitest';
import { VEO } from '../../src/ext/veo';
import { periodCount, periodNums, periodWords, endsSwapped } from '../../src/periods';
import { periodOf } from '../../src/session/video';

/* Veo's periods (its match API's periods/): football's recordings have
   them and no Half start markers, so the periods are read from there; a
   recording with Half start markers keeps them. */
function page(slug: string, labels: [string, number][]){
  history.replaceState(null, '', '/matches/'+slug+'/');
  document.body.innerHTML = '<section class="player"><video></video></section><div class="progress-bar-markers">'
    +labels.map(([l, s]) => '<div class="marker" aria-label="'+l+'" style="left:'+(s / 5400 * 100)+'%"></div>').join('')+'</div>';
  Object.defineProperty(document.querySelector('video')!, 'duration', {get: () => 5400});
}
const answer = (body: unknown) => vi.fn(async (_url: string) => ({ok: true, json: async () => body}) as Response);
const settle = () => new Promise(r => setTimeout(r, 0));

afterEach(() => { vi.unstubAllGlobals(); });

describe("Veo's periods", () => {
  test('a recording without Half start markers takes its periods as their starts and ends', async () => {
    const f = answer([{timeframe: [46, 2144], own_side: 'left'}, {timeframe: [2473, 4566], own_side: 'right'}]);
    vi.stubGlobal('fetch', f);
    page('football-1', [['Goal', 600]]);
    VEO.cues!();
    await settle(); await settle();
    const cs = VEO.cues!().filter(c => c.kind === 'halfStart' || c.kind === 'halfEnd');
    expect(cs.map(c => [c.id, c.kind, c.seconds])).toEqual([
      ['veo-pstart-460', 'halfStart', 46], ['veo-pend-21440', 'halfEnd', 2144],
      ['veo-pstart-24730', 'halfStart', 2473], ['veo-pend-45660', 'halfEnd', 4566],
    ]);
    expect(String(f.mock.calls[0][0])).toMatch(/\/api\/app\/matches\/football-1\/periods\/$/);
  });

  test("Veo's Half start markers stand: its periods aren't asked for", () => {
    const f = answer([]);
    vi.stubGlobal('fetch', f);
    page('rugby-1', [['Half start', 60], ['Half start', 2700]]);
    expect(VEO.cues!().filter(c => c.kind === 'halfStart').map(c => c.seconds)).toEqual([60, 2700]);
    expect(f).not.toHaveBeenCalled();
  });
});

describe('periods by their count', () => {
  test('two are halves, four quarters, else periods', () => {
    expect(periodNums(2).map(n => periodWords(n, 2))).toEqual([
      {short: 'H1', name: 'Half 1', start: 'H1 start', end: 'Half-time', noun: 'half'},
      {short: 'H2', name: 'Half 2', start: 'H2 start', end: 'Full-time', noun: 'half'},
    ]);
    expect(periodNums(4).map(n => periodWords(n, 4).end)).toEqual(['End of Q1', 'Half-time', 'End of Q3', 'Full-time']);
    expect(periodNums(3).map(n => periodWords(n, 3).short)).toEqual(['P1', 'P2', 'P3']);
    expect(periodCount()).toBe(2);
  });

  test('a moment is in the last period started by then', () => {
    expect([0, 59, 60, 2699, 2700, 5000].map(t => periodOf(t, [60, 2700]))).toEqual([1, 1, 1, 1, 2, 2]);
    expect([100, 1000, 2000, 3000].map(t => periodOf(t, [0, 900, 1800, 2700]))).toEqual([1, 2, 3, 4]);
  });

  test('ends change every period by default', () => {
    expect([1, 2, 3, 4].map(n => endsSwapped(n, 4))).toEqual([false, true, false, true]);
  });
});
