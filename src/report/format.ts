/* How every report writes a number: one set of helpers for the tiles, the
   Stats window, the text export and the deck, so a missing value reads
   the same everywhere ("—"). */

/** A value not known yet (no events to count, nothing tracked). */
export const NONE = '—';

type Maybe = number | string | null | undefined;
/** A percentage, or — . */
export const pc = (v: Maybe) => v == null ? NONE : v+'%';
/** A value as it is, or — . */
export const or = (v: Maybe) => v == null ? NONE : String(v);
/** "1 try", "2 tries". */
export const plural = (n: number, one: string, many = one+'s') => n+' '+(n === 1 ? one : many);
/** Metres with their sign: "+4.2 m". */
export const signed = (m: number) => (m >= 0 ? '+' : '')+m.toFixed(1)+' m';
