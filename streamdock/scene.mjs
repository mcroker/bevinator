/* Writes "Live Tag.streamDockProfile": a StreamDock scene to import (in
   StreamDock: import scene), with the Live Tag key action on all fifteen
   keys, so nothing needs dragging. A scene file is a zip of one
   manifest.json, as StreamDock's own exports are: the device it's for,
   and an action per key by "column,row". Run by npm run build:pad. */

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

// The club's pad: a 293V2, three rows of five.
const DEVICE = 'StreamDock[293V2]', COLUMNS = 5, ROWS = 3;

const ALNUM = 'abcdefghijklmnopqrstuvwxyz0123456789';
const rand = n => Array.from({length: n}, () => ALNUM[Math.floor(Math.random() * ALNUM.length)]).join('');
const id = () => [8, 4, 4, 4, 12].map(rand).join('-');

const actions = {};
for(let col = 0; col < COLUMNS; col++) for(let row = 0; row < ROWS; row++)
  actions[col+','+row] = {ActionID: id(), Controller: 'Keypad', Name: 'Live Tag key', Settings: {}, State: 0, States: [{}], UUID: 'com.twrfc.livetag.key'};

const page = id().toUpperCase()+'.sdProfile';
const manifest = {Actions: actions, DeviceModel: '20GBA9901', DeviceSerialNumber: '', DeviceUUID: DEVICE, Name: 'Live Tag',
  Pages: {Current: page, Pages: [page]}, Version: '1.0'};

const out = resolve(import.meta.dirname, 'Live Tag.streamDockProfile');
const dir = mkdtempSync(join(tmpdir(), 'livetag-scene-'));
writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 4));
rmSync(out, {force: true});
execFileSync('zip', ['-q', '-X', out, 'manifest.json'], {cwd: dir});
rmSync(dir, {recursive: true});
console.log('Wrote '+out);
