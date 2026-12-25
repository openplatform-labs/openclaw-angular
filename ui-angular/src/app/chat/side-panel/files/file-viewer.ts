import { InjectionToken } from "@angular/core";
import type { ChatDetailSlotProps } from "@ui/pages/chat/chat-pane-embedded-types.ts";
import type { LazyComponent } from "../../../shared/content-views/lazy-component";

export type FileViewer = {
  readonly component: LazyComponent<unknown>;
  /** The inputs of the component for one open file or app. */
  readonly inputs: (props: ChatDetailSlotProps) => Record<string, unknown>;
};

/** Draws an open file or app: the detail view of `chat/side-panel/viewers`. */
export const FILE_VIEWER = new InjectionToken<FileViewer>("FileViewer");
