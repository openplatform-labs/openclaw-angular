import { afterRenderEffect } from "@angular/core";
import { cancelLayout, scheduleLayout } from "@ui/lib/layout-frame.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import {
  adapterInjector,
  sameScope,
  type AdapterOptions,
} from "../../../core/adapters/owner-context";

export type RetainedScroll = {
  /** Another value starts at the top. */
  readonly identity: readonly unknown[];
  readonly target: HTMLElement | undefined;
  readonly presented: boolean;
  /** The content is as high as it was, so the position can be found again. */
  readonly ready: boolean;
};

const SCROLL_KEYS = ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " ", "Tab"];

/**
 * Brings a view that was hidden back to where the reader left it, once its content is there. A
 * reader who scrolls first wins. The `retain` of createScrollPosition in
 * ui/src/lib/reactive/scroll-state.ts.
 */
export function createRetainedScroll(
  read: () => RetainedScroll | undefined,
  options?: AdapterOptions,
): void {
  const layout = {};
  let retained:
    | { identity: readonly unknown[]; target: HTMLElement; top: number; pending: boolean }
    | undefined;
  afterRenderEffect(
    {
      write: (onCleanup) => {
        const input = read();
        const target = input?.target;
        if (!input || !target) {
          retained = undefined;
          return;
        }
        if (retained?.target !== target || !sameScope(input.identity, retained.identity)) {
          retained = { identity: input.identity, target, top: 0, pending: true };
        }
        const position = retained;
        const { presented, ready } = input;
        if (!presented) {
          position.pending = true;
        }
        const remember = () => {
          if (presented && !position.pending) {
            position.top = target.scrollTop;
          }
        };
        const interrupt = (event: Event) => {
          if (event instanceof KeyboardEvent && !SCROLL_KEYS.includes(event.key)) {
            return;
          }
          if (presented) {
            position.pending = false;
            position.top = target.scrollTop;
          }
        };
        const stops = [
          listen(target, "scroll", remember, { passive: true }),
          listen(target, "wheel", interrupt, { passive: true }),
          listen(target, "pointerdown", interrupt, { passive: true }),
          listen(target, "keydown", interrupt),
        ];
        let active = true;
        if (presented && ready && position.pending) {
          scheduleLayout(layout, () => {
            if (retained !== position || !target.isConnected || !position.pending) {
              return undefined;
            }
            const top = Math.min(
              position.top,
              Math.max(0, target.scrollHeight - target.clientHeight),
            );
            return () => {
              if (active && retained === position && position.pending) {
                target.scrollTop = top;
                position.top = top;
                position.pending = false;
              }
            };
          });
        }
        onCleanup(() => {
          active = false;
          cancelLayout(layout);
          stops.forEach((stop) => stop());
        });
      },
    },
    { injector: adapterInjector(createRetainedScroll, options) },
  );
}
