import { InjectionToken, type Signal, type WritableSignal } from "@angular/core";
import type { AttachmentDownload } from "./attachment-download";
import type { DetailPanel, DetailPanelProps } from "./detail-panel";
import type { FileToolbar } from "./file-actions";

/** What the parts of one detail panel share. */
export type DetailPanelContext = {
  readonly props: Signal<DetailPanelProps>;
  readonly panel: DetailPanel;
  readonly toolbar: FileToolbar;
  readonly attachmentDownload: AttachmentDownload;
  readonly mobile: Signal<boolean>;
  readonly elements: {
    readonly editorHost: WritableSignal<HTMLElement | undefined>;
    readonly searchInput: WritableSignal<HTMLElement | undefined>;
    /** Returns the button that gets the focus back when the search closes. */
    readonly searchToggle: WritableSignal<(() => HTMLElement | undefined) | undefined>;
  };
  /** Asks the owner of the panel to close it. */
  close(): void;
};

/** ChatDetailPanel provides it for the views inside. */
export const DETAIL_PANEL = new InjectionToken<DetailPanelContext>("DetailPanelContext");
