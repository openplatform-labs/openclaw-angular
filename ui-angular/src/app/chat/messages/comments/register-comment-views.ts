import type { EnvironmentInjector } from "@angular/core";
import { registerChatAnnotationEditor } from "../../transcript/view/selection-popup";
import { registerChatSelectionToolbar } from "../../transcript/view/selection-toolbar";
import { mountChatSelectionToolbar } from "./selection-toolbar-view";

/**
 * Gives the transcript the toolbar for selected text and, loaded on first use, the editor for
 * comments. Call it once where the chat is set up:
 *
 *     inject(DestroyRef).onDestroy(registerChatCommentViews(inject(EnvironmentInjector)));
 */
export function registerChatCommentViews(injector: EnvironmentInjector): () => void {
  const stopEditor = registerChatAnnotationEditor(async () => {
    const { openChatAnnotationEditor } = await import("./annotation-editor");
    return (options) => openChatAnnotationEditor(options, injector);
  });
  const stopToolbar = registerChatSelectionToolbar((request) =>
    mountChatSelectionToolbar(request, injector),
  );
  return () => {
    stopEditor();
    stopToolbar();
  };
}
