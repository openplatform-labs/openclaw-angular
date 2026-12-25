import { afterNextRender, DestroyRef, inject, Injector, signal } from "@angular/core";
import { showConfirmDialog } from "../../../core/dialogs/ui-dialogs";
import { createWizardLogin } from "../../model-providers/state/wizard-login";
import { t } from "@ui/i18n/index.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import type { GatewayConnectionScope } from "@ui/lib/gateway-connection-lifecycle.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import type { GatewayPageBinding } from "@ui/lib/gateway-page-binding.ts";
import type {
  McpCardOrigin,
  ModelSetupWizardCompletion,
} from "@ui/pages/model-setup/wizard-runner.ts";
import { pluginRowKey, type PluginRowMessage } from "./plugin-row-message";
import type { PluginsPageDetail } from "@ui/pages/plugins/plugins-page-model.ts";

type PluginMcpAccounts = NonNullable<PluginsPageDetail["inspection"]>["mcpAuth"];

export function createPluginMcpLogin(
  gateway: Pick<GatewayPageBinding, "client" | "snapshot" | "capture" | "isCurrent">,
  options: {
    getDetail: () => Pick<PluginsPageDetail, "pluginId" | "inspection"> | null;
    list?: {
      accounts: (pluginId: string) => PluginMcpAccounts;
      refresh: () => Promise<void>;
    };
    getName: (pluginId: string) => string | undefined;
    getChatOrigin?: () => McpCardOrigin | undefined;
    refresh: (pluginId: string) => Promise<void>;
    setMessage: (rowKey: string, message: PluginRowMessage | null) => void;
  },
) {
  const canCall = (method: "mcp.authLogin" | "mcp.authLogout") =>
    canCallGatewayMethod(gateway.snapshot, method, "operator.admin");
  let currentSelection: {
    pluginId: string;
    scope: GatewayConnectionScope;
    listed: boolean;
  } | null = null;
  const injector = inject(Injector);
  let trigger: Element | null = null;
  /**
   * The buttons are off while a dialog is open, and its code may load meanwhile: then the focus was
   * gone before the dialog opened, and the dialog does not know where to return it.
   */
  function returnFocus(): void {
    const button = trigger;
    trigger = null;
    if (button instanceof HTMLElement) {
      afterNextRender(
        () => {
          if (button.isConnected && document.activeElement === document.body) {
            button.focus({ preventScroll: true });
          }
        },
        { injector },
      );
    }
  }
  const signingOut = signal(false);
  const outcome = signal<"cancelled" | "expired" | "failed" | undefined>(undefined);
  const subject = signal<string | undefined>(undefined);
  const dialog = createWizardLogin({
    deferBrowserTab: Boolean(options.getChatOrigin),
    getClient: () => gateway.client,
    getAgentId: () => null,
    requestFailedMessage: () => t("pluginsPage.auth.requestFailed"),
    sessionExpiredMessage: () => t("pluginsPage.auth.sessionExpired"),
    onCancelled: () => outcome.set("cancelled"),
    onSessionMissing: () => outcome.set("expired"),
    onClose: () => {
      if (dialog.runner.state.phase === "error" && outcome() !== "expired") {
        outcome.set("failed");
      }
      const selection = currentSelection;
      reset(true);
      if (selection) {
        void refresh(selection);
      }
    },
    onAnswer: (value, includeValue) => {
      const selection = currentSelection;
      void dialog.runner.answer(value, includeValue).then((completion) => {
        if (selection === currentSelection) {
          void complete(completion);
        }
      });
    },
    onBackgroundCompletion: (completion) => complete(completion),
  });

  function busy() {
    return signingOut() || dialog.state().phase !== "idle";
  }

  function hasAccount(accounts: PluginMcpAccounts, serverName: string, authorized: boolean) {
    return Boolean(
      accounts?.some(
        (entry) => entry.serverName === serverName && (entry.state === "authorized") === authorized,
      ),
    );
  }

  async function refresh(selection: { pluginId: string; listed: boolean }): Promise<void> {
    if (selection.listed) {
      await options.list?.refresh();
    } else if (options.getDetail()?.pluginId === selection.pluginId) {
      await options.refresh(selection.pluginId);
    }
  }

  function reset(preserveOutcome = false) {
    if (!preserveOutcome) {
      outcome.set(undefined);
    }
    currentSelection = null;
    dialog.reset();
    returnFocus();
  }

  async function complete(completion: ModelSetupWizardCompletion | null): Promise<void> {
    const selection = currentSelection;
    if (
      !completion ||
      completion.isCurrent?.() === false ||
      !selection ||
      !gateway.isCurrent(selection.scope) ||
      (!selection.listed && options.getDetail()?.pluginId !== selection.pluginId)
    ) {
      return;
    }
    reset();
    await refresh(selection);
  }
  inject(DestroyRef).onDestroy(() => {
    currentSelection = null;
    trigger = null;
  });
  async function start(serverName: string, listedPluginId?: string): Promise<void> {
    const scope = gateway.capture();
    const pluginId = listedPluginId ?? options.getDetail()?.pluginId;
    const accounts = listedPluginId
      ? options.list?.accounts(listedPluginId)
      : options.getDetail()?.inspection?.mcpAuth;
    if (
      !scope ||
      !pluginId ||
      !canCall("mcp.authLogin") ||
      busy() ||
      !hasAccount(accounts, serverName, false)
    ) {
      return;
    }
    outcome.set(undefined);
    const selection = { pluginId, scope, listed: Boolean(listedPluginId) };
    currentSelection = selection;
    trigger = document.activeElement;
    subject.set(pluginId);
    dialog.runner.prepareSignIn("oauth", options.getName(pluginId) ?? serverName);
    const completion = await dialog.runner.startMcpLogin(serverName, options.getChatOrigin?.());
    if (selection === currentSelection) {
      await complete(completion);
    }
  }
  return {
    dialog,
    outcome: outcome.asReadonly(),
    subject: subject.asReadonly(),
    async retry(serverName: string): Promise<void> {
      if (dialog.runner.state.phase === "starting" || dialog.runner.state.phase === "step") {
        return;
      }
      reset();
      await start(serverName);
    },
    get busy() {
      return busy();
    },
    select(pluginId: string | null) {
      if (currentSelection && !currentSelection.listed && currentSelection.pluginId !== pluginId) {
        reset();
      }
    },
    reset,
    start,
    async signOut(serverName: string): Promise<void> {
      const scope = gateway.capture();
      const detail = options.getDetail();
      if (
        !scope ||
        !detail ||
        !canCall("mcp.authLogout") ||
        busy() ||
        !hasAccount(detail.inspection?.mcpAuth, serverName, true)
      ) {
        return;
      }
      const { pluginId } = detail;
      const name = options.getName(pluginId) ?? serverName;
      trigger = document.activeElement;
      signingOut.set(true);
      let confirmed = false;
      try {
        confirmed = await showConfirmDialog({
          title: t("pluginsPage.auth.signOutConfirmTitle", { name }),
          message: t("pluginsPage.auth.signOutConfirmMessage", { name }),
          confirmLabel: t("pluginsPage.auth.signOut"),
          danger: true,
        });
        if (!confirmed || !gateway.isCurrent(scope)) {
          return;
        }
        options.setMessage(pluginRowKey(pluginId), null);
        await scope.client.request("mcp.authLogout", { serverName });
      } catch (error) {
        if (gateway.isCurrent(scope)) {
          options.setMessage(pluginRowKey(pluginId), {
            kind: "error",
            text: confirmed ? formatUiError(error) : t("pluginsPage.auth.signOutUnavailable"),
          });
        }
      } finally {
        signingOut.set(false);
        returnFocus();
      }
      if (confirmed && gateway.isCurrent(scope) && options.getDetail()?.pluginId === pluginId) {
        await options.refresh(pluginId);
      }
    },
  };
}
