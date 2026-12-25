import { inject, InjectionToken } from "@angular/core";
import { isComposingKeyboardEvent } from "@ui/lib/ime.ts";
import { listen } from "@ui/lib/reactive/listener.ts";

/** Arrow keys in the search field of a picker, provided by the picker around its options. */
export type PickerNavigation = {
  /** Connects the search field. Call the result when it leaves. */
  attachInput(input: HTMLInputElement): () => void;
  /** Connects an option. Call the result when it leaves. */
  attachOption(option: HTMLElement): () => void;
  clear(): void;
  /** True when the key belonged to the options. */
  keydown(event: KeyboardEvent): boolean;
};

export const PICKER_NAVIGATION = new InjectionToken<PickerNavigation | null>("PickerNavigation");

export const injectPickerNavigation = () => inject(PICKER_NAVIGATION, { optional: true });

let nextNavigation = 0;

/**
 * The focus stays in the search field. The highlighted option has `data-highlighted`, and the
 * field names it in `aria-activedescendant`.
 */
export function createPickerNavigation(): PickerNavigation {
  const id = `picker-navigation-${++nextNavigation}`;
  const options = new Set<HTMLElement>();
  let nextRow = 0;
  let input: HTMLInputElement | undefined;
  let active: HTMLElement | undefined;

  const available = (row: HTMLElement) =>
    !row.matches(':disabled, [aria-disabled="true"]') && row.checkVisibility();
  const highlight = (row?: HTMLElement) => {
    active?.removeAttribute("data-highlighted");
    active = row;
    if (row) {
      row.id ||= `${id}-option-${encodeURIComponent(row.dataset["value"] ?? `row-${nextRow++}`)}`;
      row.setAttribute("data-highlighted", "");
      input?.setAttribute("aria-owns", row.id);
      input?.setAttribute("aria-activedescendant", row.id);
    } else {
      input?.removeAttribute("aria-activedescendant");
      input?.removeAttribute("aria-owns");
    }
  };

  return {
    attachInput(element) {
      input = element;
      highlight();
      return () => {
        if (input === element) {
          highlight();
          input = undefined;
        }
      };
    },
    attachOption(option) {
      options.add(option);
      const stop = listen(option, "pointermove", () => {
        if (available(option)) {
          highlight(option);
        }
      });
      return () => {
        stop();
        options.delete(option);
        if (active === option) {
          highlight();
        }
      };
    },
    clear: () => highlight(),
    keydown(event) {
      const { key } = event;
      if (
        isComposingKeyboardEvent(event) ||
        (key !== "Enter" && key !== "ArrowDown" && key !== "ArrowUp")
      ) {
        return false;
      }
      const rows = [...options]
        .filter(available)
        .toSorted((a, b) =>
          a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
        );
      const index = active ? rows.indexOf(active) : -1;
      if (key === "Enter") {
        if (index < 0) {
          return false;
        }
        event.preventDefault();
        active?.click();
        return true;
      }
      event.preventDefault();
      const step = key === "ArrowDown" ? 1 : -1;
      const first = step === 1 ? 0 : rows.length - 1;
      const next = index < 0 ? first : Math.max(0, Math.min(rows.length - 1, index + step));
      const row = rows[next];
      highlight(row);
      row?.scrollIntoView({ block: "nearest" });
      return true;
    },
  };
}

/** Lets the search field scroll a long explanation, for the reason why no machine can be chosen. */
export function createHostedReasonScroll() {
  let reason: HTMLElement | undefined;
  return {
    /** Connects the explanation. Call the result when it leaves. */
    attachReason(element: HTMLElement): () => void {
      reason = element;
      return () => {
        if (reason === element) {
          reason = undefined;
        }
      };
    },
    keydown(event: KeyboardEvent): void {
      if (
        !reason ||
        event.defaultPrevented ||
        isComposingKeyboardEvent(event) ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        !["Home", "End", "PageUp", "PageDown"].includes(event.key) ||
        !reason.clientHeight ||
        reason.scrollHeight <= reason.clientHeight
      ) {
        return;
      }
      event.preventDefault();
      switch (event.key) {
        case "Home":
          reason.scrollTop = 0;
          break;
        case "End":
          reason.scrollTop = reason.scrollHeight;
          break;
        case "PageUp":
          reason.scrollTop -= reason.clientHeight;
          break;
        default:
          reason.scrollTop += reason.clientHeight;
      }
    },
  };
}
