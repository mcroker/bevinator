import { afterEach, expect, test } from 'vitest';
import { state } from '../../../../state';
import { cardCheck, cardDef } from '../../../../matchcard';
import type { TagEvent } from '../../../../types';

/* The match card is the sport's (its `matchCard`): rugby reads the RFU's;
   the check against what was tagged is the sport's lines, then the score. */
const ev = (e: Partial<TagEvent>): TagEvent => ({id: 'e', type: 'try', half: 1, time: '00:00', ...e});
const tick = () => new Promise<void>(r => queueMicrotask(r));
const team = (name: string, pts: number, tries: number) => ({name, pts, tries, players: []});

afterEach(() => { state.card = null; state.events = []; });

test("rugby's card: its tries, then the score, beside what was tagged", async () => {
  expect(cardDef()).toMatchObject({file: 'PDF', scores: 'tries'});
  state.card = {date: '', home: team('Visitors', 0, 0), away: team('Twrfc', 12, 2), ours: 'away', scoring: []};
  state.events = [ev({id: 't1', attrs: {side: 'us'}})];
  await tick();
  expect(cardCheck()).toBe('Tagged: our tries 1 (card 2), score 5–0 (card 12–0)');
  state.events = [ev({id: 't1', attrs: {side: 'us'}}), ev({id: 't2', attrs: {side: 'us'}}), ev({id: 'c1', type: 'goalKick', outcome: 'made', attrs: {side: 'us', kind: 'conversion'}})];
  await tick();
  expect(cardCheck()).toBeNull();
});

// A stray ] in a page's text (no array open) threw a TypeError, shown as
// the import's message: now it's nothing, and a card with no team sheet
// says so.
test('a PDF with a stray ] reads as no team sheet, not a crash', async () => {
  const {readMatchCard} = await import('../../logic/cardpdf');
  const pdf = new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<< /Length 30 >>\nstream\nBT ] (Hello) Tj [ <00> (A) ] TJ ET\nendstream\nendobj\n');
  await expect(readMatchCard(pdf)).rejects.toThrow('No team sheet');
});
