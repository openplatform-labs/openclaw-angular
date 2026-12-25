/**
 * The inbox of the sidebar and the card of an update (SH-S34). SidebarAttention is small and loads
 * the inbox when it is used. Load the card lazily.
 */
export {
  OPEN_OWNER_INBOX_ACTION,
  type OpenOwnerInboxAction,
  type OwnerInboxAction,
} from "./owner-inbox-action.token";
export { SidebarAttention } from "./sidebar-attention";
export { SIDEBAR_ATTENTION_TAG, SidebarAttentionElement } from "./sidebar-attention.element";
export { SidebarUpdateCard, type SidebarUpdateCardProps } from "./sidebar-update-card";
