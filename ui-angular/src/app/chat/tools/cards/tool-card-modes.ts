import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from "@angular/core";
import { registerChatToolContentEnglish } from "@ui/i18n/locales/en-chat-tool-content.ts";
import type { ToolCardOutcome } from "@ui/lib/chat/chat-types.ts";
import type { DiffFilePaths, DiffLine } from "@ui/lib/chat/tool-call-diff.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { TabPanel, Tabs } from "../../../shared/ui/tabs";
import { DiffBlock } from "./diff-block";
import { ToolDataBlock } from "./tool-content";

registerEnglishCatalog(registerChatToolContentEnglish);

type Mode = "diff" | "raw";

/** An edit that also returned text: its changes, or the text. A failed one starts with the text. */
@Component({
  selector: "app-tool-card-modes",
  imports: [DiffBlock, TabPanel, Tabs, ToolDataBlock, TranslatePipe],
  template: `
    <div class="chat-tool-card__modes">
      <app-tabs
        activation="auto"
        size="sm"
        [label]="'chat.toolCards.viewMode' | t"
        [tabs]="tabs()"
        [active]="active()"
        (activeChange)="select($event)"
      />
      <div appTabPanel [label]="'chat.toolCards.diff' | t" [active]="active() === 'diff'">
        @if (visited().has("diff")) {
          <app-diff-block [lines]="diff()" [outcome]="outcome()" [file]="file()" />
        }
      </div>
      <div appTabPanel [label]="'chat.toolCards.raw' | t" [active]="active() === 'raw'">
        @if (visited().has("raw")) {
          <app-tool-data-block
            [label]="isError() ? ('chat.toolCards.toolError' | t) : undefined"
            [text]="outputText()"
          />
        }
      </div>
    </div>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToolCardModes {
  readonly diff = input.required<readonly DiffLine[]>();
  readonly outputText = input.required<string>();
  readonly outcome = input.required<ToolCardOutcome>();
  readonly isError = input.required<boolean>();
  readonly file = input.required<DiffFilePaths>();

  protected readonly tabs = computed(() => [
    { value: "diff", label: t("chat.toolCards.diff") },
    { value: "raw", label: t("chat.toolCards.raw") },
  ]);
  private readonly initial = computed((): Mode =>
    this.isError() || this.outcome() === "skipped" ? "raw" : "diff",
  );
  protected readonly active = linkedSignal<string>(() => this.initial());
  /** A panel stays once it was drawn, so that it keeps its scroll position. */
  protected readonly visited = linkedSignal<ReadonlySet<string>>(() => new Set([this.initial()]));

  protected select(mode: string): void {
    this.visited.update((visited) => new Set([...visited, mode]));
    this.active.set(mode);
  }
}
