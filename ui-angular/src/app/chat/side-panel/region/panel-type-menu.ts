import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  TemplateRef,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { PluginSvgIcon } from "../../../shared/cards/plugin-svg-icon";
import {
  Menu,
  type MenuItem,
  type MenuItemContext,
  type MenuSelectEvent,
} from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { IconButton } from "../../../shared/ui/icon-button";
import type { PanePanelDefinition } from "../../contracts";
import { HOSTED_TAB_REQUESTS } from "./hosted-tab-requests";
import { REGION_CONTEXT, REGION_RUNTIME } from "./region-context";

/** The plus button of a narrow pane: the panels that are not open yet. Source: TypeMenu. */
@Component({
  selector: "app-panel-type-menu",
  imports: [IconButton, Menu, MenuTrigger, PluginSvgIcon, TranslatePipe],
  template: `
    <button
      appIconButton
      class="rail-header__action side-panel-type-menu__trigger"
      [icon]="plus"
      [size]="28"
      [label]="'chat.sidePanel.addTab' | t"
      [appMenuTrigger]="menu"
    ></button>
    <app-menu
      #menu
      panelClass="side-panel-type-menu__panel"
      placement="bottom-start"
      transient
      [label]="'chat.sidePanel.addTab' | t"
      [items]="items"
      (itemSelect)="open($event)"
    />
    <ng-template #icon let-item>
      @if (typeOf(item); as type) {
        <app-plugin-svg-icon
          class="side-panel-type-option__icon"
          [icon]="type.icon"
          [iconSvg]="type.iconSvg"
        />
      }
    </ng-template>
  `,
  encapsulation: ViewEncapsulation.None,
  host: { class: "side-panel-type-menu" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PanelTypeMenu {
  private readonly context = inject(REGION_CONTEXT);
  private readonly runtime = inject(REGION_RUNTIME);
  private readonly icon = viewChild.required<string, TemplateRef<MenuItemContext>>("icon", {
    read: TemplateRef,
  });
  protected readonly plus = iconData.plus;

  /** A panel with tabs of its own stays in the list: it opens another tab. */
  private readonly types = computed(() => {
    const open = new Set(this.context.layout().columns[0]?.panels.map((panel) => panel.slot));
    return this.context
      .panelDefinitions()
      .filter(
        (type) =>
          type.available &&
          (HOSTED_TAB_REQUESTS.some(([slot]) => slot === type.slot) || !open.has(type.slot)),
      );
  });
  protected readonly items = (): readonly MenuItem[] =>
    this.types().map((type) => ({
      id: type.slot,
      label: type.label,
      class: "side-panel-type-menu__item",
      icon: this.icon(),
      shortcutAlias: type.shortcut,
    }));

  protected typeOf(item: MenuItem): PanePanelDefinition | undefined {
    return this.context.panelDefinitions().find((type) => type.slot === item.id);
  }

  protected open({ detail }: MenuSelectEvent): void {
    const type = this.typeOf(detail);
    if (type?.available) {
      type.prepare?.();
      this.runtime.openPanel(type.slot);
    }
  }
}
