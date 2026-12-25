import { computed, effect, linkedSignal, signal, type Signal } from "@angular/core";

export interface ChecksDisclosure {
  /** For the `open` property of the details element. */
  readonly open: Signal<boolean>;
  /** The menu is on screen: open, in a row that is on screen. */
  readonly shown: Signal<boolean>;
  /** The menu was on screen once. Its contents stay from then on. */
  readonly visited: Signal<boolean>;
  toggle(open: boolean): void;
  close(): void;
}

/**
 * The CI menu of a pull request row. Port of the state in
 * ui/src/pages/chat/components/chat-pull-request-checks.tsx.
 */
export function createChecksDisclosure(options: {
  presented: () => boolean;
  /** The surface around the row was closed. */
  dismissed?: () => boolean | undefined;
}): ChecksDisclosure {
  const open = signal(false);
  const shown = computed(() => open() && options.presented() && !options.dismissed?.());
  effect(() => {
    if (options.dismissed?.()) {
      open.set(false);
    }
  });
  return {
    open: open.asReadonly(),
    shown,
    visited: keepVisited(shown),
    toggle: (value) => open.set(value),
    close: () => open.set(false),
  };
}

/** Stays true once `shown` was true. */
export function keepVisited(shown: Signal<boolean>): Signal<boolean> {
  const visited = linkedSignal<boolean, boolean>({
    source: shown,
    computation: (value, previous) => value || (previous?.value ?? false),
  });
  // A linked signal misses a value that nobody read.
  effect(() => void visited());
  return visited.asReadonly();
}
