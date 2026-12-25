export type LazyModule<T> = {
  /** Loads the module once. A failed load is forgotten, so the next call tries again. */
  (): Promise<T>;
  /** The module if it has loaded. */
  peek(): T | undefined;
};

/** Replaces `lazyModule` of solid-js. */
export function lazyModule<T>(load: () => Promise<T>): LazyModule<T> {
  let loaded: { module: T } | undefined;
  let loading: Promise<T> | undefined;
  const start = () =>
    (loading ??= load().then(
      (module) => {
        loaded = { module };
        return module;
      },
      (error: unknown) => {
        loading = undefined;
        throw error;
      },
    ));
  return Object.assign(start, { peek: () => loaded?.module });
}
