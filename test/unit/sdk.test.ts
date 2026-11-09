/* A sport is a plugin: it imports from the app only through the SDK
   (src/sport-sdk/), and its data modules only through the SDK's data half,
   as they're read while the app's modules load. Everything a sport's
   index.ts imports, by value and not through its `logic` loader, is data.
   Its tests (its test/ folder) test the app with it, so they reach the
   app and the test kit (test/) as they need. */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

const SRC = resolve(__dirname, '../../src');
const SPORTS = join(SRC, 'sports');
const SDK = join(SRC, 'sport-sdk', 'index.ts'), SDK_DATA = join(SRC, 'sport-sdk', 'data.ts');

interface Import { to: string; typeOnly: boolean; dynamic: boolean }

const files = (dir: string): string[] => readdirSync(dir).flatMap(f => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
});

function importsOf(file: string): Import[] {
  const s = readFileSync(file, 'utf8'), out: Import[] = [];
  const at = (spec: string) => {
    const base = resolve(dirname(file), spec);
    for(const p of [base+'.ts', base+'.tsx', join(base, 'index.ts')]) try { if(statSync(p).isFile()) return p; } catch { /* next */ }
    return base;
  };
  for(const m of s.matchAll(/^(?:import|export)\s+(type\s+)?([^;]*?)\s+from\s+'([^']+)'/gm)){
    const named = m[2].match(/^\{([^}]*)\}$/);
    // `import { type A, type B }` is types only too.
    const typeOnly = !!m[1] || (!!named && named[1].split(',').map(x => x.trim()).filter(Boolean).every(x => x.startsWith('type ')));
    out.push({to: at(m[3]), typeOnly, dynamic: false});
  }
  for(const m of s.matchAll(/import\('([^']+)'\)/g)) out.push({to: at(m[1]), typeOnly: false, dynamic: true});
  return out;
}

const sportDirs = readdirSync(SPORTS).map(d => join(SPORTS, d)).filter(d => statSync(d).isDirectory());

describe.each(sportDirs.map(d => [relative(SRC, d), d]))('%s', (_, dir) => {
  const own = (p: string) => !relative(dir, p).startsWith('..');

  test('imports from the app only through the SDK', () => {
    const wrong = files(dir).filter(f => !relative(dir, f).startsWith('test/')).flatMap(f => importsOf(f).filter(i => !own(i.to) && i.to !== SDK && i.to !== SDK_DATA)
      .map(i => relative(SRC, f)+' → '+relative(SRC, i.to)));
    expect(wrong).toEqual([]);
  });

  test("its data uses only the SDK's data half", () => {
    // Its data: what index.ts reaches by value, not through `logic`.
    const data = new Set<string>(), todo = [join(dir, 'index.ts')];
    while(todo.length){
      const f = todo.pop()!;
      if(data.has(f)) continue;
      data.add(f);
      for(const i of importsOf(f)) if(own(i.to) && !i.typeOnly && !i.dynamic) todo.push(i.to);
    }
    const wrong = [...data].flatMap(f => importsOf(f).filter(i => i.to === SDK && !i.typeOnly).map(() => relative(SRC, f)));
    expect(wrong).toEqual([]);
  });
});
