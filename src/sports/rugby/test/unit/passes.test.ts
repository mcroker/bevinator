/* The extension's passes (ext/passes.ts) against the simulated Veo: each
   pass's keys, stepping through a discrete pass, the Add event pop-up,
   Trace's ⇆ and its scan for the restart, Confirm's halves, what's over
   the video and the StreamDock pad's keys. */

import { describe, expect, test } from 'vitest';
import { state } from '../../../../state';
import { simVeo } from '../../../../../test/sim/veo';
import {
  PASS_DEFS, askedOn, canScan, checkAccept, checkWhy, chooseWorkflow, closeAdd, closeNudge, confirmAcceptAll, confirmPending, decideEvent,
  endScan, followItem, halfWhistles, halvesMissing, itemAdvantage, itemKick, itemNav, jumpItem, listPlace, markWhistle, nextToDo, nudgeLabel,
  nudgePoss, nudgeRange, nudgeTo, openAdd, openItem, openNudge, openingPass, padKeys, passDone, passesShown, playAdvantage, popupTags,
  inlineTags, scanRestart, setVeoTime, stepItem, stepNudge, toggleHideType, toggleListSide, unconfirmed, veoShift, videoOverlay, videoPins,
  watchScan, whyChoices, needsWhy, tagButtons, addButtons, decideKeys, rucksChoices, possNow, passKey, viewKeys, setView,
} from '../../../../ext/passes';
import { liveRows } from '../../../../keys';
import { chooseOn } from '../../../../review';
import type { TagEvent } from '../../../../types';

const HALVES = [{label: 'Half start', seconds: 60}, {label: 'Half start', seconds: 2700}];
const deads = () => state.marks.filter(m => m.kind === 'ball' && m.value === 'dead');
const ev = (type: string) => state.events.filter(e => e.type === type);
const press = (key: string, shift = false) => passKey({key, shift, repeat: false, down: true, inField: false, onNudge: false});
const labels = (ks: ({label: string} | null)[]) => ks.map(k => k?.label ?? null);

describe('Confirm', () => {
  test('halves first: Enter takes Veo\'s half marker and opens the next still to do', async () => {
    const v = await simVeo([...HALVES, {label: 'Lineout', seconds: 300}, {label: 'Scrum', seconds: 420}]);
    v.view('confirm');
    expect(confirmPending()).toBe(4);
    nextToDo('confirm');
    expect(state.confirmId).toBe('veo-half-600');
    expect(itemNav('confirm')).toMatchObject({noun: 'item', todo: true, left: 3});
    v.key('Enter');
    expect(state.accepted).toEqual(['veo-half-600']);
    // H2's start next (the halves first), though the lineout comes before it.
    expect(state.confirmId).toBe('veo-half-27000');
    // Esc rejects it, for good, and the lineout opens.
    v.key('Escape');
    expect(state.dismissed).toContain('veo-half-27000');
    expect(state.confirmId).toBe(state.events.find(e => e.auto?.from === 'veo-lo-3000')!.id);
    // ‹ › step through everything in the filter, done or not.
    stepItem('confirm', -1);
    expect(state.confirmId).toBe('veo-half-600');
    stepItem('confirm', 1);
    stepItem('confirm', 1);
    expect(state.confirmId).toBe(state.events.find(e => e.auto?.from === 'veo-sc-4200')!.id);
    // Accept all: the rest as suggested.
    expect(confirmAcceptAll()).toBe(2);
    expect(confirmPending()).toBe(0);
    // Taken as suggested, but nothing said who threw: still to do.
    expect(passDone('confirm', 0)).toBe(false);
  });

  test('a half\'s whistle missing: roughly where, and marked from the box', async () => {
    const v = await simVeo([{label: 'Lineout', seconds: 300}, {label: 'Scrum', seconds: 900}, {label: 'Lineout', seconds: 3000}, {label: 'Scrum', seconds: 3600}]);
    v.view('confirm');
    expect(halvesMissing()).toBe(true);
    // Veo's markers come in 3 s late. H1 from 2 min before the first; the break the longest gap; the end after the last.
    expect(halfWhistles().map(w => [w.name, Math.round(w.near!)])).toEqual([['H1 start', 183], ['Half-time', 933], ['H2 start', 2883], ['Full-time', 3633]]);
    v.at(200);
    markWhistle(halfWhistles()[0]);
    expect(halfWhistles()[0].mark).toMatchObject({kind: 'period', value: 'start', half: 1, t: 200});
    expect(halfWhistles()[1].after).toBe(200);
    // Opens on Confirm while anything is left.
    openingPass(true);
    expect(state.view).toBe('confirm');
    openingPass(false);
    expect(state.view).toBe('setup');
  });

  test('Set to video time moves Veo\'s half marker; Back to Veo\'s puts it back', async () => {
    const v = await simVeo(HALVES);
    const m = v.mark('veo-half-600');
    setVeoTime(m, 75.04);
    expect(state.veoTimes).toEqual({'veo-half-600': 75});
    setVeoTime(m, null);
    expect(state.veoTimes).toEqual({});
    expect(veoShift(100, 58)).toBe('−00:42');
    expect(veoShift(58, 63)).toBe('+00:05');
  });

  test('Reject on a tagged event\'s guess declines the rule; on one with none it deletes', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us').at(190).key('d').at(205).click('oppHalf', 'opp');
    // Tagged on Confirm (Tag's key works there): it opens in the box.
    v.view('confirm').at(200).key('l');
    const lo = ev('lineout')[0];
    expect(state.confirmId).toBe(lo.id);
    expect(lo.auto).toMatchObject({outcome: 'lost', rule: 'setPiece'});
    decideEvent('confirm', lo, false);
    v.settle();
    expect(lo).toMatchObject({declined: ['setPiece']});
    expect(lo.auto).toBeUndefined();
    decideEvent('confirm', lo, false);
    expect(state.events.some(e => e.id === lo.id)).toBe(false);
  });

  // Veo's markers are re-read every 2 s: until then a half marker just
  // rejected is still among them, and Accept all once took it back.
  test('a half marker just rejected stays rejected through Accept all', async () => {
    const v = await simVeo(HALVES);
    v.view('confirm');
    nextToDo('confirm');
    v.key('Enter');
    press('Escape');
    confirmAcceptAll();
    expect(state.dismissed).toContain('veo-half-27000');
  });
});

describe('Check', () => {
  test('why: the likely reasons first, a letter or a digit answers, Other stops it asking', async () => {
    const v = await simVeo([...HALVES, {label: 'Lineout', seconds: 300}]);
    v.view('track').at(65).click('oppHalf', 'us').at(290).key('d').at(400).click('oppHalf', 'us').at(500).key('d')
      .at(510).click('oppHalf', 'opp').at(600).key('d');
    v.view('check');
    const [a, b, c] = deads();
    // A lineout after it: touch first.
    expect(whyChoices(a)[0]).toMatchObject({r: 'touch', likely: true});
    expect(whyChoices(a).findIndex(x => !x.likely)).toBeGreaterThan(0);
    openItem('check', a);
    expect(state.checkId).toBe(a.id);
    // Enter takes the guess, lit, and on to the next.
    v.key('Enter');
    expect(a.reason).toBe('touch');
    expect(state.checkId).toBe(b.id);
    // e (Tag's letter for a handling error) answers it, tagging one at the whistle.
    v.key('e');
    expect(b.reason).toBe('handling');
    expect(ev('handlingError')).toMatchObject([{videoTime: 500, attrs: {side: 'us'}}]);
    // It stays open for what Check asks of the knock-on (its kind).
    expect(state.checkId).toBe(b.id);
    // Other: dismissed, no longer asked.
    checkWhy(c, 'other');
    expect(needsWhy(c)).toBe(false);
    expect(state.dismissed).toContain(c.id);
  });

  test('a penalty stays open for what\'s asked of it; Accept takes its suggestion', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us').at(100).key('d').at(110).click('oppHalf', 'us');
    v.view('check');
    const d = deads()[0];
    openItem('check', d);
    v.key('1');
    expect(d.reason).toBe(whyChoices(d)[0].r);
    v.why(d.id, 'penalty');
    expect(state.checkId).toBe(d.id);
    // The PK's side came from the restart: the penalty option rule's guess.
    const pk = ev('penalty')[0];
    expect(pk.auto?.attrs).toMatchObject({option: 'tap'});
    checkAccept(d);
    v.settle();
    expect(pk.auto).toBeUndefined();
    expect(pk.attrs?.option).toBe('tap');
  });

  test('Accept on the last item: still asked, it stays; done, the box empties and the video goes back to 0', async () => {
    const v = await simVeo(HALVES);
    // The restart 40 s on: too late for the option rule to read it as a tap.
    v.view('track').at(65).click('oppHalf', 'us').at(100).key('d').at(140).click('oppHalf', 'us');
    v.view('check');
    const d = deads()[0];
    openItem('check', d);
    v.why(d.id, 'penalty');
    const pk = ev('penalty')[0];
    expect(pk.attrs?.option).toBeUndefined();
    // How it was taken is still asked: Accept leaves it open.
    v.at(120);
    press('Enter');
    expect(state.checkId).toBe(d.id);
    expect(passDone('check', 0)).toBe(false);
    // Its side was taken from the guess: no longer a question.
    expect(pk.attrs?.side).toBe('opp');
    expect(pk.needs).toBeUndefined();
    v.settle();
    chooseOn(pk, 'attr:option:tap');
    chooseOn(pk, 'attr:reason:offside');
    v.settle();
    expect(passDone('check', 0)).toBe(true);
    press('Enter');
    expect(state.checkId).toBeNull();
    expect(v.video.currentTime).toBe(0);
    expect(v.video.paused).toBe(true);
  });

  test('▶ Advantage and ▶ Kick for a dead ball', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us').at(100).key('a').at(110).key('d').at(130).key('k');
    v.view('check');
    const d = deads()[0];
    expect(itemAdvantage('check', d)?.videoTime).toBe(100);
    expect(itemKick(d)).toBe(130);
    playAdvantage('check', d);
    expect(state.clipMore).toMatchObject({id: d.id});
    // Details offers no advantage of its own.
    expect(itemAdvantage('review', d)).toBeUndefined();
  });
});

describe('Trace', () => {
  test('⇆: the slider seeks the video, Save moves the mark and swaps whose ball', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us').at(100).click('opp22', 'us');
    const m = state.marks.at(-1)!;
    openNudge(m.id);
    expect(state.nudge).toMatchObject({id: m.id, t0: 100, poss: 'us', off: 0});
    expect(nudgeRange()).toEqual([-5, 5]);
    nudgeTo(9);
    expect(state.nudge!.off).toBe(5);
    expect(v.video.currentTime).toBe(105);
    // ← with the slider open steps it, not the video.
    expect(press('ArrowLeft')).toBe(true);
    expect(state.nudge!.off).toBe(4.9);
    stepNudge(-1.9);
    nudgePoss();
    expect(nudgeLabel()).toBe('H1 00:43 · +3.0 s');
    v.key('Enter');
    expect(state.nudge).toBeNull();
    expect(m).toMatchObject({t: 103, poss: 'opp'});
    // Cancel puts the video back and leaves it.
    openNudge(m.id);
    nudgeTo(-2);
    closeNudge(false);
    expect(m.t).toBe(103);
    expect(v.video.currentTime).toBe(103);
    // ⇆ again on the open one closes it.
    openNudge(m.id);
    openNudge(m.id);
    expect(state.nudge).toBeNull();
  });

  test('⇆ on an event Trace lists (advantage) moves the event', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us').at(100).key('a');
    const a = ev('advantage')[0];
    openNudge(a.id);
    nudgeTo(-1.5);
    closeNudge(true);
    expect(a.videoTime).toBe(98.5);
    openNudge('nope');
    expect(state.nudge).toBeNull();
  });

  test('P, E and l while live are the whistle; while dead they tag', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us').at(90).key('l');
    expect(deads()).toMatchObject([{reason: 'touch', to: 'opp'}]);
    expect(state.events).toEqual([]);
    v.at(95).key('l');
    expect(ev('lineout')).toHaveLength(1);
    expect(possNow()).toBeUndefined();
  });

  test('scan for the restart after a score, and its end', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('opp22', 'us').at(300).key('T');
    expect(canScan()).toBe(true);
    scanRestart();
    expect(state.scan).toEqual({rate: 1});
    // No camera: from 10 s after the try, playing.
    expect(v.video.currentTime).toBe(310);
    expect(v.video.paused).toBe(false);
    expect(videoOverlay()?.words).toEqual([{text: 'RESTART? · 1×'}]);
    // R while scanning: seen it, back 6 s.
    v.video.currentTime = 340;
    press('r');
    expect(state.scan).toBeNull();
    expect(v.video.currentTime).toBe(334);
    // Again, then something after the score: the scan ends by itself.
    v.at(320);
    scanRestart();
    v.video.currentTime = 330;
    v.click('ourHalf', 'opp');
    watchScan();
    expect(state.scan).toBeNull();
    // Not after a score: nothing.
    scanRestart();
    expect(state.scan).toBeNull();
    endScan(true);
  });

  test('scan after a kick at goal: made is a score, missed or unanswered is not', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us').at(100).key('P');
    v.at(130).key('g');
    const gk = ev('goalKick')[0];
    expect(gk.attrs?.kind).toBe('penalty');
    // Still to answer: round the penalty, not a score.
    expect(canScan()).toBe(false);
    v.view('review').open(gk.id).choose('out:missed');
    v.view('track').at(140);
    expect(canScan()).toBe(false);
    v.view('review').open(gk.id).choose('out:made');
    v.view('track').at(140);
    expect(canScan()).toBe(true);
    // A try's conversion still to answer leaves the try the last score.
    v.at(300).click('opp22', 'us').at(400).key('T').at(450).key('C').at(455);
    expect(canScan()).toBe(true);
  });

  test('the pad: a location then a side, held between, POSSESSION? over the picture', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(61);
    state.overlay = true;
    // Before kick-off is clicked, nothing is lit.
    const keys = padKeys('track');
    expect(labels(keys.slice(0, 10))).toEqual(['Red 22', 'Red half', 'Blue half', 'Blue 22', 'Ball live', 'Blue', 'Red', 'None', null, 'Advantage']);
    expect(keys.slice(0, 8).some(k => k?.on)).toBe(false);
    expect(labels(keys.slice(10))).toEqual(['‹ Prev', '−5 s', 'Play', '+5 s', 'Next ›']);
    v.video.play();
    keys[2]!.run!();
    // Paused for the other half (no host's video state here, so it won't play on after).
    expect(state.tracePick).toMatchObject({zone: 'oppHalf'});
    expect(v.video.paused).toBe(true);
    expect(videoOverlay()).toMatchObject({words: [{text: 'POSSESSION?'}]});
    padKeys('track')[5]!.run!();
    expect(state.tracePick).toBeNull();
    expect(state.marks.at(-1)).toMatchObject({kind: 'zone', value: 'oppHalf', poss: 'us'});
    v.at(70);
    // In play: a side keeps where, a location keeps whose.
    padKeys('track')[0]!.run!();
    expect(state.marks.at(-1)).toMatchObject({value: 'our22', poss: 'us'});
    padKeys('track')[6]!.run!();
    expect(state.marks.at(-1)).toMatchObject({value: 'our22', poss: 'opp'});
    // Ball dead: the bottom-right key is the clock, and a side first is the restart.
    padKeys('track')[4]!.run!();
    v.at(80);
    const dead = padKeys('track');
    expect(labels([dead[4], dead[7], dead[9]])).toEqual(['Clock running', 'Restart', 'Kick']);
    dead[5]!.run!();
    expect(state.marks.at(-1)).toMatchObject({kind: 'zone', value: 'our22', poss: 'us'});
    // Seen from the other end in H1: our end on the right.
    state.camera.attack = 'left';
    expect(labels(padKeys('track').slice(0, 4))).toEqual(['Blue 22', 'Blue half', 'Red half', 'Red 22']);
  });

  test('a side first with nothing held waits for the location: LOCATION?', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(61);
    padKeys('track')[7]!.run!();
    expect(videoOverlay()?.words).toEqual([{text: 'LOCATION?'}]);
    // A seek drops it.
    v.at(70);
    expect(videoOverlay()).toBeNull();
  });

  test('Trace\'s add buttons stay put, greyed when they mean nothing', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us');
    const own = addButtons('track');
    expect(own.map(b => b.id)).toEqual(['dead', 'clock', 'kick', 'restart', 'advantage', 'half']);
    expect(own.find(b => b.id === 'restart')!.disabled).toBe(true);
    expect(own.find(b => b.id === 'half')!.label).toBe('Half-time');
    // Tag's buttons less Trace's own Kick and Advantage.
    expect(tagButtons('track').filter(b => b.usage === 'kick')).toHaveLength(1);
    own.find(b => b.id === 'half')!.run!();
    expect(addButtons('track').find(b => b.id === 'half')).toMatchObject({on: true, disabled: true});
  });
});

describe('Tag', () => {
  test('its pad is open play at fixed keys; its names go over the video', async () => {
    const v = await simVeo(HALVES);
    v.view('tag');
    const keys = padKeys('tag');
    expect(keys[5]?.label).toBe('Tackle');
    expect(keys[0]?.label).toBe('Missed tackle');
    expect(keys[9]?.label).toBe('Pass');
    expect(keys[4]?.label).toBe('Kick');
    v.view('track').at(65).click('oppHalf', 'us');
    v.view('tag').at(100).key('t');
    expect(videoOverlay()?.words).toEqual([{text: 'Tackle Made', tone: 'opp'}]);
    toggleHideType('tackle');
    // Just the band (Position & possession is on), no name.
    expect(videoOverlay()).toEqual({y0: 320, y1: 600, colour: '#2F80ED'});
    // Tagged again on the tab: shown again.
    v.at(101).key('t');
    expect(state.hideTypes).toEqual([]);
    state.tagNames = false;
    expect(videoOverlay()?.words).toBeUndefined();
  });

  test('the big buttons on the card, the rest behind More… (or on the card beside a list)', async () => {
    await simVeo(HALVES);
    setView('tag');
    const big = inlineTags('tag'), more = popupTags('tag');
    expect(big.every(b => b.row !== 'minor')).toBe(true);
    expect(more.map(b => b.label)).toContain('Penalty');
    toggleListSide('tag');
    expect(listPlace('tag')).toBe('side');
    expect(popupTags('tag')).toEqual([]);
    expect(inlineTags('tag').length).toBe(big.length + more.length);
    toggleListSide('tag');
    expect(listPlace('tag')).toBe('below');
    // A discrete pass: beside or nowhere; out while the list has a window.
    expect(listPlace('check')).toBe('none');
    toggleListSide('check');
    expect(listPlace('check')).toBe('side');
    state.windowsOpen = {list: 1};
    expect(listPlace('check')).toBe('out');
    expect(listPlace('setup')).toBe('none');
    expect(inlineTags('check')).toEqual([]);
  });

  test('a suggestion is unconfirmed until taken, and says where it\'s asked', async () => {
    const v = await simVeo([...HALVES, {label: 'Lineout', seconds: 300}]);
    const lo = state.events.find(e => e.auto?.from === 'veo-lo-3000')!;
    expect(unconfirmed(lo)).toBe(true);
    expect(askedOn(lo)).toBe('confirm');
    v.accept(lo.id);
    expect(unconfirmed(lo)).toBe(false);
  });

  test('⇧→ goes to the next spell of live play', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us').at(100).key('d').at(130).click('oppHalf', 'us');
    v.view('tag').at(70);
    // No host to tell the video where it is: no jump without it.
    jumpItem('tag', 1);
    expect(v.video.currentTime).toBe(70);
  });
});

describe('the Add event pop-up', () => {
  test('pauses the video, and one tag closes it and plays on', async () => {
    const v = await simVeo(HALVES);
    v.view('check').at(100);
    v.video.play();
    openAdd();
    expect(state.addOpen).toBe(true);
    expect(v.video.paused).toBe(true);
    // The pad shows its buttons, Cancel where Esc is.
    expect(padKeys('check')[13]?.label).toBe('Cancel');
    v.key('t');
    expect(state.addOpen).toBe(false);
    expect(v.video.paused).toBe(false);
    // Esc closes it.
    openAdd();
    v.key('Escape');
    expect(state.addOpen).toBe(false);
    closeAdd();
  });
});

describe('discrete passes', () => {
  test('Details: the click placing the last thing to do finishes it, the video back to 0', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('ourHalf', 'us').at(75).key('k');
    const k = ev('kick')[0];
    v.view('review').open(k.id).choose('out:territorialGain');
    v.place(350, 700);
    expect(state.reviewId).toBe(k.id);
    v.at(80).place(320, 300);
    expect(passDone('review', 0)).toBe(true);
    expect(state.reviewId).toBeNull();
    expect(v.video.currentTime).toBe(0);
    expect(v.video.paused).toBe(true);
  });

  test('the pad offers the open item\'s choices, Esc and Enter top right', async () => {
    const v = await simVeo([...HALVES, {label: 'Lineout', seconds: 300}]);
    v.view('confirm');
    const lo = state.events.find(e => e.auto?.from === 'veo-lo-3000')!;
    openItem('confirm', lo, false);
    const keys = padKeys('confirm');
    // Thrown by as one toggle, Won by as one, then Not completed and the awards.
    expect(keys[0]).toMatchObject({id: 'toggle-throw', label: 'Thrown by ?'});
    expect(keys.slice(10).map(k => k?.id ?? null)).toEqual(['prevItem', 'playPause', 'nextItem', 'reject', 'accept']);
    keys[0]!.run!();
    expect(lo.attrs?.throw).toBe('us');
    expect(padKeys('confirm')[0]).toMatchObject({label: 'Thrown by Us', on: true});
    expect(decideKeys('confirm').map(k => k?.label)).toEqual(['Reject', 'Accept']);
  });

  test('a dead ball\'s why on the pad, paged past ten', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us').at(100).key('d');
    v.view('check');
    openItem('check', deads()[0], false);
    const keys = padKeys('check');
    expect(keys[9]).toMatchObject({id: 'more', hint: '1/2'});
    keys[9]!.run!();
    expect(padKeys('check')[9]).toMatchObject({id: 'more', hint: '2/2'});
  });

  test('Timing: u times the ruck, n none; Players: a number then Enter', async () => {
    const v = await simVeo(HALVES);
    v.view('track').at(65).click('oppHalf', 'us');
    v.view('tag').at(100).key('t').at(120).key('t').at(300).key('T');
    v.view('rucks');
    const [a, b] = ev('tackle');
    openItem('rucks', a, false);
    expect(rucksChoices().every(c => !c.disabled)).toBe(true);
    v.at(103.5).key('u');
    expect(a.dur).toBe(3.5);
    openItem('rucks', b, false);
    v.key('n');
    expect(b.attrs?.ruck).toBe('none');
    v.view('players');
    const tr = ev('try')[0];
    openItem('players', tr, false);
    v.key('1').key('0');
    expect(state.playerQuery).toBe('10');
    v.key('Backspace').key('2').key('Enter');
    expect(tr.players).toEqual([{num: 12}]);
  });

  test('following the video: the item it plays past opens, without its clip', async () => {
    const v = await simVeo([...HALVES, {label: 'Lineout', seconds: 300}, {label: 'Scrum', seconds: 420}]);
    v.view('confirm');
    followItem('confirm', 302, true);
    followItem('confirm', 303.5, true);
    expect(state.confirmId).toBe(state.events.find(e => e.auto?.from === 'veo-lo-3000')!.id);
    expect(state.clip).toBeNull();
    // A jump of over 2 s is a seek: nothing opens.
    followItem('confirm', 430, true);
    expect(state.confirmId).toBe(state.events.find(e => e.auto?.from === 'veo-lo-3000')!.id);
  });

  test('pins: the open item\'s place, and every located event a few seconds from its moment', async () => {
    const v = await simVeo([...HALVES, {label: 'Lineout', seconds: 300}]);
    v.view('confirm');
    const lo = state.events.find(e => e.auto?.from === 'veo-lo-3000')! as TagEvent;
    lo.pos = {x: 100, y: 200};
    openItem('confirm', lo, false);
    expect(videoPins()).toMatchObject([{id: lo.id, open: true, pos: {x: 100, y: 200}}]);
    state.confirmId = null;
    state.overlay = true;
    // With Position & possession on, for 4 s from its moment.
    v.at(304);
    expect(videoPins()).toMatchObject([{id: lo.id, open: false}]);
    v.at(308);
    expect(videoPins()).toEqual([]);
  });
});

describe('workflows and keys', () => {
  test('Simple shows fewer passes; leaving one shown no more goes to Tag', async () => {
    await simVeo(HALVES);
    setView('check');
    chooseWorkflow('simple');
    expect(passesShown()).toEqual(['setup', 'tag', 'review', 'players', 'stats']);
    expect(state.view).toBe('tag');
    chooseWorkflow('custom');
    expect(state.workflowOpen).toBe(true);
  });

  test('every pass lists keys that do something, and Tag\'s letters only in sight', async () => {
    await simVeo(HALVES);
    for(const view of Object.keys(PASS_DEFS) as (keyof typeof PASS_DEFS)[]){
      setView(view);
      const rows = liveRows(viewKeys(view));
      expect(rows.length, view).toBeGreaterThan(0);
    }
    setView('tag');
    const groups = Object.fromEntries(liveRows(viewKeys('tag')));
    expect(groups['Tag (any pass)'].map(r => r[1])).toContain('Tackle');
    expect(groups['Tag (any pass)'].map(r => r[1])).not.toContain('Penalty');
    // ? toggles the pane, z the overlay.
    expect(press('?')).toBe(true);
    expect(state.keysOpen).toBe(true);
    const on = state.overlay;
    press('z');
    expect(state.overlay).toBe(!on);
  });
});
