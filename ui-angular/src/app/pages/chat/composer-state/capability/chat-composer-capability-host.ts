import type { SkillsLibraryReadResult } from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { readGatewayOperatorAccess } from "@ui/app/operator-access.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { currentDisplayRuntimeConfig } from "@ui/lib/config/config-state-model.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { readSessionMethodAccess } from "@ui/lib/session-method-access.ts";
import { scopedAgentParamsForSession } from "@ui/lib/sessions/navigation.ts";
import type { SessionToolOverrides } from "@ui/lib/sessions/patch.ts";
import { showToast } from "@ui/lib/toast.ts";
import { refreshCurrentChatSessionList } from "@ui/pages/chat/chat-session.ts";
import { patchChatSessionSettings } from "@ui/pages/chat/chat-settings-patches.ts";
import {
  ComposerSkillCatalog,
  composerMcpServers,
  composerWebSearchBaseEnabled,
} from "@ui/pages/chat/composer-capability-catalog.ts";
import type { ChatComposerCapabilityMenuProps } from "@ui/pages/chat/composer-capability-types.ts";
import { ComposerLibrarySession } from "@ui/pages/chat/composer-library-session.ts";
import { hasDirectSessionRun } from "@ui/pages/chat/run-lifecycle.ts";
import { AddMcpServerFlow, type AddMcpServerDialog } from "./add-mcp-server";
import type { ComposerCapabilityState } from "./capability-state-types";
import { EffectiveToolsReader } from "./effective-tools-reader";

registerEnglishCatalog(registerChatComposerEnglish);

/** The pinned library revision that the user opened to read. */
export type LibraryReadDialog = {
  read: SkillsLibraryReadResult;
  file: string;
  onFile(file: string): void;
  onClose(): void;
};

export type ChatComposerCapabilityDialogs = {
  addServer: AddMcpServerDialog;
  library: LibraryReadDialog | null;
};

/**
 * State of the composer's plus menu for one pane: skills, session skill library, MCP servers and
 * per-session tool access. Rewrite of ui/src/pages/chat/chat-composer-capability-host.tsx without
 * its dialogs. Publishes through `subscribe`.
 */
export class ChatComposerCapabilityHost {
  readonly #listeners = new Set<() => void>();
  readonly #publish = () => {
    for (const listener of [...this.#listeners]) {
      listener();
    }
  };
  readonly #skills = new ComposerSkillCatalog(this.#publish);
  readonly #library = new ComposerLibrarySession(this.#publish);
  readonly #tools = new EffectiveToolsReader(this.#publish);
  readonly #patches = new Map<string, symbol>();
  readonly #addServer = new AddMcpServerFlow(
    {
      saving: (sessionKey) => this.#patches.has(sessionKey),
      patch: (context, state, next) => this.#patch(context, state, next),
    },
    this.#publish,
  );
  #client: GatewayBrowserClient | null = null;
  #connectionEpoch: number | undefined;
  #run: { sessionKey: string; active: boolean } | null = null;

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  }

  /**
   * Drops what belongs to another connection, session or agent, and notes when a run ends. Call it
   * on every change of the page state. It does not publish.
   */
  synchronize(state: ComposerCapabilityState, agentId: string): () => boolean {
    const { client, connectionEpoch, sessionKey } = state;
    if (this.#client !== client || this.#connectionEpoch !== connectionEpoch) {
      this.#client = client;
      this.#connectionEpoch = connectionEpoch;
      this.#skills.synchronize(client, connectionEpoch);
      this.#patches.clear();
      this.#tools.connect(client, connectionEpoch);
    }
    const active = hasDirectSessionRun(state);
    if (this.#run?.active && !active && this.#run.sessionKey === sessionKey) {
      this.#tools.runSettled();
    }
    this.#run = { sessionKey, active };
    const isCurrent = () =>
      state.connected &&
      state.client === client &&
      state.connectionEpoch === connectionEpoch &&
      state.sessionKey === sessionKey;
    this.#library.synchronize(
      client && state.connected
        ? { client, connectionEpoch, sessionKey, agentId, isCurrent }
        : null,
    );
    return isCurrent;
  }

  dialogs(
    context: ApplicationContext,
    state: ComposerCapabilityState,
    session: GatewaySessionRow | undefined,
  ): ChatComposerCapabilityDialogs {
    const library = this.#library;
    return {
      addServer: this.#addServer.view(context, state, session),
      library: library.read
        ? {
            read: library.read,
            file: library.selectedFile,
            onFile: (file) => {
              library.selectedFile = file;
              this.#publish();
            },
            onClose: () => {
              library.closeRead();
              this.#publish();
            },
          }
        : null,
    };
  }

  menu(
    context: ApplicationContext,
    state: ComposerCapabilityState,
    session: GatewaySessionRow | undefined,
    agentId: string,
  ): ChatComposerCapabilityMenuProps {
    const isCurrent = this.synchronize(state, agentId);
    const { snapshot } = context.gateway;
    const canWriteLibrary = canCallGatewayMethod(
      snapshot,
      "skills.library.activate",
      "operator.write",
      { requireAdvertisement: false },
    );
    const runtimeConfig = currentDisplayRuntimeConfig(context.runtimeConfig.state);
    const access = readGatewayOperatorAccess(snapshot);
    const gatewayAvailable = state.connected && Boolean(state.client);
    const tools = this.#tools.view(context, state, agentId);
    const toolPatchAccess = readSessionMethodAccess(snapshot, {
      method: "sessions.patch",
      params: { key: state.sessionKey, toolOverrides: null },
    });
    const mutationBlockedReason = !gatewayAvailable
      ? t("chat.composer.menu.offlineBlocked")
      : session === undefined || runtimeConfig === null
        ? t("common.loading")
        : !toolPatchAccess.allowed
          ? toolPatchAccess.reason
          : this.#patches.has(state.sessionKey)
            ? t("chat.composer.menu.savingBlocked")
            : null;
    const toolsBlockedReason = tools.result
      ? null
      : tools.failed
        ? t("chat.composer.menu.toolAccess.loadFailed")
        : t("common.loading");
    const adminBlockedReason = !gatewayAvailable
      ? t("chat.composer.menu.offlineBlocked")
      : !access.canAdmin
        ? t("chat.composer.menu.adminBlocked")
        : null;
    return {
      basePath: state.basePath,
      skills: this.#skills.rows(agentId, session?.toolOverrides),
      skillsRead: this.#skills.read(agentId),
      ...composerMcpServers(runtimeConfig, {
        auth: snapshot.hello?.auth ?? null,
        loading: context.runtimeConfig.state.configLoading,
      }),
      toolsEffectiveResult: tools.result,
      toolsEffectiveLoading: tools.loading,
      toolsEffectiveError: tools.failed,
      toolAccessMutationBlockedReason: mutationBlockedReason ?? toolsBlockedReason,
      webSearchBaseEnabled: composerWebSearchBaseEnabled(runtimeConfig),
      mutationBlockedReason,
      canAdmin: access.canAdmin && gatewayAvailable,
      adminBlockedReason,
      library: {
        result: this.#library.displayResult,
        loading: this.#library.loading,
        busy: this.#library.actionsBlocked,
        error: this.#library.error,
        canWrite: canWriteLibrary,
        onReload: () => {
          if (isCurrent()) {
            void this.#library.load(true);
          }
        },
        onRead: (skillId, revision) => {
          if (isCurrent()) {
            void this.#library.openRead(skillId, revision);
          }
        },
        onActivate: (action, skillId, revision) => {
          if (isCurrent() && canWriteLibrary) {
            void this.#library.activate(action, skillId, revision).then((message) => {
              if (message && isCurrent()) {
                showToast({ severity: undefined, message });
              }
            });
          }
        },
      },
      onLoadSkills: () => {
        if (!isCurrent()) {
          return;
        }
        const config = context.runtimeConfig.state;
        if (!config.configSnapshot && !config.configLoading) {
          void context.runtimeConfig.ensureLoaded().catch(() => undefined);
        }
        const { client, connectionEpoch } = state;
        this.#skills.load(
          client,
          connectionEpoch,
          agentId,
          () =>
            state.connected && state.client === client && state.connectionEpoch === connectionEpoch,
        );
        void this.#library.load(true);
      },
      onLoadView: (view) => {
        if (!isCurrent()) {
          return;
        }
        if (
          (view === "skills" || view === "libraries" || view.startsWith("library:")) &&
          !this.#library.result &&
          !this.#library.loading &&
          !this.#library.error
        ) {
          void this.#library.load();
        }
        if (
          tools.available &&
          (view === "connectors" ||
            (view === "session-tools" && session?.toolOverrides?.mcpToolsDeny))
        ) {
          this.#tools.load(context, state, agentId);
        }
      },
      onPatchToolOverrides: (next) => void this.#patch(context, state, next),
      onNavigate: (routeId, options) => context.navigate(routeId, options),
      onAddServer: () => {
        if (access.canAdmin && gatewayAvailable) {
          this.#addServer.begin();
        }
      },
      ...(tools.available
        ? { onOpenToolAccess: () => this.#tools.load(context, state, agentId, true) }
        : {}),
    };
  }

  /** Resolves with the reason when the change was not saved. */
  async #patch(
    context: ApplicationContext,
    state: ComposerCapabilityState,
    next: SessionToolOverrides | null,
  ): Promise<string | undefined> {
    const { client, sessionKey } = state;
    if (!state.connected || !client) {
      return t("chat.composer.menu.offlineBlocked");
    }
    const access = readSessionMethodAccess(context.gateway.snapshot, {
      method: "sessions.patch",
      params: { key: sessionKey, toolOverrides: next },
    });
    if (!access.allowed) {
      return access.reason;
    }
    if (this.#patches.has(sessionKey)) {
      return t("chat.composer.menu.savingBlocked");
    }
    const token = Symbol(sessionKey);
    this.#patches.set(sessionKey, token);
    const ownsPatch = () => this.#patches.get(sessionKey) === token;
    const isCurrent = () =>
      this.#client === client &&
      state.client === client &&
      state.sessionKey === sessionKey &&
      ownsPatch();
    state.lastError = null;
    state.chatError = null;
    this.#publish();
    try {
      const result = await patchChatSessionSettings(
        state,
        sessionKey,
        { toolOverrides: next },
        scopedAgentParamsForSession(state, sessionKey),
      );
      if (!result) {
        throw new Error(t("chat.composer.menu.offlineBlocked"));
      }
      return undefined;
    } catch (error) {
      const message = formatUiError(error);
      if (isCurrent()) {
        // The rows keep the optimistic change until the list is read again.
        try {
          await refreshCurrentChatSessionList(state);
        } catch {}
        if (isCurrent()) {
          state.lastError = message;
          state.chatError = message;
        }
      }
      return message;
    } finally {
      if (ownsPatch()) {
        this.#patches.delete(sessionKey);
        if (this.#client === client) {
          this.#publish();
        }
      }
    }
  }
}
