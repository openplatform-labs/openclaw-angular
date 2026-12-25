import { computed, effect } from "@angular/core";
import { cancelLayout, scheduleLayout } from "@ui/lib/layout-frame.ts";
import { createResizeObserver } from "../../../../core/adapters/observers";
import { injectPresented } from "../../cards/presented";

/** The room that the buttons need beside a widget. */
const ACTIONS_WIDTH = 40;

/**
 * Puts the buttons of a widget above it (`data-widget-actions-above`) where the transcript is too
 * narrow to show them beside it.
 */
export function createWidgetActionsPlacement(
  card: () => HTMLElement | undefined,
  enabled: () => boolean,
): void {
  const presented = injectPresented();
  const placed = computed(() => (presented() && enabled() ? card() : undefined));
  const targets = () => {
    const element = placed();
    const thread = element?.closest<HTMLElement>(".chat-thread");
    return element && thread ? [element, thread] : [];
  };
  createResizeObserver(targets, () => {
    const [element, thread] = targets();
    if (!element || !thread) {
      return;
    }
    scheduleLayout(element, () => {
      const clipRight =
        thread.getBoundingClientRect().left + thread.clientLeft + thread.clientWidth;
      const above = clipRight - element.getBoundingClientRect().right < ACTIONS_WIDTH;
      return () => element.toggleAttribute("data-widget-actions-above", above);
    });
  });
  effect((onCleanup) => {
    const element = placed();
    if (element) {
      onCleanup(() => cancelLayout(element));
    }
  });
}
