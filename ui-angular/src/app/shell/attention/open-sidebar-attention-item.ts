import type { ApplicationContext } from "@ui/app/context-types.ts";
import { isCustodianPanelAvailable } from "@ui/app/panel-availability.ts";
import { retryControlUiImport } from "@ui/app/stale-chunk-reload.ts";
import { CUSTODIAN_PANEL_TOGGLE_EVENT } from "@ui/components/panel-toggle-contract.ts";
import type { SidebarAttentionItem } from "@ui/components/sidebar-attention-entries.ts";
import { canOpenGatewayHealthChat } from "@ui/components/sidebar-gateway-health.ts";
import { registerSidebarAttentionEnglish } from "@ui/i18n/locales/en-sidebar-attention.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  resolveSessionNavigationAgentId,
  sessionNavigationTarget,
} from "@ui/lib/sessions/route-navigation.ts";
import { showToast } from "@ui/lib/toast.ts";
import type { OpenOwnerInboxAction } from "./owner-inbox-action.token";

registerEnglishCatalog(registerSidebarAttentionEnglish);

type GatewayHealthAction = Extract<SidebarAttentionItem["action"], { kind: "gatewayHealth" }>;

export type OpenSidebarAttentionItemOptions = {
  readonly context: ApplicationContext;
  readonly navigate: ApplicationContext["navigate"] | undefined;
  readonly openOwnerInboxAction: OpenOwnerInboxAction;
  /** False once the person did something else, which must not be interrupted. */
  readonly isCurrent: () => boolean;
};

/** Does what an alert of the inbox offers. A failure is shown as a toast. */
export async function openSidebarAttentionItem(
  item: SidebarAttentionItem,
  options: OpenSidebarAttentionItemOptions,
): Promise<void> {
  const { context, isCurrent, navigate, openOwnerInboxAction } = options;
  const { action } = item;
  switch (action.kind) {
    case "navigate":
      navigate?.(action.routeId);
      return;
    case "openClawIdStandby":
      return;
    case "openClawIdBrowserApproval":
    case "openClawIdRecovery": {
      const { client } = context.gateway.snapshot;
      try {
        await openOwnerInboxAction(
          context,
          action,
          () => isCurrent() && client === context.gateway.snapshot.client,
        );
      } catch (error) {
        showToast({ message: formatUiError(error), severity: "error" });
      } finally {
        if (action.kind === "openClawIdRecovery") {
          context.sidebarAttention.refreshOpenClawId();
        }
      }
      return;
    }
  }
  try {
    if (action.kind === "gatewayHealth") {
      await openGatewayHealthChat(item, action, options);
      return;
    }
    const { custodianAlertStore } = await retryControlUiImport(
      () => import("@ui/pages/custodian/custodian-alert-store.ts"),
    );
    if (!isCurrent()) {
      return;
    }
    custodianAlertStore.present(action.alert);
    if (isCustodianPanelAvailable(context.gateway)) {
      window.dispatchEvent(
        new CustomEvent(CUSTODIAN_PANEL_TOGGLE_EVENT, { detail: { open: true } }),
      );
    } else {
      (navigate ?? context.navigate)("custodian");
    }
  } catch (error) {
    if (isCurrent()) {
      showToast({ message: formatUiError(error), severity: "error" });
    }
  }
}

/** Starts a session with a question about the alert, while the same gateway still reports it. */
async function openGatewayHealthChat(
  item: SidebarAttentionItem,
  action: GatewayHealthAction,
  { context, isCurrent, navigate }: OpenSidebarAttentionItemOptions,
): Promise<void> {
  const { hello, client } = context.gateway.snapshot;
  const currentAlert = () => {
    const { snapshot } = context.gateway;
    if (
      !isCurrent() ||
      snapshot.hello !== hello ||
      snapshot.client !== client ||
      !canOpenGatewayHealthChat(snapshot)
    ) {
      return undefined;
    }
    const alert = context.sidebarAttention.entries.find(
      (entry) =>
        entry.type === "attention" &&
        entry.kind === item.kind &&
        entry.signature === item.signature,
    );
    return alert?.type === "attention" && alert.action.kind === "gatewayHealth"
      ? { label: alert.label, facts: alert.action.facts }
      : undefined;
  };
  if (!currentAlert()) {
    return;
  }
  const agentId = resolveSessionNavigationAgentId(context);
  const created = await context.sessions.createResult(
    { agentId },
    { reconciliation: "background" },
  );
  const alert = currentAlert();
  if (!created || !alert) {
    return;
  }
  const { options } = sessionNavigationTarget({
    context,
    face: "chat",
    sessionKey: created.key,
    agentId,
    exactKey: true,
    focusComposer: true,
    draft: t(
      action.repair
        ? "attention.gatewayHealth.repairQuestion"
        : "attention.gatewayHealth.investigateQuestion",
      { alert: alert.label, facts: alert.facts.join("\n") },
    ),
  });
  (navigate ?? context.navigate)("chat", options);
}
