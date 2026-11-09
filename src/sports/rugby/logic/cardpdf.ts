/* Reads the RFU match card PDF (rugby's `matchCard`, logic.ts; the app's
   matchcard.ts has what's done with it).
   Not with pdf.js (a megabyte, and a worker the single-file build and the
   content script can't load): GMS writes plain text runs, `x y Td (TEXT) Tj`,
   in deflated page streams, so inflating them and reading the runs with
   their places is enough. Pure: no state. */

import type { CardTeam, MatchCard } from '../../../sport-sdk/data';

interface Run { x: number; y: number; s: string }

/* A page's text is a few kilobytes: a stream that inflates past this is
   no match card's, and is given up rather than fill the memory. */
const INFLATE_MAX = 8 << 20;

async function inflate(b: Uint8Array): Promise<string> {
  const reader = new Blob([new Uint8Array(b)]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for(;;){
    const {done, value} = await reader.read();
    if(done) break;
    size += value.length;
    if(size > INFLATE_MAX){ void reader.cancel(); throw new Error('Too big for a match card page.'); }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for(const p of parts){ all.set(p, at); at += p.length; }
  return latin1(all);
}

const latin1 = (b: Uint8Array) => { let s = ''; for(let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return s; };

/** Each page's content, in the file's order (GMS writes the pages in order). */
async function pageStreams(bytes: Uint8Array): Promise<string[]> {
  const src = latin1(bytes);
  const out: string[] = [];
  const re = /<<((?:[^<>]|<<[^<>]*>>)*)>>\s*stream\r?\n/g;
  for(let m; (m = re.exec(src));){
    const dict = m[1], start = m.index + m[0].length;
    // Fonts (Length1…), images: not text.
    if(/\/Length[123]|\/Subtype|\/Type/.test(dict)) continue;
    const len = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dict);
    const end = len ? start + Number(len[1]) : src.indexOf('endstream', start);
    if(end < start) continue;
    const raw = bytes.subarray(start, end);
    try{
      const text = /\/FlateDecode/.test(dict) ? await inflate(raw) : latin1(raw);
      if(/\bBT\b/.test(text)) out.push(text);
    }catch{ /* not a stream we can read */ }
  }
  return out;
}

/** A PDF literal string's bytes as text. */
function unescape(lit: string): string {
  return lit.replace(/\\([nrtbf()\\]|[0-7]{1,3}|\r?\n)/g, (_, c: string) =>
    /^[0-7]/.test(c) ? String.fromCharCode(parseInt(c, 8)) : ({n: '\n', r: '\r', t: '\t', b: '', f: '', '(': '(', ')': ')', '\\': '\\'} as Record<string, string>)[c] ?? '');
}

/** The text runs on a page and where they start. Only what GMS uses:
    Td / TD / Tm / TL / T* placing, Tj / TJ / ' showing. */
function runs(content: string): Run[] {
  const out: Run[] = [];
  const tok = /\((?:\\[\s\S]|[^\\)])*\)|<[0-9A-Fa-f\s]*>|\[|\]|-?\d*\.?\d+|\/[^\s/<>[\]()]+|[A-Za-z'"*]+/g;
  let ops: (number | string)[] = [], arr: string[] | null = null;
  let x = 0, y = 0, lx = 0, ly = 0, lead = 0;
  const show = (s: string) => {
    // Two-byte (CID) strings are blanks on the card.
    if(s.includes('\0')) return;
    const t = s.replace(/\s+/g, ' ').trim();
    if(t) out.push({x, y, s: t});
  };
  for(let m; (m = tok.exec(content));){
    const t = m[0];
    if(t[0] === '('){ (arr ?? ops).push(unescape(t.slice(1, -1))); continue; }
    // A hex string: a CID one, a blank on the card (show), inside a TJ array too.
    if(t[0] === '<'){ (arr ?? ops).push(''); continue; }
    if(t === '['){ arr = []; continue; }
    // A stray ] (no array open) is nothing, not a crash.
    if(t === ']'){ if(arr) ops.push(arr.join('')); arr = null; continue; }
    if(/^-?[\d.]/.test(t)){ if(!arr) ops.push(Number(t)); continue; }
    if(t[0] === '/'){ ops.push(t); continue; }
    const n = (i: number) => Number(ops[ops.length - i]) || 0;
    switch(t){
      case 'BT': x = y = lx = ly = 0; break;
      case 'Td': case 'TD': lx += n(2); ly += n(1); x = lx; y = ly; if(t === 'TD') lead = -n(1); break;
      case 'Tm': lx = x = n(2); ly = y = n(1); break;
      case 'TL': lead = n(1); break;
      case 'T*': ly -= lead; x = lx; y = ly; break;
      case 'Tj': case 'TJ': show(String(ops[ops.length - 1] ?? '')); break;
      case "'": ly -= lead; x = lx; y = ly; show(String(ops[ops.length - 1] ?? '')); break;
    }
    ops = [];
  }
  return out;
}

/** Runs on one line (within a point), left to right; lines top down. */
function lines(rs: Run[]): Run[][] {
  const out: Run[][] = [];
  for(const r of rs.slice().sort((a, b) => b.y - a.y || a.x - b.x)){
    const last = out[out.length - 1];
    if(last && Math.abs(last[0].y - r.y) < 1) last.push(r); else out.push([r]);
  }
  return out;
}

/** "MACDONALD-BROWN TOBY" → "Toby Macdonald-Brown": GMS writes the surname first. */
export function cardName(raw: string): string {
  const words = raw.trim().split(/\s+/).map(w => w.toLowerCase().replace(/(^|[-'’])(\p{L})/gu, (_, a: string, b: string) => a+b.toUpperCase()));
  return words.length > 1 ? [words[words.length - 1], ...words.slice(0, -1)].join(' ') : words.join('');
}

const blankTeam = (): CardTeam => ({name: '', pts: null, tries: null, players: []});

/** Read a match card PDF. Throws when it doesn't look like one. */
export async function readMatchCard(bytes: Uint8Array): Promise<MatchCard> {
  if(latin1(bytes.subarray(0, 5)) !== '%PDF-') throw new Error('Not a PDF.');
  const pages = (await pageStreams(bytes)).map(c => lines(runs(c)));
  const card: MatchCard = {date: '', home: blankTeam(), away: blankTeam(), ours: 'home', scoring: []};
  const sheet = pages.find(p => p.some(l => l.some(r => r.s === 'HOME TEAM:')) && p.some(l => l.some(r => /^\d{1,2}$/.test(r.s))));
  if(!sheet) throw new Error('No team sheet in this PDF: is it an RFU match card?');

  // The header: names, points and tries; the 'V' between the teams splits the page.
  let mid = 280;
  for(const l of sheet){
    const ts = l.map(r => r.s);
    const h = ts.indexOf('HOME TEAM:'), a = ts.indexOf('AWAY TEAM:');
    if(h >= 0 && a > h){
      card.home.name = ts[h + 1] !== 'AWAY TEAM:' ? ts[h + 1] ?? '' : '';
      card.away.name = ts[a + 1] ?? '';
      const pts = (part: string[]) => { const m = /PTS\s*(\d+)/.exec(part.join(' ')); return m ? Number(m[1]) : null; };
      card.home.pts = pts(ts.slice(h, a));
      card.away.pts = pts(ts.slice(a));
      const v = l.find(r => r.s === 'V');
      mid = v ? v.x : (l[a].x - 6);
    }
    for(const r of l){
      const tries = /TRIES SCORED:\s*(\d+)/.exec(r.s);
      if(tries) (r.x < mid ? card.home : card.away).tries = Number(tries[1]);
      const date = /^Date:\s*(\S+)/.exec(r.s);
      if(date) card.date = date[1];
    }
  }

  // The sheets: a shirt number, then the name, on each side of the line;
  // a 'Y' in the FR column marks a front-rower. From the column heads down
  // to the club's registered players.
  let on = false;
  for(const l of sheet){
    if(l.some(r => r.s === 'FR')){ on = true; continue; }
    if(l.some(r => /Club Registered Players/i.test(r.s))) break;
    if(!on) continue;
    for(const [team, side] of [[card.home, l.filter(r => r.x < mid)], [card.away, l.filter(r => r.x >= mid)]] as const){
      if(side.length < 2 || !/^\d{1,2}$/.test(side[0].s) || !/\p{L}/u.test(side[1].s)) continue;
      const num = Number(side[0].s);
      if(num < 1 || team.players.some(p => p.num === num)) continue;
      team.players.push({num, name: cardName(side[1].s), ...(side.slice(2).some(r => r.s === 'Y') ? {fr: true} : {})});
    }
  }

  // The scoring sequence, where it was filled in: a minute, what, the score.
  for(const p of pages){
    let inSeq = false;
    for(const l of p){
      const all = l.map(r => r.s).join(' ');
      if(/SCORING SEQUENCE/i.test(all)){ inSeq = true; continue; }
      if(/KICKING RECORD|REPLACEMENT|DISCIPLINE|HOME TEAM:/i.test(all)){ inSeq = false; continue; }
      if(!inSeq || !/^\d{1,3}$/.test(l[0].s)) continue;
      const rest = l.slice(1).map(r => r.s);
      const score = rest.find(s => /^\d+\s*[:\-–]\s*\d+$/.test(s)) ?? '';
      card.scoring.push({min: Number(l[0].s), text: rest.filter(s => s !== score).join(' · '), score: score.replace(/\s+/g, '')});
    }
  }

  if(!card.home.players.length && !card.away.players.length) throw new Error('No players found on this match card.');
  return card;
}
