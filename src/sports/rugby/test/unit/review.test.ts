/* Details / the web's Review (review.ts) and the tagging helpers
   (tagging.ts) on matches against the simulated Veo: stepping, Accept and
   move to next, the number keys, changing a type, a set piece's award,
   removing, Reset, Quick mode's prompt and the undo bar. */

import { describe, expect, test } from 'vitest';
import { state } from '../../../../state';
import { simVeo } from '../../../../../test/sim/veo';
import {
  canAcceptNext, changeType, detailsSpec, followVideo, hasNextToReview, openEvent, openReview, ordered, reviewAccept, reviewAcceptAll,
  reviewAcceptNext, reviewAttr, reviewClipOf, reviewDelete, reviewItems, reviewKey, reviewOpenEvent, reviewOutcome, reviewPlayClip,
  reviewStep, reviewSuggest, tailFor, toDetail,
} from '../../../../review';
import {
  createEvent, dismissPrompt, fixTagMode, keepTagMode, log, logArg, promptType, removeEvent, resetMatch, resolvePrompt, saveEdit,
  setDate, setTab, setTagMode, setTeams, setTime, startPrompt, tagButtons, undoLast, undoState,
} from '../../../../tagging';
import { chooseOn } from '../../../../review';
import { eventSeconds } from '../../../../track';

const HALVES = [{label: 'Half start', seconds: 60}, {label: 'Half start', seconds: 2700}];
const ev = (type: string) => state.events.filter(e => e.type === type);

describe('an event tagged with no video, against a recording', () => {
  // A web-tagged event (no videoTime) was read as video seconds: its
  // match-clock 00:30 put it at the video's 30 s, before the kick-off.
  // And Review mixed video time with tag order, which isn't an order.
  test("sits at its time on the half's scale, in Review's order too", async () => {
    const v = await simVeo(HALVES);
    v.view('tag').at(100).key('t');
    const tk = ev('tackle')[0];
    // Kick-off at the video's 60 s: the tackle at 100 s reads 00:40.
    expect(tk.time).toBe('00:40');
    const web = {id: 'webtag001', type: 'carry', half: 1 as const, time: '00:30'};
    state.events.push(web);
    expect(eventSeconds(web)).toBe(90);
    v.view('review');
    expect(ordered().map(e => e.id)).toEqual([web.id, tk.id]);
  });
});

describe('Details', () => {
  test('steps through its list, plays each clip, and Accept moves to the next still to do', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us');
    v.view('tag').at(100).key('t').at(110).key('l').at(120).key('p');
    v.view('review');
    const [tk, lo, ps] = [ev('tackle')[0], ev('lineout')[0], ev('ourPass')[0]];
    // Its list: the events and Trace's frame round them, not positions or Veo's half markers.
    expect(reviewItems().map(x => x.id)).toEqual([tk.id, lo.id, ps.id]);
    expect(ordered().map(e => e.id)).toEqual([tk.id, lo.id, ps.id]);
    reviewStep(1);
    expect(state.reviewId).toBe(tk.id);
    reviewOpenEvent(tk.id);
    // Its clip: 3 s before to 2.5 s after.
    expect(state.clip).toBe(tk.id);
    expect(reviewClipOf(tk)).toEqual({start: 97, end: 102.5});
    expect(tailFor(lo)).toBe(5.5);
    // Tag's tackle came made; the lineout wants its outcome.
    expect([toDetail(tk), toDetail(lo), toDetail(ps)]).toEqual([false, true, false]);
    expect(hasNextToReview()).toBe(true);
    expect(canAcceptNext()).toBe(true);
    reviewAcceptNext();
    expect(state.reviewId).toBe(lo.id);
    // 1–9: its outcomes in order; the box stays on it.
    expect(reviewKey('9')).toBe(false);
    reviewKey('2');
    expect(lo.outcome).toBe('lost');
    expect(openEvent()?.id).toBe(lo.id);
    reviewStep(-1);
    expect(state.reviewId).toBe(tk.id);
    openReview(ps.id);
    reviewPlayClip();
    expect(state.clipMore).toBeNull();
    // As the video plays, the event it has reached is marked.
    followVideo(98);
    expect(state.reviewNowId).toBe(tk.id);
  });

  test('a suggestion: Accept takes it as suggested, Accept all takes the rest', async () => {
    const v = await simVeo([...HALVES, {label: 'Lineout', seconds: 300}, {label: 'Scrum', seconds: 420}]);
    v.view('review');
    const lo = state.events.find(e => e.auto?.from === 'veo-lo-3000')!;
    reviewOpenEvent(lo.id);
    reviewAccept();
    expect(lo.auto).toBeUndefined();
    reviewAcceptAll();
    expect(state.events.filter(e => e.auto)).toEqual([]);
    reviewSuggest();
    expect(state.msg).toBeTruthy();
  });

  test('an outcome, a detail, a type changed; what no longer fits goes', async () => {
    const v = await simVeo(HALVES);
    v.view('tag').at(100).key('l');
    v.view('review');
    const lo = ev('lineout')[0];
    reviewOpenEvent(lo.id);
    reviewOutcome('lost');
    reviewAttr('throw=us');
    // Lost on our throw: how, asked and needed.
    expect(detailsSpec(lo).need!({field: 'lostHow', label: '', options: []})).toBe(true);
    chooseOn(lo, 'attr:lostHow:stolen');
    expect(lo.attrs).toEqual({throw: 'us', lostHow: 'stolen'});
    // Won after all: why it was lost goes.
    reviewOutcome('won');
    expect(lo.attrs).toEqual({throw: 'us'});
    reviewAttr('throw=us');
    expect(lo.attrs).toBeUndefined();
    // A scrum now: won still fits, the throw wouldn't.
    reviewAttr('throw=opp');
    changeType('scrum');
    expect(lo).toMatchObject({type: 'scrum', outcome: 'won'});
    expect(lo.attrs).toBeUndefined();
    changeType('noSuchType');
    expect(lo.type).toBe('scrum');
    // Deleted from the box: the next opens.
    reviewDelete();
    expect(state.events).toEqual([]);
  });
});

describe('tagging', () => {
  test('names, date and kick-off, cleaned', async () => {
    await simVeo([]);
    setTeams('x'.repeat(100), 'Them');
    expect([state.team.length, state.opp]).toEqual([80, 'Them']);
    setTime('25:00');
    expect(state.time).toBe('');
    setTime('14:30');
    setDate('2026-11-08');
    expect([state.time, state.date]).toEqual(['14:30', '2026-11-08']);
    setDate('8 Nov');
    expect(state.date).toBe('');
    setTab('stats');
    expect(state.tab).toBe('stats');
  });

  test('the web\'s buttons: Quick with its outcome, Detailed the type alone', async () => {
    await simVeo([]);
    const btns = tagButtons(['lineout', 'tackle', 'kickOff', 'kick']);
    expect(btns.filter(b => b.arg.startsWith('lineout')).map(b => [b.arg, b.only])).toEqual([['lineout:won', 'q'], ['lineout:lost', 'q'], ['lineout', 'd']]);
    expect(btns.find(b => b.arg === 'kickOff::by=us')).toBeDefined();
    expect(btns.find(b => b.action === 'askOutcome')?.arg).toBe('kick');
    state.currentHalf = 1;
    logArg('scrum:won:feed=opp');
    expect(ev('scrum')).toMatchObject([{outcome: 'won', attrs: {feed: 'opp'}}]);
    logArg('noSuchType');
    expect(state.events).toHaveLength(1);
  });

  test('Quick mode\'s outcome prompt; the extension fixes the mode at Detailed', async () => {
    await simVeo([]);
    state.currentHalf = 1;
    startPrompt('kick');
    expect(promptType()).toBe('kick');
    resolvePrompt('entry22');
    expect(ev('kick')[0].outcome).toBe('entry22');
    startPrompt('kick');
    // A second while one is open dismisses it: No Advantage.
    startPrompt('kick');
    expect(ev('kick').map(e => e.outcome)).toEqual(['entry22', 'none', undefined]);
    dismissPrompt();
    expect(state.pendingKickId).toBeNull();
    setTagMode('quick');
    expect(state.tagMode).toBe('quick');
    fixTagMode('detailed');
    setTagMode('quick');
    keepTagMode();
    expect(state.tagMode).toBe('detailed');
  });

  test('a set piece\'s award makes one linked event, not where one was tagged within 20 s', async () => {
    const v = await simVeo(HALVES);
    v.at(100);
    const sc = log('scrum', 'won', {feed: 'us', award: 'penalty'})!;
    saveEdit(sc);
    expect(ev('penalty')).toMatchObject([{link: sc.id, attrs: {side: 'opp', reason: 'scrum'}}]);
    // Lost: conceded by us.
    sc.outcome = 'lost';
    saveEdit(sc);
    expect(ev('penalty')[0].attrs?.side).toBe('us');
    // Removed with the scrum.
    removeEvent(sc.id);
    expect(ev('penalty')).toEqual([]);
    // A penalty tagged near it: none made.
    v.at(200);
    log('penalty', undefined, {side: 'opp'});
    v.at(210);
    const sc2 = log('scrum', 'won', {feed: 'us', award: 'penalty'})!;
    saveEdit(sc2);
    expect(ev('penalty').filter(e => e.link)).toEqual([]);
  });

  test('theirs: no player named', async () => {
    await simVeo([]);
    state.currentHalf = 1;
    const tr = log('try', undefined, {side: 'us'})!;
    tr.players = [{num: 11}];
    tr.attrs = {side: 'opp'};
    saveEdit(tr);
    expect(tr.players).toBeUndefined();
  });

  test('an app-made event deleted once taken isn\'t made again; Reset clears the lot', async () => {
    const v = await simVeo([...HALVES, {label: 'Lineout', seconds: 300}]);
    const lo = state.events.find(e => e.auto?.from === 'veo-lo-3000')!;
    v.accept(lo.id);
    removeEvent(lo.id);
    v.settle();
    expect(state.dismissed).toContain(lo.id);
    expect(state.events.find(e => e.id === lo.id)).toBeUndefined();
    v.view('track').at(65).click('oppHalf', 'us');
    createEvent({type: 'tackle', half: 1, time: '01:00'});
    state.summary = 'A summary';
    resetMatch();
    expect([state.events.filter(e => !e.auto).length, state.marks.length, state.dismissed.length, state.summary, state.undo.length]).toEqual([0, 0, 0, '', 0]);
    // Veo's lineout comes back as a suggestion.
    v.settle();
    expect(state.events.find(e => e.id === lo.id)?.auto).toBeDefined();
  });

  test('the undo bar says what it would take back', async () => {
    const v = await simVeo(HALVES);
    expect(undoState()).toEqual({label: 'Nothing tagged yet', can: false});
    v.view('tag').at(100).key('t');
    expect(undoState().label).toMatch(/^Undo: H1 .* — Tackle/);
    v.view('track').at(110).click('oppHalf', 'us');
    expect(undoState().label).toBe('Undo: → Opp half · our ball');
    undoLast();
    undoLast();
    expect(state.events).toEqual([]);
    // After a reload (no history), the last tag.
    log('ourPass');
    state.undo = [];
    expect(undoState().label).toMatch(/^Last tagged: H1 /);
    undoLast();
    expect(state.events).toEqual([]);
  });
});
