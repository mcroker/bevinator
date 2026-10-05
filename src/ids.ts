/* Ids for events, maps and map items. Several people may tag one shared
   match at once, so ids are random rather than counted, and each one is
   also its Firestore document id. Same shape as Firestore's auto-ids, made
   here so the app needs no Firebase when sharing is off. */
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  let id = '';
  for(const b of bytes) id += ALPHABET[b % 62];
  return id;
}

/** Safe to drop into an attribute or a Firestore path. Ids in files and
    shared matches come from elsewhere, so they are checked on the way in. */
export function validId(v: unknown): string | null {
  const s = typeof v === 'number' && Number.isFinite(v) ? String(v) : v;
  return typeof s === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(s) ? s : null;
}
