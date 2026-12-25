import { BoardGrantedCapabilities as Granted } from "../../../../chat/header/menu/board-widget-menu";
import { BoardPendingCapabilities as Pending } from "../../cell/widget-capabilities";
import { drawable } from "./elements";

export const BoardPendingCapabilities = drawable(
  "app-board-pending-capabilities",
  Pending,
  ({ disabled, widget }) => ({ disabled, widget }),
);
export const BoardGrantedCapabilities = drawable(
  "app-board-granted-capabilities",
  Granted,
  ({ widget }) => ({ widget }),
);
