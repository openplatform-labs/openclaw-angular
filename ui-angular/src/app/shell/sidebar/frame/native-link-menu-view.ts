import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  viewChild,
} from "@angular/core";
import { registerNativeLinkMenuEnglish } from "@ui/i18n/locales/en-native-link-menu.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import type {
  NativeLinkMenuAction,
  NativeLinkMenuView as MenuRequest,
} from "../../../core/substitutes/native-link-menu";
import { Menu, type MenuEntry, type MenuSelectEvent } from "../../../shared/floating/menu";
import { iconFor, type IconName } from "../../../shared/ui/icons";

registerEnglishCatalog(registerNativeLinkMenuEnglish);

const WIDTH = 264;
const HEIGHT = 136;
const EDGE = 8;

const ACTIONS: readonly [NativeLinkMenuAction, string, string, IconName][] = [
  ["inline", "s", "openInline", "panelRightOpen"],
  ["external", "b", "openExternal", "externalLink"],
  ["copy", "c", "copy", "copy"],
];

const isAction = (id: string): id is NativeLinkMenuAction =>
  ACTIONS.some(([action]) => action === id);

/** What a right click on a link offers in the desktop applications. It opens itself. */
@Component({
  selector: "app-native-link-menu",
  imports: [Menu, TranslatePipe],
  template: `
    <app-menu
      class="native-link-menu"
      panelClass="native-link-menu__panel"
      placement="bottom-start"
      [label]="'nativeLinkMenu.label' | t"
      [items]="items()"
      (itemSelect)="run($event)"
      (openChange)="opened($event)"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NativeLinkMenuView {
  readonly request = input.required<MenuRequest>();

  private readonly menu = viewChild.required(Menu);
  protected readonly items = computed((): readonly MenuEntry[] =>
    ACTIONS.flatMap(([id, shortcut, label, icon]): MenuEntry[] => {
      const item: MenuEntry = {
        id,
        shortcut,
        label: t(`nativeLinkMenu.${label}`),
        icon: iconFor(icon),
        attributes: { "data-new-tab-action": id === "external" ? "" : undefined },
      };
      return id === "copy" ? [{ kind: "separator", id: "separator" }, item] : [item];
    }),
  );

  constructor() {
    afterNextRender(() => {
      const { x, y, trigger } = this.request();
      this.menu().openAt(
        {
          x: Math.max(EDGE, Math.min(x, window.innerWidth - WIDTH - EDGE)),
          y: Math.max(EDGE, Math.min(y, window.innerHeight - HEIGHT - EDGE)),
        },
        { returnTarget: trigger },
      );
    });
  }

  protected run(event: MenuSelectEvent): void {
    event.preventDefault();
    const { id } = event.detail;
    if (isAction(id)) {
      this.menu().close();
      this.request().onAction(id);
    }
  }

  protected opened(open: boolean): void {
    if (!open) {
      this.request().onClose();
    }
  }
}
