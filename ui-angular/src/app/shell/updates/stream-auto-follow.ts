import { DestroyRef, effect, untracked } from "@angular/core";
import { adapterInjector, type AdapterOptions } from "../../core/adapters/owner-context";

/** Closer to the end than this, the person still reads what arrives. */
const NEAR_END_PX = 120;

export type StreamAutoFollowOptions = AdapterOptions & {
  container: () => HTMLElement | undefined;
  enabled: () => boolean;
  /** Another value means another stream, which is followed from its end. */
  identity: () => unknown;
  /** Read reactively: each change scrolls to the end. */
  content?: () => unknown;
};

export type StreamAutoFollow = {
  schedule(this: void, force?: boolean): void;
  handleScroll(this: void): void;
};

/**
 * Keeps the end of growing output in view until the person scrolls back. Port of
 * ui/src/lib/reactive/stream-auto-follow.ts.
 */
export function createStreamAutoFollow(options: StreamAutoFollowOptions): StreamAutoFollow {
  const injector = adapterInjector(createStreamAutoFollow, options);
  let atEnd = true;
  let frame: { readonly id: number; readonly atEnd: boolean } | undefined;

  const nearEnd = ({ scrollHeight, scrollTop, clientHeight }: HTMLElement) =>
    scrollHeight - scrollTop - clientHeight < NEAR_END_PX;

  const cancel = () => {
    if (frame) {
      cancelAnimationFrame(frame.id);
      frame = undefined;
    }
  };

  const scheduleFor = (identity: unknown, force: boolean) => {
    const wasAtEnd = atEnd || frame?.atEnd === true;
    cancel();
    const id = requestAnimationFrame(() => {
      frame = undefined;
      const container = untracked(options.container);
      if (!container?.isConnected || untracked(options.identity) !== identity) {
        return;
      }
      if (force || (untracked(options.enabled) && (wasAtEnd || nearEnd(container)))) {
        container.scrollTop = container.scrollHeight;
        atEnd = true;
      }
    });
    frame = { id, atEnd: wasAtEnd };
  };

  const { content } = options;
  if (content) {
    let previous: unknown;
    effect(
      () => {
        content();
        const identity = options.identity();
        untracked(() => scheduleFor(identity, identity !== previous));
        previous = identity;
      },
      { injector },
    );
  }
  injector.get(DestroyRef).onDestroy(cancel);

  return {
    schedule: (force = false) => scheduleFor(untracked(options.identity), force),
    handleScroll: () => {
      const container = untracked(options.container);
      if (container) {
        atEnd = nearEnd(container);
      }
    },
  };
}
