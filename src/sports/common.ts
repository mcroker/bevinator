/* What every sport's config shares. A leaf module (no imports from the
   app), so a sport's data and the machinery that reads it (catalogue.ts)
   can both use it without an import cycle. */

/* Every side detail answers "who": Us / Them on the buttons, and its
   name before it in a label ("scored by us", eventLabel). */
export const US_THEM: [string, string][] = [['us','Us'], ['opp','Them']];
