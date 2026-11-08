/* How often each action is used, by mouse, keyboard and the StreamDock
   pad, per pass: counts only, to see what's worth putting nearer to hand.
   One name per action across the three, so they compare: a key's KEY
   action ('dead'), a button's `data-usage` (the same name, or a field's
   choice, 'out:won'), a pad key's id.

   Each window keeps a tally; the host sends it every 30 s (and as the
   page goes) to this person's day on Firestore, usage/{email}/days/{date},
   as counts.{pass}.{source}.{action}, added to what's there. Other windows
   send theirs to the host (a command), as they have no Firestore of their
   own. Signed out, nothing is sent. No match, no Veo data: just the counts.
   Never Firebase Analytics. */

import { doc, increment, setDoc } from 'firebase/firestore';
import { firestore } from './sync/firebase';
import { currentAccount } from './sync/account';
import { state } from './state';
import { command, isHost, onCommand } from './session/link';
import { actionOf, onKeyRun } from './keys';

export type UsageSource = 'mouse' | 'key' | 'pad';
const SOURCES: UsageSource[] = ['mouse', 'key', 'pad'];
const FLUSH = 30_000;

/** 'pass|source|action' → times used, since the last send. */
type Tally = Record<string, number>;
let tally: Tally = {};
let timer: ReturnType<typeof setTimeout> | undefined;

/* A Firestore map key: no dots or slashes, short. */
const clean = (a: string) => a.replace(/[^\w:\-+ ]/g, '_').slice(0, 60);

/** Count one use of an action, on the pass on show. */
export function use(source: UsageSource, action: string){
  if(!action) return;
  add({[state.view+'|'+source+'|'+clean(action)]: 1});
}

/** What's counted and not yet sent (for checking it in the harness). */
export const pendingUsage = (): Tally => ({...tally});

function add(t: Tally){
  for(const [k, n] of Object.entries(t)) tally[k] = (tally[k] ?? 0) + n;
  timer ??= setTimeout(flush, FLUSH);
}

function flush(){
  clearTimeout(timer);
  timer = undefined;
  const t = tally;
  tally = {};
  if(!Object.keys(t).length) return;
  if(!isHost()){ command('usage', t); return; }
  void write(t);
}

async function write(t: Tally){
  const email = currentAccount().email;
  if(!email) return;
  const counts: Record<string, Record<string, Record<string, ReturnType<typeof increment>>>> = {};
  for(const [k, n] of Object.entries(t)){
    const [view, source, action] = k.split('|');
    ((counts[view] ??= {})[source] ??= {})[action] = increment(n);
  }
  const d = new Date(), day = d.getFullYear()+'-'+String(d.getMonth() + 1).padStart(2, '0')+'-'+String(d.getDate()).padStart(2, '0');
  try {
    await setDoc(doc(await firestore(), 'usage', email.toLowerCase(), 'days', day), {counts}, {merge: true});
  } catch(err){
    console.warn('Live Tag: usage not saved', err);
  }
}

/* Another window's tally: untrusted, so only well-formed counts. */
function received(raw: unknown){
  if(!raw || typeof raw !== 'object') return;
  const t: Tally = {};
  for(const [k, n] of Object.entries(raw as Record<string, unknown>)){
    const [view, source, action, extra] = k.split('|');
    if(extra !== undefined || !view || !action || !SOURCES.includes(source as UsageSource)) continue;
    if(typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 10_000) continue;
    t[clean(view)+'|'+source+'|'+clean(action)] = n;
  }
  add(t);
}

let started = false;
/** Once per page: the host takes the other windows' tallies; every
    window counts keys run from a key table and clicks on anything with a
    `data-usage`, and sends what it has as the page goes. */
export function startUsage(){
  if(started) return;
  started = true;
  onCommand('usage', received);
  onKeyRun((e, source) => { if(source) use(source, actionOf(e)); });
  // Capture, through shadow roots (the panel's): the nearest data-usage.
  document.addEventListener('click', e => {
    for(const n of e.composedPath()) if(n instanceof HTMLElement && n.dataset.usage){ use('mouse', n.dataset.usage); return; }
  }, true);
  addEventListener('pagehide', flush);
}
