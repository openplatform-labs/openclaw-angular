import {
  ApplicationRef,
  ɵChangeDetectionScheduler as ChangeDetectionScheduler,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";

const patched = new WeakSet<object>();
const preparations = new Set<() => void>();

/**
 * Draws in a microtask, as Solid does. Angular waits for a timer, which tests of ui/src replace.
 * `beforeDraw` can take away what has left the document.
 */
export function drawInMicrotasks(beforeDraw?: () => void): ApplicationRef {
  if (beforeDraw) {
    preparations.add(beforeDraw);
  }
  const application = TestBed.inject(ApplicationRef);
  const scheduler = TestBed.inject(ChangeDetectionScheduler);
  if (!patched.has(scheduler)) {
    patched.add(scheduler);
    const notify = scheduler.notify.bind(scheduler);
    let waiting = false;
    scheduler.notify = (source) => {
      // Ours goes first: after a drawing Angular uses a microtask too.
      if (!waiting) {
        waiting = true;
        queueMicrotask(() => {
          waiting = false;
          preparations.forEach((prepare) => prepare());
          if (!application.destroyed) {
            application.tick();
          }
        });
      }
      notify(source);
    };
  }
  return application;
}
