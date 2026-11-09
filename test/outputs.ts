/* Everything the app works out from the match in `state`, each written to
   a snapshot file under the sport's test/__snapshots__/<name>/. The same for a match
   file loaded (golden.test.ts) and a match played against the simulated
   Veo (sim/*.test.ts), so a change to the logic shows up as a diff here. */

import { expect } from 'vitest';
import { state } from '../src/state';
import { computeStats } from '../src/stats';
import { playerStats } from '../src/players';
import { sportLogic } from '../src/sports';
import { suggestionWhy } from '../src/engines';
import { contextAt, marksIn } from '../src/track';
import { buildExportText } from '../src/textExport';
import { generatedMaps } from '../src/maps/generated';
import { pitchSvg } from '../src/maps/pitch';
import { generateObservations } from '../src/observations';
import { addReportSlides } from '../src/deck';
import { availableReports, blocksFor, columnsShown, reportById } from '../src/report';
import { fakePptx } from './fakePptx';
import type { PeriodNum } from '../src/types';

const json = (v: unknown) => JSON.stringify(v, null, 2)+'\n';

/** Everything the app works out, to <dir>/<name>/: `dir` the calling
    sport's snapshots (sports/<sport>/test/__snapshots__). */
export async function snapshotOutputs(dir: string, name: string){
  const snap = (file: string) => `${dir}/${name}/${file}`;

  // The match after the rules: every event and mark, as stored.
  const byId = <T extends {id: string}>(xs: T[]) => [...xs].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  await expect(json({
    events: byId(state.events), marks: byId(state.marks), external: state.external,
    dismissed: [...state.dismissed].sort(), accepted: [...state.accepted].sort(), veoTimes: state.veoTimes,
  })).toMatchFileSnapshot(snap('match.json'));

  // Why each suggestion was made, as Review says it.
  await expect(json(Object.fromEntries(byId(state.events).filter(e => e.auto).map(e => [e.id, suggestionWhy(e)]))))
    .toMatchFileSnapshot(snap('reasons.json'));

  await expect(json({1: computeStats(1), 2: computeStats(2), all: computeStats('all')})).toMatchFileSnapshot(snap('stats.json'));
  await expect(json({1: playerStats(1), 2: playerStats(2), all: playerStats('all')})).toMatchFileSnapshot(snap('players.json'));

  // The stats views' rows (Report's tiles, the Stats window): what each shows, per half.
  const sections = blocksFor(reportById('match'), 'view').flatMap(b => b.kind === 'stats' && !b.period ? columnsShown(b.columns).flat() : []);
  const rows = sections.map(sec => ({title: sec.title, rows: sec.metrics.map(r => ({key: r.key, label: r.label,
    ...Object.fromEntries((['all', 1, 2] as const).map(h => { const s = computeStats(h);
      return [h, {value: r.value(s), sub: r.sub?.(s), bar: r.bar?.(s)}]; }))}))}));
  await expect(json(rows)).toMatchFileSnapshot(snap('statRows.json'));
  await expect(buildExportText()).toMatchFileSnapshot(snap('export.txt'));
  // Every other report the match's workflow offers, as text.
  for(const r of availableReports()) if(r.id !== 'match')
    await expect(buildExportText(r.id)).toMatchFileSnapshot(snap('report-'+r.id+'.txt'));
  await expect(json(generateObservations())).toMatchFileSnapshot(snap('observations.json'));

  // Trace's play, every 5 s through each half's marks, and why each dead ball might be.
  const play: Record<string, unknown[]> = {};
  const reasons: Record<string, unknown> = {};
  for(const h of [1, 2] as PeriodNum[]){
    const ms = marksIn(h);
    play[h] = [];
    if(!ms.length) continue;
    for(let t = Math.floor(ms[0].t); t <= ms[ms.length - 1].t + 5; t += 5) play[h].push([t, contextAt(t, h)]);
    for(const m of ms) if(m.kind === 'ball' && m.value === 'dead') reasons[m.id] = sportLogic().deadReasons(m);
  }
  await expect(json(play)).toMatchFileSnapshot(snap('play.json'));
  await expect(json(reasons)).toMatchFileSnapshot(snap('deadReasons.json'));

  const maps = generatedMaps();
  await expect(maps.map(m => '<!-- '+m.id+' -->\n'+pitchSvg(m)).join('\n\n')+'\n').toMatchFileSnapshot(snap('maps.svg.txt'));

  // The deck's words and numbers (map slides are images of the maps above).
  const {pptx, slides} = fakePptx();
  addReportSlides(pptx as unknown as Parameters<typeof addReportSlides>[0], reportById('match'));
  await expect(json(slides)).toMatchFileSnapshot(snap('deck.json'));
}
