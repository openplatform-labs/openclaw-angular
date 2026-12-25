import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Menu, MenuBody, type MenuItem } from "../../../shared/floating/menu";
import { iconFor, type IconName } from "../../../shared/ui/icons";
import type { CatalogMenuState, OpenCatalogSessionMenu } from "./catalog-menu-state";
import {
  catalogSessionActions,
  runCatalogSessionAction,
  type CatalogSessionAction,
  type CatalogSessionHost,
} from "./catalog-session-actions";

const ICONS: Record<CatalogSessionAction, IconName> = {
  viewer: "messageSquare",
  original: "externalLink",
  import: "download",
  terminal: "terminal",
  delete: "trash",
};

let instances = 0;

/**
 * The menu of a catalog session. One serves the whole sidebar: it opens when `menu` says so, and
 * tells it when it closes. Other code finds an open menu by the name of this element.
 */
@Component({
  selector: "openclaw-catalog-session-menu",
  imports: [Menu, MenuBody, TranslatePipe],
  template: `
    <app-menu
      transient
      panelClass="session-menu__panel"
      [label]="'chat.catalog.sessionMenu' | t"
      [items]="items()"
      (itemSelect)="run($event.detail.id)"
      (openChange)="openChanged($event)"
    >
      <ng-template appMenuBody>
        @if (originalUnavailable(); as reason) {
          <div class="session-menu__info" [id]="reasonId">{{ reason }}</div>
        }
        @if (menu().menu()?.meta; as time) {
          <div class="session-menu__info">{{ "sessionsView.lastActive" | t: { time } }}</div>
        }
      </ng-template>
    </app-menu>
  `,
  styles: `
    .session-menu__info {
      padding: 4px 8px 6px;
      color: var(--muted);
      font-size: var(--control-ui-text-xs);
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarCatalogMenu {
  readonly host = input.required<CatalogSessionHost>();
  readonly menu = input.required<CatalogMenuState>();
  /** A new value whenever the host has changed, which it does in place. */
  readonly publication = input<unknown>();

  protected readonly reasonId = `catalog-session-original-${(instances += 1)}`;
  private readonly view = viewChild.required(Menu);
  private shown: OpenCatalogSessionMenu | null = null;

  private readonly actions = computed(() => {
    this.publication();
    const open = this.menu().menu();
    return open ? catalogSessionActions(this.host(), open) : [];
  });
  protected readonly originalUnavailable = computed(
    () => this.actions().find(({ id }) => id === "original")?.disabledReason,
  );
  protected readonly items = computed((): MenuItem[] =>
    this.actions().map(({ id, label, danger, disabledReason }) => ({
      id,
      label,
      icon: iconFor(ICONS[id]),
      variant: danger ? "danger" : undefined,
      disabled: disabledReason !== undefined,
      title: disabledReason,
      attributes: {
        "aria-describedby": id === "original" && disabledReason ? this.reasonId : undefined,
      },
    })),
  );

  constructor() {
    afterRenderEffect(() => {
      const open = this.menu().menu();
      const trigger = this.menu().trigger();
      untracked(() => this.show(open, trigger));
    });
  }

  protected run(id: string): void {
    const open = this.menu().menu();
    const action = this.actions().find((item) => item.id === id);
    if (open && action) {
      void runCatalogSessionAction(this.host(), action.id, open);
    }
  }

  protected openChanged(open: boolean): void {
    if (!open && this.shown && this.shown === this.menu().menu()) {
      this.menu().close();
    }
  }

  private show(open: OpenCatalogSessionMenu | null, trigger: HTMLElement | null): void {
    const menu = this.view();
    if (open === this.shown) {
      // The row of the session may have been replaced.
      if (open && trigger) {
        menu.overlay.setReturnTarget(trigger);
      }
      return;
    }
    this.shown = null;
    if (!open) {
      menu.close();
      return;
    }
    if (menu.openAt(open, { returnTarget: trigger ?? undefined, focus: "first" })) {
      this.shown = open;
    } else {
      this.menu().close();
    }
  }
}
