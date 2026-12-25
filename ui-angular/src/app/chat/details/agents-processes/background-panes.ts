import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { PanePanelData } from "../../../pages/chat/panels/panel-views";
import { SidebarPanelHostDirective } from "../../side-panel/region/panel-host";
import { presentationSignal } from "../../transcript/view/presentation-signal";
import { ChatProcessesPanel } from "./chat-processes-panel";
import { ChatSubagentsPanel } from "./chat-subagents-panel";

/** The processes in the side region of a chat pane. */
@Component({
  selector: "app-processes-pane",
  imports: [ChatProcessesPanel, SidebarPanelHostDirective],
  template: `
    @let pane = data();
    <openclaw-chat-processes-panel
      data-sidebar-panel-host
      [sessionKey]="pane.state.sessionKey"
      [agentId]="pane.agentId ?? 'main'"
      [presented]="presented()"
      [mobile]="pane.presentation === 'mobile'"
      [showRequest]="showRequest()"
      [onScrollPortRef]="pane.onScrollPortRef"
      (backToDetails)="pane.onBackToProcessDetails?.($event.instanceId, $event.source)"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProcessesPane {
  readonly data = input.required<PanePanelData>();
  protected readonly presented = presentationSignal(() => this.data().processesPresented);
  protected readonly showRequest = computed(() => this.data().processesShowRequest);
}

/** The subagents in the side region of a chat pane. */
@Component({
  selector: "app-subagents-pane",
  imports: [ChatSubagentsPanel, SidebarPanelHostDirective],
  template: `
    @let pane = data();
    <openclaw-chat-subagents-panel
      data-sidebar-panel-host
      [sessionKey]="pane.state.sessionKey"
      [agentId]="pane.agentId ?? 'main'"
      [paneId]="pane.paneId"
      [presentationId]="pane.panePresentationId"
      [inputRegion]="pane.subagentsInputRegion"
      [presented]="presented()"
      [mobile]="pane.presentation === 'mobile'"
      [showRequest]="showRequest()"
      [onSessionSelect]="pane.onSubagentSessionSelect"
      [onScrollPortRef]="pane.onScrollPortRef"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SubagentsPane {
  readonly data = input.required<PanePanelData>();
  protected readonly presented = presentationSignal(() => this.data().subagentsPresented);
  protected readonly showRequest = computed(() => this.data().subagentsShowRequest);
}
