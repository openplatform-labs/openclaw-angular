import type { ToolCard } from "@ui/lib/chat/chat-types.ts";
import type { ToolCardOutput } from "@ui/lib/chat/tool-cards.ts";
import type { ToolCardOptions } from "@ui/pages/chat/components/chat-tool-card-types.ts";
import type { ToolRenderOptions } from "@ui/pages/chat/components/chat-tool-render-model.ts";
import type { TemplateRef } from "@angular/core";

export type { ToolCardOptions, ToolCardOutput, ToolRenderOptions };

/** The inputs of ToolCardBody, which is created by its class. */
export type ToolCardBodyInputs = {
  /** As the transcript has it. */
  card: ToolCard;
  /** Prepared for display by `resolveToolCardDisplay`. */
  displayCard: ToolCard;
  /** What a running call has written so far. */
  output: ToolCardOutput | undefined;
  options: ToolCardOptions;
  hasChildren: boolean;
  children: TemplateRef<unknown> | undefined;
};

/** The inputs of ExpandedToolCard, which is created by its class. */
export type ToolCardContentInputs = {
  card: ToolCard;
  output: ToolCardOutput | undefined;
  options: ToolRenderOptions;
};
