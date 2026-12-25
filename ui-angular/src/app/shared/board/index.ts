// Everything here has the code of the whole board. Load it on demand. For the first load there are
// chat/pane-board.ts, plugin/registration.ts and document/focus-dashboard.ts (by import()).
export { BoardDocument } from "./document/board-document";
export type {
  BoardDocumentInputs,
  BoardDocumentSessions,
  BoardDocumentState,
} from "./document/board-document-owner";
export { BoardView } from "./view/board-view";
export type { BoardViewProps } from "./view/board-presentation";
