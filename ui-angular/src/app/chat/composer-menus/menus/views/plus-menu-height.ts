import { afterRenderEffect, DestroyRef, inject, type Signal, untracked } from "@angular/core";
import { listen } from "@ui/lib/reactive/listener.ts";
import { observeResize } from "../../../../core/adapters/observers";

const pixels = (value: string) => Number.parseFloat(value) || 0;

/**
 * Gives the panel of the menu the height of its rows, in pixels, so that a change of the view
 * animates it. Port of ui/src/pages/chat/components/chat-composer-plus-menu-frame.tsx. Create it
 * in the injection context of the component whose element holds the rows.
 */
export function createPlusMenuHeight(options: {
  readonly body: HTMLElement;
  readonly trigger: () => HTMLElement | undefined;
  /** What the height depends on. Read in the effect. */
  readonly content: () => unknown;
  readonly root: Signal<boolean>;
  /** Set while the height must not change. */
  readonly locked: Signal<number | undefined>;
}): void {
  const { body, trigger, content, root, locked } = options;

  const measure = () => {
    const panel = body.closest<HTMLElement>(".oc-menu");
    if (!panel || panel.dataset["phase"] === "hidden") {
      return;
    }
    if (panel.hasAttribute("data-picker-phone-sheet")) {
      panel.style.removeProperty("height");
      body.style.justifyContent = "";
      return;
    }
    const anchor = trigger();
    const above =
      anchor && panel.getBoundingClientRect().bottom <= anchor.getBoundingClientRect().top;
    const rows = [...body.children].reduce((total, row) => {
      const { height, marginTop, marginBottom } = getComputedStyle(row);
      return (
        total +
        Math.max(row.scrollHeight, pixels(height)) +
        pixels(marginTop) +
        pixels(marginBottom)
      );
    }, 0);
    const { paddingTop, paddingBottom, borderTopWidth, borderBottomWidth } =
      getComputedStyle(panel);
    const frame = [paddingTop, paddingBottom, borderTopWidth, borderBottomWidth]
      .map(pixels)
      .reduce((total, size) => total + size, 0);
    const height = Math.ceil((untracked(locked) ?? rows) + frame);
    // The rows of the first view stay at the button while the panel grows or shrinks.
    body.style.justifyContent = above && untracked(root) ? "safe end" : "";
    panel.style.height = `${height}px`;
  };

  afterRenderEffect(() => {
    content();
    root();
    locked();
    measure();
  });
  // Missing in jsdom.
  const { fonts }: { readonly fonts?: FontFaceSet } = body.ownerDocument;
  const stops = [
    observeResize([body], measure),
    ...(fonts ? [listen(fonts, "loadingdone", measure)] : []),
    // An unfolded message.
    listen(body, "toggle", measure, { capture: true }),
  ];
  inject(DestroyRef).onDestroy(() => stops.forEach((stop) => stop()));
}
