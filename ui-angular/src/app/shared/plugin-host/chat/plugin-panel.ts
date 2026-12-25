import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { SidebarSlotId } from "@ui/pages/chat/sidebar-layout-types.ts";
import type { PanePanelData } from "../../../pages/chat/panels/panel-views";
import { PluginView } from "../view/plugin-view";

/** A panel of a plugin beside the conversation. It stays while another panel is shown. */
@Component({
  selector: "app-plugin-panel",
  imports: [PluginView],
  template: `
    <openclaw-plugin-view
      data-sidebar-panel-host
      kind="panels"
      [contributionKey]="key()"
      [props]="viewProps()"
      [presented]="presented()"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginPanel {
  readonly data = input.required<PanePanelData>();
  readonly slot = input.required<SidebarSlotId>();

  protected readonly key = computed(() => this.slot().slice("plugin:".length));
  protected readonly viewProps = computed(() => {
    const { state, agentId } = this.data();
    return { sessionKey: state.sessionKey, agentId: agentId ?? undefined };
  });
  protected readonly presented = computed(() =>
    this.data().isPluginPanelPresented(this.slot()).isPresented(),
  );
}
