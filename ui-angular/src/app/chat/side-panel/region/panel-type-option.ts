import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import type { SidebarSlotId } from "@ui/pages/chat/sidebar-layout-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { PluginSvgIcon } from "../../../shared/cards/plugin-svg-icon";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { Kbd } from "../../../shared/ui/kbd";
import { TextOverflowDirective } from "../../../shared/ui/scroll-state";
import type { PanePanelDefinition } from "../../contracts";
import { REGION_CONTEXT } from "./region-context";

/** Icon, name and shortcut of a panel, for a button that opens it. */
@Component({
  selector: "app-panel-type-option",
  imports: [Kbd, PluginSvgIcon, TextOverflowDirective],
  template: `
    <app-plugin-svg-icon
      class="side-panel-type-option__icon"
      [icon]="type().icon"
      [iconSvg]="type().iconSvg"
    />
    <span appTextOverflow class="side-panel-type-option__label" [title]="type().label">{{
      type().label
    }}</span>
    @if (type().shortcut; as shortcut) {
      <kbd class="side-panel-type-option__shortcut" [appKbd]="shortcut"></kbd>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PanelTypeOption {
  readonly type = input.required<PanePanelDefinition>();
}

const QUICK_SLOTS: readonly SidebarSlotId[] = ["companion", "workspace", "browser"];
const EXPLORE_SLOTS: readonly SidebarSlotId[] = [
  "detail",
  "context",
  "link-reader",
  "dashboard",
  "subagents",
  "processes",
  "terminal",
  "desktop",
  "portal",
];

/** The most used panels first, then the others that the session has. */
export function launcherGroups(
  definitions: readonly PanePanelDefinition[],
  exploreOrder: readonly SidebarSlotId[],
  last: readonly SidebarSlotId[] = [],
) {
  const available = definitions.filter((type) => type.available && type.slot !== "conversation");
  const inOrder = (slots: readonly SidebarSlotId[]) =>
    slots.flatMap((slot) => available.filter((type) => type.slot === slot));
  const placed = [...QUICK_SLOTS, ...exploreOrder, ...last];
  return {
    // The browser stays there when it cannot be used, and says why.
    quick: QUICK_SLOTS.flatMap((slot) =>
      definitions.filter((type) => type.slot === slot && (type.available || slot === "browser")),
    ),
    explore: [
      ...inOrder(exploreOrder),
      ...available.filter((type) => !placed.includes(type.slot)),
      ...inOrder(last),
    ],
  };
}

/** What an empty side panel offers in a wide pane. Source: SidebarPanelLauncher. */
@Component({
  selector: "app-sidebar-panel-launcher",
  imports: [PanelTypeOption, Tooltip, TranslatePipe],
  template: `
    <div class="side-panel-launcher__content">
      @if (groups().quick.length > 0) {
        <div class="side-panel-launcher__heading">{{ "chat.sidePanel.quickAccess" | t }}</div>
        <div class="side-panel-launcher__quick">
          @for (type of groups().quick; track type.slot) {
            <button
              type="button"
              class="side-panel-launcher__card"
              [appTooltip]="type.available ? null : type.unavailableReason"
              [attr.aria-disabled]="type.available ? null : 'true'"
              (click)="open(type)"
            >
              <app-panel-type-option [type]="type" />
            </button>
          }
        </div>
      }
      @if (groups().explore.length > 0) {
        <div class="side-panel-launcher__heading">{{ "chat.sidePanel.explorePanels" | t }}</div>
        <div class="side-panel-launcher__explore">
          @for (type of groups().explore; track type.slot) {
            <button type="button" class="side-panel-launcher__item" (click)="open(type)">
              <app-panel-type-option [type]="type" />
            </button>
          }
        </div>
      }
    </div>
  `,
  styleUrl: "./styles/panel-launcher.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "side-panel-launcher" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarPanelLauncher {
  readonly openPanel = output<SidebarSlotId>();

  private readonly context = inject(REGION_CONTEXT);
  protected readonly groups = computed(() =>
    launcherGroups(this.context.panelDefinitions(), EXPLORE_SLOTS),
  );

  protected open(type: PanePanelDefinition): void {
    if (type.available) {
      type.prepare?.();
      this.openPanel.emit(type.slot);
    }
  }
}
