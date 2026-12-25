import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerChatToolLabelsEnglish } from "@ui/i18n/locales/en-chat-tool-labels.ts";
import { resolveToolCardOutcome } from "@ui/lib/chat/tool-cards.ts";
import { getLocale, registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  addressedSession,
  readSubagentCancellation,
  resolveSessionLaunchPresentation,
  resolveSpawnedSubagent,
} from "@ui/pages/chat/chat-spawned-subagent.ts";
import type { ActivityOperationProps } from "@ui/pages/chat/components/chat-message-bubble-options.ts";
import { formatSessionLaunchLimit } from "@ui/pages/chat/components/chat-tool-row-presentation.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import { ActivityOperation, operationContext, operationRunInterrupted } from "./activity-operation";
import { SubagentName } from "./subagent-badge";
import { useToolCardStyles } from "./tool-card-styles";
import { toolOperationLabel } from "./tool-operation-copy";
import { ToolOutcomeSummary } from "./tool-outcome";

registerEnglishCatalog(registerChatToolLabelsEnglish);

const SHOWN_NAMES = 2;

type LifecycleEntry = {
  readonly name: string | undefined;
  readonly key: string | undefined;
  readonly open: ((sessionKey: string) => void) | undefined;
};
type LabelPart = { readonly key: string; readonly entry?: LifecycleEntry; readonly text?: string };

/** One row for several subagents that were started, or stopped, one after the other. */
@Component({
  selector: "app-lifecycle-operations",
  imports: [ActivityOperation, IconDirective, SubagentName, ToolOutcomeSummary, TranslatePipe],
  templateUrl: "./lifecycle-operations.html",
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LifecycleOperations {
  /** At least one. */
  readonly operations = input.required<readonly ActivityOperationProps[]>();
  readonly kind = input.required<"launch" | "stop">();

  protected readonly bot = iconFor("bot");
  protected readonly chevron = iconFor("chevronRight");

  protected readonly first = computed(() => {
    const [first] = this.operations();
    if (!first) {
      throw new Error("A lifecycle row needs an operation.");
    }
    return first;
  });
  private readonly disclosureId = computed(
    () => `lifecycle:${operationContext(this.first()).disclosureId}`,
  );
  protected readonly expanded = computed(() => {
    const { options, group } = this.first();
    return options.isToolExpanded?.(this.disclosureId(), group.card) ?? false;
  });
  private readonly entries = computed(() =>
    this.operations().map(({ group: { card }, options }): LifecycleEntry => {
      const { subagents, runActive } = options;
      const sessions = subagents?.subagentSessions;
      const listed = resolveSpawnedSubagent(card, sessions)?.session?.listed;
      const open = (listed && subagents?.onOpenSubagent) || subagents?.onOpenSession;
      if (this.kind() === "launch") {
        const launch = resolveSessionLaunchPresentation(
          card,
          resolveToolCardOutcome(card, runActive),
          sessions,
        );
        return { name: launch?.label, key: launch?.childKey, open };
      }
      return {
        name: addressedSession(card, sessions, subagents?.recordedStopNames)?.name,
        key: readSubagentCancellation(card)?.sessionKey,
        open,
      };
    }),
  );
  private readonly firstOutcome = computed(() =>
    resolveToolCardOutcome(this.first().group.card, this.first().options.runActive),
  );
  private readonly firstLaunch = computed(() =>
    this.kind() === "launch"
      ? resolveSessionLaunchPresentation(this.first().group.card, this.firstOutcome())
      : null,
  );
  private readonly running = computed(() =>
    this.operations().some(
      ({ group, options }) => resolveToolCardOutcome(group.card, options.runActive) === "running",
    ),
  );
  private readonly stopped = computed(() =>
    Boolean(readSubagentCancellation(this.first().group.card)?.stopped),
  );
  protected readonly verb = computed(() => {
    if (this.kind() === "launch") {
      const phase = this.running() ? "running" : this.firstLaunch()?.phase;
      return t(`chat.toolCards.launch.subagent.${phase}`);
    }
    return t(
      this.running()
        ? "chat.toolCards.stoppingSubagent"
        : this.stopped()
          ? "chat.toolCards.stoppedSubagent"
          : "chat.toolCards.stopSubagent",
    );
  });
  /** A count, when one of the subagents has no name yet. */
  private readonly unnamedLabel = computed(() => {
    if (this.entries().every((entry) => entry.name)) {
      return undefined;
    }
    const launch = this.kind() === "launch";
    const count = this.operations().length;
    const counted = (action: string) =>
      t(`chat.toolCards.${action}${count === 1 ? "Agent" : "Agents"}`, { count: String(count) });
    if (this.running()) {
      return counted(launch ? "launching" : "stopping");
    }
    const confirmed = launch ? this.firstLaunch()?.phase === "succeeded" : this.stopped();
    return confirmed ? counted(launch ? "launched" : "stopped") : this.verb();
  });
  protected readonly limited = computed(() => Boolean(this.firstLaunch()?.capacity));
  protected readonly plainLabel = computed(
    () => formatSessionLaunchLimit(this.firstLaunch()) ?? this.unnamedLabel(),
  );
  protected readonly showsIcon = computed(
    () =>
      Boolean(this.unnamedLabel()) ||
      !this.entries()
        .slice(0, SHOWN_NAMES)
        .some((entry) => entry.key),
  );
  protected readonly parts = computed((): readonly LabelPart[] => {
    const entries = this.entries();
    const shown = entries
      .slice(0, SHOWN_NAMES)
      .flatMap((entry, index) => (entry.name ? [String(index)] : []));
    if (entries.length > SHOWN_NAMES) {
      shown.push("more");
    }
    return new Intl.ListFormat(getLocale(), { type: "conjunction" })
      .formatToParts(shown)
      .map(({ type, value }, index) => {
        if (type !== "element") {
          return { key: `${index}:${value}`, text: value };
        }
        return value === "more"
          ? {
              key: "more",
              text: t("chat.toolCards.lifecycleMoreCount", {
                count: String(entries.length - SHOWN_NAMES),
              }),
            }
          : { key: `entry:${value}`, entry: entries[Number(value)] };
      });
  });
  protected readonly label = computed(() => {
    const plain = this.plainLabel();
    if (plain) {
      return plain;
    }
    if (this.operations().length > 1) {
      return [this.verb(), ...this.entries().map((entry) => entry.name)].filter(Boolean).join(" ");
    }
    const { group, options } = this.first();
    return toolOperationLabel(
      group.card,
      this.firstOutcome(),
      addressedSession(
        group.card,
        options.subagents?.subagentSessions,
        options.subagents?.recordedStopNames,
      ),
    );
  });
  protected readonly interrupted = computed(
    () => operationRunInterrupted(this.first()) && this.firstOutcome() === "unrecorded",
  );
  protected readonly showsOutcome = computed(
    () =>
      this.kind() === "stop" &&
      this.operations().length === 1 &&
      ["failed", "skipped"].includes(this.firstOutcome()),
  );

  constructor() {
    useToolCardStyles();
  }

  protected identity(operation: ActivityOperationProps): string {
    return operationContext(operation).disclosureId;
  }

  protected toggle(): void {
    this.first().options.onToggleToolExpanded?.(this.disclosureId(), this.expanded());
  }
}
