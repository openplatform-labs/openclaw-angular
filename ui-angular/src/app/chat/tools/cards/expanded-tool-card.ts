import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerChatToolContentEnglish } from "@ui/i18n/locales/en-chat-tool-content.ts";
import type { ToolCard } from "@ui/lib/chat/chat-types.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { CopyButton } from "../../../shared/ui/copy-button";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";
import { HighlightedCommand } from "./command-highlight";
import { DiffBlock } from "./diff-block";
import {
  commandInput,
  genericInput,
  outcomeLabel,
  prepareContent,
  prepareOutput,
  serializeDiff,
} from "./expanded-content-model";
import { ToolCardModes } from "./tool-card-modes";
import { useToolCardStyles } from "./tool-card-styles";
import type { ToolCardOutput, ToolRenderOptions } from "./tool-card-types";
import { RawOutputToggle, ToolDataBlock } from "./tool-content";

registerEnglishCatalog(registerChatToolContentEnglish);

/** What an open tool row shows: input, output or changes, and how the call ended. */
@Component({
  selector: "app-expanded-tool-card",
  imports: [
    Button,
    CopyButton,
    DiffBlock,
    HighlightedCommand,
    IconButton,
    NgTemplateOutlet,
    RawOutputToggle,
    ToolCardModes,
    ToolDataBlock,
    TranslatePipe,
  ],
  templateUrl: "./expanded-tool-card.html",
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExpandedToolCard {
  readonly card = input.required<ToolCard>();
  /** What a running call has written so far, in place of the output of the card. */
  readonly output = input<ToolCardOutput>();
  readonly options = input.required<ToolRenderOptions>();

  protected readonly panelIcon = iconFor("panelRightOpen");
  protected readonly content = computed(() => prepareContent(this.card()));
  protected readonly result = computed(() =>
    prepareOutput(this.card(), this.content().card, this.output(), this.options()),
  );
  protected readonly command = computed(() => commandInput(this.content()));
  protected readonly generic = computed(() => genericInput(this.content()));
  protected readonly diffText = computed(() => serializeDiff(this.content().view.diff ?? []));
  protected readonly headerLabel = computed(() => {
    const { variant, workspaceFilePath, view, detail } = this.content();
    return variant === "diff" ? (workspaceFilePath ?? view.target ?? "") : (detail ?? "");
  });
  protected readonly headerPath = computed(() => {
    const { variant, view, detail, workspaceFilePath } = this.content();
    return this.options().onOpenWorkspaceFile &&
      (variant === "diff" || (detail && view.kind === "read"))
      ? workspaceFilePath
      : null;
  });
  protected readonly outcome = computed(() =>
    outcomeLabel(
      this.result().outcome,
      this.content().card.exitCode,
      this.options().contextGrowth?.get(this.card().callId ?? ""),
    ),
  );

  constructor() {
    useToolCardStyles();
  }

  protected openFile(path: string): void {
    this.options().onOpenWorkspaceFile?.({ path });
  }
}
