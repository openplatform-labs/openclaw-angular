import { signal } from "@angular/core";
import type { ConversationListItem, ConversationListResult } from "@openclaw/gateway-protocol";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import { resolveCronDefaultDeliveryDestination } from "@openclaw-src/cron/delivery-config-defaults.ts";
import { hasExplicitCronDeliveryTarget } from "@openclaw-src/cron/delivery-target-validation.ts";
import { invalidateStaleDeliveryRoute, normalizeCronFormState } from "@ui/lib/cron/form.ts";
import type { CronFormState, CronState } from "@ui/lib/cron/types.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import type { GatewayConnectionScope } from "@ui/lib/gateway-connection-lifecycle.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { CronContext } from "./cron-context";

export function hasExplicitFormDelivery(form: CronFormState): boolean {
  return hasExplicitCronDeliveryTarget({
    target: form.deliveryTarget || undefined,
    channel: form.deliveryChannel,
    to: form.deliveryTo.trim(),
    accountId: form.deliveryAccountId.trim(),
    threadId: form.deliveryThreadId,
  });
}

export function requiresDirectoryReload(current: CronFormState, next: CronFormState): boolean {
  return (
    next.deliveryMode !== current.deliveryMode ||
    next.deliveryTarget !== current.deliveryTarget ||
    next.deliveryChannel !== current.deliveryChannel ||
    next.agentId !== current.agentId
  );
}

type DirectoryRoute = { mode: string; target: string; channel: string; agentId: string };

function readDirectoryRoute({ cronForm, cronAgentId }: CronState): DirectoryRoute {
  return {
    mode: cronForm.deliveryMode,
    target: cronForm.deliveryTarget,
    channel: cronForm.deliveryChannel.trim(),
    agentId: cronForm.agentId.trim() || cronAgentId?.trim() || "",
  };
}

function sameDirectoryRoute(read: DirectoryRoute | null, next: DirectoryRoute): boolean {
  return (
    read !== null &&
    read.mode === next.mode &&
    read.target === next.target &&
    read.channel === next.channel &&
    read.agentId === next.agentId
  );
}

type Directory = { conversations: ConversationListItem[]; error: string | null };
const EMPTY_DIRECTORY: Directory = { conversations: [], error: null };

export type DeliveryConversationsDependencies = {
  context: () => CronContext;
  resolveAgentId: (form: CronFormState) => string | undefined;
  currentCronState: () => CronState;
  canManage: () => boolean;
  captureConnection: () => GatewayConnectionScope | null;
  isCurrentConnection: (scope: GatewayConnectionScope) => boolean;
};

/** Known recipients for the open editor. Signal version of ui/src/pages/cron/delivery-conversations.ts. */
export function createDeliveryConversations(deps: DeliveryConversationsDependencies) {
  const directory = signal(EMPTY_DIRECTORY);
  let requestId = 0;
  let editorGeneration = 0;
  let readRoute: DirectoryRoute | null = null;

  function canLinkReport(agentId: string | undefined): boolean {
    const snapshot = deps.context().runtimeConfig.state.configSnapshot;
    const config = snapshot?.runtimeConfig ?? snapshot?.config;
    return Boolean(
      config &&
      !resolveCronDefaultDeliveryDestination({
        cronConfig: asNullableRecord(config["cron"]) ?? undefined,
        agentId,
        creatorProfileId: deps.context().gateway.snapshot.selfUser?.id,
      }),
    );
  }

  function resolveEditorForm(current: CronFormState, patch: Partial<CronFormState>): CronFormState {
    const { cronEditingJob, cronCreateOpen } = deps.currentCronState();
    const resolved = invalidateStaleDeliveryRoute(current, patch, cronEditingJob);
    const next = normalizeCronFormState({ ...current, ...resolved }, resolved);
    const leavingRecentChat =
      current.sessionTarget === "current" && next.sessionTarget !== "current";
    const pickingAgent = patch.agentId !== undefined || patch.clearAgent !== undefined;
    if (!cronCreateOpen || !(pickingAgent || leavingRecentChat)) {
      return next;
    }
    const oldAgent = deps.resolveAgentId(current);
    const requestedAgent = pickingAgent
      ? (deps.resolveAgentId({ ...next, sessionKey: patch.sessionKey ?? "" }) ??
        deps.resolveAgentId(next))
      : oldAgent;
    const agentChanged = oldAgent !== requestedAgent;
    if (
      agentChanged &&
      patch.sessionTarget === undefined &&
      next.sessionTarget.startsWith("session:")
    ) {
      next.sessionTarget = "isolated";
    }
    if (current.sessionKey && patch.sessionKey === undefined) {
      const linkedReport =
        current.deliveryMode === "announce" &&
        !hasExplicitFormDelivery(current) &&
        canLinkReport(oldAgent);
      if (agentChanged || (leavingRecentChat && (!linkedReport || next.sessionTarget === "main"))) {
        next.sessionKey = "";
      }
      if (agentChanged && linkedReport && patch.deliveryMode === undefined) {
        next.deliveryMode = "none";
      }
    }
    return next;
  }

  function ownedBy(
    cronState: CronState,
    connectionScope: GatewayConnectionScope | null,
    generation?: number,
  ): boolean {
    return (
      deps.currentCronState() === cronState &&
      connectionScope !== null &&
      deps.isCurrentConnection(connectionScope) &&
      deps.canManage() &&
      (generation === undefined || editorGeneration === generation)
    );
  }

  function clear(): void {
    requestId += 1;
    directory.set(EMPTY_DIRECTORY);
    readRoute = null;
  }

  function retireEditor(): void {
    editorGeneration += 1;
    clear();
  }

  function openEditor(): void {
    editorGeneration += 1;
    void load();
  }

  function retireExitedEditor(
    cronState: CronState,
    connectionScope: GatewayConnectionScope | null,
    generation: number,
  ): void {
    if (ownedBy(cronState, connectionScope, generation)) {
      retireEditor();
    }
  }

  function afterSave(
    cronState: CronState,
    connectionScope: GatewayConnectionScope | null,
    generation: number,
    stillEditing: boolean,
  ): void {
    if (!ownedBy(cronState, connectionScope, generation)) {
      return;
    }
    clear();
    if (stillEditing) {
      void load(cronState);
    } else {
      editorGeneration += 1;
    }
  }

  function reconcileRoute(
    cronState: CronState,
    connectionScope: GatewayConnectionScope | null,
    generation: number,
  ): void {
    if (!sameDirectoryRoute(readRoute, readDirectoryRoute(cronState))) {
      afterSave(cronState, connectionScope, generation, Boolean(cronState.cronEditingJob));
    }
  }

  async function load(cronState: CronState = deps.currentCronState()): Promise<void> {
    const request = ++requestId;
    directory.set(EMPTY_DIRECTORY);
    const client = cronState.client;
    const route = readDirectoryRoute(cronState);
    readRoute = route;
    const { mode, target, channel, agentId } = route;
    if (
      !deps.canManage() ||
      !client ||
      mode !== "announce" ||
      target === "owner" ||
      !agentId ||
      channel === "last"
    ) {
      return;
    }
    const connectionScope = deps.captureConnection();
    if (!connectionScope) {
      return;
    }
    const isCurrent = () => request === requestId && ownedBy(cronState, connectionScope);
    try {
      const { conversations } = await client.request<ConversationListResult>("conversations.list", {
        agentId,
        channel,
        limit: 100,
      });
      if (isCurrent()) {
        directory.set({ conversations, error: null });
      }
    } catch (error) {
      if (isCurrent()) {
        directory.set({
          conversations: [],
          error: t("cron.form.recipientSuggestionsUnavailable", {
            recipient: t("cron.form.to"),
            sendResults: t("cron.form.deliveryModeLabel"),
            details: formatUiError(error),
          }),
        });
      }
    }
  }

  return {
    get conversations() {
      return directory().conversations;
    },
    get error() {
      return directory().error;
    },
    get generation() {
      return editorGeneration;
    },
    clear,
    canLinkReport,
    resolveEditorForm,
    retireEditor,
    openEditor,
    retireExitedEditor,
    afterSave,
    reconcileRoute,
    load,
  };
}
