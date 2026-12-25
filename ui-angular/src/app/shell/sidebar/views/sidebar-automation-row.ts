import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  output,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { CronCompactJob } from "@ui/api/types.ts";
import { handleContextMenuEvent } from "@ui/lib/keyboard-shortcuts.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { createTimeout } from "../../../core/adapters/timers";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import type { AutomationMenuPoint } from "../../../shared/cards/automation-row-menu";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SessionRunSpinner } from "../../../shared/session-view/session-run-spinner";
import { iconFor } from "../../../shared/ui/icons";
import {
  automationByline,
  automationFailed,
  automationName,
  type SidebarAutomationGroup,
} from "./automation-presentation";

const HOLD_MS = 500;
const HOLD_SLOP_PX = 8;

/** One automation: the link to it, and its menu for a click, a key or a long touch. */
@Component({
  selector: "app-sidebar-automation-row",
  imports: [IconDirective, SessionRunSpinner, TranslatePipe],
  template: `
    <a
      #link
      class="nav-item sidebar-automations__row"
      [class.nav-item--active]="current()"
      [class.sidebar-automations__row--menu-open]="menuOpen()"
      [attr.href]="href()"
      [attr.aria-current]="current() ? 'page' : null"
      (pointerdown)="startHold($event)"
      (pointermove)="followHold($event)"
      (pointerup)="hold.cancel()"
      (pointercancel)="hold.cancel()"
      (click)="open($event)"
    >
      <span class="sidebar-automations__copy sidebar-row-copy">
        <span class="sidebar-automations__name text-ellipsis">{{ name() }}</span>
        <span class="sidebar-automations__byline sidebar-row-byline text-ellipsis">{{
          byline()
        }}</span>
      </span>
      @if (job().runningAtMs !== undefined) {
        <span class="session-run-spinner" aria-hidden="true"></span>
      } @else if (failed()) {
        <span
          class="sidebar-automations__failed"
          role="img"
          [attr.aria-label]="'common.failed' | t"
        ></span>
      }
    </a>
    <button
      #more
      type="button"
      class="session-action sidebar-automations__more"
      aria-haspopup="menu"
      [attr.aria-label]="'cron.actions.moreJob' | t: { name: name() }"
      [attr.aria-expanded]="menuOpen()"
      (click)="toggleMenu(more)"
    >
      <svg [appIcon]="moreIcon"></svg>
    </button>
  `,
  styleUrls: [
    "../frame/styles/nav-item.css",
    "../sessions/styles/row-actions.css",
    "./styles/row-copy.css",
    "./styles/automations.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "sidebar-automations__item",
    "(contextmenu)": "openMenu($event)",
    "(keydown)": "openMenu($event)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarAutomationRow {
  readonly job = input.required<CronCompactJob>();
  readonly group = input.required<SidebarAutomationGroup>();
  readonly href = input.required<string>();
  readonly current = input(false);
  readonly menuOpen = input(false);

  readonly navigate = output();
  /** Null closes the menu of this row. */
  readonly menuChange = output<AutomationMenuPoint | null>();

  protected readonly moreIcon = iconFor("moreHorizontal");
  protected readonly name = computed(() => automationName(this.job()));
  protected readonly byline = computed(() => automationByline(this.job(), this.group()));
  protected readonly failed = computed(() => automationFailed(this.job()));

  private readonly link = viewChild.required<ElementRef<HTMLAnchorElement>>("link");
  private touch = { x: 0, y: 0 };
  /** The menu opened by a touch that has not ended, so its click does not count. */
  private held = false;
  protected readonly hold = createTimeout(() => {
    this.held = true;
    this.showMenu(this.link().nativeElement, this.touch.x, this.touch.y);
  }, HOLD_MS);

  protected startHold(event: PointerEvent): void {
    this.held = false;
    this.hold.cancel();
    if (event.pointerType === "touch" && event.isPrimary) {
      this.touch = { x: event.clientX, y: event.clientY };
      this.hold.schedule();
    }
  }

  protected followHold(event: PointerEvent): void {
    const { x, y } = this.touch;
    if (Math.hypot(event.clientX - x, event.clientY - y) > HOLD_SLOP_PX) {
      this.hold.cancel();
    }
  }

  protected open(event: MouseEvent): void {
    if (this.held || this.menuOpen()) {
      event.preventDefault();
      this.held = false;
      return;
    }
    handleNavigationClick(event, () => this.navigate.emit());
  }

  protected openMenu(event: MouseEvent | KeyboardEvent): void {
    const link = this.link().nativeElement;
    handleContextMenuEvent(event, link, (anchor, x, y) => {
      this.hold.cancel();
      if (!this.held) {
        this.showMenu(anchor ?? link, x, y);
      }
    });
  }

  protected toggleMenu(button: HTMLElement): void {
    if (this.menuOpen()) {
      this.menuChange.emit(null);
      return;
    }
    const { left, bottom } = button.getBoundingClientRect();
    this.showMenu(button, left, bottom);
  }

  private showMenu(anchor: HTMLElement, x: number, y: number): void {
    this.menuChange.emit({ id: this.job().id, anchor, x, y });
  }
}
