# TODO

## Needs doing

- [ ] **Escape event text in the event log.** `render()` in `src/render.ts` puts `e.time` and the fallback label (`e.type`, for unknown types) into `innerHTML` unescaped. Both come straight from a match file or autosave, so an opened match file could inject HTML. In the extension that HTML runs inside Veo's page, while the user is logged in to Veo. Escape both, e.g. with `escapeXml` from `src/maps/tools.ts`. The original v12 HTML has the same gap.

## Needs testing (extension)

- [ ] **Tagging / Stats / Match Details views.** Check in Veo: Stats opens on the full match, with the tagging tabs and Veo events hidden; its H1 / H2 / Match buttons filter the stats and log and aren't moved by playback. Tagging returns to the last tab, and to the video's half (or the last half when Veo has no half markers). An autosave left in Match view should open on Tagging. Match Details shows the team names and score (editing a name updates the score labels and autosaves), and switching to it and back keeps the half.
- [ ] **Exports from inside Veo:** deck, match file and text summary. They use the same code as the web build but weren't exercised in Veo, because they download real files. Also open a match file saved in the extension in the web build. It should load, with `videoTime` simply ignored.
- [ ] **Veo's panorama/interactive view.** Only the follow-cam `<video>` was checked. If panorama uses something else (canvas or WebGL), the panel should show a "switch to the standard view" message instead of failing silently. Right now nothing handles that case.
- [ ] **Hide/show panel.** Check that Hide gives Veo its full width and normal look, that the "Live Tag" tab on the right edge brings the panel back, and that the tab's rotated corners and border sit right. Tagging and autosave should keep working while hidden.
- [ ] **A recording without both of Veo's "Half start" markers.** Times should fall back to raw video time, labelled "Video time", with H1/H2 buttons beside it as the manual fallback. This hasn't been checked on a real recording.
- [ ] **Panel header:** one "Live Tag" title with the version (V12) beside it; the app's own header only appears on Stats, holding H1 / H2 / Match.
- [ ] **Halves from Veo's markers.** With both markers, Tagging shows the half read-only beside the match time (no header, no H1/H2 buttons), and every event with a `videoTime` is moved to the half its video time falls in (including ones tagged before the markers appeared).

- [ ] **Placing map items on the video, on other matches.** Checked only on the u14blue match (27 Sep 2026): after calibration the drawn halfway, 22 and 15m lines sat on the painted ones, and taps and drags landed in the right place. Still to check: a different pitch and camera set-up; the text tools (`prompt()` over Veo); Esc; the "Switch to the standard view" message in Veo's panorama view; and that hiding the panel or leaving the match removes the layer over the video. Check too that no `veocdn` URL ever appears in the console or in `chrome.storage.local`.
- [ ] **Attack-up maps in the extension.** Set "H1 attack" and place on the video in each half: a click near the end we attack should land at the top of the map, and the near touchline should sit on the left when we attack camera-left and the right when we attack camera-right. Check the 4m surround (a click just over a line lands on it), that placing refuses until H1 attack is set, and that the portrait map fits the panel comfortably. Maps placed on the video before this change were stored camera-left-at-top, so any from a match where we attacked camera-right in that half are now upside down.
- [ ] **Our rows on Veo's timeline.** Checked on the u14blue match (27 Sep 2026). Our rows sat under Veo's with the labels lined up; ticks stayed aligned during playback and at 200% zoom; clicking a tick played from 3s before; Hide removed the rows; and closing and reopening the timeline kept them. Still to check: undo and a kick's outcome updating the rows; "Customize timeline" changing Veo's row count, so ours move up or down; enough tagged types that our rows overflow and scroll with their labels; and a narrower window.

## Later / nice to have

- [ ] **Attack direction in the deck.** The screen map shows "▲ ATTACK" in the surround; the deck's map images don't, so the slide could say which way is attack.
- [ ] **Calibrate with the try line too.** Calibration uses halfway and a 22 (28m apart on the map), and the try lines are extrapolated. Pitches range from 94m to 100m between try lines, so near the try line a placement can be about 1.5m out. A third click on a try line would fix that.

- [ ] **Extension icon:** `src/ext/public/manifest.json` has no icons, so Chrome shows a generic one.
- [ ] **Turn Veo events into draft tags.** At the moment the Veo events list only seeks. Veo doesn't say who won a scrum or who scored, so any import would need a quick confirm step per event.
- [ ] **Glossary slide:** `addGlossarySlide` in `src/deck/slides.ts` is built but not added to the deck. Decide whether to include it or delete it.
- [ ] **Upgrade Node to ≥ 22.12** (`asdf` has 22.22.0) so Vite can move from 6 to 8.
- [ ] **`npm audit`: 5 high-severity advisories.** All denial-of-service bugs that only matter when fed hostile input:
  - `braces`, via `vite-plugin-singlefile` → `micromatch`. Build-time only.
  - `image-size`, via `pptxgenjs@4.0.1`. Probably never reached in the browser, because images are passed as data URIs with explicit sizes.

  `npm audit fix --force` would downgrade both packages, so don't run it. Wait for upstream fixes.
- [ ] **No git repo yet.** Run `git init` and commit before the next round of changes.
