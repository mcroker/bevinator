import { describe, expect, test } from 'vitest';
import { deleteField } from 'firebase/firestore';
import { matchDocFields } from '../../src/sync/sync';
import { state } from '../../src/state';

/* The match doc written when a match is first shared (seedOps) or replaced
   by a file. It once left the workflow out, so a Simple or Custom match
   uploaded from this device read as everyone else's default. */
describe('the match doc from the local match', () => {
  test('carries the workflow and Custom settings', () => {
    state.workflow = 'custom';
    state.custom = {passes: ['setup', 'tag', 'stats'], locate: [], players: [], off: []};
    const f = matchDocFields();
    expect(f.workflow).toBe('custom');
    expect(f.custom).toEqual(state.custom);
  });

  test('leaves out what the match has not got, or deletes it when replacing', () => {
    state.workflow = 'simple';
    state.custom = null;
    state.summary = '';
    expect('custom' in matchDocFields()).toBe(false);
    expect('summary' in matchDocFields()).toBe(false);
    const r = matchDocFields(deleteField());
    expect(r.custom).toEqual(deleteField());
    expect(r.summary).toEqual(deleteField());
  });

  test("never says who made it: replacing keeps the creator, Veo's recording and progress", () => {
    const f = matchDocFields(deleteField());
    for(const k of ['createdAt', 'createdBy', 'veoSlug', 'progress']) expect(k in f).toBe(false);
  });
});
