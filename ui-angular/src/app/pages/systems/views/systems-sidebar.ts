import { NgTemplateOutlet } from "@angular/common";
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  Directive,
  effect,
  type ElementRef,
  inject,
  input,
  untracked,
  viewChild,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Menu, type MenuEntry, type MenuSelectEvent } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { iconFor } from "../../../shared/ui/icons";
import type { SystemsSidebarRow } from "../state/systems-sidebar-model";
import { SYSTEMS_SORT_OPTIONS, SYSTEMS_STATUS_OPTIONS } from "../state/systems-labels";
import { SystemsStore } from "../state/systems.store";

@Directive({ selector: "ng-template[appSystemsRows]" })
class RowsTemplate {
  static ngTemplateContextGuard(
    _directive: RowsTemplate,
    context: unknown,
  ): context is { $implicit: readonly SystemsSidebarRow[] } {
    return true;
  }
}

/** The machines, in place of the session list while the page is open. */
@Component({
  selector: "openclaw-systems-sidebar",
  imports: [IconDirective, Menu, MenuTrigger, NgTemplateOutlet, RowsTemplate, TranslatePipe],
  templateUrl: "./systems-sidebar.html",
  styleUrls: ["./styles/shared.css", "./styles/systems-sidebar.css"],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SystemsSidebar {
  /** Part of what the sidebar gives to every page. This one reads the store. */
  readonly data = input<unknown>();
  readonly loaderPending = input(false);

  protected readonly store = inject(SystemsStore);
  protected readonly view = this.store.sidebar;
  protected readonly refreshDisabled = computed(
    () => this.store.inventoryPending() || !this.store.connected(),
  );
  protected readonly filterItems = (): readonly MenuEntry[] => [
    { kind: "heading", id: "sort-heading", label: t("systems.sortBy") },
    ...SYSTEMS_SORT_OPTIONS.map(({ value, labelKey }) => ({
      id: `sort:${value}`,
      label: t(labelKey),
      type: "radio" as const,
      checked: this.store.sortMode() === value,
    })),
    { kind: "separator", id: "status-separator" },
    { kind: "heading", id: "status-heading", label: t("systems.status") },
    ...SYSTEMS_STATUS_OPTIONS.map(({ value, labelKey }) => ({
      id: `status:${value}`,
      label: t(labelKey),
      type: "radio" as const,
      checked: this.store.statusFilter() === value,
    })),
  ];
  protected readonly icons = {
    search: iconFor("search"),
    filter: iconFor("listFilter"),
    refresh: iconFor("refresh"),
    overview: iconFor("layoutGrid"),
    group: iconFor("chevronRight"),
  };
  private readonly list = viewChild<ElementRef<HTMLElement>>("list");

  constructor() {
    this.keepFocusWhileRowsMove();
  }

  protected choose({ detail: { id } }: MenuSelectEvent): void {
    const sort = SYSTEMS_SORT_OPTIONS.find(({ value }) => id === `sort:${value}`);
    const status = SYSTEMS_STATUS_OPTIONS.find(({ value }) => id === `status:${value}`);
    if (sort) {
      this.store.setSortMode(sort.value);
    } else if (status) {
      this.store.setStatusFilter(status.value);
    }
  }

  /** A row loses the focus when a new order moves it to another place in the document. */
  private keepFocusWhileRowsMove(): void {
    let active: HTMLElement | null = null;
    effect(() => {
      this.view();
      const list = untracked(this.list)?.nativeElement;
      const focused = list?.ownerDocument.activeElement;
      active = focused instanceof HTMLElement && list?.contains(focused) ? focused : null;
    });
    afterRenderEffect(() => {
      this.view();
      const row = active;
      active = null;
      if (row?.isConnected && row.ownerDocument.activeElement === row.ownerDocument.body) {
        row.focus({ preventScroll: true });
      }
    });
  }
}
