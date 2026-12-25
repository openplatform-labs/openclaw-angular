import { iconData } from "@ui/components/icon-data.ts";
import { strokeIconData } from "@ui/components/icon-data-types.ts";
import type { SessionWorkspaceFilter } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import type { IconData } from "../../../shared/ui/icons";

// Two shapes that only the source of these views has.
export const openFolderIcon: IconData = strokeIconData([
  [
    "path",
    {
      d: "m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2",
    },
  ],
]);

const allFilesIcon: IconData = strokeIconData([
  ["path", { d: "M15 2h-4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8" }],
  [
    "path",
    {
      d: "M16.706 2.706A2.4 2.4 0 0 0 15 2v5a1 1 0 0 0 1 1h5a2.4 2.4 0 0 0-.706-1.706z",
    },
  ],
  ["path", { d: "M5 7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 1.732-1" }],
]);

export const FILTER_ICONS: Readonly<Record<SessionWorkspaceFilter, IconData>> = {
  all: allFilesIcon,
  changed: iconData.fileDiff,
  read: iconData.eye,
  artifacts: iconData.paperclip,
};
