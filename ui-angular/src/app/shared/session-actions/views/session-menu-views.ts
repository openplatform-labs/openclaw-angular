import type { ComponentContent } from "../../floating/floating-content";
import type { SessionMenuViews } from "../menu/draw-session-menu";
import type { SessionMenuItem } from "../menu/session-menu.types";
import { CustomSnoozeForm } from "./custom-snooze-form";
import { SessionAppearancePanel } from "./session-appearance-panel";
import { SessionCommunicationControls } from "./session-communication-controls";
import { SessionMenuMessage } from "./session-menu-message";
import { SessionMenuPageArrow } from "./session-menu-page-arrow";
import { SessionMenuSearch } from "./session-menu-search";
import { SessionOwnerRow } from "./session-owner-row";

const view = (
  component: ComponentContent["component"],
  inputs: ComponentContent["inputs"] = {},
): ComponentContent => ({ component, inputs });

/** Draws the special entries of every session menu: `drawSessionMenu(menu.entries(), SESSION_MENU_VIEWS)`. */
export const SESSION_MENU_VIEWS: SessionMenuViews = {
  message: ({ label, role }) => view(SessionMenuMessage, { label, role }),
  search: ({ id, search }) => view(SessionMenuSearch, { search, narrow: id === "groups-search" }),
  communication: ({ controls }) => view(SessionCommunicationControls, { controls }),
  appearance: ({ picker }) => view(SessionAppearancePanel, { picker }),
  "custom-snooze": ({ picker }) => view(CustomSnoozeForm, { picker }),
  owner: ({ label, owner }: SessionMenuItem) => view(SessionOwnerRow, { label, owner }),
  page: view(SessionMenuPageArrow),
};
