import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
  viewChild,
} from "@angular/core";
import type { ChatSessionFeatures } from "../../../pages/chat/session-features";
import { PANE_CORE } from "../../contracts/pane-core";
import { PANE_PANELS } from "../../contracts/pane-panels";
import { ChatDashboardMenu, type ChatDashboardMenuProps } from "./chat-pane-layout-menu";
import { ChatPaneHeader } from "./chat-pane-header";
import { ContinueInTerminalDialog } from "./continue-in-terminal-dialog";
import { createChatPaneHeaderProps } from "./pane-header-props";
import type { ChatPaneHeaderSlots } from "./pane-header.types";

/**
 * The header of the pane that it is in, and the dialog for the terminal. `features` are those of
 * the pane (`ChatPane.features`), `slots` the parts of the details that the header shows:
 *
 *     <app-pane-header [features]="pane.features" [slots]="{ details, peopleGrid }" />
 */
@Component({
  selector: "app-pane-header",
  imports: [ChatPaneHeader, ContinueInTerminalDialog],
  template: `
    @if (props(); as props) {
      <app-chat-pane-header [props]="props" [slots]="slots()" />
      @if (terminalCommand(); as command) {
        @defer (on immediate) {
          <app-continue-in-terminal-dialog [command]="command" (dismiss)="closeTerminalDialog()" />
        }
      }
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaneHeader {
  readonly features = input.required<ChatSessionFeatures>();
  readonly slots = input<ChatPaneHeaderSlots>({});

  private readonly core = inject(PANE_CORE);
  private readonly panels = inject(PANE_PANELS);
  private readonly header = viewChild(ChatPaneHeader);

  private readonly source = computed(() => {
    const features = this.features();
    return untracked(() => createChatPaneHeaderProps(this.core, this.panels, features));
  });
  protected readonly props = computed(() => this.source()());
  protected readonly terminalCommand = computed(
    () => this.features().header()?.continueInTerminalCommand,
  );

  constructor() {
    effect((onCleanup) => {
      const element = this.header()?.element();
      if (element) {
        onCleanup(untracked(() => this.core.registerHeaderElement(element)));
      }
    });
  }

  protected closeTerminalDialog(): void {
    this.features().actions.closeContinueInTerminal();
  }
}

/**
 * The menu for the dashboard of the session, for the header of the board. It is empty while the
 * dashboard is not where it can be changed. Source: `setDashboardControls` of the pane header.
 */
@Component({
  selector: "app-pane-dashboard-controls",
  imports: [ChatDashboardMenu],
  template: `
    @if (menu(); as menu) {
      <app-chat-dashboard-menu [props]="menu" />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaneDashboardControls {
  readonly features = input.required<ChatSessionFeatures>();

  private readonly core = inject(PANE_CORE);
  private readonly panels = inject(PANE_PANELS);
  private readonly source = computed(() => {
    const features = this.features();
    return untracked(() => createChatPaneHeaderProps(this.core, this.panels, features));
  });
  protected readonly menu = computed((): ChatDashboardMenuProps | undefined => {
    const props = this.source()();
    return props && this.features().header()?.panelDestinations.dashboard
      ? { ...props, mobile: props.mergedChrome, widgetMenu: props.dashboardWidgetMenu }
      : undefined;
  });
}
