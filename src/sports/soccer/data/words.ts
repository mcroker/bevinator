/* Football's words in the shared screens (src/words.ts: what each is, and
   how {key:…} and {…} are filled in). */

import type { WordKey } from '../../../sport-sdk/data';

export const WORDS: Record<WordKey, string> = {
  // Setup
  'setup.videoTip': 'Steps through the video: shows a view of halfway (near and far side), each penalty area\'s edge and the near touchline for you to click on, then asks which way we attack. Each click is a marker you can drag, or clear, later; open it again any time.',
  'setup.calibrationTodo': 'Setup video: halfway, a penalty area, the touchline',

  // Confirm
  'confirm.title': 'Pass 1 · goals and restarts, from Veo or tagged: who scored, who took each; Veo\'s periods',
  'confirm.tip': 'Pass 1: every goal, corner, throw-in, goal kick, free kick and penalty kick, before anything else, whether Veo suggested it (dashed) or it was tagged. The box at the top is the open one; ‹ Prev / Next › (or {key:prevItem} {key:nextItem}) step through them, each playing from just before, and the one the video reaches opens by itself. Pick who scored or who took it, then Accept ({key:accept}); Accept all takes every suggestion as suggested. Reject ({key:reject}) drops one Veo suggested, for good. Veo\'s period starts and ends: Accept or Reject, and Set to video time if Veo has one late. {key:playPause} plays and pauses.',
  'confirm.what': 'no goals or restarts yet',
  'confirm.listTitle': 'Goals and restarts',
  'confirm.empty': 'Goals, corners, throw-ins, goal kicks, free kicks and penalty kicks show here: Veo\'s once it has drawn its markers, and any tagged.',
  'confirm.click': 'On the video: where it was',
  'confirm.halvesTip': 'Which period a moment is in says which way we attack, so whose every goal and corner is. Veo hasn\'t marked them all: find each missing one on the video (Go near jumps to roughly where it should be) and press Mark here at the kick-off or the final whistle. Veo\'s own are confirmed first.',

  // Trace
  'track.tip': 'Pass 2, at speed. Click where the ball is: a plain click for our ball, Shift+click for theirs, Ctrl+click for nobody\'s (a loose ball). That is the ball live: it starts the period if needed and restarts the clock. When the ball goes dead press {key:dead} (or Ball dead), or say why as it happens: {key:throwIn} out for a throw-in, {key:corner} a corner, {key:goalKick} a goal kick, {key:foul} a foul, {key:offside} offside. {key:restart} (or Restart) is the kick-off after a goal. {key:clock} stops and starts the clock; the period\'s whistles are with them. {key:playPause} plays and pauses; {key:nextItem} jumps to Veo\'s next event, {key:prevItem} back. The third shades on the video: blue our ball, red theirs, yellow nobody\'s, white dead. {key:back5} {key:on5} skip 5 s.',
  'track.deadTitle': 'The ball is dead (on a dead ball: restart where it was). Click the ball to restart.',
  'track.kickTitle': 'A kick while the ball is dead',
  'track.restartTitle': 'The kick-off after a goal: ball live; click whose after.',
  'track.advantageTitle': 'The referee is playing advantage: to the side with the ball (as in Tag)',
  'scan.padTitle': 'Play on fast to find the kick-off after the goal',
  'scan.buttonTitle': 'After a goal: play on fast to find the kick-off',
  'scan.fromCentre': ', from where the camera is back at halfway',
  'scan.fromConversion': '',

  // Check (not in football's workflows yet)
  'check.title': 'Pass 3 · why each dead ball',
  'check.tip': 'Pass 3, after Trace: each dead ball, one at a time: why it went dead. What fits how play restarted comes first (the likeliest lit), then every other reason; 1–9 pick in that order, or Tag\'s letter for the same thing ({whyKeys}); {key:accept} takes the guess, lit; {key:reject} leaves it for now.',
  'check.empty': 'Nothing from Trace yet: its dead balls show here.',
  'check.click': 'On the video, after Locate: where the free kick was given',

  // Tag
  'tag.askOutcome': 'Optional — what came of it:',
  'tag.taggedTip': 'Tap a row to play from it. Dashed rows still want something, however they were tagged: a suggestion (✓ takes it), or a question such as who took a throw-in. Each says which pass will ask it. ⇆ moves a suggestion\'s time.',

  // Details (the web's Review)
  'review.tip': 'One event at a time. The card at the top is the open event, with everything about it; what it still needs is marked, and against a video where it was (a shot, a free kick): click it on the video while it\'s open, as its Where row says. ‹ Prev and Next › (or {key:prevItem} {key:nextItem}, {key:up} {key:down}) step through the list, 1–9 pick the outcome. Under it is every event in match order, with Trace\'s changes between them: tap one to open it. Against a video, opening an event plays it from just before.',
  'review.suggestTitle': 'Work out suggestions from Trace\'s possession',

  // Timing (not in football's workflows)
  'timing.title': 'Timing',
  'timing.tip': 'Times what follows each timed event: {key:ballOut} when it ends, {key:noneAfter} if nothing followed.',
  'timing.what': 'timing',
  'timing.noun': 'event',
  'timing.listTitle': 'Timed events',
  'timing.empty': 'Nothing to time.',
  'timing.row': 'Time',
  'timing.ballOut': 'End',
  'timing.ballOutTitle': 'It ends here',
  'timing.ballOutKeys': 'End (⇧: it started, if later)',
  'timing.formed': 'Started',
  'timing.formedTitle': 'It started, if well after the event',
  'timing.none': 'None',
  'timing.noneTitle': 'Nothing followed',
  'timing.accept': 'Accept: on to the next still to time',
  'timing.pick': 'Pick one from the list.',
  'timing.formedSaid': 'Started. {key:ballOut} when it ends.',
  'timing.timedSaid': '{secs} s',
  'timing.noneSaid': 'None',

  // Reports (report/common.ts)
  'report.territory': 'Territory (final third)',
  'report.territoryAbout': 'time in their third',
  'report.territoryDefine': 'Ball-in-play time in the final third, whoever had the ball, from Trace; the bar splits it by third.',
  'report.entriesTracked': 'Final-third Entries (tracked)',
  'report.entriesTrackedSub': 'ours / theirs, from the ball\'s position',
  'report.entriesTrackedDefine': 'Times each side took the ball into the other\'s third, from where Trace had the ball.',

  // Maps
  'maps.tip': 'Draw goals, chances and any other pitch map by hand, after the match. Maps save inside the match file and go into the deck two to a slide.',
};
