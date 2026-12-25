import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, input, type TemplateRef } from "@angular/core";
import { registerChatToolLabelsEnglish } from "@ui/i18n/locales/en-chat-tool-labels.ts";
import type { ToolCard } from "@ui/lib/chat/chat-types.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { ExpandedToolCardContent } from "./expanded-tool-card-content";
import { ToolCardRow } from "./tool-card-row";
import type { ToolCardOptions, ToolCardOutput } from "./tool-card-types";
import { InlineToolPreview } from "./tool-inline-preview";

registerEnglishCatalog(registerChatToolLabelsEnglish);

/** The row of a tool call with what belongs under it. ChatToolCard loads it when one appears. */
@Component({
  selector: "app-tool-card-body",
  imports: [
    Button,
    ExpandedToolCardContent,
    InlineToolPreview,
    NgTemplateOutlet,
    ToolCardRow,
    TranslatePipe,
  ],
  template: `
    @if (!options().hideSummary) {
      <app-tool-card-row [card]="displayCard()" [options]="options()" />
    }
    @if (options().expanded) {
      @if (hasChildren()) {
        <div class="chat-tool-children">
          <ng-container [ngTemplateOutlet]="children() ?? null" />
          <details class="chat-tool-wrapper-details">
            <summary>{{ "chat.toolCards.toolInput" | t }}</summary>
            <div class="chat-tool-msg-body">
              <app-expanded-tool-card-content
                [card]="card()"
                [output]="output()"
                [options]="options()"
              />
            </div>
          </details>
        </div>
      } @else {
        <div class="chat-tool-msg-body">
          <app-expanded-tool-card-content
            [card]="card()"
            [output]="output()"
            [options]="options()"
          />
        </div>
      }
      @for (execution of options().executionCards; track execution) {
        @if (options().onOpenSidebar) {
          <button
            appButton
            class="chat-tool-execution"
            kind="tertiary"
            type="button"
            (click)="openExecution(execution)"
          >
            {{ "chat.toolCards.executionDetails" | t }}
          </button>
        } @else {
          <details class="chat-tool-wrapper-details">
            <summary>{{ "chat.toolCards.executionDetails" | t }}</summary>
            <div class="chat-tool-msg-body">
              <app-expanded-tool-card-content [card]="execution" [options]="options()" />
            </div>
          </details>
        }
      }
    } @else if (options().inlineCommands && !hasChildren()) {
      <app-inline-tool-preview [card]="displayCard()" [output]="output()" [options]="options()" />
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToolCardBody {
  readonly card = input.required<ToolCard>();
  readonly displayCard = input.required<ToolCard>();
  readonly output = input<ToolCardOutput>();
  readonly options = input.required<ToolCardOptions>();
  readonly hasChildren = input(false);
  readonly children = input<TemplateRef<unknown>>();

  protected openExecution(card: ToolCard): void {
    const { onOpenSidebar, sessionKey, agentId } = this.options();
    onOpenSidebar?.({ kind: "tool-output", card, sessionKey, agentId });
  }
}
