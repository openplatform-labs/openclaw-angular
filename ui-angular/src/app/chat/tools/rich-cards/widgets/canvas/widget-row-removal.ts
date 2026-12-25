import { InjectionToken } from "@angular/core";

/**
 * Tells a widget that its row is about to leave the page. Angular reports the end of a component
 * only after its elements are gone, and then the frame has lost its page. Without this the widget
 * loads again when its message moves to another row. For the owner of the rows to provide.
 */
export type WidgetRowRemoval = { onRemove(release: () => void): () => void };
export const WIDGET_ROW_REMOVAL = new InjectionToken<WidgetRowRemoval | null>(
  "widget row removal",
  { providedIn: "root", factory: () => null },
);
