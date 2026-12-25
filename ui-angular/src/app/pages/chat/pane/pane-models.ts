import { computed, untracked, type Signal } from "@angular/core";
import { switchChatModel, switchChatSetting } from "@ui/pages/chat/chat-session.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import {
  readChatModelCatalogState,
  refreshChatMetadata,
  refreshChatModelAuthStatus,
  refreshChatModelCatalogOnDemand,
} from "@ui/pages/chat/chat-state-refresh.ts";

/**
 * Model, settings and commands of the pane's session. A switch checks the user's rights, shows its
 * failure as the pane's error and restores the previous value; it resolves to whether it was saved.
 */
export interface PaneModels {
  /** The models of the menu, how far they are read, and why the last read failed. */
  readonly choices: Signal<ChatPageHost["chatModelCatalog"]>;
  readonly catalog: Signal<ReturnType<typeof readChatModelCatalogState>>;
  readonly catalogError: Signal<string | null>;
  readonly authStatus: Signal<ChatPageHost["modelAuthStatusResult"]>;
  /** A model switch of this session waits for a confirmation or for the gateway. */
  readonly switching: Signal<boolean>;
  switchModel(
    model: string,
    options?: { agentRuntime?: string | null; agentDefaultModel?: string },
  ): Promise<boolean>;
  switchSetting(selection: Parameters<typeof switchChatSetting>[1]): Promise<boolean>;
  /** For opening the menu: reads the catalog unless a fresh one is known. */
  loadCatalog(): Promise<void>;
  /** Commands, models and agent facts of the session. */
  refreshMetadata(): Promise<unknown>;
  refreshAuthStatus(): Promise<unknown>;
}

export function createPaneModels(host: ChatPageHost): PaneModels {
  return {
    choices: computed(() => host.chatModelCatalog),
    catalog: computed(() => readChatModelCatalogState(host)),
    catalogError: computed(() => host.chatModelCatalogError),
    authStatus: computed(() => host.modelAuthStatusResult),
    switching: computed(() => Object.hasOwn(host.chatModelSwitchPromises, host.sessionKey)),
    switchModel: (model, options) =>
      untracked(() =>
        switchChatModel(
          host,
          model,
          host.sessionKey,
          options?.agentRuntime,
          options?.agentDefaultModel,
        ),
      ),
    switchSetting: (selection) => untracked(() => switchChatSetting(host, selection)),
    loadCatalog: () => untracked(() => refreshChatModelCatalogOnDemand(host)),
    refreshMetadata: () => untracked(() => refreshChatMetadata(host)),
    refreshAuthStatus: () => untracked(() => refreshChatModelAuthStatus(host)),
  };
}
