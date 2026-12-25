import { NgTemplateOutlet } from "@angular/common";
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChild,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  input,
  model,
  type OnInit,
  output,
  TemplateRef,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { focusProgrammatically } from "@ui/lib/programmatic-focus.ts";
import {
  OverlayController,
  type OpenOptions,
  type Overlay,
  type OverlayFocusIntent,
  type OverlayPlacement,
} from "./overlay-controller";

let instances = 0;

/** The content of a popover, created when it opens. */
@Directive({ selector: "ng-template[appPopoverBody]" })
export class PopoverBody {
  readonly template = inject<TemplateRef<unknown>>(TemplateRef);
}

/**
 * A panel beside its trigger that can hold anything, without blocking the page:
 *
 *     <button type="button" [appPopoverTrigger]="usage">...</button>
 *     <app-popover #usage [label]="...">
 *       <ng-template appPopoverBody>...</ng-template>
 *     </app-popover>
 *
 * The focus stays on the trigger unless something inside has `autofocus`. Escape, a click outside
 * and focus outside close it.
 */
@Component({
  selector: "app-popover",
  imports: [NgTemplateOutlet],
  template: `
    <div
      #panel
      class="oc-overlay oc-popover"
      popover="manual"
      role="dialog"
      tabindex="-1"
      [class]="panelClass()"
      [id]="panelId"
      [attr.aria-label]="label()"
    >
      @if (controller.mounted()) {
        <ng-container [ngTemplateOutlet]="body().template" />
      }
    </div>
  `,
  styleUrls: ["./styles/overlay.css", "./styles/panel.css", "./styles/popover.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Popover {
  /** The accessible name of the dialog. */
  readonly label = input.required<string>();
  readonly open = model(false);
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly placement = input<OverlayPlacement>("bottom-start");
  readonly panelClass = input("");
  /** Drops the content, and what was typed into it, while the popover is closed. */
  readonly transient = input(false, { transform: booleanAttribute });
  /** The two below count from the first opening on. */
  readonly dismissOutsidePointer = input(true, { transform: booleanAttribute });
  readonly dismissOutsideFocus = input(true, { transform: booleanAttribute });

  /** `preventDefault()` keeps the popover closed. */
  readonly beforeShow = output<Event>();
  /** `preventDefault()` keeps the popover open. */
  readonly beforeHide = output<Event>();
  readonly afterShow = output<Event>();
  readonly afterHide = output<Event>();

  /** Only for a panel that other code looks up by its id. */
  readonly ownPanelId = input("", { alias: "panelId" });

  private readonly generatedId = `app-popover-${(instances += 1)}`;
  protected readonly body = contentChild.required(PopoverBody);
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>("panel");

  protected readonly controller: OverlayController = new OverlayController({
    id: () => this.panelId,
    surface: () => this.panel().nativeElement,
    placement: () => this.placement(),
    disabled: () => this.disabled(),
    transient: () => this.transient(),
    options: () => ({
      reflectTriggerExpanded: false,
      dismissOutsidePointer: this.dismissOutsidePointer(),
      dismissOutsideFocus: this.dismissOutsideFocus(),
      onInitialFocus: () => focusProgrammatically(this.panel().nativeElement),
    }),
    opened: (open) => this.open.set(open),
    beforeShow: (event) => this.beforeShow.emit(event),
    beforeHide: (event) => this.beforeHide.emit(event),
    afterShow: (event) => this.afterShow.emit(event),
    afterHide: (event) => this.afterHide.emit(event),
  });

  readonly isOpen = this.controller.isOpen.asReadonly();
  readonly trigger = this.controller.trigger.asReadonly();

  constructor() {
    this.controller.bindOpen(this.open);
  }

  get panelId(): string {
    return this.ownPanelId() || this.generatedId;
  }

  get overlay(): Overlay {
    return this.controller.overlay;
  }

  openFrom(trigger: HTMLElement, options?: OpenOptions): boolean {
    return this.controller.openFrom(trigger, options);
  }

  /** False when something kept the popover open. */
  close(focus: OverlayFocusIntent = "return"): boolean {
    return this.controller.close(focus);
  }

  useTrigger(trigger: HTMLElement): () => void {
    return this.controller.useTrigger(trigger);
  }
}

/** Makes a button open and close a popover: `<button [appPopoverTrigger]="popover">`. */
@Directive({
  selector: "[appPopoverTrigger]",
  host: {
    "aria-haspopup": "dialog",
    "[attr.aria-controls]": "popover().panelId",
    "[attr.aria-expanded]": "expanded()",
    "(click)": "toggle()",
  },
})
export class PopoverTrigger implements OnInit {
  readonly popover = input.required<Popover>({ alias: "appPopoverTrigger" });
  /** Another element that the popover is placed beside. */
  readonly positionAnchor = input<HTMLElement | undefined>(undefined, {
    alias: "appPopoverTriggerAnchor",
  });

  private readonly destroyRef = inject(DestroyRef);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly expanded = computed(
    () => this.popover().isOpen() && this.popover().trigger() === this.element,
  );

  ngOnInit(): void {
    this.destroyRef.onDestroy(this.popover().useTrigger(this.element));
  }

  protected toggle(): void {
    if (this.element.matches(':disabled, [aria-disabled="true"]')) {
      return;
    }
    if (this.expanded()) {
      this.popover().close();
    } else {
      this.popover().openFrom(this.element, { positionAnchor: this.positionAnchor() });
    }
  }
}
