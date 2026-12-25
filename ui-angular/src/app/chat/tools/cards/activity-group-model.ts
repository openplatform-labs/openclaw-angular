import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import { unwrapToolCallForDisplay } from "@openclaw-src/agents/tool-display-call.js";
import { fnv1aUtf16 } from "@openclaw-src/shared/fnv1a.js";
import type { ToolCard } from "@ui/lib/chat/chat-types.ts";
import {
  readToolApprovalReviewOutcome,
  readToolApprovalReviews,
  resolveToolApprovalReviewOutcome,
} from "@ui/lib/chat/tool-approval-reviews.ts";
import { type readPreparedActivity, summarizeToolGroup } from "@ui/lib/chat/tool-call-grouping.ts";
import { resolveToolCallInput } from "@ui/lib/chat/tool-call-input.ts";
import { projectToolCardActivityOutcome, resolveToolCardOutcome } from "@ui/lib/chat/tool-cards.ts";
import { resolveToolDisplayIdentity } from "@ui/lib/chat/tool-display-identity.ts";
import {
  ownSessionLaunchCalls,
  readSubagentCancellation,
} from "@ui/pages/chat/chat-spawned-subagent.ts";
import { selectActivityHeadline } from "@ui/pages/chat/components/chat-activity-headline-selection.ts";
import {
  descendantCards,
  isExecutedCommandCard,
} from "@ui/pages/chat/components/chat-activity-operations.ts";
import {
  hasActivityMedia,
  type ActivityGroupData,
  type ProjectedActivity,
} from "@ui/pages/chat/components/chat-activity-projection.ts";
import type { ActivityOperationGroup } from "@ui/pages/chat/components/chat-message-bubble-options.ts";
import type { NativeMessageGroupOptions } from "@ui/pages/chat/components/chat-message-group-options.ts";
import { toolOperationLabel } from "./tool-operation-copy";

/** Everything that the row of a group says, and whether its content needs a row at all. */
export function prepareActivityGroup(
  opts: NativeMessageGroupOptions,
  source: {
    data: ActivityGroupData;
    cardGroups: ActivityOperationGroup[];
    currentRunActivity: ReadonlySet<ReturnType<typeof readPreparedActivity>[number]>;
    activeGroup: boolean;
    visibleActivity: ReadonlySet<ProjectedActivity>;
    key: string;
  },
) {
  const {
    data,
    cardGroups,
    currentRunActivity: activeRunActivity,
    activeGroup,
    key: activityKey,
  } = source;
  const { firstGroup, entries, toolContexts } = data;
  const selectedCards = new Set<ToolCard>();
  const pending = [...cardGroups];
  for (const group of pending) {
    selectedCards.add(group.card);
    for (const card of group.executionCards ?? []) {
      selectedCards.add(card);
    }
    pending.push(...group.children);
  }
  const cards = [...selectedCards];
  const preparedByCard = new Map(
    cards.flatMap((card) => {
      const item = data.preparedByCard.get(card);
      return item ? [[card, item] as const] : [];
    }),
  );
  const visibleActivity = [...source.visibleActivity]
    .filter((item) => !item.hideFromChannelProgress && !item.suppressChannelProgress)
    .toSorted(
      (left, right) => (data.activityOrder.get(left) ?? 0) - (data.activityOrder.get(right) ?? 0),
    );
  const rawFallback =
    cardGroups.length > 0 &&
    !visibleActivity.some((item) => !item.compaction && item.kind !== "status");
  const activityKeys = rawFallback ? new Map(data.activityKeys) : data.activityKeys;
  const currentActivity = [
    ...new Map(
      visibleActivity
        .filter((item) => activeRunActivity.has(item))
        .map((item) => [activityKeys.get(item)!, item]),
    ).values(),
  ];
  const activityDisclosureId = `activity:${activityKey}`;
  const activityBodyId = `activity-body-${fnv1aUtf16(activityKey).toString(16)}`;
  const activityExpanded = opts.isToolMessageExpanded?.(activityDisclosureId) ?? false;
  const ownLaunches = ownSessionLaunchCalls(cards);
  const summaryByCard = rawFallback ? new Map(preparedByCard) : preparedByCard;
  const rawSummaryActivity = rawFallback
    ? cardGroups.map(({ card }) => {
        const call = unwrapToolCallForDisplay(card);
        const outcome = resolveToolCardOutcome(card, opts.runActive);
        const item: ProjectedActivity = {
          itemId: card.id,
          sourceOrder: toolContexts.get(card)!.sourceOrder,
          toolCallId: card.callId,
          name: call.name,
          title: resolveToolDisplayIdentity(call.name).label,
          kind: "tool",
          phase: card.completed ? "end" : "start",
          ...projectToolCardActivityOutcome(outcome),
        };
        activityKeys.set(
          item,
          JSON.stringify([
            toolContexts.get(card)!.runId,
            card.callId ?? toolContexts.get(card)!.disclosureId,
          ]),
        );
        summaryByCard.set(card, item);
        return item;
      })
    : [];
  const summaryActivity = [...visibleActivity, ...rawSummaryActivity];
  const rawHeadlineActivity = activeGroup ? rawSummaryActivity : [];
  const raw = { preparedByCard: summaryByCard, label: toolOperationLabel };
  const headline = selectActivityHeadline(
    rawHeadlineActivity.length
      ? [...currentActivity, ...rawHeadlineActivity].toSorted(
          (left, right) => (left.sourceOrder ?? -1) - (right.sourceOrder ?? -1),
        )
      : currentActivity,
    raw,
    opts.subagents?.subagentSessions,
    opts.subagents?.recordedStopNames,
  );
  const executedCommands = new Set<string>();
  const subagentCancellations = new Map<string, boolean>();
  const interruptedCalls = new Set<string>();
  for (const card of cards) {
    const item = summaryByCard.get(card);
    if (!item) {
      continue;
    }
    const call = unwrapToolCallForDisplay(card);
    const key = activityKeys.get(item)!;
    const runId = toolContexts.get(card)?.runId;
    if (
      runId &&
      opts.interruptedRunIds?.has(runId) &&
      resolveToolCardOutcome(card, opts.runActive) === "unrecorded"
    ) {
      interruptedCalls.add(key);
    }
    const cancellation = readSubagentCancellation(card);
    if (cancellation) {
      subagentCancellations.set(key, cancellation.stopped);
    }
    if (
      resolveToolCallInput(call.name, asNullableRecord(call.args)).kind === "command" &&
      isExecutedCommandCard(card)
    ) {
      executedCommands.add(key);
    }
  }
  const continuingExecutions = new Set<string>();
  if (
    activeGroup &&
    !visibleActivity.some((item) => item.kind !== "status" && item.status === "running")
  ) {
    for (const group of cardGroups) {
      if (
        !group.executionCards?.some(
          (card) => (preparedByCard.get(card) ?? card.activity)?.status === "running",
        )
      ) {
        continue;
      }
      const operations = [group.card, ...descendantCards(group)];
      for (const card of operations) {
        const call = unwrapToolCallForDisplay(card);
        if (resolveToolCallInput(call.name, asNullableRecord(call.args)).kind !== "command") {
          continue;
        }
        const item = summaryByCard.get(card);
        const key = item && activityKeys.get(item);
        if (key) {
          continuingExecutions.add(key);
        }
      }
    }
  }
  const containerItems = new Set(
    cardGroups.flatMap((group) =>
      (group.executionCards ?? []).flatMap((card) => {
        const item = summaryByCard.get(card);
        return item ? [item] : [];
      }),
    ),
  );
  const groupSummaryLabel = summarizeToolGroup(
    summaryActivity.filter((item) => !containerItems.has(item)),
    {
      ownSessionLaunches: new Set(
        summaryActivity
          .filter((item) => ownLaunches.has(item.toolCallId ?? item.itemId))
          .map((item) => activityKeys.get(item)!),
      ),
      activityKeys,
      executedCommands,
      continuingExecutions,
      subagentCancellations,
      interruptedCalls,
    },
  );
  const approvalReviews = cards.flatMap((card) => readToolApprovalReviews(card.details));
  const recordedReviewOutcomes = cards.flatMap((card) => {
    const outcome = readToolApprovalReviewOutcome(card.details);
    return outcome ? [outcome] : [];
  });
  const reviewOutcome = resolveToolApprovalReviewOutcome(approvalReviews, recordedReviewOutcomes);
  if (
    cardGroups.length === 0 &&
    visibleActivity.length === 0 &&
    approvalReviews.length === 0 &&
    !reviewOutcome &&
    !hasActivityMedia(entries)
  ) {
    return undefined;
  }
  const [step] = cardGroups;
  const stepActivity = step ? preparedByCard.get(step.card) : undefined;
  const stepCall = step && unwrapToolCallForDisplay(step.card);
  const stepInput =
    stepCall && resolveToolCallInput(stepCall.name, asNullableRecord(stepCall.args));
  const visibleCalls = new Set(visibleActivity.map((item) => item.toolCallId ?? item.itemId));
  const statusOnly =
    cardGroups.length === 0 &&
    visibleActivity.length > 0 &&
    visibleActivity.every((item) => item.kind === "status");
  const soleStep =
    (visibleActivity.length === 1 && visibleActivity[0]?.compaction && entries.length === 0) ||
    statusOnly ||
    (!activeGroup &&
      !headline &&
      !reviewOutcome &&
      approvalReviews.length === 0 &&
      cardGroups.length === 1 &&
      step !== undefined &&
      stepCall?.name.trim().toLowerCase() !== "view_image" &&
      (visibleActivity.length === 0 ||
        ((step.children.length > 0 || stepInput?.kind !== "edit" || Boolean(stepInput.path)) &&
          visibleCalls.size === 1 &&
          (stepActivity?.status === "completed" || stepActivity?.status === "failed") &&
          visibleCalls.has(stepActivity.toolCallId ?? stepActivity.itemId))));

  return {
    firstGroup,
    activityKeys,
    headline,
    resolveHeadline: (key: string) => {
      const matches = (item: ReturnType<typeof readPreparedActivity>[number]) =>
        activeRunActivity.has(item) && (item.toolCallId ?? item.itemId) === key;
      const recorded =
        visibleActivity.findLast(matches) ??
        [...preparedByCard.values()].findLast(matches) ??
        rawHeadlineActivity.findLast((item) => (item.toolCallId ?? item.itemId) === key);
      return selectActivityHeadline(
        recorded ? [recorded] : [],
        raw,
        opts.subagents?.subagentSessions,
        opts.subagents?.recordedStopNames,
      );
    },
    groupSummaryLabel,
    visibleActivity,
    reviewOutcome,
    approvalReviews,
    activityDisclosureId,
    activityBodyId,
    activityExpanded,
    activeGroup,
    nestedOnly: cardGroups.length > 0 && cardGroups.every(({ card }) => card.parentToolCallId),
    soleStep,
    statusOnly,
  };
}
export type ActivityGroupState = NonNullable<ReturnType<typeof prepareActivityGroup>>;
