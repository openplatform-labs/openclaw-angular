import { computed, DestroyRef, inject, untracked, type Signal } from "@angular/core";
import { parseCatalogSessionKey } from "@ui/lib/sessions/catalog-key.ts";
import { resolveChatAgentId } from "@ui/pages/chat/chat-agent-id.ts";
import { chatRunPresentation } from "@ui/pages/chat/chat-run-presentation.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { selectedChatSessionRow } from "@ui/pages/chat/chat-state-route.ts";
import type { ChatComposerCapabilityMenuProps } from "@ui/pages/chat/composer-capability-types.ts";
import { GatewayService } from "../../../../core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { storeSignal } from "../../../../core/state/store-signal";
import {
  ChatComposerCapabilityHost,
  type ChatComposerCapabilityDialogs,
} from "./chat-composer-capability-host";

export interface ChatComposerCapabilities {
  /** Null for sessions of another tool, which have no plus menu. */
  readonly menu: Signal<ChatComposerCapabilityMenuProps | null>;
  readonly dialogs: Signal<ChatComposerCapabilityDialogs | null>;
}

/**
 * Plus menu and dialogs of one page state as signals. Create it in an injection context. The menu
 * loads nothing until a view calls onLoadSkills, onLoadView or onOpenToolAccess.
 */
export function createChatComposerCapabilities(state: ChatPageHost): ChatComposerCapabilities {
  const context = inject(APPLICATION_CONTEXT);
  const gateway = inject(GatewayService);
  const host = new ChatComposerCapabilityHost();
  const run = chatRunPresentation(state);
  const revision = () => undefined;
  const hostChanged = storeSignal(host, revision);
  const configChanged = storeSignal(context.runtimeConfig, revision);
  const runChanged = storeSignal({ subscribe: (notify) => run.subscribeNonText(notify) }, revision);

  // A finished run can discover more tools, also while the menu is closed.
  const synchronize = () => void host.synchronize(state, resolveChatAgentId(state));
  untracked(synchronize);
  inject(DestroyRef).onDestroy(run.subscribeNonText(synchronize));

  const present = <T>(read: () => T): Signal<T | null> =>
    computed(() => {
      hostChanged();
      configChanged();
      runChanged();
      gateway.snapshot();
      return parseCatalogSessionKey(state.sessionKey) ? null : read();
    });

  return {
    menu: present(() =>
      host.menu(context, state, selectedChatSessionRow(state), resolveChatAgentId(state)),
    ),
    dialogs: present(() => {
      host.synchronize(state, resolveChatAgentId(state));
      return host.dialogs(context, state, selectedChatSessionRow(state));
    }),
  };
}
