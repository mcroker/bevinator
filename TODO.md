# TODO

## Needs doing

- [ ] **Check in Veo: Live / Queue start from the first span** (10 Oct 2026). On load the video sits at 0, before H1's kick-off, and Tag's Live played on through the gap (only Game moved out of gaps). The playlist now moves playback that starts in a gap without a seek (load, a change of pass or filter) to the next span, once (`fresh` in `ext/playlist.ts`). Typechecked only.
- [ ] **Check in Veo: lineout play-on and Us / Oppo** (10 Oct 2026). Lineouts play 3 s longer (`playOn` in the catalogue, `tailFor`); lineout and scrum outcomes read Us / Oppo (keys still `won` / `lost`), as do the set-piece box's "Won by" chips. Typechecked only.
- [x] **Lineout "Lost to" on their throw.** Now "Turnover reason", on lineouts and scrums, asked only when the ball changed hands (our put-in to Oppo, theirs to Us): `turnoverReason`, `if: {turnover: 'yes'}`. Lineout zone only on our throw. Set pieces' put-in and winner are `putIn` / `winner` in the catalogue. Checked with a script over every throw / outcome; not yet in the browser.
- [ ] **Check: Review's list without position marks** (10 Oct 2026). `LogList` takes `hide` (row kinds left out, against each row's `kind`); Review hides `zone` (`REVIEW_HIDE`), so restarts ("Ball live · Our 22 · our ball") go too. Typechecked only.
- [ ] **Check: Accept and move to next** (10 Oct 2026). Review's ✓ Accept and Next to review are one button in the card's nav (`reviewAcceptNext`, Enter), filled amber when there's a suggestion; Enter now also moves on when there isn't one. Typechecked; the button renders in the harness, the click-through isn't checked (the harness's test tags all landed at 00:00).
- [ ] **Lineout %** is Us ÷ (Us + Oppo on our throw): steals count for us, their throw kept counts nowhere. Decide whether it should be our throw only, with steals apart.
- [x] **Escape event text in the event log.** `e.time`, the label and `e.id` are escaped in `render()`, and loaded events go through `src/sanitize.ts`. Done with shared matches, 4 Oct 2026.

## Hosted on Firebase, every match saved (10 Oct 2026)

Offline working is no longer needed. The web build moves to Firebase Hosting and every match saves to Firestore, behind Google sign-in and the club's `members/{email}` list (personal Google accounts; any member sees every match). The local autosave stays as a fallback. Veo can't gate access: the club's recordings are public, so anyone with a slug gets Veo's ids.

- [x] **Step 1: sign-in and members.** `sync/account.ts` (Google sign-in, the members check), `ui/SignIn.tsx` (the gate and the account chip), and `firestore.rules` (members only; admins keep `members`). Anonymous sign-in is gone from the code. The sign-in screen renders in the dev server; the rules compile in a dry run. Not yet signed in end to end: Google sign-in to enable, rules to deploy, first admin to add.
- [x] Step 1 checked end to end: rules deployed, first admin added, signed in on localhost.
- [x] **Step 2, web:** `ui/Matches.tsx`. The club's matches are the home screen (`Home`, `watchMatches`); in a match, `MatchBar` (saved status, Copy link, ‹ Matches) replaces Share / Join. Host commands in `app.ts`: `newMatch`, `uploadLocal` (the old autosave), `uploadCurrent` (a match file opened on the list), `leaveMatch` (unarms the autosave so it keeps the match left). The autosave carries `matchId`, so a copy of a club match isn't offered for upload. Matches get `createdBy` and `updatedAt` (at most a write a minute, `touch`). Checked: the list loads through the rules and offers the old local match for upload. A second window (New window) follows the match both ways, and now shows `#m=` in its address too. **Not yet clicked through:** Upload to club, Open match file, opening a match from the list, ‹ Matches, reload on `#m=`.
- [x] **Step 3 (10 Oct 2026):** live at https://livetag-4fe27.web.app (`firebase.json` hosting → `dist/`, HTML no-cache; `npm run deploy`). The browser API key now takes only the two hosting domains, `app.veo.co` and localhost (its 27 API targets kept). Anonymous sign-in is off. Checked: the live site shows the sign-in screen; localhost still signs in and lists matches after the key change. Not yet signed in on the live site.
- [ ] **Step 4, extension (built, not yet tried in Veo):** the background worker gets a Google ID token with `chrome.identity.launchWebAuthFlow` (the Firebase web client, implicit `id_token` flow with a nonce, silent with the last account as `login_hint`, interactive from the panel's Sign in). The Veo tab signs in with it (`signInWithIdToken`) and keeps the login in memory (`memoryAuth`), never in Veo's storage. Signed in and on the list, each recording is saved to `veo-<slug>` (`saveToClub`): a local copy of that match joins, anything else goes up with it. `ClubBar` in Setup replaces Share live; `state.account` (session) shows the Veo tab's sign-in in detached windows. The old `ShareBar`, Share live and `sharedMatchExists` are gone.
  - Needs: the extension's redirect `https://<id>.chromiumapp.org/` on the web OAuth client in Google Cloud.
  - Kept the unpacked, path-based id for now so no local saves are lost. Later: once the matches are in the club, fix the id with a manifest `key` (one redirect for every coach); calibration and H1 attack (per device, `chrome.storage.local`) would be lost then unless moved to the match doc.
  - The harness has no sign-in: its Setup shows "Signing in…".
  - Checked in Veo (10 Oct): interactive sign-in after adding the redirect; the first upload (102 events, 202 marks, 2 maps); silent sign-in on reload (needed `abortOnLoadForNonInteractive: false`).
  - Fixed: Firestore's cache is in memory in the extension (`memoryLocalCache`), not shared in Veo's IndexedDB, where one stale Veo tab held the network for all and stranded the others' writes. The old cache database is deleted on load.
  - Fixed: the suggestion rules compared `auto` as JSON text, and the sanitiser rebuilds its keys in another order, so every synced suggestion looked changed and was rewritten for ever (endless "Saving…"; with the memory cache, a frozen tab). Now `same()` in `infer.ts` ignores key order, and `autoSuggest` pauses if the rules change things more than 20 times a second, logging what the last run changed (`suggestLog`).
  - Fixed: on joining, the memory cache's first snapshots hold only this tab's pending writes, so the rules remade the match from a fraction of it, each write setting off the next without a break (frozen tab). The rules and `rehalveEvents` now wait for `matchLoaded()` (every part of the match from the server).
  - Checked in Veo after these: a fresh open settles on "Saved · live" with no writes at all.
  - **Lost on the way, 10 Oct:** the 53 suggestions made from Veo's markers on `veo-20261004-tw-ac-vs-hh-ac-26-v670fa54` (19 lineouts, 4 scrums, 13 tries, 13 conversions, 4 knock-ons). My test tabs were in the background, Veo never drew its markers there, and the rules took that as the markers gone and removed them for everyone. The 5 tagged events, 202 marks and 2 maps are intact. Fixed: with no Veo markers read, `makeEvents` keeps the suggestions from the `veo` and `knockOn` rules. The removed ones come back (same ids) the next time a Veo tab with its markers drawn runs the rules; anything chosen on them before accepting (a lineout's throw or winner) is gone. Checked: they came back at 20:11 UTC, made by a Veo tab with its 64 markers read (102 events again: 5 tagged, 19 lineouts, 4 scrums, 13 tries, 13 conversions, 4 knock-ons, 21 entries, 23 turnovers).
  - [x] Rules that read Veo's markers: the Veo tab runs no rules until it has read them (`veoSettled`), or a minute has passed for a recording without any (was 6 s). Built, not yet seen in Veo.
- [x] **Calibration and H1 attack on the match** (`state.camera`, `CameraSetup`, `pushCamera`, rules allow `camera`; deployed 10 Oct): shared with everyone on the recording, and safe from an extension id change. `video-place.ts` moves an older build's `livetag-cal:` / `livetag-attack:` onto the match. Built, not yet seen in Veo.
- [x] **Every saved recording to the club, once** (`uploadSaves` in `content.ts`, `uploadSaved` in `sync.ts`): each `livetag:<slug>` save creates its club match, or adds what it lacks (its camera; and, unless it was a copy, events, marks and maps by id, never overwriting). The recording on show is left to `saveToClub`. Marked `livetag-uploaded:<slug>`. Built, not yet run.
- [x] **Fixed extension id** (10 Oct; key in `manifest.json`, built). Checked: reloaded under the new id, silent sign-in works, and the 27 Sep u14blue recording opened from the club ("Saved · live") with its calibration ✓ and H1 attack, which the new id's empty storage couldn't have had. The 4 Oct U15 match (`veo-20261004-match-4-oct-2026-v50e8863`) has no calibration on the club: either never calibrated, or the upload hadn't reached it before the switch. Key generated: `extension-key.pem` (gitignored; keep it), id `gghknablagiagplbnbjbmhfinebnonca`. To do, in order: (1) the user runs the upload under the current id (open a recording signed in, then another); (2) check Firestore has them; (3) put the public key in `manifest.json` as `key`; (4) the user adds `https://gghknablagiagplbnbjbmhfinebnonca.chromiumapp.org/` to the web OAuth client, removes the unpacked extension and loads `dist-ext/` again. Then other coaches load the same build and share the id.
- [x] Step 5: CLAUDE.md updated (hosted, the club's matches, sign-in, the extension's memory-only login and cache, rules waiting for the match and Veo's markers, `same()`).
- [x] Penalty label: an answered whistle reads "Ball dead · penalty" (`markLabel`), not "Penalty" beside the penalty event. Web app redeployed 10 Oct.
- [ ] Decide: delete the stray test match `4c1ojurI1EkW7tM1AgUr` (4 Oct, 11 events).

## One component for adding (10 Oct 2026)

- [x] **`AddPad`** (`ext/ui/AddPad.tsx`, from `addButtons` in `passes.ts`): Track's, Tag's and Rucks' add buttons in one component. Track's buttons are off the video and in the panel, with Half start / Half end merged in (the old Ball live / Clock toggles and Half start / Half end row are gone). The Our / Their kick-off buttons are gone too: Half start or the half's first click does the same. Older files' kick-off marks still read. Half start and Half-time / Full-time are one button (`halfButton`), Half start until the half has started. Checked in the harness: Track's buttons grey out and light up with play, a kick-off, ball dead and half-time mark as before; Tag's 18 buttons tag; Rucks' No ruck times the open tackle.
- [ ] In Veo: no buttons left over the video on Track (Locate's prompt still there); the panel's buttons at 440px and detached.
- [ ] **Review one event at a time** (10 Oct 2026): the open event's card at the top with ‹ Prev / Next ›, over Track's list (`LogList`, moved to `ui/`, its CSS to `styles.css`). Seen in the harness: the card, Prev / Next, Next to review, answering (1 key) moving on, a tap in the list opening; Queue playing from 3 s before and pausing just after, answering playing the next; Follow video opening each event as it plays, complete ones too; Time layout and drag-to-scrub on Review's list (the click ending the drag doesn't open a row). The web build's Review (WebApp mounted in the harness page, signed out): the card and list styled, no Play clip without a video, Follow / Suggest hidden as before. ▶ Play clip on the card (replacing Replay, which only sought) plays from 3 s before to just after, then pauses, under All too: seen in the harness. Still to see in Veo itself, with a real video. Events within the 3 s lead of each other make Follow video land on the last of them.
- [ ] Maybe: a Follow up button on Review (`addButtons('review')`), to mark a moment while reviewing.

## Event config in the catalogue (10 Oct 2026)

- [x] **Tag's grid from the catalogue** (`ptag` on each type): checked in the harness that all 18 buttons give the same events as the old switch, on our ball and theirs. Not yet clicked in Veo.
- [x] **Which pass takes which type** (catalogue `locate`, `timed`, `players`, with a `when` matched by `meets`): checked in the harness that Locate's steps and Rucks' list agree with the old rules for every type, outcome, side and open question (354 cases). Setup's player choices now come in the catalogue's order. Not yet run through in Veo.
- [x] **Details' roles** (10 Oct 2026): `role: 'side'` (side / by) and `role: 'putIn'` (throw / feed) on details, `whose` on types (`eventSide`), `required` for Review's open questions. Tag's sides, the set-piece box's words and the suggestions read them. Checked in the harness: `eventSide` and open questions agree with the old code over 708 cases, except a flag carrying a stray side (which the sanitiser never lets through). The set-piece box over the video not yet seen with its new words.
- [ ] Left as code on purpose: stats and per-player counts (by key), the goal kicks made after tries and penalty shots, `setPieceGuess` and the other guessers, the maps' drawing. A per-detail "ask in Tag" box wasn't built: Tag asks only a set piece's put-in and winner, set by the button's `confirm: 'setPiece'`.

## Suggestions: one set of rules (10 Oct 2026)

- [x] **Rule registry** (`FILL` / `MAKE` in `infer.ts`): every suggestion names its rule (`auto.rule`); fill suggestions now follow Track like app-made events (updated when Track is corrected, removed when their evidence goes); a suggestion rejected on your own event stays rejected (`no-<rule>-<id>` in `state.dismissed`; before, the next run suggested it again); Review's dashed chips and ✓ Accept say why. Checked in Node against the old rules: 300 random matches, 0 differences; following, removal and rejection checked there too. Not yet seen in Veo, nor the tooltips in Review.
- [x] **Goal kicks made by a rule** (`REAL` in `infer.ts`): real events, not suggestions, under `auto-gk-<source>`, made with the suggestions (no longer inside `locateList()`, nor in undo); one removed stays removed (before, it came back). `madeByApp` is now "has a suggestion, a link, or a Track mark". Checked in Node: the same goal kicks as before over 300 random matches. The harness now runs the rules as the Veo tab does. Goal kicks made before this build keep their random ids (found by `link`, so not made twice).
- [x] **Guessers with reasons** (`Why<T>`: `stoppageGuess`, `restartingTeam`, `setPieceGuess().why`): same values as before (77,667 cases in Node). The boxes over the video show them: the why box's lit guess, the set-piece box (its detail, and the panel's confirm row as a tooltip), a suggestion's rule.
- [x] **One wording for suggestions:** Veo's markers ask "Suggested: Lineout · H1 12:34", Veo's marker; ✓ says what it accepts and why in Track's and Tag's lists. Not yet seen over the video in Veo.

 and React (5 Oct 2026)

Built: state in match / session / window tiers, `changed()` as the one change signal, ops between windows (`src/session/`), the UI in React (web app and extension panel), and the extension's panel detachable into its own window.

Checked in the browser (dev server):
- Web: two windows stay in step (tags, team names, stats, undo from either window); closing the host hands over to the other window, which keeps the autosave; a reload keeps the autosave.
- Extension panel via `/harness.html` (fake video): the panel renders and works at 440px and full width; a follower window drives the host's video (play, keys), switches the pass for both, marks Track changes by key, steps and saves the ⇆ slider, and answers the "Ball dead: why?" question the host asked.

Still to check:
- [ ] Web build from `file://` with two windows: BroadcastChannel and Web Locks may not work there; the storage-event transport and the host-by-timeout fallback should take over. Also check a lone window still offers to resume.
- [ ] Extension in Veo (reload it at chrome://extensions first): the docked panel as before; Detach opens the window and Veo goes full width; Dock / closing the window brings the panel back; clicks on the video for Track and Locate while the pass is chosen in the window; the question box and keys in either window; Review following the video in the window; Veo's markers (Accept / Reject) from the window; navigating to another recording with the window open (it shows "Lost the Veo tab", Reconnect).
- [ ] A shared match with a second window open: one Firestore write per tag (from the host only), and the window following Firestore's changes.
- [ ] Map placing on the video and the map bar's buttons (calibrate, attack, lines) now go through the video state.
- [ ] **One half start, not two** (10 Oct 2026, typechecked only): with a Track half start and Veo's both in a half, Track's list shows one (`twinStarts` in `track.ts`). Check in Veo: click the ball just before Veo's Half start, and before the markers load; rejecting Veo's brings Track's back.
- [ ] **Video layers on every view** (10 Oct 2026, seen in the harness, not in Veo): "Show overlay" (Z) and "Show lines" (V) in a strip under the time bar on every pass, and in the keys pane. The overlay is now one setting for every pass (it was always on in Track, a tick box in Tag, off elsewhere). Check in Veo that the band doesn't get in the way of placing in Locate, and that V draws the lines with the video paused.
- [ ] **One video overlay strip** (10 Oct 2026, typechecked; the Tackle chip seen in the harness, then the harness broke on the in-progress keys refactor): `VideoOverlay` in `Cards.tsx` has Position & possession (Z), Event names, Lines (V), and a chip per type tagged against the video that hides its names (`state.hideTypes`, session). Event names now show on every pass, not only Tag. Check in Veo: hiding a type stops its names over the video, Track and Review show names, and a detached window's chips follow the tab.
- [ ] **Calibration with halfway's angle** (10 Oct 2026, built, not seen in Veo): lines were drawn askew, as if Veo's field were turned from the painted pitch, and calibration only used each click's position along Veo's axis. Now it's halfway near side, halfway far side, then a 22 (`halfwayFrom` in `projection.ts`). Recalibrate the skewed match and check halfway, the 22s and the 15s sit on the painted lines at both sides of the pitch. If they're still askew, the cause is elsewhere (camera direction frame offset, or Veo's touchlines not on the painted ones on that pitch).
- [ ] Calibration banners on the video (10 Oct 2026, built, not seen in Veo): "Click on half-way" then "Click on either 22m" top left while calibrating; on Track (and Locate) uncalibrated, a red "Video Calibration Required" with a Calibrate button, gone once calibrated. Check it doesn't clash with Track's buttons top right on a narrow player.
- [ ] **Calibration targets** (10 Oct 2026, built, not seen in Veo): each calibration click gets a numbered target on the video (a quartered black-and-white circle with a cross hair, as on engineering drawings, `drawCalMarks` in `video-place.ts`), kept on the ground so it stays on the spot as the camera pans. They stay with the lines after calibrating, and go when the lines are turned off or calibration is cancelled. Check they sit where clicked and follow a seek.
- [ ] Veo's Half start / Half end in Track now have ✓ / ✕ like its other markers (10 Oct 2026). Check in Veo: rejecting a stray half start takes it out of the halves (events re-halved, the H1/H2 label beside the time), the box over the video asks about them, and Accept all takes them. Also: a half start now puts the ball live (no BALL DEAD after it), and Pass 2's live spans start there.
- [ ] **One video control** (10 Oct 2026, seen in the harness, not in Veo): ‹ −5 / play / +5 › and speed on every pass, with All · Game · Live · Queue and their lengths, per pass (`state.play`), replacing Track's Game time only, Tag's Live time only, Review's Play the queue and Skip dead ball. Its ⧉ opens it in its own window. Checked in the harness: rendering, the filter syncing across windows, ‹ › on Track, and Queue on Track jumping from one Veo marker's window to the next (run by hand through the module; the harness's own playback stalls in a background tab, where timer ticks over 2 s count as seeks). Check in Veo: Track Game skips half-time; Tag Live jumps stoppages and holds for a question; Review Queue pauses after each event and answering plays the next; Locate / Rucks / Players Queue stop after each one; Live on Review replaces Skip dead ball; the ⧉ window opens at 480×190, the panel shows "in its own window", and closing it brings the control back.
- [ ] The resume prompt race: a reload can briefly start as a follower of the closing page (Web Lock). Saving waits for a sync (`wasSynced`), but watch for a lost autosave.

One key list, the same video keys everywhere (10 Oct 2026). Every shortcut is in `KEY` (`src/keys.ts`); no letter means two things. Track's clock is W (was C), Rucks' ball out is U (was R), the M mute key and Review's N are gone, and Track's P is gone (Space plays). Space, ← → (5 s) and Shift+← → (the pass's previous / next thing) work on every pass, Review too. Seen in `/harness.html`: Track's Shift+← → over the fake Veo markers, Space and ← → in Track and Review, and the keys pane on Track, Tag, Review, Rucks and Players. Still to check:
- [ ] In Veo: Track's Shift+← → over real markers (with their delays); Tag's Shift+← → over tagged events and dead balls asking why; Review's Shift+← → / ↑ ↓ with and without Only to review; Locate, Rucks and Players stepping to the previous / next still to do (with one open, and with none open).
- [ ] Veo's own Space / arrow shortcuts don't also fire in Review (the content script now takes them there).
- [ ] **Advantage** (10 Oct 2026; Shift+A and the button seen; now lower-case a, maul Shift+A in the harness, in Tag and in Track's list): Track's a (and Advantage on the video while the ball is live) marks it with no side; over the video it shows as "Advantage", and Track's dead-ball kicks as "Kick" (not seen yet: the harness has no video). Tag's `advantage` event marks where the referee starts playing advantage, to the side with the ball (changed in Review). Not yet: when it ended (over / came back), stats on it, or using it for "Already tagged (advantage played)" in the why box and for `setPieceGuess`'s advantage rule. Track's ⇆ on an advantage row (slider, Save, Cancel, undo) is untested.
- [ ] **One video controller** (proposed, waiting on a decision): play, pause, ±5 s and previous / next event in one module, with the time slots each pass plays (game, live, events, events needing action) as a setting, one segment player in place of `playlist.ts` and Review's own queue / dead-ball skip, and one play bar on every pass.

Keys pane and key tables (10 Oct 2026). Typechecked and built, not yet seen in a browser (the test browser was disconnected). Check in `/harness.html`, then in Veo:
- [ ] Keys ⌨ and ? open / close the pane on every pass, docked and detached; it floats top right, scrolls, and fits the 440px panel.
- [ ] Every key still does what it did: Track (Space / P / D / C / K / R, Enter / Esc on a Veo marker, the ⇆ slider's arrows with and without Shift, Enter / Esc), Tag (letters, the why box's keys and 1–6, Enter / Esc), Locate Esc, Rucks R / ⇧R / N, Players digits / Backspace / Enter / Esc, Review ← → ↑ ↓ / N / 1–9 / Enter.
- [ ] The pane shows only what applies now and changes with it: a question's keys while it's up, the ⇆ slider's while open, Veo's Accept / Reject on a marker, Review's 1–9 as the open event's outcomes, Tag's letters only once possession is tracked.
- [ ] ⧉ opens the keys window (from the docked and the detached panel; `/harness.html?follower&keys`): it follows the pass as it changes in the other windows, the docked panel stays put, and pass keys typed in it work.

Later:
- [ ] More window kinds on the same plumbing: a big Review list window, a Stats / maps window. (The timeline window is built: see below.)

Timeline window (5 Oct 2026). Checked in `/harness.html?follower&timeline` with injected data: rows, Track's lanes and dead spans, Veo markers, zoom presets, following at a third of the way in while playing, a tick click seeking 3 s before, a double click opening Review in the other window. Still to check:
- [ ] In Veo (reload the extension first): Timeline ⧉ from the docked panel and from a detached panel opens it along the bottom of the screen; the docked panel doesn't step aside for it; closing it leaves the panel be.
- [ ] Drag, Shift + wheel / sideways swipe pans and turns Follow off; Ctrl / ⌘ + wheel and a pinch zoom about the pointer. Not tried with a real mouse (the test browser's clicks went to another tab).
- [ ] Pass keys with the focus in the timeline window (Space, ← →).
- [ ] A long match (90 min, a few hundred tags) stays smooth at Match zoom and while following at 1 min.
- [ ] Stack halves (10 Oct 2026, typechecked and built, not yet run in a browser): H2 under H1, lined up at kick-off, panning and zooming together; the playhead only in the half playing; the button greyed out until H2's start is known (Veo's marker or Track's); clicks seek within the right half; per-half counts in the labels; the choice kept across reopening (localStorage); the clip paths working inside the shadow root.
- [ ] Maybe: a row for Track's stoppages (why the ball went dead), and the open Review event highlighted in a Review-coloured strip.
- [ ] Two Veo tabs on the same recording are two hosts; the second should follow the first.
- [ ] Without Web Locks, several followers can each take over when the host closes.
- [ ] CSS still keys off some `data-arg` / `data-action` attributes kept on the React markup; move those to classes.

## Fast multi-pass workflow (5 Oct 2026)

Built per the plan. Checked in the web build with injected data:
- suggestions from Track (lineout / scrum / kick / penalty option / turnovers)
- the Locate queue (penalties, kicks, goal kicks auto-made and Made adding points, restarts)
- the four generated maps
- squad parsing and per-player stats

Not yet seen in Veo; to check after reloading the extension:
- Tag's "Tagged so far" list (follow, ✓ accept, dashed unconfirmed rows), Track's list after moving it onto `log-list.ts`, Tag's Show overlay, Veo events at the bottom, the slimmer Tag grid (one Carry, set pieces / scores in the small bottom row), Tag's Show overlay now that the layer shows without clicks, and the app-made suggestions (turnovers, carried 22m entries, knock-ons before scrums, Veo's lineouts / scrums / tries / conversions): made on their own, follow Track edits, removed ones stay away, nothing double-counted
- [x] Deploy `firestore.rules` (adds `dismissed` on the match doc). Deployed 5 Oct 2026.
- [x] Deploy `firestore.rules` again (adds `accepted` on the match doc). Deployed 5 Oct 2026.
- Check in Veo: Tag's "Ball dead: why?" box (pause, 1–6 / Enter guess / Esc Later, the advantage tick, playing on with Live time only), ball-dead rows in Tag's list, event names side by side
- Check in Veo: Rucks pass over tackles (R / Shift+R / N), Maul (A), Pass on O
- Check in Veo: the accept / reject prompt on the video (Track: Veo markers; Tag: suggested events; Enter / Esc), Track's Veo suggestions (✓ / ✕ / Accept all), dismissing one also drops its Tag suggestion, Follow up (!) and the shortcut keys
- [ ] The pass stepper (8 buttons) fits the 440px panel.
- [ ] Pass 1: D / K / C / Half-time on the video. Veo lineouts and scrums restart play. Dead spells are labelled touch / scrum / try / penalty.
- [ ] Pass 2:
  - "Live time only" skips stoppages.
  - The possession grid: "Our ball / Their ball" follows the video, and each button's side is right.
  - R marks a ruck.
  - Pass 2's live-only playback also plays the windows round Track's dead-ball kicks (K) and Veo's conversions.
  - Scrum / Lineout pause for the feed or throw and the winner. Enter confirms; Esc leaves it for Review. Check the advantage case: a knock-on tagged before a later whistle.
  - "All buttons" shows the tabs.
  - The pane fits without scrolling.
- [ ] Pass 3:
  - "Play the queue" pauses after each event and moves on when answered.
  - Suggest from Track, Enter to accept, Accept all.
- [ ] Pass 4 (Locate):
  - The prompts on the video.
  - Choices for our penalty / made-missed.
  - Esc skips.
  - Maps under Locate; the four auto maps in the deck.
- [ ] Pass 5 (Rucks): R times a ruck; Shift+R moves its start.
- [ ] Pass 6 (Players):
  - Typing numbers, Enter / empty Enter / Esc.
  - The squad textarea in Setup, and the event-type checkboxes.
  - The Players stats table.
- [x] **Deploy the Firestore rules** (deployed 5 Oct 2026). They add the event fields `auto`, `link`, `needs`, `end`, `dur`, the mark fields `how`, `tv`, `reason`, `to`, `option`, `ev`, and `squad` on the match doc.
- [ ] Measure how close suggestions are to the video on a real match (plan: ≥90% on 20 of each).
- [ ] Time a full run of passes 1–3.

## Workflows and passes 4–5

Full is passes 1–5: Track, Tag, Review, Measure, Players. Simplified is passes 2 and 3. Pass 4 (Measure) was built 4 Oct 2026. Its numbers were checked in the web build with injected data:
- carry metres
- kick length, territory, and landing inside or outside the 15s
- ruck speed and the share inside 3s
- 22m entries from tracked position, kicked against carried

Still to do:
- [ ] **Pass 5, Players.** A squad list per match (number and name). Pick the players for each event, in its own view and in Review. Per-player stats (tackles, carries and metres, kicks) and export. `TagEvent.players` is already in the model, sanitiser and rules.
- [x] **Deploy the Firestore rules** (`end`, `dur` on events, plus the `marks` collection; deployed 5 Oct 2026).
- [ ] **Measure in the extension, on a real recording:**
  - Clicking start then end on a playing video.
  - The next kick or carry follows.
  - Esc drops a half-done measurement.
  - R and R time a ruck, and the ruck takes its side from Pass 1.
  - Removing a ruck with ✕.
  - Six view buttons fit the 440px panel.
  - Stoppage buttons on the video. In the web build, checked 4 Oct 2026: labels, events at the whistle, corrections, restarts, kick to touch staying dead until the lineout, and the stats split. Still to check in Veo:
    - The two rows fit over the video without hiding Veo's controls.
    - The option row appears for Pen and FK.
    - "To video time" in Review.
  - Restart buttons (Throw, Quick throw, Feed, Restart, Missed touch, Missed · play on) on the video. In the web build, checked 4 Oct 2026: whose comes from possession, and a penalty's throw answers whose penalty it was. Still to check in Veo: three rows fitting over the video.
  - Opposition penalties won and handling errors are counted but not shown in the deck or observations yet.
  - Running Track from the video:
    - A click after Ball dead or Clock stopped restarts both, and the first click in a half adds Half start.
    - The top-right video buttons light while in force, and pressing them never counts as a pitch click.
    - Veo's own controls under them stay usable.
  - Track's list (Track changes only): with Follow video, the ▶ row stays centred at 2×. Tapping a row seeks, ✕ removes a change or a kick-off, and scrolling by hand holds the follow off for 4s.
  - Ctrl+click on Track (5 Oct 2026, typechecked only): a position with nobody's ball. Check that the pulse and band are yellow, that the row reads "nobody's ball", that it survives a reload and a shared match, and that macOS doesn't show its context menu.
  - Track's ⇆ (built 5 Oct 2026, typechecked only): opens a ±5 s slider above the list. Check that the video pauses and follows the slider, that ← → step 0.1 s (Shift 1 s), and that Enter saves and Esc cancels (the video goes back). Check that a penalty's event moves with its whistle mark, that Undo puts both back, and that the change syncs on a shared match.
  - The Track band on the video: it should sit on the right zone and follow the camera at 2×. Check its colours (blue, red, grey, yellow) and that it goes when you leave Track. Uncalibrated, the zone's ends along the pitch can be a few metres out.
  - Half start / Half end on Track, including Veo's own (the 26 Sep 3s v Swanley recording has both, at about 5:41, 47:33, 53:46 and 1:44:24 of video):
    - They should appear in Track and Review as "(from Veo)".
    - H1 should total up to the H1 end.
    - Review should skip from the H1 end to the H2 kick-off.
    - Veo's tries and conversions appear as "Try (from Veo)", and the ball is dead until the next click. Veo's markers sit a little ahead of the moment. Fixed delays per kind (`VEO_DELAYS`: half start 0 s, the rest +3 s). Check the others against a few of each.
    - With Veo's half markers missing, our own Half start marks could set the halves; not done yet.
  - Kick-off: K / Shift+K and the buttons on Track tag one and put the ball live. In the web build, checked 4 Oct 2026: ball in play 9:00 of 10:00.
  - The playback bar on Track and Measure: play and pause, ±5 s, and speeds 1–3×. Check the speed holds when Veo swaps its video, and that Veo's own controls stay in step. Space and ← → in these views no longer reach Veo's shortcuts.
- [ ] **Distance and kick target on a deck slide.**
- [ ] **Opposition ruck speed:** rucks on their ball are timed but not shown.
- [ ] **Full workflow without Pass 1 done:** the manual 22m entry buttons are hidden, so nothing is counted. Consider showing them until the half has a zone mark.

## Pass 1, Track (position, possession, ball live/dead, clock)

Built on 4 Oct 2026. The web build was checked on localhost: the Ball live/dead toggle, Match Flow ball-in-play (4:00 of 5:00 with a minute dead), and dead spans with their durations in Review, plus an event inside one dimmed.

Still to do:
- [x] **Deploy the Firestore rules** for the new `marks` subcollection (deployed 5 Oct 2026). Until then, sharing a match with marks fails to write them.
- [ ] **Extension, on a real recording:**
  - A plain click and Shift+click on the playing video record zone and possession (amber or blue ring). A click in the same zone does nothing.
  - **L** and **C** work with the focus on Veo's player, and don't trigger Veo shortcuts.
  - The ✕ in the recent list removes a mark.
  - Zones swap ends at half time.
  - Review skips dead spans while playing, but not when you open an event inside one.
  - Marks are moved to the right half once Veo's half markers exist.
- [ ] **Zone accuracy uncalibrated** near the 22s. Setup flags calibration; check how far out it is.
- [ ] **A tie at the same second** (web clock): a mark and an event at the same mm:ss count the mark as first, so an event tagged just before the whistle reads as dead ball.
- [ ] **Per-event context in stats:** lineouts won in their 22, penalties conceded in our half. `eventContext` already gives it.
- [ ] **Match Flow on a deck slide.**
- [ ] **Clock stopped time** is computed (`clockOff`) but not shown.
- [ ] **Compare tracked 22m entries with tagged ones,** or drop the manual buttons once Track is routine.

## Phased tagging (Setup → Track → Tag → Review)

The 4 Oct 2026 change makes each event a type plus an outcome and details (`src/catalogue.ts`). It adds a Quick / Detailed mode, a Review queue, and a Setup checklist in the extension. These were checked in the web build on localhost:
- Quick mode gives the same counts and stats as before.
- A v13 autosave migrates: legacy types, kick details, numeric ids and an unknown type dropped. It re-saves as v14.
- In Detailed mode, events show "to review" and PAPDA counts unreviewed tackles.
- The Review flow works: choosing an outcome moves on, and "Lost" stays to ask why.
- ✎ in the log opens the event, changing the type keeps the details that still fit, and ← → and 1–9 work.

Still to do:
- [x] **Deploy the Firestore rules.** Deployed 4 Oct 2026, so shared matches accept `outcome`, `attrs`, `players` and `pos`.
- [ ] **Shared match, two browsers:** a review edit on one shows on the other. A kick outcome from the Quick prompt still syncs. Editing an event an older build tagged (`lineoutWon`) rewrites it as `lineout`.
- [ ] **Shared match with an older build on the other device.** It writes legacy types, which this build migrates on read. The older build can't read this build's events (it doesn't know `lineout`), so everyone should update.
- [ ] **Extension.** Checked 4 Oct 2026 on the 26 Sep 3s v Swanley recording:
  - The Setup checklist read team names from Veo, flagged no half markers, and flagged calibration and H1 attack not set.
  - Detailed tags take the video time.
  - Review seeks to 3s before each event and moves on after an outcome.

  It also turned up Setup showing the Defence tab underneath (an id rule outranked the hide, which Match Details also had) and the Setup mode toggle not highlighted. Both are fixed but not rechecked. Still to check:
  - Setup again after the fix.
  - The Review timeline against a playing video:
    - The ▶ marker moves.
    - The current event opens and stays centred.
    - Follow video off stops it.
    - Scrolling by hand holds it off for 4s.
    - Tapping an event seeks.
    - After an outcome, it jumps to the next to review.
    - Answering a closed row doesn't fight the follow.
    - Rows still to review stay open on their buttons until answered (a lineout set to Lost stays open on "Lost to"); complete rows are closed; following the video opens only events still to review, and the ▶ row stays centred when it's complete. (Changed 10 Oct 2026, not yet run in a browser: the "Expand to review" toggle is gone.)
  - Calibrate and Swap from Setup, with the hint showing under the checklist.
  - Review seeks the video to each event, and Play clip works.
  - ✎ in the Stats log opens Review.
  - Timeline ticks are grey and dashed until reviewed, then coloured.
  - Keys in Review only work while the panel has focus.
- [ ] **Check the outcome and detail lists with the coaches** (`src/catalogue.ts`): penalty reasons, turnover how, kick kinds, lineout "lost to". Adding options is safe. Renaming or removing a key drops it from older files.
- [ ] **Deck:** add the new breakdowns (lineout by zone, penalty reasons) to a slide. They're only in Stats and the text export so far.
- [ ] **Phase 3, players:** a squad list per match (number and name), picking the players involved in Review, and per-player stats and export. `TagEvent.players` is already in the model, sanitiser and rules.
- [ ] **Phase 4, position:** pick where an event happened from Review. In the extension, a click on the video goes through `video-place.ts`. `TagEvent.pos` is reserved, in map units with our attack up.
- [ ] **Review edits aren't undoable.** Undo still only removes your last tag. A wrong edit is fixed by editing again.

## Needs testing (shared matches)

Tested 4 Oct 2026 in two tabs of one Chrome profile on localhost. These worked:
- sharing, and joining from the `#m=` link
- tags, kick outcomes and deletes in both directions
- undo only taking back your own tags
- team names, the clock (start, pause, time in step) and a map item
- Stop, and joining with a wrong code and the right one

Still to check:
- [ ] **Two real devices, pitch-side.** Two phones on mobile data: a tag shows on the other phone within a second or two, and the clocks agree. If phones' own clocks differ by more than a second or two, `runFrom` needs a server-time offset.
- [ ] **Offline and back.** Turn on airplane mode while shared, tag, then turn it off. The status should read "Offline · tags will send…", then "Shared · live", and the tags should arrive on the other device. Also reload while offline: the match should reopen from the cache.
- [ ] **Opening the HTML from `file://` while shared.** The spike worked from `file://`, but the full app hasn't been tested there.
- [ ] **Extension:** two Chrome profiles on the same Veo recording. Share in one and reload the other: it should join automatically, and the timeline rows should show both people's tags. Share on a recording someone else has already shared should add your tags to it. Halves fixed from Veo's markers should be written back. Check no `veocdn` URL or token reaches Firestore.
- [ ] **Map edits from two people at once:** rename, In deck, delete map, clear map, undo map item.
- [ ] **Observations edited on two devices,** in the same section and in different sections.
- [ ] **Opening a match file while shared** replaces it for everyone (after the confirm).
- [ ] **Stuck "sending…" status.** It was seen once after reloading over writes queued by an older build, and it didn't come back on a clean build. Watch for it.

## Shared matches: later

- [ ] **Presence:** show how many people are tagging the match.
- [ ] **A shared indicator in the extension panel's top bar.** The share bar sits in Match Details, so on Tagging you can't see whether you're shared.
- [ ] **Auto-join in the extension replaces local tags.** If you tagged a recording offline and someone else shared it meanwhile, opening it again joins theirs, and your unshared tags are left only in the local autosave until it's overwritten. Consider offering to add them, as Share does.
- [ ] **Cleaning up old shared matches.** The rules never let the app delete a match, so they pile up in Firestore. A test match (`4c1ojurI1EkW7tM1AgUr`) is there from 4 Oct 2026.
- [ ] **App Check** on the Firebase project, to stop other people's code using the open config.

## Needs testing (extension)

- [ ] **Tag / Stats / Setup views** (Match Details is now Setup, and Tagging is now Tag). Check in Veo: Stats opens on the full match, with the tagging tabs and Veo events hidden; its H1 / H2 / Match buttons filter the stats and log and aren't moved by playback. Tagging returns to the last tab, and to the video's half (or the last half when Veo has no half markers). An autosave left in Match view should open on Tagging. Match Details shows the team names and score (editing a name updates the score labels and autosaves), and switching to it and back keeps the half.
- [ ] **Exports from inside Veo:** deck, match file and text summary. They use the same code as the web build but weren't exercised in Veo, because they download real files. Also open a match file saved in the extension in the web build. It should load, with `videoTime` simply ignored.
- [ ] **Veo's panorama/interactive view.** Only the follow-cam `<video>` was checked. If panorama uses something else (canvas or WebGL), the panel should show a "switch to the standard view" message instead of failing silently. Right now nothing handles that case.
- [ ] **Hide/show panel.** Check that Hide gives Veo its full width and normal look, that the "Live Tag" tab on the right edge brings the panel back, and that the tab's rotated corners and border sit right. Tagging and autosave should keep working while hidden.
- [ ] **A recording without both of Veo's "Half start" markers.** Times should fall back to raw video time, labelled "Video time", with H1/H2 buttons beside it as the manual fallback. This hasn't been checked on a real recording.
- [ ] **Panel header:** one "Live Tag" title with the version (V12) beside it; the app's own header only appears on Stats, holding H1 / H2 / Match.
- [ ] **Halves from Veo's markers.** With both markers, Tagging shows the half read-only beside the match time (no header, no H1/H2 buttons), and every event with a `videoTime` is moved to the half its video time falls in (including ones tagged before the markers appeared).

- [ ] **Placing map items on the video, on other matches.** Checked only on the u14blue match (27 Sep 2026): after calibration the drawn halfway, 22 and 15m lines sat on the painted ones, and taps and drags landed in the right place. Still to check: a different pitch and camera set-up; the text tools (`prompt()` over Veo); Esc; the "Switch to the standard view" message in Veo's panorama view; and that hiding the panel or leaving the match removes the layer over the video. Check too that no `veocdn` URL ever appears in the console or in `chrome.storage.local`.
- [ ] **Attack-up maps in the extension.** Set "H1 attack" and place on the video in each half: a click near the end we attack should land at the top of the map, and the near touchline should sit on the left when we attack camera-left and the right when we attack camera-right. Check the 4m surround (a click just over a line lands on it), that placing refuses until H1 attack is set, and that the portrait map fits the panel comfortably. Maps placed on the video before this change were stored camera-left-at-top, so any from a match where we attacked camera-right in that half are now upside down.
- [ ] **Our rows on Veo's timeline.** Checked on the u14blue match (27 Sep 2026). Our rows sat under Veo's with the labels lined up; ticks stayed aligned during playback and at 200% zoom; clicking a tick played from 3s before; Hide removed the rows; and closing and reopening the timeline kept them. Still to check: undo and a kick's outcome updating the rows; "Customize timeline" changing Veo's row count, so ours move up or down; enough tagged types that our rows overflow and scroll with their labels; and a narrower window.

- [ ] **Game time only, on a real match.** Checked in the harness only (timeline: halves end to end, stacked, click-to-seek). Still to check in the extension: Track jumps from before kick-off to H1's start, over half-time to H2's start, and pauses after full-time; with Veo's half markers and with Track's own; and that turning it off plays everything.

## Later / nice to have

- [ ] **Attack direction in the deck.** The screen map shows "▲ ATTACK" in the surround; the deck's map images don't, so the slide could say which way is attack.
- [ ] **Calibrate with the try line too.** Calibration uses halfway and a 22 (28m apart on the map), and the try lines are extrapolated. Pitches range from 94m to 100m between try lines, so near the try line a placement can be about 1.5m out. A third click on a try line would fix that.

- [ ] **Extension icon:** `src/ext/public/manifest.json` has no icons, so Chrome shows a generic one.
- [ ] **Turn Veo events into draft tags.** At the moment the Veo events list only seeks. Veo doesn't say who won a scrum or who scored. Its events could become Phase 1 tags with no outcome, which Review then completes.
- [ ] **Glossary slide:** `addGlossarySlide` in `src/deck/slides.ts` is built but not added to the deck. Decide whether to include it or delete it.
- [ ] **Upgrade Node to ≥ 22.12** (`asdf` has 22.22.0) so Vite can move from 6 to 8.
- [ ] **`npm audit`: 5 high-severity advisories.** All denial-of-service bugs that only matter when fed hostile input:
  - `braces`, via `vite-plugin-singlefile` → `micromatch`. Build-time only.
  - `image-size`, via `pptxgenjs@4.0.1`. Probably never reached in the browser, because images are passed as data URIs with explicit sizes.

  `npm audit fix --force` would downgrade both packages, so don't run it. Wait for upstream fixes.
- [x] **No git repo yet.** There's an initial commit now.
- [ ] **One list for passes 1, 2, 4–6** (10 Oct 2026): Locate, Rucks and Players now draw their queues with `LogList` (as Track and Tag do), and keep the open row centred as it moves. Seen in the harness: Tag's list and following as before, Rucks' rows (todo, ✕) and picking one. Still to check: the open row staying centred while Shift+→ steps through a long list (and held off by a hand scroll), Locate's step badges and Players' chips.
- [ ] **Time layout for Track, Tag and Review lists** (10 Oct 2026): checked in the harness: Tag's list spaced at 3 px/s (crowded rows stacked, a 30 s gap 90 px, a 150 s gap cut to 90 s and dashed), Review in Time with rows open. Each list now has its own choice, Track starting in Time (3 px/s), Tag and Review Stacked: typechecked, not yet looked at. The line now stays fixed in the middle with the rows scrolling up past it continuously, from the first row and on past the last: checked in the harness on Track's list at 3 px/s (line within 0.2 px of the middle each frame; it's now a third of the way down). Dragging the list scrubs the video: checked in the harness with a mouse drag on Track's list (paused, 84 s → 137 s, line held in place, a plain click on a row still seeks). Still to check: the same in Review and Tag, scrubbing while playing, a touch swipe, scrubbing into half-time with Game playing (strict, so it may jump on), on Veo, zoom changes, Stacked clearing it, the web build's Review (match time, no video), and a detached window.
- [ ] **Time line in the timed lists** (10 Oct 2026): checked in the harness that the line sits at the video's time between rows (80 s drawn 15/25 of the way from the 65 s row to the 90 s one). Not seen: the list scrolling to keep it centred while playing (the harness tab was hidden, so no animation frames), a scroll by hand holding it off for 4 s, and Review stepping / opening events with Follow video on in Time.
- [ ] **✕ on the question box** (10 Oct 2026, typechecked; the harness has no box): top left of the box over the video, it closes the question unanswered (`skipAsk`). Check in Veo: a Tag suggestion and a Track Veo marker close and come back when the video next plays past them (after a seek back); a dead ball's why and a set piece behave as Later; with Live time only holding playback, ✕ lets it play on.
