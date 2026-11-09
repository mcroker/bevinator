import { afterEach, expect, test, vi } from 'vitest';
import { copyExport } from '../../src/textExport';
import { state } from '../../src/state';

/* Copy text in a window without the focus (a detached one) is refused by
   the browser: it failed with nothing said, and an unhandled rejection. */
afterEach(() => { vi.unstubAllGlobals(); });

test('a copy the browser refuses says so', async () => {
  vi.stubGlobal('navigator', {clipboard: {writeText: () => Promise.reject(new DOMException('no focus', 'NotAllowedError'))}});
  copyExport();
  await new Promise(r => setTimeout(r, 0));
  expect(state.msg.copy).toMatchObject({error: true});
  expect(state.msg.copy?.text).toMatch(/Couldn't copy/);
});

test('one it takes says Copied', async () => {
  const writeText = vi.fn(async () => {});
  vi.stubGlobal('navigator', {clipboard: {writeText}});
  copyExport();
  await new Promise(r => setTimeout(r, 0));
  expect(writeText).toHaveBeenCalledOnce();
  expect(state.msg.copy?.text).toBe('Copied ✓');
});
