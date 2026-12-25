import type { Provider } from "@angular/core";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import {
  PANE_PANEL_VIEWS,
  type PanePanelData,
  type PanePanelViewSource,
} from "../../../pages/chat/panels/panel-views";
import { flag } from "../../../shared/carbon/carbon-element";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";
import type { ContextInspectorDetails } from "./context-inspector";

registerEnglishCatalog(registerChatSessionOptionalEnglish);

const page = lazyComponent(() =>
  import("./chat-context-page").then((module) => module.ChatContextPage),
);

/** Port of ContextPageDetails in ui/src, with the names of the pane's details. */
export type ChatContextPanelDetails = Omit<ContextInspectorDetails, "gateway"> & {
  readonly pullRequestsGateway?: ApplicationGateway;
};

export type ScrollPortRef = (element: HTMLElement) => void | (() => void);

/**
 * The page beside the chat that shows what fills the context of the session.
 *
 *     <openclaw-chat-context-panel [details]="details()" [presented]="presented()" />
 *
 * `providePaneContextPanel()` hands it to the side region of the chat panes.
 *
 * Port of ui/src/pages/chat/components/chat-context-panel.tsx.
 */
@Component({
  selector: "openclaw-chat-context-panel",
  imports: [ChatImportBoundary],
  template: `
    <div class="chat-context-panel">
      <app-chat-import-boundary [source]="page" [inputs]="inputs()" />
    </div>
  `,
  styleUrls: [
    "./styles/context-breakdown.css",
    "./styles/context-panel.css",
    "./styles/context-page.css",
  ],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatContextPanel {
  readonly details = input<ChatContextPanelDetails>();
  /** While it is hidden it keeps what it showed and reads nothing. */
  readonly presented = input(false, { transform: flag });
  /** Gets the element that scrolls. */
  readonly onScrollPortRef = input<ScrollPortRef>();

  protected readonly page = page;
  protected readonly inputs = computed(() => {
    const details = this.details();
    return {
      details: details && { ...details, gateway: details.pullRequestsGateway },
      presented: this.presented(),
      onScrollPortRef: this.onScrollPortRef(),
    };
  });
}

/** The panel with the data of a chat pane. */
@Component({
  selector: "app-pane-context-panel",
  imports: [ChatContextPanel],
  template: `
    <openclaw-chat-context-panel
      [details]="details()"
      [presented]="data().contextPresented.isPresented()"
      [onScrollPortRef]="data().onScrollPortRef"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaneContextPanel {
  readonly data = input.required<PanePanelData>();
  protected readonly details = computed((): ChatContextPanelDetails | undefined => {
    const { contextDetails, state } = this.data();
    return contextDetails && { ...contextDetails, compactionStatus: state.compactionStatus };
  });
}

/** Provide it above the chat panes. */
export function providePaneContextPanel(): Provider {
  const source: PanePanelViewSource = {
    slot: "context",
    view: (data) => ({ component: PaneContextPanel, inputs: { data } }),
  };
  return { provide: PANE_PANEL_VIEWS, multi: true, useValue: source };
}
