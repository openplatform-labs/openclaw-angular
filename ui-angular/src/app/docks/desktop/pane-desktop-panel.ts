import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { SidebarPanelHostDirective } from "../../chat/side-panel/region/panel-host";
import type { PanePanelData } from "../../pages/chat/panels/panel-views";
import { DesktopPanelHost } from "./desktop-panel-host";

/** The screen of the session's machine, in the side region of a chat pane. */
@Component({
  selector: "app-pane-desktop-panel",
  imports: [DesktopPanelHost, SidebarPanelHostDirective],
  template: `
    @let panel = data();
    <openclaw-desktop-panel
      data-sidebar-panel-host
      data-chat-autotype-exempt
      embedded
      [presentation]="presentation()"
      [client]="panel.state.connected ? panel.state.client : null"
      [available]="panel.desktopAvailable"
      [presented]="panel.desktopPresented.isPresented()"
      [refreshOnPresentation]="panel.desktopRefreshOnPresentation ?? true"
      [requestedSource]="panel.desktopSource ?? null"
      [runtimeConfig]="panel.desktopRuntimeConfig"
      [sessionKey]="panel.state.sessionKey"
      [onFocusTargetChange]="panel.onDesktopFocusTargetChange"
    />
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaneDesktopPanel {
  readonly data = input.required<PanePanelData>();

  protected readonly presentation = computed(() => {
    const data = this.data();
    return data.presentation
      ? {
          platform: data.presentation,
          expanded: data.desktopExpanded,
          onToggleExpanded: data.onToggleDesktopExpanded,
          openWindowHref: data.desktopFocusHref,
        }
      : undefined;
  });
}
