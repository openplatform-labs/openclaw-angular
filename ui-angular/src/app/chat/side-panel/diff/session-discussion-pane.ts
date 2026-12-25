import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { buildChatDiscussionPanel } from "@ui/pages/chat/chat-pane-discussion-panel.ts";
import type { PanePanelData } from "../../../pages/chat/panels/panel-views";
import { SidebarPanelHostDirective } from "../region/panel-host";
import {
  type SessionDiscussionListener,
  type SessionDiscussionLoader,
  SessionDiscussionPanel,
} from "./session-discussion-panel";

/** SessionDiscussionPanelConfig of ui/src, whose module has no types here. */
type DiscussionConfig = {
  readonly sessionKey: string;
  readonly canOpen: boolean;
  readonly loadInfo: SessionDiscussionLoader;
  readonly openDiscussion: SessionDiscussionLoader;
  readonly onStateChange: SessionDiscussionListener;
};

/** The discussion in the side region of a chat pane. */
@Component({
  selector: "app-session-discussion-pane",
  imports: [SessionDiscussionPanel, SidebarPanelHostDirective],
  template: `
    @if (config(); as config) {
      <openclaw-session-discussion
        data-sidebar-panel-host
        [presentation]="data().presentation"
        [sessionKey]="config.sessionKey"
        [canOpen]="config.canOpen"
        [sourceGeneration]="data().discussionSourceGeneration"
        [loadInfo]="config.loadInfo"
        [openDiscussion]="config.openDiscussion"
        [onStateChange]="config.onStateChange"
      />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionDiscussionPane {
  readonly data = input.required<PanePanelData>();
  protected readonly config = computed((): DiscussionConfig | null => {
    const source = this.data().discussion;
    return source ? buildChatDiscussionPanel(source) : null;
  });
}
