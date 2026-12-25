/**
 * Test support only. The new-session fixture of ui/src makes a store for its skill menu, which the
 * tests of source-tests.config.mjs never open.
 */
export function createStore<T extends object>(state: T) {
  const setState = (change: (draft: T) => void): void => change(state);
  return [state, setState] as const;
}
