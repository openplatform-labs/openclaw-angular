import type { MenuItem } from "../../../shared/floating/menu-types";
import {
  chatSessionPermissionLabel,
  personName,
  type ChatSessionSharingRosterRow,
} from "./sharing-roster";

/**
 * Opens the kinds of access that a person can have. During a change it keeps the focus and stays
 * closed. Disabled, it says why.
 */
export function permissionRow(row: ChatSessionSharingRosterRow, busy: boolean): MenuItem {
  const { id } = row.identity;
  const disabled = !busy && row.disabledReason !== undefined;
  return {
    id: `permission:${id}`,
    label: `${personName(row.identity)}, ${row.controlLabel}`,
    content: row.controlLabel,
    class: "chat-pane__sharing-permission",
    // Not disabled during a change, because that would close the open choice and lose the focus.
    disabled,
    attributes: { "aria-disabled": busy || disabled ? "true" : undefined },
    title: row.disabledReason,
    onBeforeShow: (event) => {
      if (busy) {
        event.preventDefault();
      }
    },
    children: row.options.map((level) => ({
      id: `permission:${level}:${id}`,
      label: chatSessionPermissionLabel(level),
      type: "radio",
      checked: row.level === level,
      closeOnSelect: false,
    })),
  };
}
