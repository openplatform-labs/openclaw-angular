import { computed, type Signal } from "@angular/core";
import type { MessageGroup } from "@ui/lib/chat/chat-types.ts";
import type { WorkGroupRenderItem } from "@ui/pages/chat/chat-turn-presentation.ts";
import { transcriptArraysEqual } from "@ui/pages/chat/components/chat-transcript-memo.ts";
import type { TranscriptFrameOptions } from "../../../transcript/engine/transcript-props";
import type { WorkGroupSummaryOptions } from "../../cards/work-group-summary";
import {
  type PreparedRunFrame,
  runFramePartKey,
  type RunFramePart,
  type RunFrameResume,
} from "./prepare-run-frame";

/** Values of the whole run that its parts follow at any time. */
export type RunFrameContext = {
  readonly firstBubbleKey: Signal<string | null>;
  readonly footerReactionMessageKey: Signal<string | undefined>;
  readonly showToolCalls: Signal<boolean>;
};

type ViewInputs = Signal<Record<string, unknown>>;

/** What one part of a run shows. Exactly one of `stream`, `work`, `activity` and `group` is set. */
export type RunFramePartView = {
  readonly key: string;
  readonly dependencies: readonly unknown[];
  /** The line above the part that tells what woke the run. */
  readonly resume: Signal<RunFrameResume | undefined>;
  readonly stream?: ViewInputs;
  readonly work?: {
    readonly item: WorkGroupRenderItem;
    readonly summary: Signal<WorkGroupSummaryOptions>;
    readonly groups: ReadonlyArray<{ readonly key: string; readonly inputs: ViewInputs }>;
  };
  readonly activity?: ViewInputs;
  readonly group?: ViewInputs;
};

function createPartView(
  part: RunFramePart,
  options: TranscriptFrameOptions,
  resume: RunFrameResume | undefined,
  dependencies: readonly unknown[],
  context: RunFrameContext,
): RunFramePartView {
  const groupInputs = (
    group: MessageGroup,
    extra?: { completionDelay: RunFrameResume["receipt"] },
  ): ViewInputs =>
    computed(() => ({
      group,
      options: { ...options.renderGroupOptions(group), firstBubbleKey: context.firstBubbleKey() },
      footerReactionMessageKey: context.footerReactionMessageKey(),
      ...extra,
    }));
  const hasSteps = part.kind === "activity-run" || part.kind === "work-group";
  const base = {
    key: runFramePartKey(part),
    dependencies,
    resume: computed(() => {
      const stepsTellIt = resume?.source === "exec" && hasSteps && context.showToolCalls();
      return resume?.receipt || stepsTellIt ? undefined : resume;
    }),
  };
  switch (part.kind) {
    case "work-group":
      return {
        ...base,
        work: {
          item: part,
          summary: computed(() => {
            const expanded = options.isWorkExpanded(part.key);
            return {
              expanded,
              bubbleMode: options.streamOptions.bubbleMode,
              onToggle: () => options.onToggleWork(part.key, options.isWorkExpanded(part.key)),
              presentation: "continuation",
            };
          }),
          groups: part.groups.map((group) => ({ key: group.key, inputs: groupInputs(group) })),
        },
      };
    case "activity-run": {
      const [first] = part.groups;
      return first
        ? {
            ...base,
            activity: computed(() => ({
              groups: part.groups,
              options: options.renderGroupOptions(first),
              presentation: "continuation",
            })),
          }
        : base;
    }
    case "group":
      return { ...base, group: groupInputs(part, { completionDelay: resume?.receipt }) };
    default:
      return {
        ...base,
        stream: computed(() => ({
          part,
          options: { ...options.streamOptions, firstBubbleKey: context.firstBubbleKey() },
          presentation: "standalone",
        })),
      };
  }
}

/**
 * The views of the parts of a run. While the run is shown as a whole, a part keeps its view until
 * one of the values it depends on has changed, because each word of a reply makes a new frame.
 */
export function updatePartViews(
  prepared: PreparedRunFrame,
  options: TranscriptFrameOptions,
  context: RunFrameContext,
  previous: readonly RunFramePartView[] | undefined,
): readonly RunFramePartView[] {
  const known = new Map(previous?.map((view) => [view.key, view]));
  return prepared.parts.map((part) => {
    const key = runFramePartKey(part);
    const resume = prepared.resumes.get(key);
    const dependencies = [
      ...options.partDependencies(part),
      resume?.source,
      resume?.elapsed,
      resume?.receipt?.key,
    ];
    const view = known.get(key);
    return view && transcriptArraysEqual(view.dependencies, dependencies)
      ? view
      : createPartView(part, options, resume, dependencies, context);
  });
}
