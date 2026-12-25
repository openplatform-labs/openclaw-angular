import { afterRenderEffect, computed, DestroyRef, signal, untracked } from "@angular/core";
import { observeFontLoading } from "@ui/lib/reactive/font-loading.ts";
import {
  findMessageDisclosureLine,
  type MessageTextRect,
} from "@ui/pages/chat/components/chat-message-disclosure.ts";
import { createResizeObserver } from "../../../core/adapters/observers";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";

const USER_MESSAGE_COLLAPSED_CHAR_LIMIT = 1_200;
const USER_MESSAGE_COLLAPSED_LINE_LIMIT = 40;
const USER_MESSAGE_PREVIEW_LINES = 5;
const MESSAGE_PREVIEW_FADE_START_FRACTION = 0.24;
const CLAMP = "--chat-disclosure-clamp";
const FADE_SIZE = "--chat-disclosure-fade-size";

/** A long message of the user is collapsed until the reader opens it. */
export function shouldCollapseUserMessage(markdown: string): boolean {
  return (
    markdown.length > USER_MESSAGE_COLLAPSED_CHAR_LIMIT ||
    markdown.split(/\r\n?|\n/, USER_MESSAGE_COLLAPSED_LINE_LIMIT + 1).length >
      USER_MESSAGE_COLLAPSED_LINE_LIMIT
  );
}

type Measurement = { element: HTMLElement; read: () => (() => void) | undefined };
const pending = new Set<Measurement>();
let queued = false;

/** Measures all messages of one task together: first every read, then every write. */
function scheduleMeasurement(measurement: Measurement): void {
  pending.add(measurement);
  if (queued) {
    return;
  }
  queued = true;
  queueMicrotask(() => {
    queued = false;
    const measurements = [...pending];
    pending.clear();
    for (const { element } of measurements) {
      element.style.removeProperty(CLAMP);
    }
    for (const apply of measurements.map(({ read }) => read())) {
      apply?.();
    }
  });
}

/** The lines of text in `text`, relative to the top of the content that starts at `origin`. */
function readTextLines(text: HTMLElement, origin: number): MessageTextRect[] {
  const defaultLineHeight = Number.parseFloat(getComputedStyle(text).lineHeight);
  const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const rects: MessageTextRect[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (
      !node.textContent?.trim() ||
      !parent?.checkVisibility() ||
      parent.matches("details:not([open])")
    ) {
      continue;
    }
    const lineHeight = Number.parseFloat(getComputedStyle(parent).lineHeight) || defaultLineHeight;
    range.selectNodeContents(node);
    for (const rect of range.getClientRects()) {
      const leading = Math.floor((lineHeight - rect.height) / 2);
      rects.push({
        top: rect.top - origin - leading,
        glyphTop: rect.top - origin,
        bottom: rect.bottom - origin - leading,
        width: rect.width,
        lineHeight,
      });
    }
  }
  // The browser draws a label for these, which has no text node.
  for (const details of text.querySelectorAll("details:not(:has(> summary))")) {
    if (!details.checkVisibility()) {
      continue;
    }
    const style = getComputedStyle(details);
    const lineHeight = Number.parseFloat(style.lineHeight) || defaultLineHeight;
    const { top: outerTop, width } = details.getBoundingClientRect();
    const top =
      outerTop -
      origin +
      Number.parseFloat(style.borderTopWidth) +
      Number.parseFloat(style.paddingTop);
    rects.push({ top, glyphTop: top, bottom: top + lineHeight, width, lineHeight });
  }
  return rects;
}

export type MessageOverflowOptions = AdapterOptions & {
  expanded: () => boolean;
  /** False for a row that is only kept: it is measured when it is shown. */
  presented: () => boolean;
  /** Sets `data-preview-overflow` on the element, instead of hiding the toggle. */
  plainTextPreview?: () => boolean;
  /** The button that opens the message. It is hidden when everything fits. */
  toggle: () => HTMLElement | undefined;
  text: () => HTMLElement | undefined;
};

/**
 * Cuts a collapsed message at a whole line of text. Call the result with the element that is cut:
 * its style gets `--chat-disclosure-clamp` and `--chat-disclosure-fade-size`. Angular version of
 * ui/src/pages/chat/components/chat-message-overflow.ts.
 */
export function messageOverflowRef(
  options: MessageOverflowOptions,
): (element: HTMLElement | undefined) => void {
  const injector = adapterInjector(messageOverflowRef, options);
  const target = signal<HTMLElement | undefined>(undefined);

  const read = (element: HTMLElement) => (): (() => void) | undefined => {
    const toggle = options.toggle();
    const text = options.text();
    if (!options.presented() || !toggle) {
      return undefined;
    }
    const expanded = options.expanded();
    const overflows = element.scrollHeight > element.clientHeight + 1;
    let clamp: string | undefined;
    let fadeSize: string | undefined;
    if (!expanded && overflows && text && element.clientWidth > 0) {
      const origin = element.getBoundingClientRect().top - element.scrollTop;
      const line = findMessageDisclosureLine(
        readTextLines(text, origin),
        USER_MESSAGE_PREVIEW_LINES,
      );
      if (line) {
        clamp = `${line.clamp}px`;
        const fadeStart = line.top + line.lineHeight * MESSAGE_PREVIEW_FADE_START_FRACTION;
        fadeSize = `${line.clamp - fadeStart}px`;
      }
    }
    return () => {
      setProperty(element, CLAMP, clamp);
      setProperty(element, FADE_SIZE, fadeSize);
      if (options.plainTextPreview?.()) {
        element.toggleAttribute("data-preview-overflow", !expanded && overflows);
      } else {
        toggle.hidden = !expanded && !overflows;
      }
    };
  };

  const measurement = computed((): Measurement | undefined => {
    const element = target();
    return element && { element, read: read(element) };
  });
  const update = () => {
    const current = measurement();
    if (current && options.presented()) {
      scheduleMeasurement(current);
    }
  };
  createResizeObserver(
    () => {
      const element = target();
      const text = options.text();
      return options.presented() && element ? [element, ...(text ? [text] : [])] : [];
    },
    update,
    { injector },
  );
  let last: Measurement | undefined;
  afterRenderEffect(
    {
      earlyRead: () => {
        const current = measurement();
        options.expanded();
        options.presented();
        untracked(() => {
          if (last && last !== current) {
            pending.delete(last);
          }
          last = current;
          update();
        });
      },
    },
    { injector },
  );
  const stopFonts = observeFontLoading(document.fonts, update);
  injector.get(DestroyRef).onDestroy(() => {
    stopFonts();
    if (last) {
      pending.delete(last);
    }
  });
  return (element) => target.set(element);
}

function setProperty(element: HTMLElement, name: string, value: string | undefined): void {
  if (value === undefined) {
    element.style.removeProperty(name);
  } else if (element.style.getPropertyValue(name) !== value) {
    element.style.setProperty(name, value);
  }
}
