import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type { SessionWorkspaceProps } from "@ui/pages/chat/components/chat-sidebar-view-types.ts";
import { DesktopWorkspaceContents } from "./desktop-workspace-contents";
import { MobileWorkspaceContents } from "./mobile-workspace-contents";

/**
 * The file browser of a session in the look of its presentation. Shows nothing without a workspace:
 *
 *     <app-session-workspace-rail [workspace]="workspace()" [presented]="visible()" />
 */
@Component({
  selector: "app-session-workspace-rail",
  imports: [DesktopWorkspaceContents, MobileWorkspaceContents],
  template: `
    @if (workspace(); as workspace) {
      @if (workspace.presentation === "mobile") {
        <app-mobile-workspace-contents [workspace]="workspace" [presented]="presented()" />
      } @else {
        <app-desktop-workspace-contents [workspace]="workspace" [presented]="presented()" />
      }
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionWorkspaceRail {
  readonly workspace = input<SessionWorkspaceProps | null>();
  /** False while something covers the browser. Previews and timers then rest. */
  readonly presented = input(true);
}
