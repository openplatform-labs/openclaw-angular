import { computed, DestroyRef, inject, linkedSignal, signal, untracked } from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import { hasOperatorAdminAccess } from "@ui/app/operator-access.ts";
import type { McpServerForm } from "@ui/components/mcp-server-form.ts";
import { registerMcpManagementEnglish } from "@ui/i18n/locales/en-mcp-management.ts";
import { configSettingId } from "@ui/lib/config-setting-id.ts";
import { resolveEditableSnapshotConfig } from "@ui/lib/config/config-state-model.ts";
import {
  resolveReadMcpServerRuntime,
  type McpServerRuntime,
} from "@ui/lib/config/mcp-server-status.ts";
import {
  buildAddMcpServerPatch,
  buildRemoveMcpServerPatch,
  buildToggleMcpServerPatch,
  linkedMcpServerName,
  MCP_SERVER_NAME_PATTERN,
  type McpServerSummary,
  parseMcpTarget,
  patchMcpServers,
  summarizeMcpServers,
} from "@ui/lib/config/mcp-servers.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { showConfirmDialog } from "../../../core/dialogs/ui-dialogs";
import { storeSignal } from "../../../core/state/store-signal";
import { createWizardLogin } from "../../model-providers/state/wizard-login";
import { createMcpAuth } from "./mcp-auth";
import { createMcpTools, savedMcpServers } from "./mcp-tools";

registerEnglishCatalog(registerMcpManagementEnglish);

type Mutation = Parameters<typeof patchMcpServers>[1] & {
  readonly successText: string;
  /** Takes the message instead of the page, for a form that stays open. */
  readonly onError?: (message: string) => void;
};

export type McpServers = ReturnType<typeof createMcpServers>;

/** The MCP servers of the gateway: their list, switch, sign-in, adding and removing. */
export function createMcpServers(
  context: ApplicationContext,
  linkedSetting: () => string | null | undefined,
) {
  const { agentSelection, runtimeConfig } = context;
  const gateway = storeSignal(context.gateway, () => context.gateway.snapshot);
  const saved = storeSignal(runtimeConfig, () => runtimeConfig.state.configSnapshot);
  const auth = createMcpAuth(context);
  const tools = createMcpTools(context);

  const busy = signal(false);
  const failure = signal<string | null>(null);
  const success = signal("");
  const requested = signal<{ readonly name: string; readonly enabled: boolean } | null>(null);
  const formOpen = signal(false);
  const formError = signal<string | null>(null);
  const expandedSetting = linkedSignal<string | null | undefined>(linkedSetting);
  let reports = 0;
  let disposed = false;

  /** Shows why the work failed, unless something newer was started. */
  const report = (work: Promise<unknown>) => {
    const id = (reports += 1);
    failure.set(null);
    work.catch((error: unknown) => {
      if (id === reports) failure.set(formatUiError(error));
    });
  };
  const clearMessages = () => {
    reports += 1;
    failure.set(null);
    success.set("");
  };
  untracked(() => report(runtimeConfig.ensureLoaded()));

  const login = createWizardLogin({
    getClient: () => context.gateway.snapshot.client ?? null,
    getAgentId: () => null,
    onClose: () => {
      login.reset();
      auth.refresh();
    },
    requestFailedMessage: () => t("mcpServers.signInFailed"),
    sessionExpiredMessage: () => t("mcpServers.signInExpired"),
  });
  let { hello } = context.gateway.snapshot;
  const stops = [
    context.gateway.subscribe((snapshot) => {
      if (snapshot.hello !== hello) {
        hello = snapshot.hello;
        login.reset();
      }
    }),
    agentSelection.subscribe(() => login.reset()),
  ];
  inject(DestroyRef).onDestroy(() => {
    disposed = true;
    for (const stop of stops) stop();
  });

  const connected = computed(() => gateway().phase === "connected");
  const refusal = computed(() =>
    connected() && !hasOperatorAdminAccess(gateway().hello?.auth ?? null)
      ? t("mcpServers.adminRequired")
      : null,
  );
  const blockedReason = computed(() => (connected() ? refusal() : t("mcpServers.connectRequired")));
  const canMutate = () => blockedReason() === null && login.state().phase === "idle";
  const servers = computed(() => summarizeMcpServers(resolveEditableSnapshotConfig(saved())));
  const savedServers = computed(() => savedMcpServers(saved()));

  const canSignIn = (server: McpServerSummary): boolean =>
    server.enabled &&
    server.signIn === "operator" &&
    !auth.pending() &&
    auth.signedIn(server.name) === false &&
    canCallGatewayMethod(gateway(), "mcp.authLogin", "operator.admin");

  async function mutate(mutation: Mutation): Promise<boolean> {
    if (disposed || busy() || !canMutate()) return false;
    busy.set(true);
    clearMessages();
    const work = patchMcpServers(runtimeConfig, mutation);
    if (!mutation.onError) report(work);
    try {
      await work;
      success.set(mutation.successText);
      return true;
    } catch (error) {
      mutation.onError?.(formatUiError(error));
      return false;
    } finally {
      busy.set(false);
      requested.set(null);
    }
  }

  return {
    auth,
    login,
    servers,
    busy: busy.asReadonly(),
    /** Why nobody can change a server now. */
    blockedReason,
    /** The part of it that lasts, for a text on the page. */
    refusal,
    disabled: computed(() => busy() || !canMutate()),
    failure: computed(() => (busy() ? null : failure())),
    announcement: computed(() => (busy() ? "" : success())),
    form: {
      open: formOpen.asReadonly(),
      error: formError.asReadonly(),
      disabled: computed(() => !canMutate()),
      show(): void {
        clearMessages();
        formError.set(null);
        formOpen.set(true);
      },
      close: () => formOpen.set(false),
      async submit({ name, target, transport }: McpServerForm): Promise<void> {
        const config = parseMcpTarget(target, transport);
        if (!MCP_SERVER_NAME_PATTERN.test(name)) {
          formError.set(t("mcpServers.nameInvalid"));
        } else if (!config) {
          formError.set(t("mcpServers.targetInvalid"));
        } else {
          formError.set(null);
          const added = await mutate({
            buildPatch: (present) => buildAddMcpServerPatch(present, name, config),
            note: `mcp settings: add server ${name}`,
            successText: t("mcpServers.addedSuccess", { name }),
            onError: (message) => formError.set(message),
          });
          if (added) formOpen.set(false);
        }
      },
    },
    /** The server whose settings are open. */
    expanded: computed(() => linkedMcpServerName(expandedSetting(), servers())),
    select: (name: string | null) =>
      expandedSetting.set(name === null ? null : configSettingId(["mcp", "servers", name])),
    /** Shows the wanted side while it is being saved. */
    enabled: ({ name, enabled }: McpServerSummary): boolean => {
      const wanted = requested();
      return wanted?.name === name ? wanted.enabled : enabled;
    },
    runtime: ({ name }: McpServerSummary): McpServerRuntime =>
      resolveReadMcpServerRuntime(tools(), name, savedServers()[name]),
    signedIn: ({ enabled, name, signIn }: McpServerSummary): boolean =>
      enabled && signIn === "operator" && auth.signedIn(name) === true,
    canSignIn,
    signIn(server: McpServerSummary): void {
      if (busy() || !canMutate() || !canSignIn(server)) return;
      clearMessages();
      login.runner.prepareSignIn("oauth", server.name);
      void login.runner.startMcpLogin(server.name);
    },
    toggle(name: string, enabled: boolean): void {
      if (disposed || busy() || !canMutate()) return;
      requested.set({ name, enabled });
      void mutate({
        buildPatch: (present) => buildToggleMcpServerPatch(present, name, enabled),
        note: `mcp settings: ${enabled ? "enable" : "disable"} server ${name}`,
        successText: t(enabled ? "mcpServers.enabledSuccess" : "mcpServers.disabledSuccess", {
          name,
        }),
      });
    },
    /** Asks first. True when the server is gone. */
    async remove(name: string): Promise<boolean> {
      if (disposed || busy() || !canMutate()) return false;
      success.set("");
      const work = showConfirmDialog({
        title: t("mcpServers.removeConfirmTitle", { name }),
        message: t("mcpServers.removeConfirmMessage"),
        confirmLabel: t("common.remove"),
        danger: true,
      }).then(
        (confirmed) =>
          confirmed &&
          mutate({
            buildPatch: (present) => buildRemoveMcpServerPatch(present, name),
            note: `mcp settings: remove server ${name}`,
            successText: t("mcpServers.removedSuccess", { name }),
          }),
      );
      report(work);
      return work.catch(() => false);
    },
  };
}
