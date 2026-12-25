import { TestBed } from "@angular/core/testing";
import { waitForFast } from "@ui/test-helpers/wait-for.ts";

/**
 * Test support only: substitute for ui/src/test-helpers/solid-settle.ts, so that tests of
 * framework-neutral ui/src modules run here unchanged.
 */
export function flush(): void {
  TestBed.tick();
}

export function waitForSolid<T>(
  assertion: () => T | Promise<T>,
  options?: Parameters<typeof waitForFast>[1],
): Promise<T> {
  return waitForFast(() => {
    flush();
    return assertion();
  }, options);
}
