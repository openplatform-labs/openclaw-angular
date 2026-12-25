import { computed, type Signal } from "@angular/core";
import type { CronCompactJob, CronJob } from "@ui/api/types.ts";
import type { CronFieldErrors, CronFieldKey, CronFormState } from "@ui/lib/cron/types.ts";
import type { CronPageView } from "./state";

type OptionalViewProp =
  | "attached"
  | "sessions"
  | "conversationAgentId"
  | "canLinkReport"
  | "ownerOptions"
  | "toggleSavingJobId"
  | "statusError"
  | "eventSource"
  | "channelLabels"
  | "channelMeta"
  | "highlightedRunId"
  | "onRunMount"
  | "transferConflict"
  | "sharedOwnerVerificationUnavailable"
  | "onAcceptTransfer"
  | "mode"
  | "modelRead"
  | "canCreate"
  | "canManageJob";

/** What the parts of the automations page take. `CronPageStore.view` provides all of it. */
export type CronProps = Omit<CronPageView, OptionalViewProp | "gateway"> &
  Partial<Pick<CronPageView, OptionalViewProp>> & {
    gateway: CronPageView["gateway"] | null;
    /** The page shows the list itself, because there is no sidebar beside it. */
    listsJobs?: boolean;
    runsInProgress?: readonly CronCompactJob[];
  };

export type { CronFieldErrors, CronFieldKey, CronFormState };

/** The job of a view. The state changes a job in place, so new props count as a new job. */
export function createCurrent(props: () => unknown, job: () => CronJob): Signal<CronJob> {
  return computed(
    () => {
      props();
      return job();
    },
    { equal: () => false },
  );
}

/** The form cannot be changed: something is being saved, or the reader has no right to. */
export function isFormDisabled(props: Pick<CronProps, "busy" | "canManage">): boolean {
  return props.busy || !props.canManage;
}

/** What the form does with its payload and its delivery. */
export function payloadFacts({ form }: Pick<CronProps, "form">) {
  const payloadLocked = form.payloadLocked;
  const supportsAnnounce =
    form.payloadKind === "agentTurn" || (form.sessionTarget !== "main" && payloadLocked);
  const deliveryMode: CronFormState["deliveryMode"] =
    form.deliveryMode === "announce" && !supportsAnnounce ? "none" : form.deliveryMode;
  return {
    payloadLocked,
    isAgentTurn: !payloadLocked && form.payloadKind === "agentTurn",
    supportsAnnounce,
    deliveryMode,
  };
}
