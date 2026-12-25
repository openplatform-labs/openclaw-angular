import { InjectionToken } from "@angular/core";
import type { ChatPane } from "../pane";

/** The pane that a view belongs to. `ChatPaneComponent` provides it for everything in it. */
export const CHAT_PANE = new InjectionToken<ChatPane>("ChatPane");
