import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type { BoardGetParams, BoardSnapshot } from "@openclaw/gateway-protocol";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import type { BoardViewCallbacks, BoardWidgetFrameUrl } from "@ui/lib/board/view-types.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { BoardView } from "../view/board-view";

registerEnglishCatalog(registerPluginManagementEnglish);

export type PluginSessionBoardSource = {
  readonly session: BoardGetParams;
  readonly snapshot: BoardSnapshot;
  readonly callbacks: BoardViewCallbacks;
  readonly widgetFrameUrl: BoardWidgetFrameUrl;
};

/**
 * What PluginSessionDashboard shows below its heading. It has the code of the whole board, so it
 * loads after the heading. Port of ui/src/plugins/control-ui-dashboard-board.tsx.
 */
@Component({
  selector: "app-plugin-session-board",
  imports: [BoardView, TranslatePipe],
  template: `
    @if (board(); as board) {
      <openclaw-board-view
        [active]="active()"
        [session]="board.session"
        [snapshot]="board.snapshot"
        [activeTabId]="activeTabId()"
        [widgetFrameUrl]="board.widgetFrameUrl"
        [callbacks]="board.callbacks"
        [canMutate]="canMutate()"
        [canGrant]="canGrant()"
      />
    } @else {
      <p class="plugin-session-dashboard__empty">{{ "pluginUi.dashboardEmpty" | t }}</p>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginSessionBoard {
  readonly board = input.required<PluginSessionBoardSource | null>();
  readonly active = input.required<boolean>();
  readonly activeTabId = input.required<string>();
  readonly canMutate = input.required<boolean>();
  readonly canGrant = input.required<boolean>();
}
