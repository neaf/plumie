// Router options for the tests that drive the router alone (router.test.ts, layout.test.ts). The base names every
// option RouterOptions requires, so a new required option fails the type check here instead of passing a test
// that production would break. A module a test doesn't give, and a member a stand-in lacks, throws with its name
// on use.
import type { RouterOptions } from '../../src/router.ts';

const guarded = <T extends object>(name: string, target: T): T => new Proxy(target, {
  get: (t, k) => {
    if (typeof k === 'symbol' || k === 'then' || k in t) return Reflect.get(t, k);
    throw new Error(`router test: ${name}.${k} isn't set up`);
  },
});
const unset = <T>(name: string): T => guarded(name, {}) as T;

export function routerOptions(parts: { [K in keyof RouterOptions]?: unknown }): RouterOptions {
  const base: RouterOptions = {
    sessions: unset('sessions'),
    transcripts: unset('transcripts'),
    publisher: unset('publisher'),
    menus: unset('menus'),
    store: unset('store'),
    marks: unset('marks'),
    bat: Promise.resolve(null),
    home: '/home-x',
    log: () => {},
  };
  const given = Object.fromEntries(Object.entries(parts).map(([k, v]) =>
    [k, v && typeof v === 'object' && !(v instanceof Promise) ? guarded(k, v) : v]));
  return { ...base, ...given } as RouterOptions;
}
