import {
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  untracked,
  type Signal,
} from "@angular/core";
import { shellComponentForAction, type ShellComponent } from "@ui/app/app-shell-components.ts";
import { LazyPart } from "../outlet/lazy-part";
import type { ShellFrame } from "./shell-frame";

export type ShellPartView<T> =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly value: T }
  | {
      readonly status: "error";
      readonly error: unknown;
      /** The gateway serves a newer build, which lacks this code. Offer a reload. */
      readonly stale: boolean;
      readonly retrying: boolean;
    };

export type ShellPart<T> = {
  /** Null while there is nothing to show. */
  readonly view: Signal<ShellPartView<T> | null>;
  retry(): Promise<void>;
  /** Closes the loading or error notice, and forgets what the person wanted to do. */
  close(): void;
};

/** These open for an action alone, so without one their error has no reader. */
const FOR_ACTIONS: ReadonlySet<ShellComponent> = new Set(["palette", "debug", "shortcuts"]);

/**
 * A panel or dialog whose code loads when the frame first asks for it. The action that asked is
 * done once the component has registered its element with frame.mountElement().
 */
export function createShellPart<T>(options: {
  frame: ShellFrame;
  component: ShellComponent;
  load: () => Promise<T>;
  /** By default only while an action waits for the component. */
  showLoading?: boolean;
  injector?: Injector;
}): ShellPart<T> {
  const { frame, component } = options;
  const injector = options.injector ?? inject(Injector);
  const part = new LazyPart<T>({
    load: options.load,
    retryStale: (canReload) => frame.retryPendingLazyAction(canReload),
    onClose: () => frame.cancelShellComponentRequest(component),
    destroyRef: injector.get(DestroyRef),
  });
  const action = computed(() => {
    frame.shellRevision();
    return frame.pendingShellAction;
  });
  const request = computed(() => {
    const pending = action();
    return pending && shellComponentForAction(pending) === component ? pending : null;
  });
  const requested = computed(() => {
    frame.shellRevision();
    return frame.isShellComponentRequested(component);
  });
  let opened = false;
  effect(
    () => {
      const again = request() !== null;
      // Once its notice was closed, only a new action opens the part again.
      if (requested() && (again || !opened)) {
        opened = true;
        untracked(() => part.open());
      }
    },
    { injector },
  );
  const view = computed((): ShellPartView<T> | null => {
    const state = part.state();
    switch (state.status) {
      case "idle":
        return null;
      case "loading":
        return (options.showLoading ?? request() !== null) ? state : null;
      case "ready":
        return state;
      case "error":
        return request() !== null || (!FOR_ACTIONS.has(component) && action() === null)
          ? state
          : null;
    }
  });
  return { view, retry: () => part.retry(), close: () => part.close() };
}
