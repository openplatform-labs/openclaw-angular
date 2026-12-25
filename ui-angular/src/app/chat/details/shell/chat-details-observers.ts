import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from "@angular/core";
import { scopedSessionArtifactKey } from "@ui/lib/sessions/session-key.ts";
import { hasLoadedDetailsSubagents } from "@ui/pages/chat/chat-spawned-subagent.ts";
import { hasListedDetailsSubagents } from "@ui/pages/chat/chat-subagent-wait.ts";
import { hasDesktopEnvironment } from "@ui/pages/chat/components/chat-details-environment-data.ts";
import {
  desktopDetailsPeopleState,
  desktopPeopleSnapshotUpdate,
} from "@ui/pages/chat/components/chat-details-people-data.ts";
import type { ChatDetailsProps } from "@ui/pages/chat/components/chat-details-types.ts";
import {
  getChatOutputsCount,
  hasChatDesktopOutputs,
} from "@ui/pages/chat/components/chat-outputs-data.ts";
import type { ProcessesPanelData } from "@ui/pages/chat/processes-panel-data.ts";
import { GatewayService } from "../../../core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { createProcessesPanel } from "../../../pages/chat/panels/session-panels";
import { runningProcesses } from "../agents-processes/chat-processes-presentation";
import {
  createSessionAutomationInventory,
  readCachedSessionAutomations,
  type SessionAutomationInventory,
} from "../environment/session-automation-inventory";
import { retainWhile } from "./details-snapshot";

export type DesktopDetailsObservers = {
  readonly automations: SessionAutomationInventory;
  readonly processes: () => ProcessesPanelData | undefined;
  /** What is known without a further read. */
  readonly hasKnownContent: () => boolean;
  readonly hasContent: () => boolean;
};

/**
 * Finds out whether the desktop details of a session have something to show, while they are still
 * closed: they only open, and only offer their button, when there is something. Draws nothing.
 */
@Component({
  selector: "app-chat-details-observers",
  template: "",
  host: { hidden: "" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDetailsObservers {
  readonly chat = input<ChatDetailsProps>();
  readonly host = input.required<HTMLElement>();
  readonly observing = input.required<boolean>();
  readonly visible = input.required<boolean>();
  readonly onReady = input.required<(observers: DesktopDetailsObservers) => void>();

  constructor() {
    const { chat, observing } = this;
    const { selfUser } = inject(GatewayService);
    const people = computed(() => desktopDetailsPeopleState(chat(), selfUser()));
    const hasEnvironment = computed(() => {
      const details = chat();
      return Boolean(details && hasDesktopEnvironment(details));
    });
    const hasKnownContent = computed(() => {
      const details = chat();
      return Boolean(
        details &&
        (hasEnvironment() ||
          people() === "shown" ||
          hasListedDetailsSubagents(details) ||
          (!hasLoadedDetailsSubagents(details) &&
            !details.subagentSessionsUnavailable &&
            details.cachedDetails?.subagents?.total)),
      );
    });
    const hasOutputs = () => {
      const details = chat();
      const outputs = details?.desktopPresentation && details.outputs;
      return Boolean(
        outputs &&
        (hasChatDesktopOutputs(outputs) ||
          (getChatOutputsCount(outputs) === null && (details?.cachedDetails?.outputs ?? 0) > 0)),
      );
    };
    const automations = createSessionAutomationInventory(
      () => {
        const details = chat();
        return {
          gateway: details?.pullRequestsGateway,
          sessionKey: details
            ? scopedSessionArtifactKey(details.sessionKey, details.currentAgentId ?? undefined)
            : "",
          presented: observing(),
        };
      },
      () => untracked(this.host),
    );
    const hasAutomations = () => {
      const details = chat();
      const saved = readCachedSessionAutomations(
        automations,
        details?.pullRequestsGateway,
        details?.cachedDetails?.automations,
      );
      return (
        (automations.readable() &&
          (automations.jobs().length > 0 || (automations.connected() && automations.denied()))) ||
        Boolean(saved?.rows.length)
      );
    };
    const processes = createProcessesPanel(inject(APPLICATION_CONTEXT), () => ({
      sessionKey: chat()?.sessionKey ?? "",
      agentId: chat()?.currentAgentId ?? "main",
      presented: Boolean(observing() && chat()?.onOpenProcesses),
    }));
    const hasProcesses = () => {
      const details = chat();
      if (!details?.onOpenProcesses) {
        return false;
      }
      const { snapshot } = processes.data();
      return Boolean(
        (snapshot.hasResult || snapshot.errorKind === "access"
          ? runningProcesses(snapshot.rows).length
          : details.cachedDetails?.processes?.rows.length) ||
        (snapshot.errorKind !== "read" && snapshot.error),
      );
    };

    const peopleUpdate = computed(() => desktopPeopleSnapshotUpdate(chat(), selfUser(), people()));
    effect(() => {
      const update = peopleUpdate();
      if (update) {
        untracked(() => update.write({ selfOnlyPeople: update.selfOnlyPeople }));
      }
    });
    retainWhile(() => (observing() && chat()?.outputs ? chat()?.retainOutputs : undefined));
    retainWhile(() => {
      const details = chat();
      return observing() &&
        this.visible() &&
        (details?.desktopDisclosures?.expanded.environment !== false || !hasEnvironment())
        ? details?.environment?.onRequestUncommitted
        : undefined;
    });
    afterNextRender(() =>
      untracked(this.onReady)({
        automations,
        processes: processes.data,
        hasKnownContent,
        hasContent: () => hasOutputs() || hasAutomations() || hasProcesses(),
      }),
    );
  }
}
