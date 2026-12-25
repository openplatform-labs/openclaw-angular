/*
 * The files and pictures of messages. MessageAttachment and AssistantAttachments are in
 * ./message-attachments and load on demand with the players and previews, which use the cards from
 * here: `const { AssistantAttachments } = await import(".../media/attachments/message-attachments")`.
 */
export {
  attachmentAdmissionScope,
  attachmentScope,
  createChatAttachmentAdmission,
  ObserveElementDirective,
  type AttachmentAdmission,
  type ObserveElement,
} from "./attachment-admission";
export { AttachmentCardHeader } from "./attachment-card-header";
export { AttachmentCardInputs } from "./attachment-card-inputs";
export {
  AttachmentContextCopyDirective,
  type AttachmentContextCopy,
} from "./attachment-context-copy";
export { AttachmentFileIcon } from "./attachment-file-icon";
export { AttachmentPreviewChip, type ChipRemoval } from "./attachment-preview-chip";
export { AttachmentPreviewSkeleton } from "./attachment-preview-skeleton";
export { AttachmentRemove } from "./attachment-remove";
export { AttachmentStateCard } from "./attachment-state-card";
export {
  AssistantAttachmentStatusCard,
  OmittedMedia,
  PairingQrNotices,
  type OmittedMediaItem,
} from "./attachment-status-card";
export { CompactAttachmentCard } from "./compact-attachment-card";
export {
  CompactAttachmentFile,
  type AttachmentFileView,
  type VideoPreparationState,
} from "./compact-attachment-file";
export {
  createMessageAttachmentAction,
  createMessageImageAction,
  type MessageMediaAction,
} from "./media-actions";
export type { AttachmentPresentation, OpenSidebar } from "./message-attachment-model";
export type { SentCommentsContext, SentCommentSource } from "./message-attachments";
export { MessageImages } from "./message-images";
export { ChatPastedText } from "./pasted-text";
export { createPastedTextLabel, type PastedTextSource } from "./pasted-text-label";
export { ChatRowDisplayDirective } from "./row-display";
