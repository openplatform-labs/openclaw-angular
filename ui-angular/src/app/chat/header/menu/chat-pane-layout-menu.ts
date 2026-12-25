import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import {
  BOARD_SIZE_PRESETS,
  type BoardWidgetPageMenu,
} from "@ui/components/board/board-widget-cell-options.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  ensureSidebarConversation,
  isSidebarSlotVisible,
  openSlot,
  promoteSidebarPanel,
  setSidebarExpanded,
  sidebarMainPanel,
  type SidebarLayout,
  toggleSidebarPanelExpanded,
} from "@ui/pages/chat/sidebar-layout.ts";
import type { SidebarPanel } from "@ui/pages/chat/sidebar-layout-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import type { ComponentContent } from "../../../shared/floating/floating-content";
import { Menu, type MenuEntry, type MenuSelectEvent } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { iconFor } from "../../../shared/ui/icons";
import {
  type ChatQuickAction,
  chatQuickActionEntries,
  ChatQuickActionText,
} from "../../tools/rich-cards/quick-action";
import { BoardGrantedCapabilities, boardWidgetMenuEntries } from "./board-widget-menu";
import { chatPaneLayoutModel } from "./layout-model";
import type { ChatPaneLayoutMenuProps } from "./pane-header.types";
import { ChatPaneLayoutHeaderActions } from "./panel-header-actions";

registerEnglishCatalog(registerChatSessionEnglish);

/** Runs a chosen action after its menu is closed, so that the focus is back on the button first. */
export function runQuickAction(action: ChatQuickAction | undefined, menu: Menu): boolean {
  if (!action || action.kind === "status" || action.disabled) {
    return false;
  }
  menu.close();
  void action.onActivate();
  return true;
}

/**
 * What can be shown beside the conversation, and how. Source: ChatPaneLayoutMenu in
 * ui/src/pages/chat/components/chat-header-panel-actions.tsx.
 */
@Component({
  selector: "app-chat-pane-layout-menu",
  imports: [IconDirective, Menu, MenuTrigger, TranslatePipe],
  template: `
    @if (model().allActions.length || model().mainHeaderLink) {
      <span class="chat-pane__layout-menu">
        <button
          type="button"
          class="chat-pane__layout-trigger"
          [appMenuTrigger]="menu"
          [attr.aria-label]="label()"
        >
          <svg aria-hidden="true" [appIcon]="props().mobile ? icons.panels : icons.layout"></svg>
          @if (!props().mobile) {
            {{ "chat.sessionHeader.layout" | t }}
          }
        </button>
        <app-menu
          #menu
          placement="bottom-end"
          [panelClass]="
            'chat-panel-layout-menu' +
            (props().mobile ? ' chat-panel-layout-menu--mobile' : '')
          "
          [label]="label()"
          [items]="items"
          (itemSelect)="select($event, menu)"
        />
      </span>
    }
  `,
  styleUrl: "./styles/layout-menu.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPaneLayoutMenu {
  readonly props = input.required<ChatPaneLayoutMenuProps>();

  protected readonly icons = { panels: iconFor("panelRightOpen"), layout: iconFor("columns2") };
  protected readonly model = computed(() => chatPaneLayoutModel(this.props()));
  protected readonly label = computed(() =>
    t(this.props().mobile ? "chat.sessionHeader.panels" : "chat.sessionHeader.layout"),
  );
  protected readonly items = computed((): readonly MenuEntry[] => {
    const { actions, mainHeaderLink, panelActions, sideHeaderLink } = this.model();
    const [first, second] = (
      this.props().mobile ? [panelActions, actions] : [actions, panelActions]
    ).map((rows) => chatQuickActionEntries(rows, true));
    return [
      ...first!,
      ...(first!.length && second!.length
        ? [{ kind: "separator" as const, id: "panel-actions" }]
        : []),
      ...second!,
      ...(mainHeaderLink || sideHeaderLink
        ? [
            {
              kind: "content" as const,
              id: "header-actions",
              content: {
                component: ChatPaneLayoutHeaderActions,
                inputs: { model: this.model() },
              },
            },
          ]
        : []),
    ];
  });

  protected select(event: MenuSelectEvent, menu: Menu): void {
    const action = this.model().allActions.find(({ id }) => id === event.detail.id);
    if (runQuickAction(action, menu)) {
      event.preventDefault();
    }
  }
}

@Component({
  selector: "app-dashboard-default-mark",
  imports: [IconDirective],
  template: `<svg aria-hidden="true" [appIcon]="icon"></svg>`,
  styles: `
    :host {
      display: inline-flex;
      color: var(--accent);
    }

    svg {
      width: 16px;
      height: 16px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class DefaultMark {
  protected readonly icon = iconFor("check");
}
const DEFAULT_MARK: ComponentContent = { component: DefaultMark };

export type ChatDashboardMenuProps = ChatPaneLayoutMenuProps & {
  readonly widgetMenu?: BoardWidgetPageMenu;
};

/**
 * Where the dashboard of the session is shown, and what can be done with the widget that fills it.
 * The board places it in its header. Source: ChatDashboardMenu in chat-header-panel-actions.tsx.
 */
@Component({
  selector: "app-chat-dashboard-menu",
  imports: [IconDirective, Menu, MenuTrigger, TranslatePipe],
  template: `
    <button
      type="button"
      class="chat-dashboard-menu__trigger"
      [appMenuTrigger]="menu"
      [attr.aria-label]="'chat.sidePanel.dashboardOptions' | t"
      [attr.title]="'chat.sidePanel.dashboardOptions' | t"
    >
      <svg [appIcon]="icons.dashboard"></svg>
      <svg class="chat-dashboard-menu__chevron" [appIcon]="icons.open"></svg>
    </button>
    <app-menu
      #menu
      transient
      panelClass="chat-dashboard-menu__panel"
      placement="bottom-end"
      [label]="'chat.sidePanel.dashboardOptions' | t"
      [items]="items"
      (itemSelect)="select($event, menu)"
    />
  `,
  styleUrl: "./styles/dashboard-menu.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "chat-dashboard-menu" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDashboardMenu {
  readonly props = input.required<ChatDashboardMenuProps>();

  protected readonly icons = {
    dashboard: iconFor("layoutDashboard"),
    open: iconFor("chevronDown"),
  };
  private readonly actions = computed((): readonly ChatQuickAction[] => {
    const { layoutMenuActions, mobile, onLayoutChange, sidebarLayout } = this.props();
    return [
      ...(!mobile && sidebarLayout && onLayoutChange
        ? dashboardActions(sidebarLayout, onLayoutChange)
        : []),
      ...(layoutMenuActions ?? [])
        .filter(({ id }) => id === "dashboard-default")
        .map((action) => ({ ...action, icon: "bookmark" as const })),
    ];
  });
  protected readonly items = computed((): readonly MenuEntry[] => {
    const { widgetMenu } = this.props();
    return [
      ...chatQuickActionEntries(this.actions()).flatMap((entry) =>
        entry.id === "dashboard-default" ? this.defaultEntries(entry) : [entry],
      ),
      ...(widgetMenu?.canMutate ? widgetEntries(widgetMenu) : []),
      ...(widgetMenu
        ? [
            {
              kind: "content" as const,
              id: "page-granted-capabilities",
              content: {
                component: BoardGrantedCapabilities,
                inputs: { widget: widgetMenu.widget },
              },
            },
          ]
        : []),
    ];
  });

  protected select(event: MenuSelectEvent, menu: Menu): void {
    event.preventDefault();
    const { id } = event.detail;
    const action = this.actions().find((candidate) => candidate.id === id);
    if (action) {
      runQuickAction(action, menu);
    } else {
      menu.close();
      this.props().widgetMenu?.onSelect(id);
    }
  }

  /** Whether the dashboard opens first is a row to choose, or the fact that it does. */
  private defaultEntries(entry: MenuEntry): readonly MenuEntry[] {
    const action = this.actions().find(({ id }) => id === "dashboard-default");
    return [
      { kind: "separator", id: "default-separator" },
      entry.kind === "content" && action
        ? {
            id: "dashboard-default-status",
            label: action.label,
            disabled: true,
            class: "chat-dashboard-menu__default-status",
            icon: iconFor(action.icon),
            content: chatQuickActionText(action),
            details: DEFAULT_MARK,
          }
        : entry,
    ];
  }
}

function chatQuickActionText(action: ChatQuickAction): ComponentContent {
  return {
    component: ChatQuickActionText,
    inputs: { label: action.label, description: action.description },
  };
}

const panelIn = (
  layout: SidebarLayout,
  slot: SidebarPanel["slot"],
): SidebarPanel | undefined =>
  layout.columns.flatMap((column) => column.panels).find((panel) => panel.slot === slot);

function dashboardActions(
  layout: SidebarLayout,
  onLayoutChange: NonNullable<ChatPaneLayoutMenuProps["onLayoutChange"]>,
): ChatQuickAction[] {
  const inMain = sidebarMainPanel(layout)?.slot === "dashboard";
  const dashboard = panelIn(layout, "dashboard");
  const change = (next: SidebarLayout) =>
    onLayoutChange(next, { dashboardPresentation: "personal" });
  const actions: ChatQuickAction[] = [];
  if (dashboard && layout.open && !layout.expanded) {
    actions.push({
      id: "dashboard-swap",
      label: t("chat.sidePanel.swap", {
        main: t("chat.sidePanel.conversation"),
        side: t("chat.sidePanel.dashboard"),
      }),
      icon: "arrowLeftRight",
      onActivate: () => {
        const next = ensureSidebarConversation(layout);
        const target = inMain ? panelIn(next, "conversation") : dashboard;
        if (target) {
          change(
            openSlot(promoteSidebarPanel(next, target.id), inMain ? "dashboard" : "conversation"),
          );
        }
      },
    });
  }
  if (dashboard) {
    actions.push({
      id: "dashboard-expand",
      label: t(layout.expanded ? "chat.sidePanel.restore" : "chat.sidePanel.expandPanel", {
        panel: t("chat.sidePanel.dashboard"),
      }),
      icon: layout.expanded ? "minimize" : "maximize",
      onActivate: () =>
        change(
          inMain || layout.expanded
            ? setSidebarExpanded(layout, !layout.expanded)
            : toggleSidebarPanelExpanded(layout, dashboard.id),
        ),
    });
  }
  if (!isSidebarSlotVisible(layout, "conversation")) {
    actions.push({
      id: "dashboard-show-chat",
      label: t("chat.sidePanel.showChat"),
      icon: "messageSquare",
      onActivate: () => change(openSlot(ensureSidebarConversation(layout), "conversation")),
    });
  }
  return actions;
}

/** The rows of the board for its widget, with the sizes side by side and the tabs in a submenu. */
function widgetEntries(page: BoardWidgetPageMenu): readonly MenuEntry[] {
  const { sizeH, sizeW } = page.widget;
  const size = Object.entries(BOARD_SIZE_PRESETS).find(([, { h, w }]) => w === sizeW && h === sizeH);
  const entries = boardWidgetMenuEntries({ ...page, disabled: false });
  const having = (test: (id: string) => boolean) => entries.filter((entry) => test(entry.id));
  const tabs = having((id) => id.startsWith("move:"));
  return [
    { kind: "separator", id: "page-separator" },
    { kind: "heading", id: "resize-heading", label: t("chat.sidePanel.dashboardSize") },
    {
      kind: "group",
      id: "page-sizes",
      class: "chat-dashboard-menu__sizes",
      items: having((id) => id.startsWith("resize:")).map((entry) =>
        entry.id === `resize:${size?.[0]}`
          ? { ...entry, class: "board-widget__preset is-current" }
          : entry,
      ),
    },
    ...having((id) => id === "height:auto").map((entry) => ({
      ...entry,
      icon: iconFor("arrowUpDown"),
    })),
    ...(tabs.length
      ? [
          {
            id: "page-move",
            label: t("board.widget.moveToTab"),
            icon: iconFor("panelsTopLeft"),
            children: tabs,
          },
        ]
      : []),
    ...having((id) => id === "separator" || id === "remove"),
  ];
}
