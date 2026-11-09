/* Each build's way in loads: the sport's data and code are reached through
   modules that import each other, and a module read before it's made fails
   only when loaded, in the order that build loads them. Each is loaded
   fresh here, from its own first module. */

import { beforeEach, expect, test, vi } from 'vitest';

beforeEach(() => { vi.resetModules(); });

const ENTRIES = [
  '../../src/ui/WebApp',          // the web build (main.tsx renders it)
  '../../src/ext/ui/Panel',       // the extension's panel and windows
  '../../src/ext/passes',
  '../../src/catalogue',
  '../../src/track',
  '../../src/stats',
  '../../src/infer',
  '../../src/sanitize',
  '../../src/deck/slides',
  '../../src/textExport',
  '../../src/report',             // the reports: metrics, templates, the text
  '../../src/report/text',
  '../../src/deck',
];

test.each(ENTRIES)('%s loads', async path => {
  const m = await import(path);
  expect(Object.keys(m).length).toBeGreaterThan(0);
});
