import { InjectionToken } from "@angular/core";
import type { LazyComponent } from "../../../../shared/content-views/lazy-component";

export type QuestionResourceViewSource = LazyComponent<unknown> & {
  /** Rejects when no view can be shown, before the question shows one. */
  preload?(this: void): Promise<unknown>;
};

/**
 * Shows a view that a plugin offers for a resource, `mcp-app-view` of ui/src. The chat pane provides
 * MCP_APP_VIEW for it. Without it the question says that the preview could not be loaded; the
 * resource can still be chosen.
 */
export const QUESTION_RESOURCE_VIEW = new InjectionToken<QuestionResourceViewSource | null>(
  "question resource view",
  { providedIn: "root", factory: () => null },
);
