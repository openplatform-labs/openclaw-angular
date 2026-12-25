import { ChangeDetectionStrategy, Component, input, output, viewChild } from "@angular/core";
import { registerBoardEnglish } from "@ui/i18n/locales/en-board.ts";
import type { BoardTab, BoardWidget } from "@ui/lib/board/types.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { boardWidgetMenuEntries } from "../../../chat/header/menu/board-widget-menu";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Menu, type MenuEntry, type MenuSelectEvent } from "../../floating/menu";
import { MenuTrigger } from "../../floating/menu-trigger.directive";

registerEnglishCatalog(registerBoardEnglish);

/**
 * The menu in the bar of a widget: another tab, another size, or away with it.
 * Source: BoardWidgetMenu in ui/src/components/board/board-widget-menu.tsx.
 */
@Component({
  selector: "app-board-widget-menu",
  imports: [Menu, MenuTrigger, TranslatePipe],
  template: `
    <button
      type="button"
      class="board-widget__menu-trigger"
      [appMenuTrigger]="menu"
      [attr.aria-label]="'board.widget.menuLabel' | t"
      [attr.title]="'board.widget.menuLabel' | t"
    >
      <span aria-hidden="true">⋮</span>
    </button>
    <app-menu
      #menu
      transient
      panelClass="board-widget__menu-panel"
      placement="bottom-end"
      [label]="'board.widget.menuLabel' | t"
      [items]="items"
      (itemSelect)="choose($event)"
    />
  `,
  host: { class: "board-widget__menu" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoardWidgetMenu {
  readonly widget = input.required<BoardWidget>();
  readonly tabs = input.required<readonly BoardTab[]>();
  readonly disabled = input.required<boolean>();
  readonly choice = output<string>();

  private readonly menu = viewChild.required(Menu);
  protected readonly items = (): readonly MenuEntry[] =>
    boardWidgetMenuEntries({
      widget: this.widget(),
      tabs: this.tabs(),
      disabled: this.disabled(),
    });

  close(): void {
    this.menu().close();
  }

  /** The board closes the menu once it has taken the choice. */
  protected choose(event: MenuSelectEvent): void {
    event.preventDefault();
    this.choice.emit(event.detail.id);
  }
}
