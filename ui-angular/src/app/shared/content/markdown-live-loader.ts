type LiveMarkdown = typeof import("@ui/components/markdown-live.ts");

let loading: Promise<LiveMarkdown> | undefined;
let loaded: LiveMarkdown | undefined;

/** Loads the renderer once. A failed import is forgotten, so a later call tries again. */
function load(): Promise<LiveMarkdown> {
  return (loading ??= import("@ui/components/markdown-live.ts").then(
    (module) => (loaded = module),
    (error: unknown) => {
      loading = undefined;
      throw error;
    },
  ));
}

/**
 * Substitute for ui/src/components/markdown-live-loader.ts. `peek` is undefined until the
 * renderer has loaded, and is not a signal; await the promise to learn when it has.
 */
export const loadStreamingMarkdown = Object.assign(load, {
  peek: (): LiveMarkdown | undefined => loaded,
  preload: load,
});
