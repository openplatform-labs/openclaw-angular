import { iconData } from "@ui/components/icon-data.ts";
import type { MenuItem } from "../../../shared/floating/menu-types";
import type { IconData } from "../../../shared/ui/icons";
import type { FileAction } from "./file-actions";

const ICONS: Readonly<Record<string, IconData>> = {
  "attach-session": iconData.paperclip,
  contents: iconData.copy,
  path: iconData.copy,
  edit: iconData.pencilLine,
  editor: iconData.externalLink,
  find: iconData.search,
  highlight: iconData.codeXml,
  highlighted: iconData.codeXml,
  image: iconData.image,
  plain: iconData.fileText,
  preview: iconData.eye,
  relative: iconData.folder,
  reveal: iconData.folder,
  source: iconData.codeXml,
  wrap: iconData.wrapText,
};

export function fileActionIcon({ id, feedback }: FileAction): IconData {
  return feedback === "copied"
    ? iconData.check
    : (ICONS[id.split(":", 1)[0] ?? id] ?? iconData.fileText);
}

/** The commands of a file as rows of `app-menu`. `icons` replaces the usual icon of an id. */
export function fileMenuItems(
  actions: readonly FileAction[],
  icons: Readonly<Record<string, IconData>> = {},
): MenuItem[] {
  return actions.map((action) => ({
    id: action.id,
    label: action.label,
    icon: icons[action.id] ?? fileActionIcon(action),
    type: action.choice,
    checked: action.checked,
    disabled: action.disabled,
    children: action.children && fileMenuItems(action.children, icons),
    onSelect: action.children ? undefined : () => action.run(),
  }));
}
