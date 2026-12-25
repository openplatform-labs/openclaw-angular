import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import type { SidebarDock } from "@ui/pages/chat/sidebar-layout-types.ts";
import {
  isSidebarNewTabActive,
  sidebarActivePanel,
  sidebarDock,
  sidebarMainPanel,
} from "@ui/pages/chat/sidebar-layout.ts";
import { I18nService } from "../../../core/i18n/i18n.service";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Menu, type MenuEntry, type MenuSelectEvent } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { IconButton } from "../../../shared/ui/icon-button";
import { REGION_CONTEXT } from "./region-context";

const POSITIONS: readonly { dock: SidebarDock; label: string }[] = [
  { dock: "left", label: "chat.sidePanel.positionLeft" },
  { dock: "right", label: "chat.sidePanel.positionRight" },
  { dock: "bottom", label: "chat.sidePanel.positionBelow" },
];

/** Position, size and closing of the side panel in a wide pane. Source: DesktopFrameControls. */
@Component({
  selector: "app-sidebar-frame-controls",
  imports: [IconButton, Menu, MenuTrigger, TranslatePipe],
  template: `
    <button
      appIconButton
      class="rail-header__action side-panel__frame-action"
      [icon]="icons.moreHorizontal"
      [size]="28"
      [label]="'chat.sidePanel.panelPosition' | t"
      [disabled]="!context.callbacks()"
      [appMenuTrigger]="menu"
    ></button>
    <app-menu
      #menu
      panelClass="side-panel-position-menu"
      placement="bottom-end"
      [label]="'chat.sidePanel.panelPosition' | t"
      [items]="items"
      (itemSelect)="select($event)"
    />
    <button
      appIconButton
      class="rail-header__action side-panel__frame-action"
      [icon]="expanded() ? icons.sessionPanelRestore : icons.sessionPanelExpand"
      [size]="28"
      [label]="expandLabel()"
      [disabled]="!context.callbacks()"
      (click)="context.callbacks()?.togglePanelExpanded()"
    ></button>
    @if (dock() === "bottom") {
      <button
        appIconButton
        class="rail-header__action side-panel__frame-action"
        [icon]="icons.x"
        [size]="28"
        [label]="'chat.sidePanel.minimize' | t"
        [tooltip]="'chat.sidePanel.minimizeTooltip' | t"
        [disabled]="!context.callbacks()"
        (click)="context.callbacks()?.setOpen(false)"
      ></button>
    }
  `,
  styleUrl: "./styles/position-menu.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarFrameControls {
  readonly closing = input.required<boolean>();
  /** There is a tab that can be closed. */
  readonly closable = input.required<boolean>();
  /** The conversation is one of the tabs, and stays. */
  readonly hasConversation = input.required<boolean>();
  readonly closeAll = output();

  protected readonly context = inject(REGION_CONTEXT);
  private readonly i18n = inject(I18nService);
  protected readonly icons = iconData;
  protected readonly dock = computed(() => sidebarDock(this.context.layout()));
  protected readonly expanded = computed(() => {
    const { expanded, expandedSide } = this.context.layout();
    return Boolean(expanded && expandedSide);
  });
  protected readonly expandLabel = computed(() =>
    this.expanded()
      ? this.i18n.t("chat.sidePanel.restore")
      : this.i18n.t("chat.sidePanel.expandPanel", {
          panel: this.i18n.t("chat.sidePanel.label"),
        }),
  );

  /** Only the conversation and a desktop change places. */
  private readonly swap = computed(() => {
    const layout = this.context.layout();
    const definitions = this.context.panelDefinitions();
    const side = sidebarActivePanel(layout);
    const mainSlot = sidebarMainPanel(layout)?.slot ?? "conversation";
    if (
      !this.context.callbacks()?.promotePanel ||
      !layout.open ||
      layout.expanded ||
      isSidebarNewTabActive(layout) ||
      !side ||
      !(
        (mainSlot === "conversation" && side.slot === "desktop") ||
        (mainSlot === "desktop" && side.slot === "conversation")
      )
    ) {
      return undefined;
    }
    const main = definitions.find((definition) => definition.slot === mainSlot);
    const active = definitions.find((definition) => definition.slot === side.slot);
    return main && active
      ? {
          panelId: side.id,
          label: this.i18n.t("chat.sidePanel.swap", { main: main.label, side: active.label }),
        }
      : undefined;
  });

  protected readonly items = (): readonly MenuEntry[] => {
    const { t } = this.i18n;
    const swap = this.swap();
    const entries: MenuEntry[] = [
      { kind: "heading", id: "position-label", label: t("chat.sidePanel.panelPosition") },
      {
        kind: "group",
        id: "position",
        label: t("chat.sidePanel.panelPosition"),
        class: "side-panel-position",
        items: POSITIONS.map(({ dock, label }) => ({
          id: dock,
          label: t(label),
          type: "radio",
          checked: this.dock() === dock,
          class: "side-panel-position__option",
          attributes: { "data-dock": dock },
          icon: iconData.sessionPanels,
        })),
      },
    ];
    if (swap) {
      entries.push({ id: "swap", label: swap.label, icon: iconData.arrowLeftRight });
    }
    if (this.closable() && this.context.callbacks()?.newTab) {
      entries.push(
        { kind: "separator", id: "close-separator" },
        {
          id: "close-all",
          label: t(
            this.hasConversation()
              ? "chat.sidePanel.closeOtherTabs"
              : "chat.sidePanel.closeAllTabs",
          ),
          icon: iconData.x,
          disabled: this.closing(),
        },
      );
    }
    return entries;
  };

  protected select({ detail: { id } }: MenuSelectEvent): void {
    const callbacks = this.context.callbacks();
    if (id === "swap") {
      const swap = this.swap();
      if (swap) {
        callbacks?.promotePanel?.(swap.panelId);
      }
      return;
    }
    if (id === "close-all") {
      this.closeAll.emit();
      return;
    }
    const position = POSITIONS.find(({ dock }) => dock === id);
    if (position) {
      callbacks?.setDock(position.dock);
    }
  }
}
