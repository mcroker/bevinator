import { afterEach, expect, test } from 'vitest';
import { state } from '../../../../state';
import { dismissPrompt, promptType, resolvePrompt, startPrompt } from '../../../../tagging';

/* Quick mode's outcome prompt: any type's whose Quick button asks
   (rugby's kick from hand). A good result is its answer; Dismiss is its
   other outcome, and so is one left open when the next comes. */
afterEach(() => { state.events = []; state.pendingKickId = null; });

test('a kick from hand: asked, answered, dismissed', () => {
  state.currentHalf = 1;
  startPrompt('kick');
  expect(promptType()).toBe('kick');
  resolvePrompt('entry22');
  expect(state.events.map(e => [e.type, e.outcome])).toEqual([['kick', 'entry22']]);
  expect(promptType()).toBeNull();
  startPrompt('kick');
  startPrompt('kick');
  dismissPrompt();
  expect(state.events.map(e => e.outcome)).toEqual(['entry22', 'none', 'none']);
});
