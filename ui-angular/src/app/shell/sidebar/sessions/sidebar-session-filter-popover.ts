import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { isMobileNavLayout } from "@ui/app/mobile-nav-layout.ts";
import { bindSheetDismissGesture, slideSheetOut } from "@ui/lib/motion/sheet-dismiss.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Popover, PopoverBody } from "../../../shared/floating/popover";

const CONTROLS = "button, a[href], input, select, textarea, [tabindex]";

/**
 * The filters of a sidebar list, open as long as the element exists:
 *
 *     <openclaw-sidebar-session-filter-popover
 *       class="sidebar-session-sort-menu"
 *       [anchor]="button"
 *       [label]="..."
 *       (close)="open.set(false)"
 *     >
 *       <div class="sidebar-session-menu-section">...</div>
 *     </openclaw-sidebar-session-filter-popover>
 *
 * In the drawer of a small screen it is a sheet that keeps the focus and can be swiped away.
 */
@Component({
  selector: "openclaw-sidebar-session-filter-popover",
  imports: [Popover, PopoverBody, TranslatePipe],
  template: `
    @if (sheet) {
      <button
        #backdrop
        type="button"
        class="sidebar-session-filter-panel__backdrop"
        tabindex="-1"
        [attr.aria-label]="'common.close' | t"
        (click)="slideOut()"
      ></button>
    }
    <app-popover
      panelClass="sidebar-session-filter-popover sidebar-session-filter-panel"
      placement="bottom-start"
      [label]="label()"
      [dismissOutsidePointer]="!sheet"
      [dismissOutsideFocus]="!sheet"
      (openChange)="$event || close.emit(false)"
    >
      <ng-template appPopoverBody>
        <div #grabber class="sidebar-session-filter-panel__grabber" aria-hidden="true"></div>
        <ng-content />
      </ng-template>
    </app-popover>
  `,
  styleUrl: "./styles/filter-panel.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'", "(keydown)": "keepFocusInside($event)" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarSessionFilterPopover {
  /** What it opens beside. */
  readonly anchor = input<HTMLElement | null>(null);
  readonly label = input.required<string>();
  /** Gets the focus when nothing in the panel has it. By default the first control. */
  readonly initialFocus = input<() => HTMLElement | undefined>();
  /** Whether the owner has to put the focus back. The panel does it itself when it can. */
  readonly close = output<boolean>();

  protected readonly sheet = isMobileNavLayout();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly popover = viewChild.required(Popover);
  private readonly backdrop = viewChild<ElementRef<HTMLElement>>("backdrop");
  private readonly grabber = viewChild<ElementRef<HTMLElement>>("grabber");
  private closing = false;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const popover = this.popover();
      popover.openFrom(this.anchor() ?? this.host);
      const { surface } = popover.overlay;
      const handle = this.grabber()?.nativeElement;
      if (this.sheet) {
        surface.setAttribute("aria-modal", "true");
        if (handle) {
          destroyRef.onDestroy(
            bindSheetDismissGesture({
              surface,
              handle,
              backdrop: () => this.backdrop()?.nativeElement,
              dismiss: () => popover.close(),
            }),
          );
        }
      }
      if (!surface.contains(document.activeElement)) {
        const target = this.initialFocus()?.() ?? this.controls()[0];
        target?.focus({ preventScroll: true });
      }
    });
  }

  protected slideOut(): void {
    if (this.closing) {
      return;
    }
    this.closing = true;
    const popover = this.popover();
    void slideSheetOut(popover.overlay.surface, this.backdrop()?.nativeElement).then(() =>
      popover.close(),
    );
  }

  protected keepFocusInside(event: KeyboardEvent): void {
    if (event.key !== "Tab" || event.defaultPrevented || !this.sheet) {
      return;
    }
    const controls = this.controls();
    const [edge, target] = event.shiftKey
      ? [controls[0], controls.at(-1)]
      : [controls.at(-1), controls[0]];
    const active = document.activeElement;
    if (!target || active === this.popover().overlay.surface || active === edge) {
      event.preventDefault();
      target?.focus({ preventScroll: true });
    }
  }

  /** What the Tab key reaches in the panel. */
  private controls(): HTMLElement[] {
    const { surface } = this.popover().overlay;
    return [...surface.querySelectorAll<HTMLElement>(CONTROLS)].filter(
      (control) =>
        control.tabIndex >= 0 &&
        !control.matches(":disabled") &&
        !control.closest("[hidden]") &&
        isTabStopOfItsGroup(control, surface) &&
        (control.checkVisibility?.() ?? true),
    );
  }
}

/** Radio buttons with one name are one stop: the checked one, or else the first. */
function isTabStopOfItsGroup(control: HTMLElement, surface: HTMLElement): boolean {
  if (!(control instanceof HTMLInputElement) || control.type !== "radio" || !control.name) {
    return true;
  }
  const group = [...surface.querySelectorAll<HTMLInputElement>("input[type=radio]")].filter(
    ({ name, disabled }) => name === control.name && !disabled,
  );
  return control === (group.find(({ checked }) => checked) ?? group[0]);
}
