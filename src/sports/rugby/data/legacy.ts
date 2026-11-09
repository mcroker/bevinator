/* Older rugby files' event fields that no longer exist, read as today's
   (sanitize.ts cleanEvent, through sport().legacyEvent). The type names
   that changed are LEGACY in catalogue.ts. */

import type { LegacyEvent } from '../../../sport-sdk/data';
import { KICK_OUTCOMES } from './kicks';

export const legacyEvent: LegacyEvent = {
  // A pre-v14 kick's detail is its outcome, and no detail meant no advantage.
  outcome: (type, raw) => type === 'kick' && 'detail' in raw
    ? (KICK_OUTCOMES.some(o => o.key === raw.detail) ? raw.detail : 'none') : undefined,
  // A scrum's penalty, before it was Awarded with Won by: for us won it,
  // against us lost it.
  attrs: (type, given, e) => {
    if(type !== 'scrum' || e.attrs.award || (given.penalty !== 'for' && given.penalty !== 'against')) return;
    e.attrs.award = 'penalty';
    if(!e.outcome || e.outcome === 'notCompleted') e.outcome = given.penalty === 'for' ? 'won' : 'lost';
  },
};
