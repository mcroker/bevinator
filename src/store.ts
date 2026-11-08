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

/** fn by its argument, worked out once per change: the stats are read by
    several views (and by each other) in one render. Kept only to the end
    of the task too, as some code reads them between changing state and
    calling changed(). */
export function perVersion<A, R>(fn: (a: A) => R): (a: A) => R {
  let at = -1;
  const cache = new Map<A, R>();
  return a => {
    if(at !== version){ at = version; cache.clear(); }
    if(!cache.has(a)){
      if(!cache.size) queueMicrotask(() => { at = -1; cache.clear(); });
      cache.set(a, fn(a));
    }
    return cache.get(a)!;
  };
}
