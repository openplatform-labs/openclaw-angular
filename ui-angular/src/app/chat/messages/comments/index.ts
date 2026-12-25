// Comments on passages of the transcript. The editor is left out, because registerChatCommentViews
// loads it when the first comment is written.
export { ChatCommentController } from "./chat-comment-controller";
export {
  ChatCommentPins,
  type ChatCommentPinsHandle,
  type ChatCommentPinsTranscript,
} from "./chat-comment-pins";
export {
  CommentPreviewChip,
  CommentPreviewRow,
  type CommentPreview,
  type CommentPreviewRemoval,
} from "./chat-comment-preview";
export { ChatSelectionAnnotations } from "./chat-selection-annotations";
export { SentCommentAttachments } from "./chat-sent-comments";
export {
  currentChatComments,
  dispatchChatCommentAction,
  isCommentAttachment,
  type ChatCommentAction,
  type CommentAttachment,
} from "./comment-actions";
export { registerChatCommentViews } from "./register-comment-views";
export { ChatSelectionToolbar } from "./selection-toolbar-view";
