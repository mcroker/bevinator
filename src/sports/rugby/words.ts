/* Rugby's words in the shared screens (src/words.ts: what each is, and
   how {key:…} and {…} are filled in). */

import type { WordKey } from '../../sport-sdk/data';

export const WORDS: Record<WordKey, string> = {
  // Setup
  'setup.videoTip': 'Steps through the video: shows a view of halfway (near and far side), each 22 and the near touchline for you to click on, then asks which way we attack. Each click is a marker you can drag, or clear, later; open it again any time.',
  'setup.calibrationTodo': 'Setup video: halfway, a 22, the touchline',

  // Confirm
  'confirm.title': 'Pass 1 · set pieces and scores, from Veo or tagged: each one\'s put-in, winner and where, who scored; Veo\'s half start and end',
  'confirm.tip': 'Pass 1: every set piece and score, before anything else, whether Veo suggested it (dashed) or it was tagged. The box at the top is the open one; ‹ Prev / Next › (or {key:prevItem} {key:nextItem}) step through them, each playing from just before, and the one the video reaches opens by itself. A lineout or scrum: pick whose throw or feed it was and who won it, then Accept ({key:accept}); with where it was still to give, Accept asks for a click on the video (Later, or {key:reject}, leaves that for Details). A try: who scored it; a conversion: who kicked it and whether it went over. Reject ({key:reject}) drops one Veo suggested, for good. Veo\'s half start and end: Accept or Reject, and Set to video time if Veo has it late. A set piece\'s winner is who has the ball afterwards in Trace, until your next click. {key:playPause} plays and pauses.',
  'confirm.what': 'no set pieces or scores yet',
  'confirm.listTitle': 'Set pieces and scores',
  'confirm.empty': 'Lineouts, scrums, tries and conversions show here: Veo\'s once it has drawn its markers, and any tagged.',
  'confirm.click': 'On the video: where the set piece was',
  'confirm.halvesTip': 'Which half a moment is in says which way we attack, so whose every try, conversion and set piece is. Veo hasn\'t marked them all: find each missing one on the video (Go near jumps to roughly where it should be) and press Mark here at the kick-off or the final whistle. Veo\'s own are confirmed first.',

  // Trace
  'track.tip': 'Pass 2, at speed. Click where the ball is: a plain click for our ball, Shift+click for theirs, Ctrl+click for nobody\'s (a loose ball, a contest). That is the ball live: it starts the half if needed and restarts the clock. When the ball goes dead press {key:dead} (or Ball dead in the panel); while it\'s dead, {key:kick} (or Kick in the panel) marks a penalty kicked to touch or a shot at goal, so Tag plays it; {key:restart} (or Restart) is the restart kick after a conversion or penalty goal. {key:clock} stops and starts the clock (the whistle); Half start and Half-time are under them. {key:playPause} plays and pauses; {key:nextItem} jumps to Veo\'s next event (the scrum, lineout, try…), {key:prevItem} back to the one before. Veo\'s lineouts and scrums restart play by themselves; otherwise your next click does. The zone shades on the video: blue our ball, red theirs, yellow nobody\'s or clock stopped, grey dead. {key:back5} {key:on5} skip 5 s.',
  'track.deadTitle': 'The ball is dead (on a dead ball: restart where it was). Click the ball (or Veo\'s lineout / scrum) to restart.',
  'track.kickTitle': 'A kick: from hand while the ball is live (as in Tag); while it\'s dead, a penalty to touch or a shot at goal, which Tag plays.',
  'track.restartTitle': 'The restart kick (after a conversion or penalty goal, a drop-out). Ball live; click whose after.',
  'track.advantageTitle': 'The referee is playing advantage: to the side with the ball (as in Tag)',
  'scan.padTitle': 'Play on fast to find the restart (past the conversion after a try)',
  'scan.buttonTitle': 'After a score: play on fast to find the restart (past Veo\'s conversion after a try)',
  'scan.fromCentre': ', from where the camera is back at halfway',
  'scan.fromConversion': ', from after the conversion',

  // Check
  'check.title': 'Pass 3 · what Trace gave: why each dead ball, turnovers, 22m entries, knock-ons',
  'check.tip': 'Pass 3, after Trace: what it gave, one at a time. A dead ball: why it went dead. What fits how play restarted, and by whom, comes first (the likeliest lit), then every other reason; 1–9 pick in that order, or Tag\'s letter for the same thing ({whyKeys}); {key:accept} takes the guess, lit; {key:reject} leaves it for now. A turnover, 22m entry or knock-on Live Tag worked out from Trace\'s clicks: answer what\'s marked needed, then Accept ({key:accept}) or Reject ({key:reject}). Each plays from just before and stops; Accept goes on to the next still to do.',
  'check.empty': 'Nothing from Trace yet: its dead balls, and the turnovers and 22m entries worked out from its clicks, show here.',
  'check.click': 'On the video, after Locate: where the penalty or free kick was given',

  // Tag
  // Quick mode's prompt after a kick from hand (tagging.ts startPrompt).
  'tag.askOutcome': 'Optional — only tag this if the kick led to a positive attacking outcome:',
  'tag.taggedTip': 'Tap a row to play from it. Dashed rows still want something, however they were tagged: a suggestion Live Tag worked out (✓ takes it), or a question such as whose penalty it was. Each says which pass will ask it. ⇆ moves a suggestion\'s time; once moved, it stays put when Track changes.',

  // Details (the web's Review)
  'review.tip': 'One event at a time. The card at the top is the open event, with everything about it; what it still needs is marked, and against a video where it was (a penalty, a kick, a goal kick, a restart, a set piece): click it on the video while it\'s open, as its Where row says. Answering the last of it saves it and opens the next to review. ‹ Prev and Next › (or {key:prevItem} {key:nextItem}, {key:up} {key:down}) step through the list (as the list\'s filter has them; Only to do, just those), 1–9 pick the outcome. Under it is every event in match order, with Track\'s changes between them: tap one to open it. Against a video, opening an event plays it from just before, and with Follow video on, the event the video reaches opens as it plays, jumping over the dead-ball spans marked in Track.',
  'review.suggestTitle': 'Work out lineout, scrum and kick outcomes, penalty options and turnovers from Track\'s possession',

  // Timing: what follows a timed type (its `timed.name`, a ruck) on each one
  'timing.title': 'Pass 6 · ruck speed: {key:ballOut} when the ball comes out',
  'timing.tip': 'A ruck may follow any tackle, so each tackle made plays from a second before it to 8 s after, then pauses. Press {key:ballOut} when the ball comes out of the ruck, or {key:noRuck} if there was no ruck; the next tackle follows. Shift+{key:ballOut} first if the ruck formed well after the tackle. {key:playPause} plays on, {key:back5} {key:on5} skip 5 s, ‹ Prev / Next › ({key:prevItem} {key:nextItem}) the previous / next still to time.',
  'timing.what': 'ruck speed',
  'timing.noun': 'tackle',
  'timing.listTitle': 'Tackles',
  'timing.empty': 'No tackles tagged against the video yet.',
  'timing.row': 'Ruck',
  'timing.ballOut': 'Ball out',
  'timing.ballOutTitle': 'The ball comes out of the ruck',
  'timing.ballOutKeys': 'Ball out (⇧: the ruck formed, if later than the tackle)',
  'timing.formed': 'Ruck formed',
  'timing.formedTitle': 'The ruck formed, if well after the tackle (before Ball out)',
  'timing.none': 'No ruck',
  'timing.noneTitle': 'No ruck after this tackle',
  'timing.accept': 'Accept: on to the next tackle still to time',
  'timing.pick': 'Pick a tackle from the list.',
  'timing.formedSaid': 'Ruck formed. {key:ballOut} when the ball is out.',
  'timing.timedSaid': 'Ruck: {secs} s',
  'timing.noneSaid': 'No ruck',
  'timing.startedSaid': 'Ruck started ({whose} ball). {key:ruck} again when the ball is out.',

  // Reports (report/common.ts)
  'report.territory': 'Territory (their half)',
  'report.territoryAbout': 'time in their half',
  'report.territoryDefine': 'Ball-in-play time in their half, whoever had the ball, from Trace; the bar splits it by zone.',
  'report.entriesTracked': '22m Entries (tracked)',
  'report.entriesTrackedSub': 'ours / theirs, from the ball\'s position',
  'report.entriesTrackedDefine': 'Times each side took the ball into the other\'s 22, from where Trace had the ball.',

  // Maps
  'maps.tip': 'Draw try origination and any other pitch map by hand, after the match. Maps save inside the match file and go into the deck two to a slide.',
};
