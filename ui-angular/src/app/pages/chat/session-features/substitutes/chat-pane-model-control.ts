import type { ChatModelControlsProps } from "@ui/pages/chat/components/chat-model-controls.types.ts";
import { resolveChatModelSnapshot } from "@ui/pages/chat/components/chat-model-catalog-presentation.ts";
import type { ChatComposerSnapshot } from "@ui/pages/chat/session-message-cache.ts";
import { layerProps } from "../../../../chat/transcript/view/layer-props";

export type ChatPaneModelControlProps = {
  model: ChatModelControlsProps & { snapshot?: ChatComposerSnapshot };
};

/**
 * Substitute for ui/src/pages/chat/chat-pane-model-control.tsx: what the model and effort menus
 * show. While the settings of a restored session are read again (`stale`), that is what was saved,
 * and nothing can be changed.
 */
export function ChatPaneModelControl({ model }: ChatPaneModelControlProps): {
  readonly stale: boolean;
  readonly controls: ChatModelControlsProps;
} {
  const { snapshot } = model;
  // Copying the values would read `stream`, which changes with every streamed word.
  const controls = layerProps(model, { snapshot: undefined });
  const saved = resolveChatModelSnapshot(snapshot, model.sessionKey);
  if (!saved) {
    return { stale: false, controls };
  }
  return {
    stale: true,
    controls: layerProps(controls, {
      connected: false,
      modelCatalog: saved.catalog,
      modelCatalogState: saved.catalogState,
      thinkingSession: saved.thinkingSession,
      fastModeDisplay: snapshot?.speed,
      selectedSession: saved.session,
    }),
  };
}
