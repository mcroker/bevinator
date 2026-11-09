/* Trace's play (track.ts) as the analyst makes it against the simulated
   Veo: a whistle and its offence matched by time, the advantage still in
   play, the kick taken while dead, twin half starts, the spans Live, Game
   and Review play, and the small corrections (⇆, Set to video time). */

import { describe, expect, test } from 'vitest';
import { state } from '../../../../state';
import { simVeo } from '../../../../../test/sim/veo';
import {
  advantageInPlay, awaitingPlace, colourCause, contextAt, contextLabel, deadSpans, eventContext, gameSpans, kickAfter, liveSpans,
  markLabel, markPeriod, markRestart, marksIn, moveEvent, moveMark, moveToVideo, canMoveToVideo, offenceTime, offenderAtAdvantage,
  removeAllMarks, removeMark, restartOf, restartTeam, setMarkPoss, setStoppageReason, stoppageOf, toggleBall, trackedEntries,
  whistleEvent, whistleOf, zoneAt, markDead, halfOver, currentStoppage, ballLiveAt, markZoneKey, toggleMatchClock, eventById, withTrackCache,
} from '../../../../track';
import { log } from '../../../../tagging';
import { undoLast } from '../../../../tagging';

const HALVES = [{label: 'Half start', seconds: 60}, {label: 'Half start', seconds: 2700}];
const deads = () => state.marks.filter(m => m.kind === 'ball' && m.value === 'dead');
const lastMark = () => state.marks[state.marks.length - 1];
const ev = (type: string) => state.events.filter(e => e.type === type);

describe('a whistle and its offence', () => {
  test('from 30 s before the whistle to 3 s after, the nearest', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('ourHalf', 'us');
    // A penalty tagged in Tag 31 s before: too long before to be the whistle's.
    v.view('tag').at(100).key('P');
    v.view('track').at(131).key('d');
    const d1 = deads()[0];
    expect(whistleEvent(d1)).toBeUndefined();
    // D's own reason, Other: Check still asks.
    expect(stoppageOf(d1)).toBe('other');
    // One 2 s after it is.
    v.view('tag').at(133).key('P');
    expect(whistleEvent(d1)?.videoTime).toBe(133);
    expect(stoppageOf(d1)).toBe('penalty');
    expect(whistleOf(ev('penalty')[1])?.id).toBe(d1.id);
    // 4 s after isn't.
    v.view('track').at(140).click('ourHalf', 'us').at(160).key('d');
    v.view('tag').at(164).key('e');
    expect(whistleEvent(deads()[1])).toBeUndefined();
  });

  test('only the first whistle after an offence is its', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('ourHalf', 'us');
    v.view('tag').at(100).key('P');
    v.view('track').at(105).key('d').at(108).click('ourHalf', 'us').at(115).key('d');
    const [a, b] = deads();
    expect(whistleEvent(a)?.type).toBe('penalty');
    // The second whistle is within 30 s of the penalty, but the first had it.
    expect(whistleEvent(b)).toBeUndefined();
  });

  test('a reason given picks its type; one with no event (touch) has none', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('ourHalf', 'us');
    v.view('tag').at(100).key('e');
    v.view('track').at(101).key('d');
    const d = deads()[0];
    expect(whistleEvent(d)?.type).toBe('handlingError');
    // Answered Touch: no offence at the whistle, so the knock-on tagged there goes.
    setStoppageReason(d.id, 'touch');
    expect(whistleEvent(d)).toBeUndefined();
    expect(ev('handlingError')).toEqual([]);
    expect(d).toMatchObject({reason: 'touch', to: 'opp'});
    // Answered Penalty: one is tagged at the whistle, whose to answer.
    setStoppageReason(d.id, 'penalty');
    expect(ev('penalty')).toMatchObject([{videoTime: 101, needs: ['side']}]);
    // Free kick in its place: the same event, retyped.
    const id = ev('penalty')[0].id;
    setStoppageReason(d.id, 'freeKick');
    expect(ev('freeKick').map(e => e.id)).toEqual([id]);
    expect(ev('penalty')).toEqual([]);
    expect(markLabel(d)).toMatch(/^Ball dead · free kick/);
  });

  test('Trace\'s P while live is the whistle and its penalty', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us').at(90).key('P');
    const d = deads()[0];
    expect(d.reason).toBe('penalty');
    expect(whistleEvent(d)).toMatchObject({type: 'penalty', videoTime: 90});
    // A click after it with no option chosen is the tap.
    v.at(95).click('oppHalf', 'opp');
    expect(d.option).toBe('tap');
    expect(whistleEvent(d)?.attrs?.option).toBe('tap');
    expect(markLabel(lastMark())).toBe('Ball live · tap · Opp half · their ball');
  });

  test('the tap stays the offence\'s when why is answered again', async () => {
    const v = await simVeo(HALVES);
    // A restart click 30 s on: past what the option guess reads as a tap.
    v.view('track').at(65).click('oppHalf', 'us').at(90).key('P').at(120).click('oppHalf', 'opp');
    const d = deads()[0];
    expect(d.option).toBe('tap');
    // FK and back to PK in Check: the offence retyped each time.
    v.view('check').why(d.id, 'freeKick').why(d.id, 'penalty');
    expect(whistleEvent(d)).toMatchObject({type: 'penalty', attrs: {option: 'tap'}});
    // Deleted and answered again: made anew, still the tap.
    state.events = state.events.filter(e => e.type !== 'penalty');
    v.why(d.id, 'penalty');
    expect(whistleEvent(d)).toMatchObject({type: 'penalty', attrs: {option: 'tap'}});
  });
});

describe('advantage', () => {
  test('in play when play stopped, up to 30 s after it was signalled', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us').at(100).key('a').at(120).key('d');
    const adv = ev('advantage')[0];
    expect(advantageInPlay(120, 1)?.id).toBe(adv.id);
    // A scrum restarting at 125 is the same stoppage: play hasn't gone on.
    expect(advantageInPlay(125, 1)?.id).toBe(adv.id);
    // Play on after the dead ball: no advantage left.
    v.at(126).click('oppHalf', 'us');
    expect(advantageInPlay(127, 1)).toBeUndefined();
    // Signalled 31 s before the whistle: over.
    v.at(140).key('a').at(171).key('d');
    expect(advantageInPlay(171, 1)).toBeUndefined();
  });

  test('an offence at the advantage takes its clip and offender from it', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us').at(100).key('a').at(110).click('oppHalf', 'us').at(118).key('P');
    const pk = ev('penalty')[0];
    expect(offenceTime(pk)).toBe(118);
    pk.attrs = {...pk.attrs, offenceAt: 'advantage'};
    expect(offenceTime(pk)).toBe(100);
    // Advantage to us: they offended.
    expect(offenderAtAdvantage(pk)).toBe('opp');
  });
});

describe('the kick while the ball is dead', () => {
  test('Trace\'s Kick, or a conversion, before the ball is next live', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us').at(100).key('P').at(130).key('k');
    expect(state.marks.filter(m => m.kind === 'kick')).toHaveLength(1);
    expect(kickAfter(99, 1)).toBe(130);
    expect(kickAfter(100, 1)).toBe(130);
    // Live again before the kick: none.
    v.at(200).key('d').at(210).click('oppHalf', 'us').at(220).key('k');
    expect(kickAfter(200, 1)).toBeUndefined();
    // Live and nothing dead within 3 s: none.
    expect(kickAfter(150, 1)).toBeUndefined();
  });

  test('a conversion is the kick after a try', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('opp22', 'us').at(300).key('T').at(360).key('C');
    expect(kickAfter(300, 1)).toBe(360);
  });
});

describe('the halves', () => {
  test('Trace\'s own start up to 30 s ahead of Veo\'s stands; else Veo\'s', async () => {
    const v = await simVeo([{label: 'Half start', seconds: 100}, {label: 'Half start', seconds: 2700}]);
    v.view('track').at(80).click('ourHalf', 'us');
    const starts = () => marksIn(1).filter(m => m.kind === 'period').map(m => m.id);
    const own = state.marks.find(m => m.kind === 'period')!;
    expect(starts()).toEqual([own.id]);
    // The possession from the click holds past Veo's start.
    expect(contextAt(110, 1).poss).toBe('us');
    // Moved 40 s ahead: Veo's stands.
    moveMark(own.id, 59);
    expect(starts()).toEqual(['veo-half-1000']);
  });

  test('Game: each half padded, H1 to the video\'s end until H2\'s start is known', async () => {
    const v = await simVeo([], 5400);
    expect(gameSpans(5400)).toBeNull();
    v.view('track').at(60);
    markPeriod('start');
    expect(gameSpans(5400)).toEqual([{start: 58, end: 5400}]);
    v.at(2400);
    markPeriod('end');
    expect(halfOver()).toBe(true);
    expect(gameSpans(5400)).toEqual([{start: 58, end: 5400}]);
    markPeriod('start', 2);
    // Marked at the video's time (2400): H1's end and H2's start the same moment.
    expect(gameSpans(5400)).toEqual([{start: 58, end: 2402}, {start: 2398, end: 5400}]);
  });
});

describe('spans', () => {
  test('dead and live spans, with a penalty tagged in Tag alone a whistle to Live', async () => {
    const v = await simVeo(HALVES);
    expect(liveSpans(5400)).toEqual([{start: 58, end: 5400}]);
    v.view('track').at(65).click('ourHalf', 'us').at(100).key('d').at(130).click('ourHalf', 'us');
    expect(deadSpans(1)).toMatchObject([{half: 1, start: 100, end: 130}]);
    expect(liveSpans(5400)).toEqual([{start: 58, end: 101}, {start: 128, end: 5400}]);
    // Tag's penalty, no whistle of Trace's for it: Live goes from it to the next click.
    v.view('tag').at(200).key('P');
    v.view('track').at(240).click('ourHalf', 'opp');
    expect(liveSpans(5400)).toEqual([{start: 58, end: 101}, {start: 128, end: 201}, {start: 238, end: 5400}]);
    // Not in Trace's play.
    expect(deadSpans(1)).toHaveLength(1);
  });

  test('untracked, it\'s all live; dead until the half starts', async () => {
    await simVeo([]);
    expect(liveSpans(1000)).toEqual([{start: 0, end: 1000}]);
    expect(contextAt(10, 1)).toEqual({ball: 'dead', clock: 'on'});
  });
});

describe('waiting for a place', () => {
  test('after a dead ball, a restart kick and a half\'s start, until a click', async () => {
    const v = await simVeo(HALVES);
    expect(awaitingPlace(61, 1)).toBe(true);
    v.view('track').at(65).click('ourHalf', 'us');
    expect(awaitingPlace(66, 1)).toBe(false);
    v.at(100).key('d');
    expect(awaitingPlace(101, 1)).toBe(true);
    v.at(110).key('r');
    expect(contextAt(111, 1)).toMatchObject({ball: 'live', poss: undefined});
    expect(awaitingPlace(111, 1)).toBe(true);
    // A click within 2 s of the restart is the restart.
    v.at(111.5).click('ourHalf', 'opp');
    expect(lastMark().t).toBeCloseTo(110.05);
    expect(awaitingPlace(112, 1)).toBe(false);
  });
});

describe('marking', () => {
  test('D only makes the ball dead; pressed again it does nothing', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('ourHalf', 'us').at(100);
    expect(markDead()).not.toBeNull();
    expect(markDead()).toBeNull();
    expect(currentStoppage()?.id).toBe(deads()[0].id);
    // The toggle restarts where the ball last was.
    v.at(110);
    expect(toggleBall()).toMatchObject({kind: 'zone', value: 'ourHalf', poss: 'us'});
    expect(toggleBall()).toMatchObject({kind: 'ball', value: 'dead'});
  });

  test('a restart for a team is a position: halfway for a kick-off', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('opp22', 'us').at(100).key('d').at(110);
    expect(markRestart('kickOff', 'opp')).toMatchObject({kind: 'zone', value: 'ourHalf', poss: 'opp', y: 601, how: 'kickOff'});
    v.at(130).key('d').at(140);
    // Elsewhere, where the ball last was.
    expect(markRestart('throw', 'us')).toMatchObject({kind: 'zone', value: 'ourHalf', poss: 'us', how: 'throw'});
    expect(markLabel(lastMark())).toBe('Ball live · lineout · Our half · our ball');
  });

  test('a penalty kicked to touch: the throw says who was awarded it', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us').at(90).key('P').at(120);
    markRestart('throw', 'us');
    expect(ev('penalty')[0].attrs?.side).toBe('opp');
    expect(ev('penalty')[0].needs).toBeUndefined();
    expect(deads()[0].to).toBe('us');
    expect(restartTeam(deads()[0])).toBe('us');
  });

  test('labels say what each mark is', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('opp22', 'us');
    // Veo's half start was the kick-off: the ball live already, so this is play.
    expect(markLabel(lastMark())).toBe('→ Opp 22 · our ball');
    v.at(70).click('oppHalf');
    expect(markLabel(lastMark())).toBe('→ Opp half · nobody\'s ball');
    v.at(80).key('w');
    expect(markLabel(lastMark())).toBe('Clock stopped');
    v.at(85).key('w');
    expect(markLabel(lastMark())).toBe('Clock running');
    v.at(90).key('d');
    expect(markLabel(lastMark())).toBe('Ball dead');
    v.at(95).key('k');
    expect(markLabel(lastMark())).toBe('Kick (ball dead)');
    expect(markLabel(v.mark('veo-half-600'))).toBe('H1 start (from Veo)');
    expect(contextLabel(contextAt(91, 1))).toBe('Opp half · dead ball');
    expect(contextLabel(null)).toBe('');
  });

  test('the band\'s cause: the clock, the dead ball, else the position', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('opp22', 'us');
    const pos = lastMark().id;
    expect(colourCause(66, 1)).toBe(pos);
    v.at(70).key('d');
    expect(colourCause(71, 1)).toBe(lastMark().id);
    v.at(72).key('w');
    expect(colourCause(73, 1)).toBe(lastMark().id);
    // Before the half has gone live: its start.
    expect(colourCause(10, 1)).toBeNull();
  });

  test('restartOf: a kick while dead, a set piece by its put-in, a click by its side', async () => {
    const v = await simVeo([...HALVES, {label: 'Scrum', seconds: 420}]);
    v.view('track').at(65).click('oppHalf', 'us').at(100).key('d').at(110).key('k').at(120).click('oppHalf', 'us');
    expect(restartOf(deads()[0])).toEqual({kind: 'deadKick', t: 110});
    v.at(200).key('d').at(210).click('oppHalf', 'opp');
    expect(restartOf(deads()[1])).toEqual({kind: 'play', t: 210, by: 'opp'});
    v.at(410).key('d');
    // The scrum's feed, once given, says who restarted.
    expect(restartOf(deads()[2])).toEqual({kind: 'scrum', t: 423});
    v.view('confirm').confirm('veo-sc-4200', ['attr:feed:opp']);
    expect(restartOf(deads()[2])).toEqual({kind: 'scrum', t: 423, by: 'opp'});
  });

  test('a try\'s dead ball: the side that conceded restarts', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('opp22', 'us').at(300).key('T');
    const pt = marksIn(1).find(m => m.event === ev('try')[0].id)!;
    expect(pt).toMatchObject({kind: 'ball', value: 'dead', label: 'Try'});
    expect(restartTeam(pt)).toBe('opp');
    expect(restartTeam(null)).toBeUndefined();
  });
});

describe('corrections', () => {
  test('⇆ moves a mark (rounded, never before 0) and a whose-ball swap; undo puts it back', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('ourHalf', 'us');
    const m = lastMark();
    moveMark(m.id, 66.04);
    expect(m.t).toBe(66);
    moveMark(m.id, -3);
    expect(m.t).toBe(0);
    setMarkPoss(m.id, 'opp');
    expect(m.poss).toBe('opp');
    undoLast();
    expect(state.marks.find(x => x.id === m.id)?.poss).toBe('us');
    removeMark(m.id);
    expect(state.marks.some(x => x.id === m.id)).toBe(false);
  });

  test('Set to video time moves an event or a mark; a suggestion keeps its time after', async () => {
    const v = await simVeo([...HALVES, {label: 'Lineout', seconds: 300}]);
    v.view('tag').at(100).key('t');
    const tk = ev('tackle')[0];
    expect(canMoveToVideo(tk.id)).toBe(true);
    expect(canMoveToVideo('veo-half-600')).toBe(false);
    v.at(98);
    moveToVideo(tk.id);
    expect(tk).toMatchObject({videoTime: 98});
    const lo = state.events.find(e => e.auto?.from === 'veo-lo-3000')!;
    moveEvent(lo.id, 301);
    v.settle();
    expect(lo).toMatchObject({videoTime: 301, auto: {moved: true}});
    v.view('track').at(65).click('ourHalf', 'us').at(70);
    moveToVideo(lastMark().id);
    expect(lastMark().t).toBe(70);
  });

  test('Delete all takes Trace\'s marks, and one undo puts them back', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('ourHalf', 'us').at(70).key('d').at(80).click('opp22', 'us');
    const n = state.marks.length;
    expect(removeAllMarks()).toBe(n);
    expect(state.marks).toEqual([]);
    undoLast();
    expect(state.marks).toHaveLength(n);
  });
});

describe('the numbers from Trace', () => {
  test('22 entries from positions: into theirs with our ball, ours with theirs, once per entry', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us').at(70).click('opp22', 'us').at(75).click('opp22', 'us')
      .at(80).click('oppHalf', 'us').at(90).click('our22', 'opp').at(95).click('opp22', 'opp');
    expect(trackedEntries(1).map(e => [e.t, e.side])).toEqual([[70, 'us'], [90, 'opp']]);
  });

  test('an event\'s context: none without marks in its half; live through an untracked half', async () => {
    const v = await simVeo(HALVES);
    v.view('tag').at(100).key('t');
    expect(eventContext(ev('tackle')[0])).toBeNull();
    v.view('track').at(90).click('oppHalf', 'us');
    expect(eventContext(ev('tackle')[0])).toMatchObject({zone: 'oppHalf', poss: 'us', ball: 'live'});
    expect(zoneAt(5000)).toBe('our22');
  });

  test('a kick-off tagged puts the ball live; against a clicked video it doesn\'t', async () => {
    const v = await simVeo([]);
    v.at(30);
    state.currentHalf = 1;
    const ko = log('kickOff');
    // No marks at all: the kick-off made a bare ball live.
    expect(state.marks).toMatchObject([{kind: 'ball', value: 'live', t: 30}]);
    expect(ballLiveAt(ko!)).toBeNull();
    markZoneKey('ourHalf', 'us');
    v.at(60);
    toggleMatchClock();
    expect(contextAt(61, 1).clock).toBe('off');
  });
});

describe("Trace's play, looked up fast", () => {
  // Each mark's event was found by scanning every event, for every mark,
  // for every event's context: half a second on a long match.
  test('an event by id follows the list as it changes', () => {
    const a = {id: 'evtaaaa1', type: 'tackle', half: 1 as const, time: '00:10'};
    const b = {id: 'evtbbbb1', type: 'carry', half: 1 as const, time: '00:20'};
    state.events = [a];
    expect(eventById('evtaaaa1')).toBe(a);
    state.events.push(b);
    expect(eventById('evtbbbb1')).toBe(b);
    state.events = state.events.filter(e => e !== a);
    expect(eventById('evtaaaa1')).toBeUndefined();
    const b2 = {...b};
    state.events[0] = b2;
    expect(eventById('evtbbbb1')).toBe(b2);
  });

  test("kept only while code that just reads it runs, and can't be changed there", () => {
    state.marks = [{id: 'mk000001', kind: 'zone', value: 'oppHalf', poss: 'us', t: 10, half: 1, time: '00:10'}];
    withTrackCache(() => {
      const first = marksIn(1);
      expect(marksIn(1)).toBe(first);
      expect(() => first.push(first[0])).toThrow();
    });
    const out = marksIn(1);
    state.marks = [...state.marks, {id: 'mk000002', kind: 'ball', value: 'dead', t: 20, half: 1, time: '00:20'}];
    expect(marksIn(1)).not.toBe(out);
    expect(marksIn(1)).toHaveLength(2);
  });
});
