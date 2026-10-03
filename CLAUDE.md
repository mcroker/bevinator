# Live Tag

Rugby match-tagging tool: tag events live during a match, view stats, draw pitch maps, and export a PowerPoint deck / text summary / JSON match file. Vanilla TypeScript + DOM, no UI framework.

Two builds from the same code:
- **Web:** an offline single HTML file for tagging pitch-side.
- **Chrome extension:** runs Live Tag as a panel inside Veo's recording page (`app.veo.co/matches/*`) and tags against Veo's video.

## Commands

- `npm run dev` — Vite dev server
- `npm run typecheck` — `tsc --noEmit` (strict)
- `npm run build` — typecheck, then build a **single self-contained** `dist/index.html`
- `npm run build:ext` — build the extension into `dist-ext/` (`content.js` + `manifest.json`); `npm run dev:ext` rebuilds on change. Load it via chrome://extensions → Developer mode → Load unpacked → `dist-ext/`, click reload there after each build, then refresh the Veo tab. Claude can't open chrome://extensions, so ask the user to reload it.

There are no tests; verify changes by running the app in a browser.

Outstanding work lives in `TODO.md`. Add anything left undone, untested or deferred there, and tick items off when they're finished.

## Constraints

- **The deliverable is one offline HTML file.** `vite-plugin-singlefile` inlines all JS/CSS (including pptxgenjs) so the tool and the deck export work with no connection. Don't add runtime fetches, CDN scripts, or code-split chunks. The Google Fonts `<link>` is the one exception: it falls back gracefully offline.
- **Vite is pinned to 6** because the local Node is 22.7. Vite 7/8 need Node ≥ 22.12 (`asdf` has 22.22.0 installed if you want to upgrade).
- **Keep save compatibility.** `STORAGE_KEY`, `FILE_FORMAT`, `FILE_FORMATS_ACCEPTED` and `FILE_VERSION` in `src/constants.ts` must stay as they are unless the change is deliberate. Users' autosaves and saved match files depend on them, and so does the separate "branded" build that shares the file format. `applySnapshot` treats loaded data as untrusted and fills in defaults; keep it that way. Legacy event type `entry22` is read as a carried 22m entry.
- **Event `videoTime`** (seconds into a recording) is optional and only set in the extension, so `FILE_VERSION` stayed 12 and match files move freely between the two builds.
- **The extension is private.** Load it unpacked or share it privately; don't publish it to the Chrome Web Store. It restyles Veo's page, and publishing that risks Veo's terms and trademark. Never read, store or log the Veo `<video>` src: it carries Veo's access token.
- `rugby-live-tag-v12.html` is the original single-file JS version and serves as a reference only. Don't edit it.

## Architecture

- `index.html`: all static markup, shared by both builds. Clickable elements use `data-action="fn"` and optionally `data-arg="..."`. One delegated click listener dispatches through the `actions` map in `src/app.ts`, so **a new button needs an entry there**. HTML generated at runtime (event log ✕, map tools, swatches, map chips) uses the same attributes. Inputs, checkboxes and textareas are wired by id in `mountApp`.
- **Mounting:** `src/app.ts` `mountApp({root, timeSource?, storage?, extraActions?})` resets state and wires the app to markup already in `root`. `src/main.ts` (web) mounts on `document`.
- **DOM lookups always go through `src/dom.ts`** (`$`, `$$`, `appRoot()`, `appEl()`), never `document.*`, because in the extension the app lives in a shadow root. Mode classes (`viewonly`, `veo-mode`) go on `.app`, not `body`.
- **Time:** `src/clock.ts` uses the match clock unless a `TimeSource` is set with `setTimeSource`; then `currentTime()` and `currentVideoSeconds()` read the video, and `seekVideo()` drives it. The extension's time source labels tags with match time within the half.
- **Autosave:** `src/persistence.ts` saves through a `StorageAdapter`. The web build uses `localStorage` with a resume prompt. The extension uses `chrome.storage.local`, one save per Veo match slug (`livetag:<slug>`), restored without asking (`autoResume`).
- `src/state.ts`: one mutable `state` object holds all app state. Modules read and write it directly.
- `render()` (`src/render.ts`) repaints every count, stat and the event log, then calls `saveState()`. Most mutations just push to `state.events` and call `render()`.
- `saveState()` does nothing until `state.storageArmed` is true. It gets armed once the user picks Resume or Start fresh, or when no autosave exists. This stops a fresh page from overwriting an autosave that hasn't been resumed yet.
- `computeStats(half)` (`src/stats.ts`) is the single source of the numbers. `Stats` is its inferred return type. Some ratios are `string | null` (from `.toFixed`) on purpose, so the UI, text export and deck show identical formatting.
- Halves: `1 | 2 | 'all'`. `'all'` is view-only (`.app` gets `.viewonly`, and tagging functions return early).
- `src/maps/`: pitch maps are SVG in pitch units (700×1200, plus a 210-unit key strip). `tools.ts` must stay free of `state` imports because `state.ts` imports `MAP_COLOURS` from it, and an import cycle would hit the TDZ.
- `src/observations.ts`: a rules engine (not an LLM) that drafts bullet text from the stats. Once the user edits the text (`observationsTouched`), it is no longer auto-regenerated.
- `src/deck/`: PptxGenJS slides (comparison, full match, observations, then maps two to a slide). The map key is drawn as native shapes in `key.ts`. `addGlossarySlide` exists but is not currently included.
- `src/ext/`, the extension:
  - `content.ts` watches the URL, because Veo moves between pages without reloading. It mounts the panel in a shadow root on `#livetag-host` and follows the video's `timeupdate` for the time display and the half. Once Veo has both "Half start" markers, the half comes only from the video: Tagging shows it read-only beside the match time (the app header, with H1 / H2 / Match, only appears on Stats) and every event with a `videoTime` is re-assigned to its half. Without them, H1/H2 buttons beside the time are the fallback. It also adds the "Veo events" jump list, and Tagging / Stats / Match Details views that replace the Stats & Export tab; Match Details takes the team names and scorebar out of the header and top strip (on Stats, H1 / H2 / Match only filter what's shown; playback doesn't move them).
  - **Take data from Veo rather than asking for it again.** Video time, halves (from the "Half start" markers) and team names all come from Veo where it has them. Manual controls are only a fallback for when Veo's data is missing.
  - A **Hide** button in the panel's top bar collapses the panel. It removes `livetag-on` from `<html>`, so Veo goes back to full width and its own look, and shows a "Live Tag" tab on the right edge to bring the panel back. The panel stays mounted while hidden, so tagging, autosave and half tracking keep running.
  - `styles.css` is reused inside the shadow root. `:root` becomes `:host`, `body` becomes `.lt-body`, and `@media (max-width)` becomes `@container`, so layouts respond to the 440px panel rather than the window. `ext.css` holds the panel-only overrides. Its rules must be at least as specific as the `styles.css` rules they override. A hide rule once lost to a more specific show rule, and the "Match view, tagging is disabled" note appeared in the panel.
  - **All knowledge of Veo's page is in `veo.ts`** (video lookup, timeline markers, half starts, team names from the title), and `veo-skin.css` restyles Veo's page. Both use only Veo's readable class names (`section.player`, `.progress-bar-markers .marker[aria-label]`, `.match-information .title-text`, `#root`). Never use the hashed ones (`name_part__hash`), which change every Veo release. When Veo changes its markup, fix it there.
  - Only Veo's default follow-cam view is supported. The panorama view may not use a `<video>`.
  - **Our tags on Veo's timeline** (`timeline-rows.ts`). Veo's multidimensional timeline under the player gets extra rows under its own: one per event type we've tagged against the video, with ticks that seek on click. They are our own elements, placed absolutely over the timeline's chart and sidebar. Veo's D3 SVG is never touched, and nothing is created as a Veo event. `veo.ts` `readTimeline` finds where 0s sits and the pixels per second from the axis tick labels. The timeline pans under a fixed playhead and zooms, so a frame loop follows it.
  - **Placing map items on the video** (`video-place.ts`, `projection.ts`). `veo.ts` `loadCameraData` fetches Veo's videos API for the follow-cam render's `render_settings` (calibration and field) and `camera_directions` (yaw, pitch and vertical FOV per frame, indexed at 29.97fps, one frame behind). `projection.ts` repeats the maths of Veo's own "Draw on pitch": click → ground → map, and back for the "Show lines" overlay. Across the pitch it uses the fraction between Veo's touchlines. Along it, a per-match calibration (click halfway, then a 22) is stored in `chrome.storage.local` under `livetag-cal:<slug>`, outside the match file. Those file links are signed and carry Veo's token: like the video src, never log or store them.
  - **Maps are always portrait with our attack going up**, in both builds and the deck; items are stored that way (y = 0 the end we attack). Projection works in the camera's frame (y = 0 the camera-left dead-ball line, x = 0 the near touchline), so `video-place.ts` turns a video click through 180° when we attack camera-right. Which end we attack in the first half is set per match with the "H1 attack" button, stored under `livetag-attack:<slug>` in `chrome.storage.local` (camera-relative, like the calibration), and swapped for the second half (the half comes from the video, else the half being tagged). Map clicks go through `addMapItem` in `interaction.ts`, shared by the pitch and the video.

## Style

Match the existing code: compact, string-concatenated HTML/SVG, `'single quotes'`, British spelling in UI text and identifiers (`colour`, `Defence`). Comments explain *why*.
