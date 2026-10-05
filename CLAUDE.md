# Live Tag

Rugby match-tagging tool: tag events live during a match, view stats, draw pitch maps, and export a PowerPoint deck / text summary / JSON match file. TypeScript, with React 19 for the views.

Two builds from the same code:
- **Web:** an offline single HTML file for tagging pitch-side.
- **Chrome extension:** runs Live Tag as a panel inside Veo's recording page (`app.veo.co/matches/*`) and tags against Veo's video. The panel can be detached into its own window.

Either build can have several windows open on one match (a **session**): they stay in step. On the web, "New window" opens another; in the extension, "Detach" moves the panel to its own window while Veo's tab keeps the video.

## Commands

- `npm run dev` — Vite dev server. `/harness.html` is the extension's panel without Veo (`src/dev/harness.tsx`): a fake video clock as the host, and `/harness.html?follower` as a detached window following it. Use it to check panel and multi-window changes in the browser.
- `npm run typecheck` — `tsc --noEmit` (strict)
- `npm run build` — typecheck, then build a **single self-contained** `dist/index.html`
- `npm run build:ext` — build the extension into `dist-ext/`: `content.js` (IIFE, `vite.ext.config.ts`), then `panel.html` / `panel.js` (the detached window) and `background.js` (the service worker that opens it) as ES modules (`vite.ext-pages.config.ts`), plus `manifest.json`. `npm run dev:ext` rebuilds both on change. Load it via chrome://extensions → Developer mode → Load unpacked → `dist-ext/`, click reload there after each build, then refresh the Veo tab. Claude can't open chrome://extensions, so ask the user to reload it.
- `ASDF_NODEJS_VERSION=22.22.0 firebase deploy --only firestore:rules` — deploy `firestore.rules` to the `livetag-4fe27` project (the Firebase CLI needs the newer Node).

There are no tests; verify changes by running the app in a browser.

Outstanding work lives in `TODO.md`. Add anything left undone, untested or deferred there, and tick items off when they're finished.

## Constraints

- **The deliverable is one offline HTML file.** `vite-plugin-singlefile` inlines all JS/CSS (including pptxgenjs and the Firebase SDK) so the tool and the deck export work with no connection. Don't add runtime fetches, CDN scripts, or code-split chunks. Two exceptions: the Google Fonts `<link>`, which falls back gracefully offline, and Firestore for shared matches, which is opt-in and makes no network call until someone shares or joins. Never add Firebase Analytics (it loads gtag from a CDN).
- **Vite is pinned to 6**, and `@vitejs/plugin-react` to 4, because the local Node is 22.7. Vite 7/8 and plugin-react 5 need Node ≥ 22.12 (`asdf` has 22.22.0 installed if you want to upgrade).
- **Keep save compatibility.** `STORAGE_KEY`, `FILE_FORMAT`, `FILE_FORMATS_ACCEPTED` and `FILE_VERSION` in `src/constants.ts` must stay as they are unless the change is deliberate. Users' autosaves and saved match files depend on them.
  - Older builds and the "branded" build can't open newer files, but this build still reads theirs:
    - `FILE_VERSION` 13 made event ids strings. `cleanEvent` turns numeric ids into strings.
    - 14 made an event a type plus an outcome. `cleanEvent` reads the old outcome-in-the-type names (`lineoutWon`, `scrumAgainstHead`, legacy `entry22`, …) through `LEGACY` in `src/catalogue.ts`, and a kick's old `detail` as its outcome (`null` → `none`).
  - `applySnapshot` treats loaded data as untrusted and runs everything through `src/sanitize.ts`; keep it that way.
  - Keys in the catalogue (types, outcomes, detail options) are stored in files. Add to them freely, but renaming or removing a key drops it from older files.
- **Ids** for events, maps and map items are random strings from `newId()` (`src/ids.ts`), never counters, because several devices tag one shared match. Each is also its Firestore document id. Ids from files or other devices are validated (`validId`); anything put into markup strings (the pitch SVG, the deck) is escaped (`escapeXml`). React escapes everything else.
- **Event `videoTime`** (seconds into a recording) is optional and only set in the extension, so match files move freely between the web build and the extension.
- **The extension is private.** Load it unpacked or share it privately; don't publish it to the Chrome Web Store. It restyles Veo's page, and publishing that risks Veo's terms and trademark. Never read, store or log the Veo `<video>` src: it carries Veo's access token.
- `rugby-live-tag-v12.html` is the original single-file JS version and serves as a reference only. Don't edit it.

## Architecture

- **Views are React** (`src/ui/`, `src/ext/ui/`). `state` stays one mutable object: components read it while rendering and re-render on `changed()` (`useStore` in `ui/hooks.ts`, over `store.ts`). The video has its own signal (`useVideo`, `session/video.ts`), so only what follows it re-renders as it plays. The JSX keeps the old markup's class names, and some `data-arg` attributes, because `styles.css` and `ext.css` key off them.
  - Web: `index.html` is a root div; `src/main.tsx` starts the app and renders `ui/WebApp.tsx` (tabs, the tagging panels from the catalogue, Review, Maps, Stats & Export).
  - Extension: `ext/ui/Panel.tsx` is the panel (pass stepper and each pass's cards, `ext/ui/Cards.tsx`), mounted in a shadow root by `mountPanel`, both docked (`content.ts`) and detached (`panel.tsx`). Shared pieces (`ui/Top.tsx`, `TagPanels`, `Review`, `Maps`, `Stats`) serve both builds.
  - Mode classes (`viewonly`, `veo-mode`, `detailed`, `<view>-view`, …) go on `.app` (`modeClasses()` in `WebApp.tsx`).
- **Starting:** `src/app.ts` `startApp({timeSource?, storage?, session?, followOnly?})` resets state, sets the time source and autosave, and joins the session: as host it offers the autosave; as follower it asks the host for everything.
- **Every change calls `changed()`** (`store.ts`). It re-renders, autosaves (host only, `persistence.ts`), and sends this window's session changes to the others. Most mutations push to `state.events` (or patch) and call `changed()`.
- **State has three tiers** (`state.ts`):
  - match: the match itself (events, marks, maps, names, squad, observations, settings). Every window, and every device on a shared match.
  - session: this person's place in the work: the half, the pass on show (`view`), the questions open over the video (`whyId`, `sp`, `armed`, `nudge`, …), undo and `my*Ids`, the share status, card messages (`msg`, set by `flash.ts`). Every window of this session (`session/session.ts` lists the keys and diffs them after each change); never other devices.
  - window: this window only (the tagging tab, Review's filters, the map tool).
- **Sessions (`src/session/`).** One person's windows on one match, on one device.
  - Every window holds the whole match and runs the same code. A change is made to `state` here, then sent as an **op** (`ops.ts`: `event`, `eventPatch`, `mark`, `map`, `item`, `match`, `replace`, …). The write helpers in `sync/sync.ts` (`putEvent`, `patchEvent`, `pushTeams`, `pushSettings`, …) publish them (`link.ts` `publish`). Receivers apply them through `sanitize.ts`. **A new mutation of match data needs a write helper call next to it**, as for shared matches.
  - One window is the **host**: the Veo tab in the extension; on the web the first window (it holds a Web Lock, `session/web.ts`; when it closes another takes over). Only the host autosaves, talks to Firestore (`forwardOp`; the others' ops reach Firestore through it, and Firestore's changes go back to them as a whole-match `sync`), and runs what follows the video.
  - A window that opens sends `hello`; the host answers with `sync` (the match, the clock and the session). A window that hasn't had a sync must never arm the autosave (`wasSynced`), or a reload could overwrite it with an empty match.
  - Video: the host sends where the video is (`postVideo`: time, paused, rate, Veo's half starts and markers, the camera state) on media events and each second while playing. Other windows read it (`videoNow` runs it on while playing) and drive the video with **commands** (`command('seek' | 'togglePlay' | 'skip' | 'rate' | 'nextVeoEvent' | 'calibrate' | …)`, registered by the host with `onCommand`). A detached window's `TimeSource` is `session/remote-time.ts`.
  - Transports (`bus.ts`): web, a BroadcastChannel (plus localStorage's storage event on `file://`); extension, a port from each detached window to the Veo tab, which passes messages between them (`hubBus` / `portBus`).
- **Time:** `src/clock.ts` uses the match clock unless a `TimeSource` is set with `setTimeSource`; then `currentTime()` and `currentVideoSeconds()` read the video, and `seekVideo()` drives it. The extension's time source labels tags with match time within the half.
- **Autosave:** `src/persistence.ts` saves through a `StorageAdapter`. The web build uses `localStorage` with a resume prompt (`state.resumeText`). The extension uses `chrome.storage.local`, one save per Veo match slug (`livetag:<slug>`), restored without asking (`autoResume`).
- `saveState()` does nothing until `state.storageArmed` is true, or in a window that isn't the host. It gets armed once the user picks Resume or Start fresh, or when no autosave exists. This stops a fresh page from overwriting an autosave that hasn't been resumed yet.
- **Events and the phases.**
  - An event is a `type` (what happened) plus an optional `outcome` and `attrs` (details).
  - Every type, outcome, detail and Quick button is defined once in `src/catalogue.ts`. The tag buttons are built from it (`tagButtons` in `tagging.ts`, drawn by `ui/TagPanels.tsx`), as are the review editor, labels, sanitiser checks and timeline rows. A new type or detail is an edit there; stats pick numbers out by key.
  - **The analysis workflow (extension):** a numbered pass stepper, 0 Setup · 1 Track · 2 Tag · 3 Review · 4 Locate · 5 Rucks · 6 Players · 7 Stats. Each pass plays only the video it needs.
    - **Pass 1** is minimal at speed: clicks for position/possession, D (dead: `markDead`, never a toggle, so a double press can't restart play), C (clock), Half-time. Veo's Lineout/Scrum markers restart play (external ball-live marks with `how`). Possession is cleared at every dead ball and at those restarts (`contextAt`), so after a set piece or penalty it's unknown until the next click. The band shows white meanwhile. Track's list only says "Ball dead"; why is for the tagging passes (`inferStoppage` in `infer.ts` stays available). **K** (or Kick on the video) marks a kick while the ball is dead (a `kick` mark: a penalty to touch, a shot at goal). It changes nothing in play; `liveSpans` adds a window round each one and round Veo's conversions, so Pass 2 plays them. In Track, **Space** jumps to Veo's next event (3 s before it, playing) and **P** plays / pauses. **R** (or Restart on the video) is the restart kick after a score or a drop-out: a ball-live mark with `how: 'kickOff'`, nobody's ball until the next click.
    - **Pass 2** plays live spans only (`liveSpans` + `ext/playlist.ts`). With possession tracked, Tag is one possession-aware grid (`PTAGS` in `ext/passes.ts`): the side comes from who has the ball. It tags types only, outcomes come in Review (one Carry button; a carry's `lineBreak` outcome counts as past the gainline and as a line break). Lineout, scrum, try, conversion and penalty goal are a small row at the bottom (`PTAGS_MINOR`), since Veo and Track usually have them. Each button has a key, shown in its corner (`PTAG_KEYS`): T tackle, M missed, P pass, C carry, E handling error (knock-on or forward pass, chosen in Review), X turnover, K kick, Shift+P penalty, Shift+F free kick, A maul, f follow up (typed as shown: p pass / P penalty, t tackle / T try, c carry / C conversion, g penalty goal / G drop goal, f follow up / F free kick; only e and x take either case, `PTAG_EITHER_CASE`), and L lineout / S scrum for the rest of the bottom row. A drop goal (`dropGoal`) is an attempt with `side`; Made scores 3. **Follow up** (`flag`, section `other`) marks a moment to come back to: to review until marked Done, or changed in Review into any type; no stat counts it. Space, ← → work as elsewhere; in Tag, M is taken, so mute is the button. Tackles and kicks carry `side` / `by`; stats count ours.
      - Under the buttons, "Tagged so far" lists the events tagged against the video, with Track's half start / end and restart marks between them (plain rows, edited in Track), in Track's look (`ext/ui/LogList.tsx`, shared by both lists). Events Live Tag made itself (`auto` suggestions, a Track stoppage's event, an auto goal kick) show dashed while they still want confirming; ✓ takes a suggestion. "Show overlay" (on by default) puts Track's zone band on the video in Tag too. Ball-dead rows are in the list too, marked "why?" when Track gave no reason. When playback runs past such a whistle (`watchWhistles`, before the playlist jumps the dead spell), the box asks why: Handling error, Touch, Score, PK, FK, Other (keys as in Tag: e, l, T, P, F, o; or 1–6; or Enter for the guess from `inferStoppage`, lit; Esc is Later). The answer goes through `setStoppageReason` in `track.ts`, the stoppage button after the fact, so a penalty, free kick or handling error makes its event. Other adds the mark to `state.dismissed` so it isn't asked again. "Already tagged (advantage played)" in the box (ticked to start with when a penalty, free kick or handling error was tagged in the 30 s before) gives the reason without making the event (`setStoppageReason(…, makeEvent = false)`), so it isn't counted twice. **Questions show over the running video.** Only when Live time only would skip on while one is up does playback stop (the playlist's `hold`, with "Pause for questions", on by default); once answered with none waiting, `afterAnswer` makes the held jump and plays. Nothing else pauses for a question, a lineout or scrum being confirmed included. A penalty or free kick suggested as a tap offers Tap / Goal (missed) / Touch (missed) (`shotMissed`, `kickMissed`; inferred from Track's play-on and missed-touch restarts). A missed shot's goal kick comes already marked missed. "Show event names" (on by default, `tagOverlay`) puts the short name of each event the video has just reached (1.8 s each, side by side in one row centred as a whole, `OverlayWord`; `shortName`, e.g. "Pass", "Tackle Made") over the picture where BALL DEAD shows, in its place, on blue for ours and red for theirs (`eventSide`).
    - **Scrums and lineouts tagged in Pass 2** are confirmed on the spot: `setPieceGuess` in `infer.ts` works out the feed or throw and who won it, asked over the running video, and Enter takes it (Esc leaves it as a Review suggestion).
      - Feed / throw: the side awarded a penalty, else (scrum) the side that didn't knock on within 30 s before the whistle, for advantage, else the side without the ball at the whistle.
      - Winner: possession at the next click.
      - Track itself never infers possession after a set piece.
    - **Pass 3** can play the queue (`setReviewQueue`), pausing after each event. "Suggest from Track" (`infer.ts`) fills `event.auto` (lineout / scrum / kick outcomes, penalty option). Shown dashed, accepted with Enter / Accept all, ignored by stats until accepted.
    - **App-made events** (`makeEvents` in `infer.ts`). Some events are made by the app as suggestions, with `auto.from` set (`isSuggested`): turnovers (possession changes in open play with no stoppage, set piece, restart or kick between), 22m entries carried in (from `trackedEntries`), a knock-on by the side in possession before a scrum's whistle when nothing else was tagged for it, and Veo's lineouts, scrums, tries and conversions.
      - Stats, counts, players, maps and goal kicks skip them until accepted.
      - Their ids are fixed by their source (`auto-to-<mark>`, `auto-lo-<half>-<s>`, …), so shared devices write the same document.
      - Removing one adds its id to `state.dismissed` (snapshot, and the match doc's `dismissed`), so it isn't made again.
      - A suggestion whose source is gone is removed; one that has been accepted stays.
      - The extension re-runs them whenever marks, events or Veo's markers change, after Veo's markers have had a moment to load. The web build only runs them from Review's button.
    - **Pass 4** Locate (`measure.ts`) is a guided queue with prompts on the video:
      - our penalties: where, and our choice
      - our kicks: from and to
      - goal kicks (`goalKick`, auto-made per our try and per penalty shot, `link`; Made adds the points): from where, then made or missed
      - kick-offs and drop-outs: where they landed

      It feeds four generated, read-only maps (`maps/generated.ts`, ids `gen-…`, deck choice in `genInDeck`). Maps sit under Locate in the panel.
    - **Pass 5** (Rucks): a ruck may follow any tackle, so it plays each tackle made (`ruckList`) and times the ruck on the tackle itself (`dur`): R at the ball out, Shift+R first if the ruck formed later, N for no ruck (the tackle's `ruck: 'none'` detail). Rucks aren't tagged in Pass 2 any more; older builds' `ruck` events are still timed and counted. Our ruck speed is their tackles on us.
    - **Pass 6** names players (`players.ts`): the squad in Setup (shared on the match doc), shirt numbers typed per event, and per-player stats.
    - **Simplified workflow** (`workflow: 'reduced'`) is passes 2 and 3 only.
  - **Undo** (`undo.ts`) is this device's action history: tags, Track marks (a click with what it implied is one step), removals, and Track's Delete all. After a reload it falls back to removing the last tag.
  - Tagging works in passes:
    - **Setup:** team names, halves, calibration, H1 attack and the mode. It's the Setup view in the extension.
    - **Pass 1, Track (`src/track.ts`):** the state of play, kept as `state.marks`.
      - It records where the ball is (four zones along the pitch, our attack up) and whose it is, ball live/dead, and clock on/off.
      - Each mark is a change point (`TrackMark`, ordered by `t`: video seconds, else the match clock). It holds until the next change of its kind.
      - Extension Track view: a click on the video records zone and possession (Shift for theirs, Ctrl for nobody's: no `poss`, yellow band). It goes through `video-place.ts` track mode, which doesn't pause the video. **D** and **C** flip ball and clock.
      - The web build has only a Ball live/dead toggle by the clock. Its match clock is the clock.
      - Each half starts with the ball dead. Tagging a **kick-off** (`kickOff`, ours or theirs; K / Shift+K in Track) puts it live (`ballLiveAt`). D flips it for every other stoppage.
      - **Half start / Half end** on Track are `period` marks. Veo's own "Half start" / "Half end" markers become period marks automatically. Its "Try" / "Conversion" markers become dead-ball marks (with a `label`): dead from the try until the restart. They go through `setExternalMarks`, with ids `veo-<kind>-<tenths of a second>` (by time, so they stay put when Veo adds markers), and aren't stored. Veo's lineouts, scrums, tries and conversions count straight away, provisionally, and show in Track's list as suggestions: ✓ (or Enter, for the one just reached) accepts (`state.accepted`), ✕ dismisses (`state.dismissed`, which takes it out of `setExternalMarks` for good), and Accept all takes the rest. Both lists are on the match doc. Half markers aren't asked about. **Accepting while watching:** the suggestion playback has just run past (up to 10 s back; only once played past since the last seek, `armed` in `watchWhistles`: a seek clears the box and each question returns when its moment plays again) is asked about in one dark box over the picture, centred a quarter of the way down where BALL DEAD shows (`VideoPlace.setAsk`, shared by both views; Reject left, Accept right): in Track a pending Veo marker, in Tag a suggested event. Enter accepts, Esc rejects (a rejected event is removed, so dismissed). A lineout or scrum (a suggestion, or one just tagged and being confirmed, which comes first) shows its throw / feed and "Won by" as Ours / Theirs buttons to change before accepting (`AskFn` `choices`); on a suggestion the choice is set on the event itself, so the rules don't overwrite it. Rejecting a suggestion on an event you tagged drops only the suggestion. Veo's markers sit a little ahead of the moment, so these marks come in later by a fixed delay per kind (`VEO_DELAYS` in content.ts: half start 0 s, the rest +3 s). The buttons are for recordings without them.
      - `content.ts` re-reads Veo's markers every 2s, because Veo draws them after the video loads and a paused video sends no time updates. A half's end is the final whistle: ball dead, clock off, and nothing after it counts towards the half.
      - Against a video, the dead span from the whistle runs on to the next half's kick-off, so Review skips half-time.
      - A half with no ball or period marks counts as live throughout.
      - While on Track, the zone the ball is in is shaded faintly on the video: blue for our ball, red for theirs, yellow when it's live and nobody's yet. With the ball dead or the clock stopped there's no band, just **BALL DEAD** / **CLOCK OFF** over the picture.
      - A position click within 2 s of a restart (a Veo scrum or lineout, R, a kick-off) is moved to the restart itself (`SNAP` in `markZoneNow`). It's drawn by `VideoPlace.setOverlay` every frame, projected like "Show lines".
      - **Track runs from the video.** A click on the ball (Shift for theirs, Ctrl for nobody's) records zone and possession (`markZone`).
        - **A position mark is the ball live,** with position and possession as its details. It also means the clock is running. In lists, a restart reads "Ball live · Our 22 · our ball" and a move during play "→ Opp 22 · their ball". There are no separate ball-live or clock-on marks, except a plain "ball live" from a kick-off or from L with no position yet, and "clock running" after a stoppage with the ball still dead. Older files' ball-live marks still read. A ball-live or clock-on mark within 1s before a position (an earlier build wrote them with each click) is dropped by `marksIn`. Against a video, neither L with no position yet nor a kick-off while positions are tracked makes a bare ball-live: the next click is the restart.
        - After a dead ball or stopped clock, a click is recorded even in the same zone, as the restart. D on a dead ball repeats the last position.
        - The first click in a half adds a Half start if there is none.
      - **Stoppages.** Buttons over the video's top right (`VideoPlace.setControls`) say why the ball went dead. Each is a ball-dead mark with `reason`, `to` (who gets the restart), `option` and `ev` (`markStoppage`, `STOPPAGES` in `track.ts`):
        - Touch: restart is the lineout.
        - Try: restart is the kick-off.
        - Pen or FK (one button each: whose is answered on the event in Review), then a second row for how it was taken when it isn't a tap: Shot (pen only), Kick to touch (dead until the lineout throw), or Scrum. With none chosen, the next possession click is the tap and sets `option: 'tap'`.
        - Knock-on: by the side in possession, scrum to the other.
        - Dead: anything else (D).
        - Clock stopped (C).
      - Who did it comes from possession (`markStoppage`): a knock-on, touch or try is by the side with the ball, and the restart goes to the other side (`to`). Veo's tries and conversions read possession at their moment.
      - **Restart buttons** (a third row, `markRestart`, `RESTARTS`), each `how` on a ball-live mark:
        - Throw / Quick throw after touch
        - Feed after a knock-on or a scrum option
        - Throw / Missed touch after a kick to touch
        - Restart / Missed · play on after a shot
        - Restart after a try
      - With the team known, a restart is a position mark: where the ball last was, or halfway for a kick-off. Without (a penalty's or free kick's), the buttons come in pairs, ours and theirs. A throw or feed then answers whose penalty it was on the event. Missed touch / play on are plain ball-live marks with a `how`, kept even in tracked halves.
      - **Half-time / Full-time** on the video marks the half's end. Without Veo's half markers, it also moves tagging to H2. Before a half's kick-off, a Kick-off pair (ours / theirs) starts the half (`ensureHalfStarted`) with the ball live at halfway.
      - Pressing another stoppage while one is in force corrects it.
      - A penalty, free kick or handling error also creates its Pass 2 event, at the whistle, with the option. A knock-on's `side` is known; a penalty's or free kick's is left as `needs: ['side']`, an open question in Review that isn't counted for either side until answered. Removing the mark removes the event. Review's "To video time" moves an event back to the offence when advantage was played.
      - The restart click is labelled with what it was, e.g. "Ball live · lineout · Opp 22 · our ball".
      - `penalty` and `handlingError` events now carry `side` (assumed us). Stats count ours and keep theirs apart: `penaltiesWon`, `oppHandlingErrors`, `freeKicks`.
      - The panel has Half start / Half end and the same two toggles.
      - Track's list shows only its own changes, in time order. Tapping a row seeks to it. Its ⇆ opens a ±5 s slider that seeks the video as it moves; Save calls `moveMark`, which also moves the stoppage's event if Review hasn't moved it already. It can be undone (`mark=`).
      - With Follow video on, the latest row at or before the video's time is marked ▶ and kept centred. The list is rebuilt only when its contents change, so clicks aren't lost to a repaint.
      - A row's ⇆ opens the adjust panel: a slider to move its time and, for a position, an Ours/Theirs toggle (`setMarkPoss`). Saving both is one undo step.
      - Events take their context from the track (`eventContext`), never stored on them.
      - It drives Match Flow stats (`trackStats`), dead-ball skipping in Review, and 22m entries derived from position.
      - Synced as a `marks` subcollection.
    - **Pass 2, Tag:** what happened. In **Quick** mode a button carries its outcome, e.g. Lineout Won. In **Detailed** mode a button is the type alone, and the outcome is left for later. The extension is always Detailed (`fixTagMode`) and hides the toggle; Quick is for the web build, pitch-side with no Review pass.
    - **Pass 3, Review (`src/review.ts`):** a scrolling timeline of every event in match order, with Pass 1's changes between them.
      - With Skip dead ball on, playing on into a dead span jumps to the restart. Seeking into the middle of one doesn't, so a stoppage event can still be watched.
      - Events still wanting something are marked (`needsInfo`): no outcome (`needsReview`), or a question the outcome raised, such as why a lineout was lost (`openQuestions`).
      - With Expand to review on, each marked row shows just the buttons that answer it, so it can be done without opening. Answering a closed row doesn't move the list.
      - The open row shows everything.
      - Against a video they keep pace both ways. Opening an event seeks to 3s before it. each window showing Review calls `followVideo` as the video moves (the host alone runs `reviewPlayback`: the queue's pause and the dead-ball skip): the event the video has reached is marked ▶, and while playing, with Follow video on, it opens and is kept centred.
      - Scrolling by hand holds off the follow for 4s.
    - **Pass 4, Measure (`src/measure.ts`, extension):**
      - Kicks and carries get a start (`pos`) and end (`end`) clicked on the video: the first click is the start, the second the end. That gives metres gained, kick length, and whether a kick landed outside the 15s.
      - Ruck speed (% inside 3s) comes from Pass 5's times on tackles (see Pass 5 above).
      - Map units are 10 to the metre.
    - **Pass 5, Players:** not built yet. `players` is reserved on events.
  - **Workflows:** Full is passes 1–5. Simplified is passes 2 and 3, stored as `workflow: 'reduced'`. It hides Track and Measure in the extension and the ball toggle on the web.
  - **22m entries.** Stats count entry events (`entry22Carry`, `oppEntry22`) and kicks with the `entry22` outcome. Where Pass 1 tracked the ball's position, entries are suggested from it (`trackedEntries`): into their 22 with our ball, or ours with theirs. One within 12s of our kick is the kick's outcome instead. In the extension, Full hides the manual entry buttons. Match Flow (`trackStats`) still counts the raw tracked entries.
  - Edits go through `saveEdit`, which patches type, outcome and attrs together.
  - `players` is reserved for Pass 5. It's reserved in the model, sanitiser and rules, with no UI yet.
  - A detail with `assumed: true` (lineout throw, scrum feed) reads as its first option when unset.
- `computeStats(half)` (`src/stats.ts`) is the single source of the numbers. Percentages that depend on an outcome count only reviewed events. Counts that don't depend on one, such as tackle attempts for PAPDA and kicks tagged, count every event. `Stats` is its inferred return type. Some ratios are `string | null` (from `.toFixed`) on purpose, so the UI, text export and deck show identical formatting.
- Halves: `1 | 2 | 'all'`. `'all'` is view-only (`.app` gets `.viewonly`, and tagging functions return early).
- `src/maps/`: pitch maps are SVG in pitch units (700×1200, plus a 210-unit key strip). `tools.ts` must stay free of `state` imports because `state.ts` imports `MAP_COLOURS` from it, and an import cycle would hit the TDZ.
- **Shared matches** (`src/sync/`). Several people tag one match at once through Firestore (project `livetag-4fe27`, rules in `firestore.rules`). It's opt-in: with sharing off, nothing touches the network.
  - `firebase.ts` signs in anonymously and opens Firestore with a persistent multi-tab cache, so a shared match keeps working through a dropped signal and queues the tags. The web config isn't a secret; the rules are the boundary. The API key has no referrer restriction because the offline file is opened from `file://`.
  - `sync.ts`. `state` stays the model: each mutation updates `state`, then calls a write helper (`putEvent`, `patchEvent`, `deleteEvent`, `putMapItem`, `pushTeams`, `pushObservations`, `pushClock`, …). It goes to the session's other windows as an op, and from the host window to Firestore (`forwardOp`, which does nothing unless sharing). Listeners (host only) rebuild `state` from Firestore, then `syncAll()` sends the other windows the result. A new mutation of shared data needs a write helper call next to it. A `null` field in `patchEvent` deletes it from the document. A new event field also needs adding to the event key whitelist in `firestore.rules`, followed by a redeploy.
  - Layout: `matches/{id}` holds the team names, edited observations and clock, with `events`, `maps` and `mapItems` subcollections, one doc each. Per person, never shared:
    - the half
    - the active map and tool
    - the open kick prompt
    - the tag mode
    - the review position and filters
    - undo (`state.myEventIds` / `myMapItemIds`, so undo only takes back your own)
  - A snapshot can lag this device's latest tap, so never prune local per-person state from a snapshot's contents. Act only on real `removed` changes.
  - Remote data is untrusted: it goes through `src/sanitize.ts` like a match file.
  - Web: the share bar shares or joins by code. A shared match lives in the URL as `#m=<code>`, so a reload rejoins it. Extension: the match id is `veo-<slug>`. Opening a recording someone has shared joins it automatically, and Share on a recording that's already shared adds this device's tags to it.
  - The match clock works from a start time (`runFrom` in `clock.ts`), so shared devices agree. It relies on each phone's own clock.
- `src/observations.ts`: a rules engine (not an LLM) that drafts bullet text from the stats. Once the user edits the text (`observationsTouched`), it is no longer auto-regenerated.
- `src/deck/`: PptxGenJS slides (comparison, full match, observations, then maps two to a slide). The map key is drawn as native shapes in `key.ts`. `addGlossarySlide` exists but is not currently included.
- `src/ext/`, the extension:
  - `content.ts` watches the URL, because Veo moves between pages without reloading. It is the session's host: it mounts the panel in a shadow root on `#livetag-host`, follows the video's events (the half, `watchWhistles`, the playlist, `postVideo` to the windows), registers the video commands, sets the video's overlay / buttons / question box from the pass on show, makes the suggestions, reads Veo's markers, and catches the pass keys.
  - **Pass logic is in `ext/passes.ts`**, on session state, so it runs the same in the Veo tab and a detached window: `setView`, `ptag`, the questions (`whyNow`, `askSuggestion`, `answerTag`, `afterAnswer`, …), Track's ⇆ (`openNudge`, `nudgeTo`, `closeNudge`), the video overlay and buttons (`trackBand`, `trackControls`, `measureControls`), and the key table (`passKey`).
  - **Detach** (in the panel's top bar) asks the service worker (`background.ts`) to open `panel.html?tab=<id>` as a popup window. The window connects to the tab with `chrome.tabs.connect`, follows the session (`startApp` with `followOnly`), and takes the pass keys and Review's keys anywhere in it. While a window is connected the docked panel steps aside (Veo full width); Dock, or closing the window, brings it back. The tab keeps the video, overlays, timeline rows and its own keys.
  - **Halves.** Once Veo has both "Half start" markers, the half comes only from the video. Tag shows it read-only beside the match time, and every event with a `videoTime` is re-assigned to its half. The app header, with H1 / H2 / Match, only appears on Stats. Without the markers, H1/H2 buttons beside the time are the fallback.
  - **Views.** It adds the "Veo events" jump list (small, collapsed, at the bottom of the panel: a fallback), and Setup / Tag / Review / Stats views that replace the Review and Stats & Export tabs.
    - Setup takes the team names and scorebar out of the header and top strip, and shows a checklist (`SetupCard`, with calibration and attack from `VideoPlace.status()`, sent with the video state as `cam`).
    - Review and Stats open on the whole match. On Stats, H1 / H2 / Match only filter what's shown; playback doesn't move them.
  - **Take data from Veo rather than asking for it again.** Video time, halves (from the "Half start" markers) and team names all come from Veo where it has them. Manual controls are only a fallback for when Veo's data is missing.
  - A **Hide** button in the panel's top bar collapses the panel. It removes `livetag-on` from `<html>`, so Veo goes back to full width and its own look, and shows a "Live Tag" tab on the right edge to bring the panel back. The panel stays mounted while hidden, so tagging, autosave and half tracking keep running.
  - `styles.css` is reused inside the shadow root. `:root` becomes `:host`, `body` becomes `.lt-body`, and `@media (max-width)` becomes `@container`, so layouts respond to the 440px panel rather than the window (`PANEL_CSS` in `ext/ui/Panel.tsx`; the detached window uses the same, full width). `ext.css` holds the panel-only overrides. Its rules must be at least as specific as the `styles.css` rules they override. A hide rule once lost to a more specific show rule, and the "Match view, tagging is disabled" note appeared in the panel.
  - **All knowledge of Veo's page is in `veo.ts`** (video lookup, timeline markers, half starts, team names from the title), and `veo-skin.css` restyles Veo's page. Both use only Veo's readable class names (`section.player`, `.progress-bar-markers .marker[aria-label]`, `.match-information .title-text`, `#root`). Never use the hashed ones (`name_part__hash`), which change every Veo release. When Veo changes its markup, fix it there.
  - Only Veo's default follow-cam view is supported. The panorama view may not use a `<video>`.
  - **Our tags on Veo's timeline** (`timeline-rows.ts`). Veo's multidimensional timeline under the player gets extra rows under its own: one per event type we've tagged against the video, with ticks that seek on click. They are our own elements, placed absolutely over the timeline's chart and sidebar. Veo's D3 SVG is never touched, and nothing is created as a Veo event. `veo.ts` `readTimeline` finds where 0s sits and the pixels per second from the axis tick labels. The timeline pans under a fixed playhead and zooms, so a frame loop follows it.
  - **Placing map items on the video** (`video-place.ts`, `projection.ts`). `veo.ts` `loadCameraData` fetches Veo's videos API for the follow-cam render's `render_settings` (calibration and field) and `camera_directions` (yaw, pitch and vertical FOV per frame, indexed at 29.97fps, one frame behind). `projection.ts` repeats the maths of Veo's own "Draw on pitch": click → ground → map, and back for the "Show lines" overlay. Across the pitch it uses the fraction between Veo's touchlines. Along it, a per-match calibration (click halfway, then a 22) is stored in `chrome.storage.local` under `livetag-cal:<slug>`, outside the match file. Those file links are signed and carry Veo's token: like the video src, never log or store them.
  - **Maps are always portrait with our attack going up**, in both builds and the deck; items are stored that way (y = 0 the end we attack). Projection works in the camera's frame (y = 0 the camera-left dead-ball line, x = 0 the near touchline), so `video-place.ts` turns a video click through 180° when we attack camera-right. Which end we attack in the first half is set per match with the "H1 attack" button, stored under `livetag-attack:<slug>` in `chrome.storage.local` (camera-relative, like the calibration), and swapped for the second half (the half comes from the video, else the half being tagged). Map clicks go through `addMapItem` in `interaction.ts`, shared by the pitch and the video.

## Editing files

Use the Edit or Write tool rather than `python3` (or `node`/`sed`) scripts to change files, unless a script does the job much better, such as the same change across many files. Scripts prompt for permission every time; Edit doesn't.

## Style

Help text isn't left on screen: it goes in an ⓘ icon, `<Info tip="…"/>` (`ui/common.tsx`), usually in the card's `<h3>`. It shows on hover, or on a tap through focus.

Match the existing code: compact function components reading `state` directly, string-concatenated SVG where it's shared with the deck, `'single quotes'`, British spelling in UI text and identifiers (`colour`, `Defence`). Comments explain *why*.
