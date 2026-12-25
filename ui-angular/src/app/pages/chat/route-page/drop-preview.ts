import { linkedSignal, type Signal } from "@angular/core";
import {
  resolveSplitDropZone,
  type SplitDropRect,
  type SplitDropZone,
} from "@ui/pages/chat/split-drop-zone.ts";
import type { DropIndicator } from "./drop-indicator";

export type DropPreview = SplitDropRect & {
  readonly paneId: string;
  /** "reference": the session goes into the composer as a link. */
  readonly zone: SplitDropZone | "reference";
};

export function splitDropIndicatorRect(rect: SplitDropRect, zone: SplitDropZone): SplitDropRect {
  const { left, top, width, height } = rect;
  switch (zone) {
    case "left":
      return { left, top, width: width / 2, height };
    case "right":
      return { left: left + width / 2, top, width: width / 2, height };
    case "up":
      return { left, top, width, height: height / 2 };
    case "down":
      return { left, top: top + height / 2, width, height: height / 2 };
    case "center":
      return { left, top, width, height };
  }
}

/** Where the preview goes, relative to `container`. It is measured again only for another zone. */
export function createDropPreview(
  indicator: Signal<DropIndicator | null>,
  container: Signal<HTMLElement | undefined>,
): Signal<DropPreview | null> {
  return linkedSignal<
    { indicator: DropIndicator | null; container: HTMLElement | undefined },
    DropPreview | null
  >({
    source: () => ({ indicator: indicator(), container: container() }),
    computation: (source, previous) => {
      if (!source.indicator || !source.container) {
        return null;
      }
      const { pane, paneId, composer, x, y } = source.indicator;
      const bounds = (composer ?? pane).getBoundingClientRect();
      const zone = composer ? "reference" : resolveSplitDropZone(bounds, x, y);
      if (previous?.value?.paneId === paneId && previous.value.zone === zone) {
        return previous.value;
      }
      const rect = zone === "reference" ? bounds : splitDropIndicatorRect(bounds, zone);
      const origin = source.container.getBoundingClientRect();
      return {
        paneId,
        zone,
        left: rect.left - origin.left,
        top: rect.top - origin.top,
        width: rect.width,
        height: rect.height,
      };
    },
  }).asReadonly();
}
