import { ChangeDetectionStrategy, Component, computed, input, untracked } from "@angular/core";
import { isRailSectionPin } from "@ui/app-navigation.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import type { MenuItem } from "../../../shared/floating/menu";
import type { SidebarHost } from "../frame/sidebar-context";
import { ownerReader } from "../views/sidebar-view-host";
import { SidebarDropdown, sidebarMenuAction } from "./sidebar-dropdown";
import { menusController, type RailPinMenuPosition } from "./sidebar-menus";

/** The menu of a page on the rail: moves it among its neighbours, or takes it off. */
@Component({
  selector: "app-rail-pin-menu",
  imports: [SidebarDropdown, TranslatePipe],
  template: `
    @if (pinned()) {
      <app-sidebar-dropdown
        panelClass="sidebar-rail-pin-menu"
        [label]="'chat.sidebar.reorderItem' | t: { item: position().label }"
        [position]="position()"
        [anchor]="menus().trigger('railPin')"
        [items]="items()"
        (itemSelect)="run($event)"
        (closed)="menus().closePositionedMenu('railPin')"
      />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RailPinMenu {
  readonly host = input.required<SidebarHost>();
  readonly position = input.required<RailPinMenuPosition>();

  protected readonly menus = computed(() => menusController(this.host()));
  private readonly read = ownerReader(this.host, () => undefined);
  private readonly entries = this.read((owner) => owner.sidebarEntries);
  protected readonly pinned = computed(() =>
    this.entries().some((entry) => entry === this.position().entry),
  );
  /** The pages before and after it. Pages of plugins stand apart from those of the application. */
  private readonly neighbours = computed(() => {
    this.entries();
    const { entry } = this.position();
    const group = isRailSectionPin(entry);
    const pins = [...this.menus().railPins]
      .filter(([pin, element]) => element.isConnected && isRailSectionPin(pin) === group)
      .toSorted(([, left], [, right]) =>
        left.compareDocumentPosition(right) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
      )
      .map(([pin]) => pin);
    const index = pins.indexOf(entry);
    return index < 0 ? {} : { before: pins[index - 1], after: pins[index + 1] };
  });
  protected readonly items = computed((): MenuItem[] => {
    const { before, after } = this.neighbours();
    return [
      sidebarMenuAction("before", t("chat.sidebar.moveUp"), "arrowUp", { disabled: !before }),
      sidebarMenuAction("after", t("chat.sidebar.moveDown"), "arrowDown", { disabled: !after }),
      sidebarMenuAction("remove", t("nav.unpin"), "pin"),
    ];
  });

  protected run(event: CustomEvent<MenuItem>): void {
    event.preventDefault();
    const { id } = event.detail;
    const { entry } = this.position();
    const { before, after } = untracked(this.neighbours);
    const { sessionOrganizer } = this.host().owner;
    const trigger = this.menus().trigger("railPin");
    this.menus().closePositionedMenu("railPin");
    if (id === "remove") {
      sessionOrganizer.removeSidebarEntry(entry);
      return;
    }
    const target = id === "before" ? before : after;
    if (target && (id === "before" || id === "after")) {
      sessionOrganizer.writeSidebarEntryAt(entry, target, id);
      // The rail draws the pin at its new place first.
      this.menus().afterRender(() => trigger?.isConnected && trigger.focus());
    }
  }
}
