import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { unwrapToolCallForDisplay } from "@openclaw-src/agents/tool-display-call.js";
import { registerChatToolLabelsEnglish } from "@ui/i18n/locales/en-chat-tool-labels.ts";
import type { ToolCard } from "@ui/lib/chat/chat-types.ts";
import { resolveToolCallView } from "@ui/lib/chat/tool-call-view.ts";
import { resolveToolCardOutcome } from "@ui/lib/chat/tool-cards.ts";
import { resolveToolDisplayIdentity } from "@ui/lib/chat/tool-display-identity.ts";
import { resolveToolDisplay } from "@ui/lib/chat/tool-display.ts";
import { pathDisplayName } from "@ui/lib/path-display.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import {
  addressedSession,
  readSubagentCancellation,
  resolveSessionLaunchPresentation,
  resolveSpawnedSubagent,
} from "@ui/pages/chat/chat-spawned-subagent.ts";
import { toolCardRowIcon } from "@ui/pages/chat/components/chat-tool-card-row-icon.ts";
import {
  catalogToolOperation,
  resolveToolOperationLabel,
} from "@ui/pages/chat/components/chat-tool-operation-copy.ts";
import { toolWorkspacePath } from "@ui/pages/chat/components/chat-tool-render-model.ts";
import {
  formatSessionLaunchLimit,
  resolveToolRowVerb,
} from "@ui/pages/chat/components/chat-tool-row-presentation.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import { HighlightedCommand, shellCommandPreview } from "./command-highlight";
import { DiffStatChips } from "./diff-stat-chips";
import { SubagentName } from "./subagent-badge";
import { useToolCardStyles } from "./tool-card-styles";
import type { ToolCardOptions } from "./tool-card-types";
import { ToolDisclosure } from "./tool-disclosure";
import { ChatToolIcon } from "./tool-icon";
import { ToolOutcomeSummary } from "./tool-outcome";

registerEnglishCatalog(registerChatToolLabelsEnglish);

/**
 * The line of one tool call: what it does, to what, and how it ended. It opens and closes the card.
 * A row with a link to a file or a subagent is not a button itself, but has one behind its text.
 */
@Component({
  selector: "app-tool-card-row",
  imports: [
    ChatToolIcon,
    DiffStatChips,
    HighlightedCommand,
    IconDirective,
    NgTemplateOutlet,
    SubagentName,
    ToolDisclosure,
    ToolOutcomeSummary,
    TranslatePipe,
  ],
  templateUrl: "./tool-card-row.html",
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToolCardRow {
  readonly card = input.required<ToolCard>();
  readonly options = input.required<ToolCardOptions>();

  protected readonly chevron = iconFor("chevronRight");
  private readonly sessions = computed(() => this.options().subagents?.subagentSessions);
  private readonly outcome = computed(() =>
    resolveToolCardOutcome(this.card(), this.options().runActive),
  );
  protected readonly view = computed(() => {
    const { name, args, details } = this.card();
    return resolveToolCallView({ name, args, details });
  });
  protected readonly display = computed(() =>
    resolveToolDisplayIdentity(unwrapToolCallForDisplay(this.card()).name),
  );
  /** Also while a call that this one started goes on. */
  protected readonly running = computed(() =>
    (this.options().activityCards ?? [this.card()]).some(
      (card) => resolveToolCardOutcome(card, this.options().runActive) === "running",
    ),
  );
  /** The setting that shows the last lines of the output below the row. */
  protected readonly inline = computed(() => {
    const { kind } = this.view();
    return (
      Boolean(this.options().inlineCommands) &&
      (kind === "command" || kind === "read" || kind === "search")
    );
  });

  protected readonly icon = computed(() =>
    readSubagentCancellation(this.card())
      ? "bot"
      : (toolCardRowIcon(this.view().kind, this.display().name) ?? this.display().icon),
  );
  protected readonly tool = computed(() => ({
    toolName: this.display().name,
    pluginToolIcons: this.options().pluginToolIcons,
  }));

  private readonly workspaceFilePath = computed(() => toolWorkspacePath(this.card(), this.view()));
  protected readonly launch = computed(() =>
    resolveSessionLaunchPresentation(this.card(), this.outcome(), this.sessions()),
  );
  protected readonly launchLimit = computed(() => formatSessionLaunchLimit(this.launch()));
  protected readonly subagentKey = computed(() => {
    const launch = this.launch();
    return launch?.kind === "subagent" ? launch.childKey : undefined;
  });
  protected readonly hasSubagentAvatar = computed(() =>
    Boolean(this.launch()?.label && this.subagentKey()),
  );
  private readonly addressed = computed(() =>
    addressedSession(this.card(), this.sessions(), this.options().subagents?.recordedStopNames),
  );
  private readonly openSession = computed(() => {
    const { subagents } = this.options();
    const listed = resolveSpawnedSubagent(this.card(), this.sessions())?.session?.listed;
    return (listed && subagents?.onOpenSubagent) || subagents?.onOpenSession;
  });
  protected readonly canOpenSubagent = computed(() =>
    Boolean(this.launch()?.childKey && this.openSession()),
  );
  protected readonly linkedRow = computed((): "file" | "subagent" | null =>
    this.workspaceFilePath() ? "file" : this.canOpenSubagent() ? "subagent" : null,
  );

  protected readonly verb = computed(() => resolveToolRowVerb(this.view(), this.outcome()));
  protected readonly operationLabel = computed(() =>
    resolveToolOperationLabel(this.card(), this.outcome()),
  );
  private readonly operation = computed(() =>
    catalogToolOperation(this.card(), this.outcome(), this.addressed()),
  );
  protected readonly label = computed(() => {
    const { target } = this.view();
    const { name, args } = this.card();
    return this.verb() && target
      ? `${this.verb()} ${target}`
      : (this.operation()?.label ??
          resolveToolOperationLabel(
            this.card(),
            this.outcome(),
            this.addressed(),
            resolveToolDisplay({ name, args, detailMode: "raw" }).detail,
          ));
  });
  protected readonly cancelledName = computed(() =>
    readSubagentCancellation(this.card()) ? this.addressed()?.name : undefined,
  );
  private readonly mutation = computed(() => {
    const { kind } = this.view();
    return kind === "edit" || kind === "write";
  });
  protected readonly target = computed(() => {
    const { target } = this.view();
    return this.mutation() && target ? pathDisplayName(target) : target;
  });
  protected readonly targetDetail = computed(() =>
    this.workspaceFilePath() || this.mutation() ? undefined : this.view().targetDetail,
  );
  protected readonly stat = computed(() =>
    this.outcome() === "succeeded"
      ? this.view().stat
      : this.outcome() === "running" && this.mutation()
        ? this.card().liveDiffStat
        : undefined,
  );
  protected readonly promptKey = computed(() => {
    const outcome = this.outcome();
    return outcome === "running"
      ? "chat.toolCards.running"
      : outcome === "succeeded" || (outcome === "failed" && this.card().exitCode !== undefined)
        ? "chat.toolCards.ran"
        : "chat.toolCards.run";
  });
  protected readonly commandText = computed(() => shellCommandPreview(this.view().command ?? ""));

  protected readonly blockedImage = computed(
    () =>
      this.outcome() === "blocked" && unwrapToolCallForDisplay(this.card()).name === "view_image",
  );
  /** The outcomes that neither the text of the row nor ToolOutcomeSummary says. */
  protected readonly statusKey = computed(() => {
    const outcome = this.outcome();
    if (this.inline() && outcome === "succeeded") {
      return "completed";
    }
    if (this.inline() && outcome === "running") {
      return this.view().command ? undefined : "running";
    }
    if (this.blockedImage()) {
      return "blocked";
    }
    if (outcome === "unrecorded" && this.options().interrupted) {
      return "interrupted";
    }
    if (
      this.options().expanded ||
      (outcome !== "blocked" && outcome !== "unknown" && outcome !== "unrecorded")
    ) {
      return undefined;
    }
    if (
      !this.inline() &&
      (this.view().kind !== "generic" || this.launch() || !this.operation()?.showOutcome)
    ) {
      return undefined;
    }
    return outcome === "unknown"
      ? "outcomeUnknown"
      : outcome === "unrecorded"
        ? "noResultRecorded"
        : "blocked";
  });

  constructor() {
    useToolCardStyles();
  }

  protected toggle(): void {
    this.options().onToggleExpanded(this.card().id);
  }

  protected openFile(event: Event): void {
    event.stopPropagation();
    const path = this.workspaceFilePath();
    if (path) {
      this.options().onOpenWorkspaceFile?.({ path });
    }
  }

  protected openSubagent(event: Event): void {
    event.stopPropagation();
    const key = this.launch()?.childKey;
    if (key) {
      this.openSession()?.(key);
    }
  }
}
