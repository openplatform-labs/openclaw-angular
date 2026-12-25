import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { readGatewayOperatorAccess } from "@ui/app/operator-access.ts";
import type { McpServerForm } from "@ui/components/mcp-server-form.ts";
import { registerMcpEnglish } from "@ui/i18n/locales/en-mcp.ts";
import {
  buildAddMcpServerPatch,
  MCP_SERVER_NAME_PATTERN,
  parseMcpTarget,
  patchMcpServers,
} from "@ui/lib/config/mcp-servers.ts";
import { formatUiError, formatUiExternalText } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { scopedAgentListParamsForSession } from "@ui/lib/sessions/navigation.ts";
import type { SessionToolOverrides } from "@ui/lib/sessions/patch.ts";
import { areUiSessionKeysEquivalent } from "@ui/lib/sessions/session-key.ts";
import { nextBooleanToolOverrides } from "@ui/lib/sessions/tool-overrides.ts";
import { refreshCurrentChatSessionList } from "@ui/pages/chat/chat-session.ts";
import type { ComposerCapabilityState } from "./capability-state-types";

registerEnglishCatalog(registerMcpEnglish);

export type ComposerMcpServerScope = "session" | "everywhere";

/** Everything the "Add MCP server" dialog shows and does. */
export type AddMcpServerDialog = {
  open: boolean;
  busy: boolean;
  scope: ComposerMcpServerScope;
  error: string | null;
  scopeBlockedReason: string | null;
  submitBlockedReason: string | null;
  onCancel(): void;
  onScopeChange(scope: ComposerMcpServerScope): void;
  onSubmit(form: McpServerForm): Promise<void>;
};

type SessionToolPatches = {
  saving(sessionKey: string): boolean;
  /** Resolves with the reason when the change was not saved. */
  patch(
    context: ApplicationContext,
    state: ComposerCapabilityState,
    next: SessionToolOverrides | null,
  ): Promise<string | undefined>;
};

/**
 * Adds an MCP server from the composer. For one session the server is saved disabled and then
 * enabled there, so a failure in between leaves it off everywhere.
 */
export class AddMcpServerFlow {
  #open = false;
  #busy = false;
  #scope: ComposerMcpServerScope = "session";
  #error: string | null = null;
  readonly #tools: SessionToolPatches;
  readonly #publish: () => void;

  constructor(tools: SessionToolPatches, publish: () => void) {
    this.#tools = tools;
    this.#publish = publish;
  }

  begin(): void {
    this.#open = true;
    this.#scope = "session";
    this.#error = null;
    this.#publish();
  }

  view(
    context: ApplicationContext,
    state: ComposerCapabilityState,
    session: GatewaySessionRow | undefined,
  ): AddMcpServerDialog {
    return {
      open: this.#open,
      busy: this.#busy,
      scope: this.#scope,
      error: this.#error,
      scopeBlockedReason: this.#blockedReason(context, state, session, "everywhere"),
      submitBlockedReason: this.#blockedReason(context, state, session, this.#scope),
      onCancel: () => {
        if (!this.#busy) {
          this.#open = false;
          this.#error = null;
          this.#publish();
        }
      },
      onScopeChange: (scope) => {
        this.#scope = scope;
        this.#error = null;
        this.#publish();
      },
      onSubmit: (form) => this.#submit(context, state, session, form),
    };
  }

  #blockedReason(
    context: ApplicationContext,
    state: ComposerCapabilityState,
    session: GatewaySessionRow | undefined,
    scope: ComposerMcpServerScope,
  ): string | null {
    if (!state.connected || !state.client) {
      return t("chat.composer.menu.offlineBlocked");
    }
    if (!readGatewayOperatorAccess(context.gateway.snapshot).canAdmin) {
      return t("chat.composer.menu.adminBlocked");
    }
    if (scope === "everywhere") {
      return null;
    }
    if (!session) {
      return t("common.loading");
    }
    return this.#tools.saving(state.sessionKey) ? t("chat.composer.menu.savingBlocked") : null;
  }

  #fail(error: string): void {
    this.#error = error;
    this.#publish();
  }

  async #submit(
    context: ApplicationContext,
    state: ComposerCapabilityState,
    session: GatewaySessionRow | undefined,
    form: McpServerForm,
  ): Promise<void> {
    if (this.#busy) {
      return;
    }
    const scope = this.#scope;
    const blocked = this.#blockedReason(context, state, session, scope);
    if (blocked) {
      this.#fail(blocked);
      return;
    }
    const name = form.name.trim();
    if (!MCP_SERVER_NAME_PATTERN.test(name)) {
      this.#fail(t("mcpServers.nameInvalid"));
      return;
    }
    const config = parseMcpTarget(form.target, form.transport);
    if (!config) {
      this.#fail(t("mcpServers.targetInvalid"));
      return;
    }
    this.#busy = true;
    this.#error = null;
    this.#publish();
    const { sessionKey } = state;
    const { agentId } = scopedAgentListParamsForSession(state, sessionKey);
    const saved = scope === "session" ? { ...config, enabled: false } : config;
    let stage: "config" | "session" = "config";
    let failure: string | undefined;
    try {
      await patchMcpServers(context.runtimeConfig, {
        buildPatch: (servers) => buildAddMcpServerPatch(servers, name, saved),
        note: `composer plugins: add MCP server ${name}`,
      });
      if (scope === "session") {
        stage = "session";
        const overrides = await this.#currentOverrides(state, sessionKey, agentId);
        const next = nextBooleanToolOverrides(overrides, "mcpServers", name, true, false);
        failure = await this.#tools.patch(context, state, next);
      }
    } catch (error) {
      failure = formatUiError(error);
    } finally {
      this.#busy = false;
    }
    if (failure !== undefined) {
      const error = formatUiExternalText(failure);
      this.#fail(stage === "session" ? t("mcpServers.sessionEnableFailed", { error }) : error);
      return;
    }
    this.#open = false;
    this.#publish();
  }

  async #currentOverrides(
    state: ComposerCapabilityState,
    sessionKey: string,
    agentId: string | undefined,
  ) {
    const requireSameSession = () => {
      if (
        state.sessionKey !== sessionKey ||
        scopedAgentListParamsForSession(state, sessionKey).agentId !== agentId
      ) {
        throw new Error(t("mcpServers.sessionChanged"));
      }
    };
    requireSameSession();
    await refreshCurrentChatSessionList(state);
    requireSameSession();
    const sessions = state.sessions.state;
    if (sessions.error) {
      throw new Error(sessions.error);
    }
    const row = sessions.result?.sessions.find((candidate) =>
      areUiSessionKeysEquivalent(candidate.key, sessionKey),
    );
    if (!row || (sessions.agentId ?? undefined) !== agentId) {
      throw new Error(t("mcpServers.sessionUnavailable"));
    }
    return row.toolOverrides;
  }
}
