import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
} from "@angular/core";
import { tabbableElements } from "@ui/components/focus-navigation.ts";
import { iconData } from "@ui/components/icon-data.ts";
import { bindSheetDismissGesture, slideSheetOut } from "@ui/lib/motion/sheet-dismiss.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { OverlayController } from "../floating/overlay-controller";
import { IconButton } from "../ui/icon-button";

export { PhoneSheetLayout } from "../floating/menu-sheet";

let instances = 0;

/**
 * A modal sheet from the bottom of a phone, for example with the filters of a page. Where there is
 * room the page shows the same controls in place; `PhoneSheetLayout.active()` says which it is.
 *
 *     <button appIconButton [appPhoneSheetTrigger]="filters" …></button>
 *     <app-phone-sheet #filters [label]="'usage.filters.title' | t">…</app-phone-sheet>
 *
 * The content is always there, so its fields belong to their form while the sheet is closed.
 */
@Component({
  selector: "app-phone-sheet",
  imports: [IconButton, TranslatePipe],
  template: `
    <div
      #surface
      class="surface"
      popover="manual"
      role="dialog"
      aria-modal="true"
      tabindex="-1"
      [id]="sheetId"
      [attr.aria-label]="label()"
      (keydown)="wrapTab($event)"
    >
      <button
        #backdrop
        type="button"
        class="backdrop"
        tabindex="-1"
        [attr.aria-label]="'common.close' | t"
        (click)="hide()"
      ></button>
      <div #panel class="panel">
        <div #grabber class="grabber" aria-hidden="true"></div>
        <div class="header">
          <h2>{{ label() }}</h2>
          <button
            #close
            appIconButton
            [label]="'common.close' | t"
            [icon]="closeIcon"
            [tooltip]="false"
            (click)="hide()"
          ></button>
        </div>
        <div class="body"><ng-content /></div>
      </div>
    </div>
  `,
  styleUrl: "./phone-sheet.css",
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhoneSheet {
  readonly label = input.required<string>();
  readonly opened = output();
  readonly closed = output();

  readonly sheetId = `app-phone-sheet-${(instances += 1)}`;
  protected readonly closeIcon = iconData.x;
  private readonly surface = viewChild.required<ElementRef<HTMLElement>>("surface");
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>("panel");
  private readonly backdrop = viewChild.required<ElementRef<HTMLElement>>("backdrop");
  private readonly grabber = viewChild.required<ElementRef<HTMLElement>>("grabber");
  private readonly closeButton = viewChild.required<string, ElementRef<HTMLElement>>("close", {
    read: ElementRef,
  });
  private leaving = false;
  private moved = false;

  private readonly controller: OverlayController = new OverlayController({
    id: () => this.sheetId,
    surface: () => this.surface().nativeElement,
    placement: () => "bottom",
    disabled: () => false,
    transient: () => false,
    options: () => ({
      reflectTriggerExpanded: false,
      dismissOutsidePointer: false,
      dismissOutsideFocus: false,
      onEscape: () => this.hide(),
      onInitialFocus: () => this.closeButton().nativeElement.focus({ preventScroll: true }),
    }),
    beforeShow: () => this.restore(),
    opened: (open) => (open ? this.opened : this.closed).emit(),
  });
  readonly isOpen = this.controller.isOpen.asReadonly();
  readonly trigger = this.controller.trigger.asReadonly();

  constructor() {
    let release: (() => void) | undefined;
    afterNextRender(() => {
      release = bindSheetDismissGesture({
        surface: this.panel().nativeElement,
        handle: this.grabber().nativeElement,
        backdrop: () => this.backdrop().nativeElement,
        dismiss: () => this.dismiss(),
      });
    });
    inject(DestroyRef).onDestroy(() => release?.());
  }

  /** The trigger gets the focus back. */
  show(trigger: HTMLElement): boolean {
    return this.controller.openFrom(trigger, { focus: "first" });
  }

  /** Slides the sheet away. False when it is not open. */
  hide(): boolean {
    if (!this.isOpen()) {
      return false;
    }
    if (!this.leaving) {
      this.leaving = true;
      void slideSheetOut(this.panel().nativeElement, this.backdrop().nativeElement).then(() =>
        this.dismiss(),
      );
    }
    return true;
  }

  protected wrapTab(event: KeyboardEvent): void {
    if (event.key !== "Tab" || event.defaultPrevented) {
      return;
    }
    const panel = this.panel().nativeElement;
    const controls = [...tabbableElements(panel.children)];
    const [first, last] = [controls[0], controls.at(-1)];
    const active = panel.ownerDocument.activeElement;
    const leaves = active === (event.shiftKey ? first : last) || active === event.currentTarget;
    if (!first || leaves) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus({ preventScroll: true });
    }
  }

  private dismiss(): void {
    this.moved = true;
    this.controller.close("return");
  }

  /** Undoes the slide, which leaves the sheet below the window. */
  private restore(): void {
    this.leaving = false;
    if (!this.moved) {
      return;
    }
    this.moved = false;
    for (const { nativeElement: element } of [this.panel(), this.backdrop()]) {
      for (const animation of element.getAnimations()) {
        if (animation.effect?.getTiming().fill === "forwards") {
          animation.cancel();
        }
      }
      for (const property of ["transform", "opacity", "pointer-events"]) {
        element.style.removeProperty(property);
      }
    }
  }
}

/** Makes a button open a sheet: `<button [appPhoneSheetTrigger]="sheet">`. */
@Directive({
  selector: "button[appPhoneSheetTrigger]",
  host: {
    "aria-haspopup": "dialog",
    "[attr.aria-controls]": "sheet().sheetId",
    "[attr.aria-expanded]": "expanded()",
    "(click)": "sheet().show(element)",
  },
})
export class PhoneSheetTrigger {
  readonly sheet = input.required<PhoneSheet>({ alias: "appPhoneSheetTrigger" });
  protected readonly element = inject<ElementRef<HTMLButtonElement>>(ElementRef).nativeElement;
  protected readonly expanded = computed(
    () => this.sheet().isOpen() && this.sheet().trigger() === this.element,
  );
}
