import { TestBed } from "@angular/core/testing";
import { waitForFast } from "@ui/test-helpers/wait-for.ts";

/** Test support only: what terminal-file-upload.test.ts uses of the Solid test helpers. */
export function mountSolid(view: () => null): void {
  TestBed.runInInjectionContext(view);
}

export function waitForSolid<T>(assertion: () => T | Promise<T>): Promise<T> {
  return waitForFast(assertion);
}
