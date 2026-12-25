import { retryStaleChunkReloadWhenReachable } from "@ui/app/stale-chunk-reload.ts";
import type { LazyComponent } from "../../../shared/content-views/lazy-component";

/**
 * Loads code again after a failure. When the gateway has a newer build, the page is loaded again
 * instead, as soon as the gateway answers.
 */
export function retryLazy(source: LazyComponent<unknown>, isWanted: () => boolean): void {
  if (!source.failure()?.stale) {
    source.load();
    return;
  }
  void retryStaleChunkReloadWhenReachable({ canReload: isWanted }).then((reloading) => {
    if (!reloading && isWanted()) {
      source.load();
    }
  });
}
