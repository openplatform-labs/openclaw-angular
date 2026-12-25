import { openCommandPaletteWithAttachments } from "@ui/components/command-palette-contract.ts";
import type { ChatSelectionAnnotation, ChatSelectionSource } from "@ui/lib/chat/chat-types.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { showToast } from "@ui/lib/toast.ts";
import {
  createChatSelectionAttachment,
  stageChatSelectionComment,
} from "@ui/pages/chat/components/chat-selection-attachment.ts";
import type { WidgetCommentEditorScope } from "@ui/pages/chat/components/widget-comment-intent.ts";
import type { TranscriptSelectionHandler } from "../../../chat/transcript/engine";
import { showChatAnnotationEditor } from "../../../chat/transcript/view/selection-popup";
import type { PaneChatProps } from "../pane";

type StageComment = (annotation: ChatSelectionAnnotation) => boolean | Promise<boolean>;

export type SelectionCommentsOptions = {
  /** The props at this moment. */
  read: () => PaneChatProps;
  /** The message bubbles that a selection can belong to. */
  bubbles: () => Iterable<HTMLElement> | undefined;
  focusComposer: () => void;
};

/** What the reader does with selected text of the transcript. */
export function createSelectionComments(options: SelectionCommentsOptions) {
  const { read, bubbles, focusComposer } = options;

  /** Asks for the comment. An answer for another conversation or connection is dropped. */
  const comment = async (
    selection: ChatSelectionSource,
    anchorRect: DOMRect,
    stage: StageComment,
    {
      onCancel,
      widget,
      sideChat,
    }: { onCancel?: () => void; widget?: WidgetCommentEditorScope; sideChat?: boolean } = {},
  ): Promise<void> => {
    const { readSignal, sessionKey, paneId } = read();
    const editorSignal =
      widget && readSignal
        ? AbortSignal.any([readSignal, widget.signal])
        : (widget?.signal ?? readSignal);
    const isCurrent = () => {
      const props = read();
      return (
        !editorSignal?.aborted &&
        props.readSignal === readSignal &&
        props.sessionKey === sessionKey &&
        (!widget || (props.canSend && !props.suggestionComposer && widget.current()))
      );
    };
    try {
      await showChatAnnotationEditor(
        {
          paneId,
          anchorRect,
          selectionAnchor: widget ? undefined : { selection, bubbles: bubbles() },
          comment: "",
          readSignal: editorSignal,
          sideChat,
          onCancel,
          onSave: (text) =>
            isCurrent() ? stage({ ...selection, comment: text, sessionKey }) : true,
        },
        isCurrent,
      );
    } catch (error) {
      if (isCurrent()) {
        showToast({ severity: "error", message: formatUiError(error) });
      }
    }
  };

  const stageInComposer = (annotation: ChatSelectionAnnotation) => {
    if (!stageChatSelectionComment(annotation, read())) {
      return false;
    }
    focusComposer();
    return true;
  };

  return {
    addToChat: (
      selection: ChatSelectionSource,
      anchorRect: DOMRect,
      widget?: WidgetCommentEditorScope,
    ): void =>
      void comment(selection, anchorRect, stageInComposer, {
        onCancel: widget?.onCancel ?? (() => focusComposer()),
        widget,
      }),
    askSideChat: (selection: ChatSelectionSource, anchorRect: DOMRect): void =>
      void comment(selection, anchorRect, (annotation) => read().onSideChatSelection(annotation), {
        sideChat: true,
      }),
    /** For the assistant that is docked beside the transcript. Undefined without one. */
    resolveHomeAgent: (sourceNode?: Node | null): TranscriptSelectionHandler | undefined => {
      const stage = read().applicationContext.assistantDock?.resolveHomeSelection(sourceNode);
      return stage && ((selection, anchorRect) => void comment(selection, anchorRect, stage));
    },
    askNewSession: (selection: ChatSelectionSource): void => {
      const { sessionKey, attachmentLimits } = read();
      const attachment = createChatSelectionAttachment(
        { ...selection, comment: "", sessionKey },
        { attachmentLimits },
        0,
      );
      if (attachment) {
        openCommandPaletteWithAttachments([attachment]);
      }
    },
  };
}
