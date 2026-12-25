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
import { registerBoardDocumentEnglish } from "@ui/i18n/locales/en-board-document.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import type { BoardViewCallbacks } from "@ui/lib/board/view-types.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { isSidebarSlotVisible } from "@ui/pages/chat/sidebar-layout.ts";
import { PaneDashboardControls } from "../../../chat/header/menu/pane-header";
import { sameScope } from "../../../core/adapters/owner-context";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CHAT_PANE } from "../../../pages/chat/pane-view/chat-pane.token";
import type { PaneBoardView } from "../../../pages/chat/panels/board-panel";
import type { PanePanelData } from "../../../pages/chat/panels/panel-views";
import { BoardView } from "../view/board-view";

registerEnglishCatalog(registerBoardDocumentEnglish);
registerEnglishCatalog(registerChatSessionEnglish);

/**
 * The board of the conversation in its pane, with the menu of the dashboard. It keeps running while
 * another panel is shown.
 *
 * Port of ui/src/pages/chat/board-session-surface.tsx and chat-pane-board-panel.ts.
 */
@Component({
  selector: "app-chat-board-panel",
  imports: [BoardView, PaneDashboardControls, TranslatePipe],
  template: `
    @if (source(); as source) {
      @if (error(); as error) {
        <div class="board-session-surface__state" role="alert">
          {{ "dashboardDocument.loadFailed" | t: { error } }}
        </div>
      } @else {
        <div class="board-session-surface" [hidden]="!active()" [inert]="!active()">
          @if (features) {
            <app-pane-dashboard-controls [features]="features" />
          }
          <div class="board-session-surface__board">
            <openclaw-board-view
              [active]="active()"
              [session]="session()"
              [snapshot]="provider()?.hasLoadedSnapshot ? source.board.snapshot : undefined"
              [activeTabId]="source.board.activeTabId"
              [pageWidgetName]="source.pageWidgetName ?? ''"
              [widgetFrameUrl]="widgetFrameUrl()"
              [callbacks]="callbacks()"
              [canMutate]="source.board.provider.canMutate"
              [canGrant]="source.board.provider.canGrant"
            />
          </div>
        </div>
      }
    }
  `,
  styleUrl: "../styles/board-session-surface.css",
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatBoardPanel {
  readonly data = input.required<PanePanelData>();

  protected readonly features = inject(CHAT_PANE, { optional: true })?.features;
  private readonly view = viewChild(BoardView);

  protected readonly source = computed(() => this.data().dashboard);
  protected readonly provider = computed(() => this.source()?.board.provider);
  protected readonly error = computed(() => {
    const board = this.source()?.board;
    return board && !board.provider.hasLoadedSnapshot ? board.provider.loadError$.value : null;
  });
  protected readonly active = computed(() => {
    const source = this.source();
    return (
      source !== null &&
      source !== undefined &&
      isSidebarSlotVisible(source.layout, "dashboard") &&
      source.owner.visuallyPresented
    );
  });
  protected readonly session = computed(
    () => {
      const session = this.source()?.session;
      return { sessionKey: session?.sessionKey ?? "", agentId: session?.agentId };
    },
    { equal: sameScope },
  );
  protected readonly widgetFrameUrl = computed(() => {
    const provider = this.provider();
    return provider
      ? (name: string, revision: number) => provider.widgetFrameUrl(name, revision)
      : undefined;
  });
  protected readonly callbacks = computed((): BoardViewCallbacks | undefined => {
    const provider = this.provider();
    return provider
      ? {
          get appViewGeneration() {
            return provider.appViewGeneration;
          },
          applyOps: (ops) => provider.applyOps(ops),
          grant: (name, decision) => provider.grant(name, decision),
          selectTab: (tabId) => this.selectTab(tabId),
          frameLoadFailed: (name) => provider.refreshWidgetFrame(name),
          widgetAppView: (name, revision) => provider.widgetAppView(name, revision),
          refreshWidgetAppView: (name, revision) => provider.refreshWidgetAppView(name, revision),
        }
      : undefined;
  });

  constructor() {
    const owner = computed(() => this.source()?.owner);
    effect((onCleanup) => {
      const board = this.view();
      const pane = owner();
      if (!board || !pane) {
        return;
      }
      const view: PaneBoardView = {
        get isConnected() {
          return board.element.isConnected;
        },
        get snapshot() {
          return board.snapshot();
        },
        get session() {
          return board.session();
        },
        selectPageWidgetMenuItem: (name, revision, value) =>
          board.selectPageWidgetMenuItem(name, revision, value),
      };
      untracked(() => {
        pane.boardView = view;
      });
      onCleanup(() =>
        untracked(() => {
          if (pane.boardView === view) {
            pane.boardView = null;
          }
        }),
      );
    });
  }

  private selectTab(tabId: string): void {
    const owner = this.source()?.owner;
    owner?.onFaceChange?.(owner.paneId, owner.sessionKey, "dashboard");
    owner?.selectBoardTab(tabId);
  }
}
