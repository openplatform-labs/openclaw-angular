import { computed, DestroyRef, inject, untracked } from "@angular/core";
import { resolveChatAgentId } from "@ui/pages/chat/chat-agent-id.ts";
import { dismissRealtimeTalkError } from "@ui/pages/chat/chat-realtime.ts";
import {
  createChatGoalState,
  createComposerDictationState,
  type ChatGoalState,
  type ComposerDictationState,
} from "../../../pages/chat/composer-state";
import type { ChatPane } from "../../../pages/chat/pane";
import { createComposerEditor, type ComposerEditor } from "./composer-editor-state";

export interface PaneComposerEditor extends ComposerEditor {
  readonly goal: ChatGoalState;
  readonly dictation: ComposerDictationState;
}

/**
 * The editor of a chat pane, with the goal and the dictation of its composer. Create it once per
 * pane, in the injection context of the component that shows the composer.
 */
export function createPaneComposerEditor(pane: ChatPane): PaneComposerEditor {
  const { state, composerAccess, chatProps, handoff } = pane;
  const { host, composer } = state;
  const goal = createChatGoalState({
    state: host,
    composer,
    nativeConversation: composerAccess.nativeConversation,
    canSend: () => composerAccess.availability().canSend,
  });
  const dictation = createComposerDictationState({
    state: host,
    composer,
    nativeConversation: composerAccess.nativeConversation,
    presented: () => state.active() && state.presented(),
    dismissTalkError: () => dismissRealtimeTalkError(host),
  });
  const editor = createComposerEditor({
    props: chatProps,
    composer,
    goal,
    dictation,
    paneId: computed(() => chatProps().paneId),
    scopeKey: computed(() => {
      const { sessionKey } = chatProps();
      return `${untracked(() => resolveChatAgentId(host))}\0${sessionKey}`;
    }),
    basePath: host.basePath,
    handoff,
  });
  const releases = [
    pane.bindings.registerComposerView({ ownsEscape: editor.keys.ownsEscape }),
    handoff.registerDictation(() => dictation.start()),
  ];
  inject(DestroyRef).onDestroy(() => releases.forEach((release) => release()));
  return { ...editor, goal, dictation };
}
