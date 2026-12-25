import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  Directive,
  input,
  type TemplateRef,
} from "@angular/core";
import type { MessageGroup, ToolCard } from "@ui/lib/chat/chat-types.ts";
import { transcriptRunId } from "@ui/pages/chat/chat-thread-run-identity.ts";
import { descendantCards } from "@ui/pages/chat/components/chat-activity-operations.ts";
import {
  collectRenderableActivityGroup,
  segmentActivityGroup,
  type ActivityGroupData,
} from "@ui/pages/chat/components/chat-activity-projection.ts";
import type { ActivityOperationProps } from "@ui/pages/chat/components/chat-message-bubble-options.ts";
import type { NativeMessageGroupOptions } from "@ui/pages/chat/components/chat-message-group-options.ts";
import { ActivityGroupBody } from "./activity-group-body";
import { prepareActivityGroup } from "./activity-group-model";
import { createActivityHeadlinePresentation } from "./activity-headline";
import { ActivityOperation } from "./activity-operation";
import { LifecycleOperations } from "./lifecycle-operations";
import { ChatCompactionActivity, ChatStatusNote } from "./notices";
import { PreparedActivityRow } from "./prepared-activity-row";
import { useToolCardStyles } from "./tool-card-styles";

export type ActivityEntriesContext = {
  /** What stands for a tool card inside these messages. Null: nothing, it appears elsewhere. */
  readonly overrides: ReadonlyMap<ToolCard, ActivityOperationProps | null>;
  readonly groups: readonly MessageGroup[];
};

/** `<ng-template #entries appActivityEntries let-overrides="overrides" let-groups="groups">` */
@Directive({ selector: "ng-template[appActivityEntries]" })
export class ActivityEntriesTemplate {
  static ngTemplateContextGuard(
    _directive: ActivityEntriesTemplate,
    context: unknown,
  ): context is ActivityEntriesContext {
    return true;
  }
}

type Segment = ReturnType<typeof segmentActivityGroup<ActivityGroupData>>[number];

/** What an agent did between two messages: single tool calls, groups of them and notes. */
@Component({
  selector: "app-activity-group-content",
  imports: [
    ActivityGroupBody,
    ActivityOperation,
    ChatCompactionActivity,
    ChatStatusNote,
    LifecycleOperations,
    NgTemplateOutlet,
    PreparedActivityRow,
  ],
  templateUrl: "./activity-group-content.html",
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivityGroupContent {
  readonly groups = input.required<readonly MessageGroup[]>();
  readonly options = input.required<NativeMessageGroupOptions>();
  /** `standalone` adds the frame of a message group around it. */
  readonly presentation = input.required<"standalone" | "continuation">();
  /** Draws the messages of the group that are more than a tool call. */
  readonly renderEntries = input.required<TemplateRef<ActivityEntriesContext>>();

  protected readonly data = computed(() =>
    collectRenderableActivityGroup(this.groups(), this.options()),
  );
  /** The group is part of the run that goes on now. */
  private readonly activeGroup = computed(() => {
    const { runActive, activityGroupKey, activityRunId } = this.options();
    return Boolean(
      runActive &&
      (activityGroupKey === undefined ||
        this.groups().some((group) => group.key === activityGroupKey)) &&
      (!activityRunId ||
        this.data()?.entries.some(({ message }) => transcriptRunId(message) === activityRunId)),
    );
  });
  protected readonly segments = computed(() => {
    const data = this.data();
    if (!data) {
      return [];
    }
    const segments = segmentActivityGroup(this.groups(), this.options(), data);
    let boundary: string | undefined;
    return segments.map((segment, index) => {
      if (segment.standalone) {
        boundary = segment.key;
        return { segment, boundary, prepared: undefined };
      }
      const last = index === segments.length - 1;
      return {
        segment,
        boundary,
        prepared: this.prepare(segment, last),
      };
    });
  });
  private readonly activeSegment = computed(() => this.segments().at(-1));
  protected readonly headline = createActivityHeadlinePresentation(this.headlineSource());

  constructor() {
    useToolCardStyles();
  }

  protected entriesOf(segment: Segment): Segment["entries"] {
    return segment.entries;
  }

  protected operationsOf(segment: Segment): readonly ActivityOperationProps[] {
    return segment.entries.flatMap((entry) => (entry.operation ? [entry.operation] : []));
  }

  protected isBubbleGroup({ context }: Segment): boolean {
    return context.groups.some((group) => group.key === context.options.bubbleActivityGroupKey);
  }

  private prepare({ context, entries, key }: Segment, last: boolean) {
    const { state, options } = context;
    const operations = entries.flatMap((entry) =>
      entry.operation ? [entry.operation.group] : (entry.message?.operations ?? []),
    );
    const visibleActivity = new Set([
      ...entries.flatMap((entry) => (entry.activity ? [entry.activity] : [])),
      ...operations.flatMap((operation) =>
        [operation.card, ...descendantCards(operation)].flatMap((card) => {
          const activity = state.preparedByCard.get(card);
          return activity ? [activity] : [];
        }),
      ),
    ]);
    return prepareActivityGroup(options, {
      data: state,
      cardGroups: operations,
      currentRunActivity: last ? state.currentRunActivity : new Set(),
      activeGroup: last && this.activeGroup(),
      visibleActivity,
      key,
    });
  }

  private headlineSource() {
    const { activeSegment, options, data } = this;
    return {
      get scope() {
        const active = activeSegment();
        const firstGroup = data()?.firstGroup;
        const { sessionKey, connectionEpoch, activityRunId } = options();
        return JSON.stringify([
          sessionKey,
          connectionEpoch,
          activityRunId ?? transcriptRunId(firstGroup?.messages[0]?.message),
          firstGroup?.key,
          active?.boundary,
          Boolean(active?.prepared),
        ]);
      },
      get activity() {
        const group = activeSegment()?.prepared;
        return group?.activityExpanded ? undefined : group?.headline;
      },
      resolveActivity: (key: string) => activeSegment()?.prepared?.resolveHeadline(key),
      get active() {
        const active = activeSegment();
        const group = active?.prepared;
        return Boolean(
          group?.activeGroup &&
          !group.activityExpanded &&
          !(group.soleStep && !options().bubbleMode) &&
          !active?.segment.inline,
        );
      },
    };
  }
}
