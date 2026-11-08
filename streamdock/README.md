# Live Tag on a StreamDock pad

Live Tag can show the buttons for the pass you're on across the 15 keys of a Mirabox StreamDock pad. Pressing a key does the same as clicking that button in the panel. The top two rows are the pass's own buttons. The bottom row is the video controls: ‹ Prev, −5 s, Play / Pause, +5 s and Next ›.

If the pad isn't plugged in or StreamDock isn't running, Live Tag works as normal and checks for the pad again every 15 seconds.

## Install (once per Mac)

1. In this repo, run `npm run install:pad`. It builds the plugin and copies `com.twrfc.livetag.sdPlugin` into `~/Library/Application Support/HotSpot/StreamDock/plugins/`.
2. Quit StreamDock and open it again.
3. In StreamDock, import the scene `streamdock/Live Tag.streamDockProfile` (made by `npm run build:pad`), then choose the **Live Tag** scene. It already has the **Live Tag key** action on all 15 keys, which the plugin needs because it only sees keys that have its action on them. The scene is for the Stream Dock 293, which StreamDock calls `StreamDock[293V2]`; for another model, change `DEVICE` in `scene.mjs`.
4. Reload the extension in `chrome://extensions`, then refresh the Veo tab. If you're using `/harness.html` from `npm run dev`, just open it.

The keys show "Live Tag" until Live Tag connects. After that they change with the pass you're on.

To update the plugin later, run `npm run install:pad` again and restart StreamDock.

## How it works

- `plugin.ts` is the plugin. StreamDock runs it with its built-in Node 20. The plugin relays key images from Live Tag to the keys, and key presses back to Live Tag. It knows nothing about rugby.
- It listens on `127.0.0.1:38731`, and only for the extension or a page on `localhost`.
- On the Live Tag side, `src/ext/pad.ts` decides what goes on the keys (each pass's `pad` in `src/ext/passes.ts`) and draws them. `src/padLink.ts` holds the connection.
