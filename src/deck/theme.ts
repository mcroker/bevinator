/* ---------------------------------------------------------------
   POWERPOINT EXPORT — graphite, unbranded
   One deck, two slides: H1 v H2 comparison, then Full Match.
---------------------------------------------------------------- */

/* Graphite — matches the tagging tool. Kept under the same key names so the
   slide code is unchanged; only the values move. */
export const BRAND = {
  navy:'0F131A', panel:'161B22', panelAlt:'2D333F',
  green:'1A3A20', amber:'F5A623', amberSoft:'F5A623',
  white:'E6E8EC', muted:'9AA3B2',
  positive:'4CAF6D', negative:'E8452C', steel:'9AA3B2'
};
export const HEAD = 'Barlow Condensed';
export const BODY = 'Barlow';

export function fmtPct(v: number | string | null | undefined){ return v===null||v===undefined ? '—' : v+'%'; }
export function fmtVal(v: number | string | null | undefined){ return v===null||v===undefined ? '—' : String(v); }
