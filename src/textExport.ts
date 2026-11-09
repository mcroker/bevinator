/* The text summary: a report as text (report/text.ts), copied or downloaded. */

import { flash } from './flash';
import { reportById } from './report';
import { reportText } from './report/text';

/** A report's text (the match report's unless said); `player` for the player report. */
export const buildExportText = (id = 'match', player?: number): string => reportText(reportById(id), player);

export function copyExport(id?: string, player?: number){
  const text = buildExportText(id, player);
  // Refused in a window without the focus (a detached one), or by the browser: say so.
  const done = navigator.clipboard?.writeText(text) ?? Promise.reject(new Error('no clipboard'));
  done.then(() => flash('copy', 'Copied ✓', false, 2000), () => flash('copy', "Couldn't copy: use Download .txt", true, 4000));
}

export function downloadExport(id?: string, player?: number){
  const text = buildExportText(id, player);
  const blob = new Blob([text], {type:'text/plain'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = reportById(id).id+'-summary.txt';
  a.click();
  URL.revokeObjectURL(url);
}
