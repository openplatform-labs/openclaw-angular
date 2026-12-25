import { ChangeDetectionStrategy, Component, InjectionToken, input } from "@angular/core";
import type { LazyComponent } from "../../../shared/content-views/lazy-component";
import { ChatImportBoundary } from "./chat-import-boundary";

/**
 * Views of other units that take the place of a tool card. Whoever owns the chat pane provides them.
 * Without them the same facts appear as an ordinary tool row and as text.
 */
export type ToolCardNeighbours = {
  /** Inputs `request: NodePermissionRequest` and `onRetry?: (message: string) => void`. */
  readonly permissionCard?: LazyComponent<unknown>;
  /** Inputs `preview`, `surface` and `options` of AssistantViewPreview. */
  readonly toolPreview?: LazyComponent<unknown>;
};

export const TOOL_CARD_NEIGHBOURS = new InjectionToken<ToolCardNeighbours>("tool card neighbours", {
  providedIn: "root",
  factory: () => ({}),
});

@Component({
  selector: "app-tool-card-neighbour",
  imports: [ChatImportBoundary],
  template: `<app-chat-import-boundary inline [source]="view()" [inputs]="inputs()" />`,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToolCardNeighbour {
  readonly view = input.required<LazyComponent<unknown>>();
  readonly inputs = input.required<Record<string, unknown>>();
}
