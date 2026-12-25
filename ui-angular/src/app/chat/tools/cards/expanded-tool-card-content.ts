import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { ToolCard } from "@ui/lib/chat/chat-types.ts";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { ChatImportBoundary } from "./chat-import-boundary";
import type { ToolCardContentInputs, ToolCardOutput, ToolRenderOptions } from "./tool-card-types";

const expandedToolCard = lazyComponent(() =>
  import("./expanded-tool-card").then((module) => module.ExpandedToolCard),
);

/** The body of an open tool call. Its code loads when the first one opens. */
@Component({
  selector: "app-expanded-tool-card-content",
  imports: [ChatImportBoundary],
  template: `<app-chat-import-boundary inline [source]="source" [inputs]="inputs()" />`,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExpandedToolCardContent {
  readonly card = input.required<ToolCard>();
  readonly output = input<ToolCardOutput>();
  readonly options = input.required<ToolRenderOptions>();

  protected readonly source = expandedToolCard;
  protected readonly inputs = computed((): ToolCardContentInputs => ({
    card: this.card(),
    output: this.output(),
    options: this.options(),
  }));
}
