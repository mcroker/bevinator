import { afterEach, describe, expect, test } from 'vitest';
import { state } from '../../../../state';
import { computeStats } from '../../../../stats';
import { sportLogic } from '../../..';
import { allMetrics, metric } from '../../../../report/metric';
import { availableReports, blocksFor, columnsShown, reportById } from '../../../../report';
import { reportText } from '../../../../report/text';
import { reportPeriods } from '../../../../report/periods';
import type { TagEvent } from '../../../../types';

const ev = (e: Partial<TagEvent>): TagEvent => ({id: 'e', type: 'tackle', half: 1, time: '00:00', ...e});
// The stats are kept to the end of the task (store.ts perVersion): a new one reads the events afresh.
const tick = () => new Promise<void>(r => queueMicrotask(r));
// The keys a report shows in an output, as the workflow allows.
const shownKeys = (id: string) => blocksFor(reportById(id), 'view')
  .flatMap(b => b.kind === 'stats' ? columnsShown(b.columns).flat().flatMap(s => s.metrics.map(m => m.key)) : []);

afterEach(() => { state.workflow = 'default'; state.custom = null; state.events = []; });

describe('reports', () => {
  test('every metric a report names exists, once', () => {
    for(const r of sportLogic().reports) for(const b of r.blocks)
      if(b.kind === 'stats' || b.kind === 'compare') for(const sec of b.columns.flat()) for(const k of sec.metrics) expect(() => metric(k)).not.toThrow();
    const keys = allMetrics().map(m => m.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  test('every metric reads an empty match, in every period', () => {
    for(const p of reportPeriods()){
      const s = computeStats(p.key);
      for(const m of allMetrics()){ expect(() => [m.value(s), m.sub?.(s), m.bar?.(s)]).not.toThrow(); }
    }
  });

  test('the workflow decides what is shown: Simple has no Match Flow or ruck speed; only Full the lineout zones', () => {
    state.workflow = 'simple';
    expect(shownKeys('match')).not.toContain('possession');
    expect(shownKeys('match')).not.toContain('ruckSpeed');
    expect(shownKeys('match')).toContain('tackles');
    state.workflow = 'default';
    expect(shownKeys('match')).toContain('possession');
    expect(shownKeys('match')).not.toContain('lineoutZones');
    state.workflow = 'full';
    expect(shownKeys('match')).toContain('lineoutZones');
  });

  test('the player report is offered only where players are named', () => {
    for(const w of ['simple', 'default', 'full'] as const){
      state.workflow = w;
      expect(availableReports().map(r => r.id)).toEqual(['match', 'player']);
    }
    state.workflow = 'custom';
    state.custom = {passes: ['setup', 'tag', 'review', 'stats'], locate: [], players: [], off: []};
    expect(availableReports().map(r => r.id)).toEqual(['match']);
    // Asked for, it falls back to the match report.
    expect(reportById('player').id).toBe('match');
  });

  test('a player report lists the player\'s events, and none of the opposition\'s', async () => {
    state.events = [
      ev({id: 'a', type: 'try', attrs: {side: 'us'}, players: [{num: 11}], time: '05:40'}),
      ev({id: 'b', type: 'tackle', outcome: 'made', attrs: {side: 'us'}, players: [{num: 7}], time: '06:00'}),
    ];
    await tick();
    const text = reportText(reportById('player'), 11);
    expect(text).toContain('-- #11 --');
    expect(text).toContain('[05:40] H1 — Try');
    expect(text).not.toContain('#7');
    // No player picked: every named player in turn.
    expect(reportText(reportById('player'))).toContain('-- #7 --');
  });
});
