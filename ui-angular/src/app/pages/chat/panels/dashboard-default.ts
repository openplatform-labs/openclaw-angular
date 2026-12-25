import { computed, signal, untracked, type Signal } from "@angular/core";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { readSessionMethodAccess } from "@ui/lib/session-method-access.ts";
import { resolveSessionPreferredFace } from "@ui/lib/sessions/route-navigation.ts";
import { showToast } from "@ui/lib/toast.ts";
import { selectedChatSessionRow } from "@ui/pages/chat/chat-state-route.ts";
import { sidebarDashboardPresentation } from "@ui/pages/chat/sidebar-layout.ts";
import type { PaneConversation, PaneDashboardDefaultAction } from "../../../chat/contracts";
import type { PanelScope } from "./panel-scope";

registerChatSessionEnglish();

type Presentation = NonNullable<ReturnType<typeof sidebarDashboardPresentation>>;

/** The menu entry that makes the present view of the dashboard the one the session opens with. */
export function createDashboardDefault(
  scope: PanelScope,
  conversation: Signal<PaneConversation>,
): Signal<PaneDashboardDefaultAction | undefined> {
  const { core, context, host, gateway, selectedRow } = scope;
  const write = signal<{ readonly owner: string } | undefined>(undefined);
  const owner = computed(() =>
    JSON.stringify([core.headerOutcomeOwner(), host.sessionKey, conversation().agentId]),
  );
  const saving = computed(() => write()?.owner === owner());

  const canSave = (row: GatewaySessionRow) =>
    host.connected &&
    Boolean(row.sessionId) &&
    !core.run.participationBlocked() &&
    readSessionMethodAccess(gateway(), {
      method: "sessions.patch",
      params: { key: row.key, boardFace: "dashboard", boardPresentation: "split" },
    }).allowed;

  const isDefault = (row: GatewaySessionRow, presentation: Presentation) =>
    resolveSessionPreferredFace(row) === "dashboard" &&
    presentation === (row.boardPresentation ?? "split");

  const save = async (requested: GatewaySessionRow, agentId: string | undefined) => {
    const scopeOfWrite = core.captureConnectionScope();
    const row = selectedRow();
    const presentation = sidebarDashboardPresentation(host.sidebarLayout);
    if (
      !scopeOfWrite ||
      !row ||
      row.key !== requested.key ||
      row.sessionId !== requested.sessionId ||
      conversation().agentId !== agentId ||
      !presentation ||
      !canSave(row) ||
      isDefault(row, presentation) ||
      saving()
    ) {
      return;
    }
    const operation = { owner: owner() };
    const notice = JSON.stringify([
      scopeOfWrite.generation,
      row.key,
      row.sessionId,
      agentId,
      presentation,
    ]);
    write.set(operation);
    const isCurrent = () =>
      core.ownsHeaderOutcomeScope(scopeOfWrite) &&
      write() === operation &&
      context.sessions === scopeOfWrite.sessions &&
      owner() === operation.owner &&
      selectedChatSessionRow(host)?.sessionId === row.sessionId;
    try {
      const result = await scopeOfWrite.sessions.patch(
        row.key,
        { boardFace: "dashboard", boardPresentation: presentation },
        { agentId, expectedSessionId: row.sessionId },
      );
      if (!isCurrent()) {
        return;
      }
      if (!result) {
        throw new Error(t("chat.sidePanel.defaultSaveError"));
      }
      host.clearDashboardDefaultError(notice);
      showToast({
        severity: "success",
        message: t("chat.sidePanel.defaultSaved"),
        anchor: core.element,
      });
    } catch (error) {
      if (isCurrent()) {
        core.publishHeaderError(
          error ?? t("chat.sidePanel.defaultSaveError"),
          scopeOfWrite.headerOutcomeOwner,
          false,
          notice,
        );
      }
    } finally {
      if (write() === operation) {
        write.set(undefined);
      }
    }
  };

  return computed((): PaneDashboardDefaultAction | undefined => {
    const row = selectedRow();
    const presentation = sidebarDashboardPresentation(host.sidebarLayout);
    if (!row?.sessionId || !host.connected || !presentation) {
      return undefined;
    }
    const description = t("chat.sidePanel.defaultViewDescription");
    if (isDefault(row, presentation)) {
      return { kind: "status", label: t("chat.sidePanel.currentViewIsDefault"), description };
    }
    if (!canSave(row)) {
      return undefined;
    }
    const { agentId } = conversation();
    return {
      label: t(saving() ? "chat.sidePanel.savingDefault" : "chat.sidePanel.useViewAsDefault"),
      description,
      disabled: saving(),
      onActivate: () => void untracked(() => save(row, agentId)),
    };
  });
}
