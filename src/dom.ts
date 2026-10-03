/* The app lives either in the page's own document (web build) or inside a
   shadow root on someone else's page (Veo extension), so every lookup goes
   through the root set at mount time. */
let root: Document | ShadowRoot = document;

export function setRoot(r: Document | ShadowRoot){ root = r; }
export function appRoot(): Document | ShadowRoot { return root; }

/** Look up an element by id; the markup is fixed, so a miss is a bug. */
export function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = root.getElementById(id);
  if(!el) throw new Error('missing element #'+id);
  return el as T;
}

export const $input = (id: string) => $<HTMLInputElement>(id);

export function $$<T extends Element = HTMLElement>(selector: string): NodeListOf<T> {
  return root.querySelectorAll<T>(selector);
}

/** The .app wrapper — carries the mode classes (viewonly, veo-mode). */
export function appEl(): HTMLElement {
  const el = root.querySelector<HTMLElement>('.app');
  if(!el) throw new Error('missing .app');
  return el;
}

export function teamName(): string { return $input('teamName').value; }
export function oppName(): string { return $input('oppName').value; }
