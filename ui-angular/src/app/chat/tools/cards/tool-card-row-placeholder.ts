import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import { unwrapToolCallForDisplay } from "@openclaw-src/agents/tool-display-call.js";
import type { ToolCard } from "@ui/lib/chat/chat-types.ts";
import { resolveToolCallInput } from "@ui/lib/chat/tool-call-input.ts";
import { resolveToolCardOutcome } from "@ui/lib/chat/tool-cards.ts";
import { resolveToolDisplayIdentity } from "@ui/lib/chat/tool-display-identity.ts";
import { pathDisplayName } from "@ui/lib/path-display.ts";
import { addressedSession } from "@ui/pages/chat/chat-spawned-subagent.ts";
import { resolveToolRowVerb } from "@ui/pages/chat/components/chat-tool-row-presentation.ts";
import { DiffStatChips } from "./diff-stat-chips";
import { LoadingToolRow } from "./loading-tool-row";
import type { ToolCardOptions } from "./tool-card-types";
import { ChatToolIcon } from "./tool-icon";
import { toolOperationLabel } from "./tool-operation-copy";
import { ToolOutcomeSummary } from "./tool-outcome";

/** The row of a tool call until the code of ToolCardRow is there. It has the same height. */
@Component({
  selector: "app-tool-card-row-placeholder",
  imports: [ChatToolIcon, DiffStatChips, LoadingToolRow, ToolOutcomeSummary],
  template: `
    <app-loading-tool-row [iconLabel]="display().name" [running]="running()">
      <openclaw-chat-tool-icon toolRowIcon [name]="display().icon" [tool]="tool()" />
      @if (verb() && input().path) {
        <span class="chat-tool-row__verb" [class.text-shimmer]="running()">{{ verb() }}</span>
        <span class="chat-tool-row__target">{{ path() }}</span>
        @if (stat(); as stat) {
          <app-diff-stat-chips [stat]="stat" />
        }
      } @else {
        <span class="chat-tool-msg-summary__label" [class.text-shimmer]="running()">{{
          label()
        }}</span>
      }
      @if (!options().expanded) {
        <app-tool-outcome-summary toolRowOutcome [card]="card()" />
      }
    </app-loading-tool-row>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToolCardRowPlaceholder {
  readonly card = input.required<ToolCard>();
  readonly options = input.required<ToolCardOptions>();

  protected readonly display = computed(() =>
    resolveToolDisplayIdentity(unwrapToolCallForDisplay(this.card()).name),
  );
  protected readonly tool = computed(() => ({
    toolName: this.display().name,
    pluginToolIcons: this.options().pluginToolIcons,
  }));
  protected readonly input = computed(() => {
    const call = unwrapToolCallForDisplay(this.card());
    return resolveToolCallInput(call.name, asNullableRecord(call.args));
  });
  private readonly outcome = computed(() =>
    resolveToolCardOutcome(this.card(), this.options().runActive),
  );
  protected readonly verb = computed(() => resolveToolRowVerb(this.input(), this.outcome()));
  protected readonly path = computed(() => pathDisplayName(this.input().path ?? ""));
  protected readonly stat = computed(() => {
    const { kind } = this.input();
    return this.outcome() === "running" && (kind === "edit" || kind === "write")
      ? this.card().liveDiffStat
      : undefined;
  });
  protected readonly running = computed(() =>
    (this.options().activityCards ?? [this.card()]).some(
      (card) => resolveToolCardOutcome(card, this.options().runActive) === "running",
    ),
  );
  protected readonly label = computed(() => {
    const { subagents } = this.options();
    return toolOperationLabel(
      this.card(),
      this.outcome(),
      addressedSession(this.card(), subagents?.subagentSessions, subagents?.recordedStopNames),
    );
  });
}
