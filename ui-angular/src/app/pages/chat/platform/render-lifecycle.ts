import {
  afterRenderEffect,
  assertInInjectionContext,
  computed,
  DestroyRef,
  inject,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import {
  notifyRenderLifecycleForTest,
  type AfterCommitEffect,
  type RenderLifecycle,
} from "@ui/pages/chat/render-lifecycle.ts";
import { createParkedProjection } from "./parked-projection";

export type { AfterCommitEffect, RenderLifecycle } from "@ui/pages/chat/render-lifecycle.ts";

export type AngularRenderLifecycle<T> = RenderLifecycle & { readonly snapshot: Signal<T> };

type CommitTask = { generation: number; started: boolean; run(): void; cancel(): void };

/**
 * Angular version of ui/src/pages/chat/solid-render-lifecycle.ts. `afterCommit` runs its effect
 * after the render that follows the call. While the pane is not presented the snapshot is
 * frozen, waiting effects stay queued and running effects are cleaned up.
 */
export function createAngularRenderLifecycle<T>(options: {
  host: object;
  presented: () => boolean;
  read: () => T;
}): AngularRenderLifecycle<T> {
  assertInInjectionContext(createAngularRenderLifecycle);
  let disposed = false;
  let requestedGeneration = 0;
  let committedRequest = -1;
  const tasks = new Set<CommitTask>();
  const revision = signal(0);
  const frame = createParkedProjection(
    () => ({ generation: revision(), value: options.read() }),
    options.presented,
  );
  const snapshot = computed(() => frame().value);

  const invalidate = () => {
    if (disposed) {
      return;
    }
    requestedGeneration += 1;
    revision.set(requestedGeneration);
    if (committedRequest >= 0) {
      notifyRenderLifecycleForTest(options.host, "invalidate");
    }
  };

  const afterCommit = (effect: AfterCommitEffect, onCancel?: () => void): (() => void) => {
    if (disposed) {
      onCancel?.();
      return () => {};
    }
    let cleanup: (() => void) | undefined;
    const complete = () => {
      if (!tasks.delete(task)) {
        return;
      }
      const release = cleanup;
      cleanup = undefined;
      release?.();
    };
    const task: CommitTask = {
      generation: requestedGeneration + 1,
      started: false,
      run() {
        if (!tasks.has(task)) {
          return;
        }
        task.started = true;
        try {
          const nextCleanup = effect(complete);
          if (typeof nextCleanup !== "function") {
            complete();
          } else if (tasks.has(task) && !disposed) {
            cleanup = nextCleanup;
          } else {
            nextCleanup();
          }
        } catch (error) {
          complete();
          throw error;
        }
      },
      cancel() {
        if (!tasks.delete(task)) {
          return;
        }
        try {
          cleanup?.();
        } finally {
          cleanup = undefined;
          if (!task.started) {
            onCancel?.();
          }
        }
      },
    };
    tasks.add(task);
    invalidate();
    return task.cancel;
  };

  const commit = (next: { generation: number; presented: boolean }) => {
    if (disposed) {
      return;
    }
    if (!next.presented) {
      committedRequest = -1;
      for (const task of [...tasks]) {
        if (task.started) {
          task.cancel();
        }
      }
      return;
    }
    committedRequest = next.generation;
    notifyRenderLifecycleForTest(options.host, "commit");
    for (const task of [...tasks]) {
      if (disposed || !options.presented()) {
        break;
      }
      if (!task.started && task.generation <= committedRequest) {
        task.run();
      }
    }
  };

  // Every earlyRead runs before any other after-render phase, so a state change made by another
  // after-render callback is not mistaken for one that this render already shows.
  afterRenderEffect({
    earlyRead: () => ({ generation: frame().generation, presented: options.presented() }),
    mixedReadWrite: (rendered) => {
      const next = rendered();
      untracked(() => commit(next));
    },
  });

  inject(DestroyRef).onDestroy(() => {
    disposed = true;
    for (const task of [...tasks]) {
      task.cancel();
    }
  });

  return { snapshot, invalidate, afterCommit };
}
