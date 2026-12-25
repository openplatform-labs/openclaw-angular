import { CoreBoardWidget as Core } from "../../cell/core-board-widget";
import { drawable } from "./elements";

export const CoreBoardWidget = drawable("app-core-board-widget", Core, (props) => ({
  session: { sessionKey: "" },
  ...props,
}));
