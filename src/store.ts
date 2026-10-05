/* One signal for "state has changed". Whatever changes `state` calls
   changed(); whatever draws from it (the React views, the autosave, the
   other windows of this session) subscribes. Several changes in one go
   (a tap that also marks the ball live, a batch from another device) are
   told once, a microtask later. */

let version = 0;
let queued = false;
const subs = new Set<() => void>();

export function changed(){
  version++;
  if(queued) return;
  queued = true;
  queueMicrotask(() => {
    queued = false;
    for(const fn of [...subs]) fn();
  });
}

export function subscribe(fn: () => void): () => void {
  subs.add(fn);
  return () => { subs.delete(fn); };
}

/** Bumped on every change: React's snapshot of the store. */
export const storeVersion = () => version;
